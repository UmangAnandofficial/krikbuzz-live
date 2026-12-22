PRAGMA busy_timeout=3000;
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  hash TEXT NOT NULL, role TEXT CHECK(role IN ('fan','admin')) DEFAULT 'fan');
CREATE TABLE IF NOT EXISTS sessions (
  digest TEXT PRIMARY KEY, userId INTEGER REFERENCES users, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY, seq INTEGER NOT NULL, state TEXT NOT NULL, lastTick INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS balls (
  matchId TEXT REFERENCES matches, seq INTEGER, innings INTEGER, overNum INTEGER,
  event TEXT NOT NULL, PRIMARY KEY(matchId,seq));
CREATE INDEX IF NOT EXISTS outstanding ON balls(matchId,seq) WHERE json_extract(event,'$.source')='facts';
CREATE TABLE IF NOT EXISTS innings (
  matchId TEXT REFERENCES matches, num INTEGER, state TEXT, summary TEXT,
  PRIMARY KEY(matchId,num));
CREATE TABLE IF NOT EXISTS predictions (
  matchId TEXT REFERENCES matches, innings INTEGER, overNum INTEGER, userId INTEGER REFERENCES users,
  bucket TEXT CHECK(bucket IN ('0-5','6-10','11+')), points INTEGER, actual INTEGER, void INTEGER DEFAULT 0,
  PRIMARY KEY(matchId,innings,overNum,userId));
CREATE INDEX IF NOT EXISTS my_picks ON predictions(userId,matchId,innings DESC,overNum DESC);
CREATE TABLE IF NOT EXISTS chat (
  id INTEGER PRIMARY KEY, matchId TEXT REFERENCES matches, userId INTEGER REFERENCES users,
  name TEXT, text TEXT, timestamp INTEGER);
CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, times TEXT);

-- Both API instances serve the same browser-facing application key.
CREATE TABLE IF NOT EXISTS push_identity (
  id INTEGER PRIMARY KEY CHECK(id=1), privateKey BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS wicket_alerts (
  matchId TEXT REFERENCES matches, endpoint TEXT NOT NULL, userId INTEGER REFERENCES users,
  p256dh TEXT NOT NULL, auth TEXT NOT NULL, afterSeq INTEGER NOT NULL, expires INTEGER NOT NULL,
  PRIMARY KEY(matchId,endpoint));
CREATE INDEX IF NOT EXISTS alerts_by_fan ON wicket_alerts(matchId,userId);
CREATE INDEX IF NOT EXISTS alert_expiry ON wicket_alerts(expires);
