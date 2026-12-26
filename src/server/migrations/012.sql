-- One analysis session per Loop, so the next batch continues the same judgment.
CREATE TABLE loop_sessions(
  loop_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  turns INTEGER NOT NULL,
  PRIMARY KEY(loop_id, stage)
);
