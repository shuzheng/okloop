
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
