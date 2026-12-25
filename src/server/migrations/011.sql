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
