-- Retain high water even after deletion, including cursors ahead of surviving events.
CREATE TABLE event_watermark(n INTEGER NOT NULL);
INSERT INTO event_watermark SELECT max(coalesce((SELECT max(rowid) FROM events),0),
 coalesce((SELECT max(seq) FROM loop_event_cursors),0),coalesce((SELECT max(seq) FROM evolution_offsets),0));
CREATE TRIGGER keep_watermark AFTER INSERT ON events BEGIN
 UPDATE event_watermark SET n=max(n,new.rowid);
END;
CREATE TABLE flow_versions(id TEXT PRIMARY KEY,loop_id TEXT REFERENCES loops(id) ON DELETE CASCADE,config TEXT,created INTEGER);
INSERT INTO flow_versions SELECT id,id,config,0 FROM flow_config;
CREATE TABLE flow_pending(loop_id TEXT PRIMARY KEY REFERENCES loops(id) ON DELETE CASCADE,data TEXT);
ALTER TABLE loop_sessions ADD COLUMN memory TEXT DEFAULT '[]';
CREATE TABLE work_items(id TEXT PRIMARY KEY,loop_id TEXT REFERENCES loops(id) ON DELETE CASCADE,
 topic TEXT NOT NULL,title TEXT,progress TEXT,state TEXT,commitment TEXT,waiting_for TEXT,
 follow_at INTEGER,deadline INTEGER,updated INTEGER,UNIQUE(loop_id,topic));
CREATE INDEX item_due ON work_items(loop_id,state,follow_at);
CREATE TABLE item_events(item_id TEXT REFERENCES work_items(id) ON DELETE CASCADE,event_id TEXT REFERENCES events(id) ON DELETE CASCADE,PRIMARY KEY(item_id,event_id));
CREATE TABLE item_tasks(item_id TEXT REFERENCES work_items(id) ON DELETE CASCADE,task_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,PRIMARY KEY(item_id,task_id));
CREATE TABLE item_history(id TEXT PRIMARY KEY,item_id TEXT REFERENCES work_items(id) ON DELETE CASCADE,at INTEGER,detail TEXT);
CREATE TABLE task_checks(task_id TEXT PRIMARY KEY REFERENCES tasks(id) ON DELETE CASCADE,request TEXT,grant_until INTEGER,evidence TEXT);
CREATE TABLE collection_rounds(id TEXT PRIMARY KEY,started INTEGER,deadline INTEGER,ended INTEGER,members TEXT,results TEXT);
CREATE TABLE effect_reviews(id TEXT PRIMARY KEY,loop_id TEXT REFERENCES loops(id) ON DELETE CASCADE,metric TEXT,sample TEXT,value REAL,at INTEGER,UNIQUE(loop_id,metric,sample));
CREATE TABLE lesson_usage(lesson_id TEXT REFERENCES lessons(id) ON DELETE CASCADE,phase_id TEXT,loop_id TEXT,at INTEGER,PRIMARY KEY(lesson_id,phase_id));
