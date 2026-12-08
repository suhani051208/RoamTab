-- Run once in the Neon SQL Editor before deploying the app.
-- Safe to run again. This does not migrate local SQLite trips.
CREATE TABLE IF NOT EXISTS trips (
  code TEXT PRIMARY KEY,
  revision INTEGER NOT NULL CHECK (revision >= 0),
  body TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  code TEXT NOT NULL REFERENCES trips(code) ON DELETE CASCADE,
  member TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_trip_code ON sessions(code);
