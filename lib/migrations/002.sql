CREATE TABLE IF NOT EXISTS system_settings (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  port INTEGER NOT NULL CHECK(port BETWEEN 0 AND 65535),
  theme TEXT NOT NULL CHECK(theme IN ('dark', 'light')),
  rotation INTEGER NOT NULL CHECK(rotation IN (0,1))
);
INSERT OR IGNORE INTO system_settings VALUES(1,3210,'dark',1);
