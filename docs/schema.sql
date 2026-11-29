-- OkLoop v1 schema
-- 主库：SQLite（WAL + FTS5）。时间一律存 UTC 毫秒。
-- ingest(event) 只写 events；tasks / cursors 由 Loop 内部维护。

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at INTEGER NOT NULL
);

-- 事件：采集器经 ingest() 入库的唯一位置
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  source TEXT NOT NULL,              -- 采集器标识，如 qixin / gitlab / browser
  event_type TEXT NOT NULL,          -- Loop 按类型派发分析/执行 Skill；缺省等于 source
  source_event_id TEXT NOT NULL,     -- 采集器侧稳定 ID，(source, source_event_id) 幂等去重
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  url TEXT,
  occurred_at INTEGER NOT NULL,      -- 事件发生时间，UTC 毫秒
  ingested_at INTEGER NOT NULL,      -- 入库时间，UTC 毫秒
  priority INTEGER NOT NULL DEFAULT 0,
  raw_json TEXT NOT NULL             -- 原始数据 JSON
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_events_source_event
  ON events(source, source_event_id);
CREATE INDEX IF NOT EXISTS idx_events_type_time
  ON events(event_type, occurred_at);
CREATE INDEX IF NOT EXISTS idx_events_source_time
  ON events(source, occurred_at);
CREATE INDEX IF NOT EXISTS idx_events_occurred_at
  ON events(occurred_at);

CREATE VIRTUAL TABLE IF NOT EXISTS events_fts USING fts5(
  title,
  content,
  content = 'events',
  content_rowid = 'id',
  tokenize = 'unicode61'
);

CREATE TRIGGER IF NOT EXISTS events_ai AFTER INSERT ON events BEGIN
  INSERT INTO events_fts(rowid, title, content)
  VALUES (new.id, new.title, new.content);
END;

CREATE TRIGGER IF NOT EXISTS events_ad AFTER DELETE ON events BEGIN
  INSERT INTO events_fts(events_fts, rowid, title, content)
  VALUES ('delete', old.id, old.title, old.content);
END;

CREATE TRIGGER IF NOT EXISTS events_au AFTER UPDATE OF title, content ON events BEGIN
  INSERT INTO events_fts(events_fts, rowid, title, content)
  VALUES ('delete', old.id, old.title, old.content);
  INSERT INTO events_fts(rowid, title, content)
  VALUES (new.id, new.title, new.content);
END;

-- 任务：Loop 从增量事件生成，按 Skill 派发并回写
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY,
  event_id INTEGER REFERENCES events(id) ON DELETE SET NULL,
  skill TEXT NOT NULL,               -- 分析/执行 Skill 标识
  content TEXT NOT NULL,             -- 待办内容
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

CREATE INDEX IF NOT EXISTS idx_tasks_status_updated ON tasks(status, updated_at);
CREATE INDEX IF NOT EXISTS idx_tasks_event_id ON tasks(event_id);
CREATE INDEX IF NOT EXISTS idx_tasks_trace_id ON tasks(trace_id);
CREATE INDEX IF NOT EXISTS idx_tasks_skill_status ON tasks(skill, status);

-- 游标：记录采集或 Loop 消化进度
CREATE TABLE IF NOT EXISTS cursors (
  id TEXT PRIMARY KEY,               -- 如 loop:gitlab.merge_request
  kind TEXT NOT NULL CHECK (kind IN ('ingest', 'loop')),
  source TEXT,
  event_type TEXT,
  last_event_id INTEGER,
  last_occurred_at INTEGER,
  last_run_at INTEGER,
  extra_json TEXT
);
