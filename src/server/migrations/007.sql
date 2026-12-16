
CREATE TABLE flow_config(id TEXT PRIMARY KEY REFERENCES loops(id) ON DELETE CASCADE,skill_id TEXT NOT NULL REFERENCES personal_skills(id),config TEXT NOT NULL);
CREATE TABLE flow_agents(loop_id TEXT REFERENCES loops(id) ON DELETE CASCADE,stage TEXT,agent_id TEXT REFERENCES agents(id),PRIMARY KEY(loop_id,stage));
ALTER TABLE loop_event_cursors ADD COLUMN seq INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN task_key TEXT;
CREATE UNIQUE INDEX task_identity ON tasks(loop_id,task_key);
CREATE TABLE task_events(task_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,event_id TEXT REFERENCES events(id),PRIMARY KEY(task_id,event_id));
CREATE TABLE phase_runs(id TEXT PRIMARY KEY,loop_id TEXT,stage TEXT,started INTEGER,ended INTEGER,status TEXT,detail TEXT);
CREATE INDEX phase_history ON phase_runs(loop_id,stage);
