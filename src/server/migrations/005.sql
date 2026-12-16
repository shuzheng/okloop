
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
