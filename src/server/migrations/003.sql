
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
