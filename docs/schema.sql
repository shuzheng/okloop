-- OkLoop schema
-- 主库：SQLite（WAL + FTS5）。时间一律存 UTC 毫秒。
-- 所有业务 ID 使用 ULID（TEXT，26 字符）。
-- 全文索引绑定 SQLite 自带的整数 rowid，不绑定 ULID。
-- 数据目录默认 ~/.okloop，可用 OKLOOP_HOME 或 --home 修改；库文件为该目录下的 data.db。

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at INTEGER NOT NULL
);

-- 数据源：在平台上创建。mode=pull 时由人填写增量拉取的文件路径（支持正则）；
-- mode=push 时对外接口为 /api/datasource/otel/<id>，请求需认证。
-- push 的认证凭证存在本行 config_json 里。
CREATE TABLE IF NOT EXISTS datasources (
  id TEXT PRIMARY KEY,                 -- ULID
  name TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('pull', 'push')),
  pull_path TEXT,                      -- 平台人工填写；支持正则；仅 pull 使用
  pull_interval_ms INTEGER,            -- 定时增量 pull 的间隔，毫秒；仅 pull 使用
  config_json TEXT NOT NULL DEFAULT '{}', -- 数据源配置；push 认证凭证放这里
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Loop：一个 Loop 含两个步骤，不是两个 Loop。
-- 第 1 步：定时拉取所选数据源的增量源数据，按提示词分析并生成任务。
-- 第 2 步：定时消费本 Loop 中 pending + approved 的任务并依次执行。
CREATE TABLE IF NOT EXISTS loops (
  id TEXT PRIMARY KEY,                 -- ULID
  name TEXT NOT NULL,
  prompt TEXT NOT NULL DEFAULT '',     -- AI 分析增量数据的提示词，含何时进入 waiting_hitl
  analyze_interval_ms INTEGER,         -- 第 1 步频率，毫秒
  analyze_batch_size INTEGER,          -- 第 1 步每批条数
  execute_interval_ms INTEGER,         -- 第 2 步频率，毫秒
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 一个 Loop 可以选择多个数据源
CREATE TABLE IF NOT EXISTS loop_datasources (
  loop_id TEXT NOT NULL REFERENCES loops(id) ON DELETE CASCADE,
  datasource_id TEXT NOT NULL REFERENCES datasources(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (loop_id, datasource_id)
);

-- 源数据：Receiver 经 pull 或 push 入库的位置（原 events）
CREATE TABLE IF NOT EXISTS loops_events (
  id TEXT PRIMARY KEY,                 -- ULID
  datasource_id TEXT REFERENCES datasources(id) ON DELETE SET NULL,
  source TEXT NOT NULL,                -- 采集器标识，如 qixin / gitlab / browser
  event_type TEXT NOT NULL,            -- 缺省等于 source
  source_event_id TEXT NOT NULL,       -- 采集器侧稳定 ID，(source, source_event_id) 幂等去重
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  url TEXT,
  occurred_at INTEGER NOT NULL,        -- 事件发生时间，UTC 毫秒
  ingested_at INTEGER NOT NULL,        -- 入库时间，UTC 毫秒
  priority INTEGER NOT NULL DEFAULT 0,
  raw_json TEXT NOT NULL               -- 原始数据 JSON
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_loops_events_source_event
  ON loops_events(source, source_event_id);
CREATE INDEX IF NOT EXISTS idx_loops_events_datasource_ingested
  ON loops_events(datasource_id, ingested_at);
CREATE INDEX IF NOT EXISTS idx_loops_events_type_time
  ON loops_events(event_type, occurred_at);
CREATE INDEX IF NOT EXISTS idx_loops_events_source_time
  ON loops_events(source, occurred_at);
CREATE INDEX IF NOT EXISTS idx_loops_events_occurred_at
  ON loops_events(occurred_at);

CREATE VIRTUAL TABLE IF NOT EXISTS loops_events_fts USING fts5(
  title,
  content,
  content = 'loops_events',
  tokenize = 'unicode61'
);

CREATE TRIGGER IF NOT EXISTS loops_events_ai AFTER INSERT ON loops_events BEGIN
  INSERT INTO loops_events_fts(rowid, title, content)
  VALUES (new.rowid, new.title, new.content);
END;

CREATE TRIGGER IF NOT EXISTS loops_events_ad AFTER DELETE ON loops_events BEGIN
  INSERT INTO loops_events_fts(loops_events_fts, rowid, title, content)
  VALUES ('delete', old.rowid, old.title, old.content);
END;

CREATE TRIGGER IF NOT EXISTS loops_events_au AFTER UPDATE OF title, content ON loops_events BEGIN
  INSERT INTO loops_events_fts(loops_events_fts, rowid, title, content)
  VALUES ('delete', old.rowid, old.title, old.content);
  INSERT INTO loops_events_fts(rowid, title, content)
  VALUES (new.rowid, new.title, new.content);
END;

-- 任务：Loop 第 1 步从增量源数据生成（原 tasks）
CREATE TABLE IF NOT EXISTS loops_tasks (
  id TEXT PRIMARY KEY,                 -- ULID
  loop_id TEXT NOT NULL REFERENCES loops(id) ON DELETE CASCADE,
  event_id TEXT REFERENCES loops_events(id) ON DELETE SET NULL,
  skill TEXT NOT NULL,                 -- 分析/执行 Skill 标识
  content TEXT NOT NULL,               -- 待办内容
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN (
      'pending',
      'waiting_hitl',
      'approved',
      'rejected',
      'running',
      'succeeded',
      'failed',
      'cancelled'
    )),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  started_at INTEGER,
  finished_at INTEGER,
  result TEXT,
  trace_id TEXT,
  error TEXT
);

CREATE INDEX IF NOT EXISTS idx_loops_tasks_loop_status
  ON loops_tasks(loop_id, status, updated_at);
CREATE INDEX IF NOT EXISTS idx_loops_tasks_status_updated
  ON loops_tasks(status, updated_at);
CREATE INDEX IF NOT EXISTS idx_loops_tasks_event_id
  ON loops_tasks(event_id);
CREATE INDEX IF NOT EXISTS idx_loops_tasks_trace_id
  ON loops_tasks(trace_id);

-- 执行记录：每次真正开跑写一条。重新执行、确认后再执行，都会再写一条。
CREATE TABLE IF NOT EXISTS loops_task_logs (
  id TEXT PRIMARY KEY,                 -- ULID
  task_id TEXT NOT NULL REFERENCES loops_tasks(id) ON DELETE CASCADE,
  loop_id TEXT NOT NULL REFERENCES loops(id) ON DELETE CASCADE,
  status TEXT NOT NULL
    CHECK (status IN (
      'running',
      'waiting_hitl',
      'succeeded',
      'failed',
      'cancelled'
    )),
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  result TEXT,
  error TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_loops_task_logs_task_started
  ON loops_task_logs(task_id, started_at);
CREATE INDEX IF NOT EXISTS idx_loops_task_logs_loop_started
  ON loops_task_logs(loop_id, started_at);

-- Receiver pull 游标：按数据源、按实际文件记录读到哪，避免重复和遗漏。
-- pull_path 支持正则，因此一个数据源可以对应多个文件。
CREATE TABLE IF NOT EXISTS loop_datasource_cursors (
  id TEXT PRIMARY KEY,                 -- ULID
  datasource_id TEXT NOT NULL REFERENCES datasources(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,             -- 正则匹配到的具体文件
  byte_offset INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  UNIQUE (datasource_id, file_path)
);

-- Loop 第 1 步分析游标：按 Loop 和数据源记录源数据读到哪。
CREATE TABLE IF NOT EXISTS loop_event_cursors (
  id TEXT PRIMARY KEY,                 -- ULID
  loop_id TEXT NOT NULL REFERENCES loops(id) ON DELETE CASCADE,
  datasource_id TEXT NOT NULL REFERENCES datasources(id) ON DELETE CASCADE,
  last_event_id TEXT,                  -- 已分析到的 loops_events.id（ULID）
  last_ingested_at INTEGER,            -- 已分析到的入库时间，UTC 毫秒
  updated_at INTEGER NOT NULL,
  UNIQUE (loop_id, datasource_id)
);

-- 人工操作记录。设计文档中的名称是 audit-log。
CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,                 -- ULID
  action TEXT NOT NULL,                -- config_create / config_update / config_delete / hitl_approved / hitl_rejected / hitl_cancelled / reexecute
  target_type TEXT NOT NULL,           -- datasource / loop / task / ...
  target_id TEXT,
  detail_json TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_log_target
  ON audit_log(target_type, target_id, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_log_created
  ON audit_log(created_at);

-- v0.2 预览状态与正式业务表隔离。升级保留历史单行 JSON 和其中的 ULID。
CREATE TABLE IF NOT EXISTS workbench_preview (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  body TEXT NOT NULL CHECK(json_valid(body))
);
CREATE TABLE IF NOT EXISTS system_settings (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  port INTEGER NOT NULL CHECK(port BETWEEN 0 AND 65535),
  theme TEXT NOT NULL CHECK(theme IN ('dark', 'light')),
  rotation INTEGER NOT NULL CHECK(rotation IN (0,1))
);
INSERT OR IGNORE INTO system_settings VALUES(1,3210,'dark',1);

CREATE TABLE agents (
  id TEXT PRIMARY KEY,
  config TEXT NOT NULL CHECK(json_valid(config))
);
CREATE TABLE agent_runs (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  status TEXT NOT NULL,
  body TEXT NOT NULL CHECK(json_valid(body))
);
CREATE INDEX agent_runs_session ON agent_runs(agent_id, session_id);
CREATE INDEX agent_runs_status ON agent_runs(status);

-- Real jobs are never populated from workbench_preview.
CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  agent_id TEXT REFERENCES agents(id) ON DELETE RESTRICT,
  config TEXT NOT NULL CHECK(json_valid(config)),
  next_at INTEGER
);
CREATE INDEX jobs_due ON jobs(next_at);
CREATE TABLE job_runs (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  status TEXT NOT NULL,
  retry_at INTEGER,
  body TEXT NOT NULL CHECK(json_valid(body))
);
CREATE INDEX job_history ON job_runs(job_id);
CREATE INDEX job_retry ON job_runs(retry_at);

ALTER TABLE loops_events RENAME TO events;
ALTER TABLE loops_tasks RENAME TO tasks;
ALTER TABLE loops_task_logs RENAME TO task_logs;
DROP INDEX idx_loops_events_source_event;
CREATE UNIQUE INDEX event_key ON events(datasource_id,source_event_id);
ALTER TABLE loop_datasource_cursors ADD COLUMN signature TEXT;
CREATE TABLE intake_errors(id TEXT PRIMARY KEY,source_id TEXT,file TEXT,detail TEXT,at INTEGER);
CREATE INDEX event_feed ON events(datasource_id);
DROP TRIGGER loops_events_ai;
DROP TRIGGER loops_events_ad;
DROP TRIGGER loops_events_au;
DROP TABLE loops_events_fts;
CREATE VIRTUAL TABLE event_search USING fts5(title,content,content='events',tokenize='unicode61');
INSERT INTO event_search(event_search) VALUES('rebuild');
CREATE TRIGGER event_insert AFTER INSERT ON events BEGIN
 INSERT INTO event_search(rowid,title,content) VALUES(new.rowid,new.title,new.content);
END;
CREATE TRIGGER event_delete AFTER DELETE ON events BEGIN
 INSERT INTO event_search(event_search,rowid,title,content) VALUES('delete',old.rowid,old.title,old.content);
END;

CREATE TABLE personal_skills(id TEXT PRIMARY KEY,root TEXT UNIQUE NOT NULL,config TEXT NOT NULL);

CREATE TABLE flow_config(id TEXT PRIMARY KEY REFERENCES loops(id) ON DELETE CASCADE,skill_id TEXT NOT NULL REFERENCES personal_skills(id),config TEXT NOT NULL);
CREATE TABLE flow_agents(loop_id TEXT REFERENCES loops(id) ON DELETE CASCADE,stage TEXT,agent_id TEXT REFERENCES agents(id),PRIMARY KEY(loop_id,stage));
ALTER TABLE loop_event_cursors ADD COLUMN seq INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN task_key TEXT;
CREATE UNIQUE INDEX task_identity ON tasks(loop_id,task_key);
CREATE TABLE task_events(task_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,event_id TEXT REFERENCES events(id),PRIMARY KEY(task_id,event_id));
CREATE TABLE phase_runs(id TEXT PRIMARY KEY,loop_id TEXT,stage TEXT,started INTEGER,ended INTEGER,status TEXT,detail TEXT);
CREATE INDEX phase_history ON phase_runs(loop_id,stage);

ALTER TABLE tasks ADD COLUMN session_id TEXT;
ALTER TABLE tasks ADD COLUMN session_agent TEXT;
ALTER TABLE tasks ADD COLUMN feedback TEXT;
ALTER TABLE tasks ADD COLUMN uncertain INTEGER NOT NULL DEFAULT 0;
ALTER TABLE task_logs ADD COLUMN agent_run_id TEXT;
ALTER TABLE task_logs ADD COLUMN session_id TEXT;

CREATE TABLE evolution_offsets(loop_id TEXT REFERENCES loops(id) ON DELETE CASCADE,stream TEXT,seq INTEGER NOT NULL,PRIMARY KEY(loop_id,stream));
CREATE TABLE lessons(id TEXT PRIMARY KEY,skill_id TEXT NOT NULL,topic TEXT NOT NULL,body TEXT NOT NULL,evidence TEXT NOT NULL,state TEXT,UNIQUE(skill_id,topic));
CREATE TABLE patches(id TEXT PRIMARY KEY,skill_id TEXT,loop_id TEXT,root TEXT,before_text TEXT,after_text TEXT,status TEXT,created INTEGER,detail TEXT);
CREATE INDEX patch_skill ON patches(skill_id,status);

CREATE INDEX event_ingestion_time ON events(ingested_at);
CREATE INDEX task_log_status ON task_logs(status,finished_at);
CREATE INDEX task_by_loop ON tasks(loop_id);
CREATE INDEX phase_status ON phase_runs(status,started);

-- Collection batches: one receiver pull or one push request. Analysis consumes whole batches.
CREATE TABLE event_batches(
  id TEXT PRIMARY KEY,
  datasource_id TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  added INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX event_batch_open ON event_batches(datasource_id,finished_at);
ALTER TABLE events ADD COLUMN batch_id TEXT;
-- Older events have no batch. Group them by source and ingestion minute, the pull cadence.
UPDATE events SET batch_id='legacy-'||datasource_id||'-'||(ingested_at/60000) WHERE batch_id IS NULL;
INSERT INTO event_batches(id,datasource_id,started_at,finished_at,added)
  SELECT batch_id,datasource_id,min(ingested_at),max(ingested_at),count(*) FROM events GROUP BY batch_id;
CREATE INDEX event_by_batch ON events(batch_id);

-- Task routing and automatic retry.
ALTER TABLE tasks ADD COLUMN task_type TEXT;
ALTER TABLE tasks ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN retry_at INTEGER;
CREATE INDEX task_runnable ON tasks(loop_id,status,retry_at);

-- Trigram tokens match Chinese substrings, unicode61 treats a whole CJK run as one token.
DROP TRIGGER event_insert;
DROP TRIGGER event_delete;
DROP TABLE event_search;
CREATE VIRTUAL TABLE event_search USING fts5(title,content,content='events',tokenize='trigram');
INSERT INTO event_search(event_search) VALUES('rebuild');
CREATE TRIGGER event_insert AFTER INSERT ON events BEGIN
 INSERT INTO event_search(rowid,title,content) VALUES(new.rowid,new.title,new.content);
END;
CREATE TRIGGER event_delete AFTER DELETE ON events BEGIN
 INSERT INTO event_search(event_search,rowid,title,content) VALUES('delete',old.rowid,old.title,old.content);
END;
CREATE TRIGGER event_update AFTER UPDATE OF title,content ON events BEGIN
 INSERT INTO event_search(event_search,rowid,title,content) VALUES('delete',old.rowid,old.title,old.content);
 INSERT INTO event_search(rowid,title,content) VALUES(new.rowid,new.title,new.content);
END;
