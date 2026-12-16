
CREATE TABLE evolution_offsets(loop_id TEXT REFERENCES loops(id) ON DELETE CASCADE,stream TEXT,seq INTEGER NOT NULL,PRIMARY KEY(loop_id,stream));
CREATE TABLE lessons(id TEXT PRIMARY KEY,skill_id TEXT NOT NULL,topic TEXT NOT NULL,body TEXT NOT NULL,evidence TEXT NOT NULL,state TEXT,UNIQUE(skill_id,topic));
CREATE TABLE patches(id TEXT PRIMARY KEY,skill_id TEXT,loop_id TEXT,root TEXT,before_text TEXT,after_text TEXT,status TEXT,created INTEGER,detail TEXT);
CREATE INDEX patch_skill ON patches(skill_id,status);
