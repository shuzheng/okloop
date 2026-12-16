
CREATE INDEX event_ingestion_time ON events(ingested_at);
CREATE INDEX task_log_status ON task_logs(status,finished_at);
CREATE INDEX task_by_loop ON tasks(loop_id);
CREATE INDEX phase_status ON phase_runs(status,started);
