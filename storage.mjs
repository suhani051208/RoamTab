import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';

export function conflict() {
  return Object.assign(Error('Another person updated this trip. Refresh and try again; your change was not saved.'), { status: 409 });
}

// All values are parameters. No user-supplied strings become SQL syntax.
// Each write that also creates a session is one atomic SQL statement.
export function postgresStore(run) {
  async function query(sql,values) {
    try { return await run(sql,values); }
    catch { throw Object.assign(Error('Database unavailable.'),{ databaseFailure:true }); }
  }
  async function checked(sql, values) {
    const rows = await query(sql, values);
    if (!rows.length) throw conflict();
  }
  return {
    kind: 'postgres',
    async findTrip(code) {
      const rows = await query('SELECT body FROM trips WHERE code=$1', [code]);
      return rows.length ? JSON.parse(rows[0].body) : null;
    },
    async findSession(token) {
      const rows = await query('SELECT code, member FROM sessions WHERE token=$1', [token]);
      return rows[0] || null;
    },
    async create(trip, token, member) {
      await query(`WITH created AS (
        INSERT INTO trips (code, revision, body) VALUES ($1,$2,$3) RETURNING code
      ) INSERT INTO sessions (token,code,member) SELECT $4,code,$5 FROM created RETURNING token`,
      [trip.code,trip.revision,JSON.stringify(trip),token,member]);
    },
    async save(trip, previous) {
      await checked('UPDATE trips SET revision=$1,body=$2 WHERE code=$3 AND revision=$4 RETURNING code',
        [trip.revision,JSON.stringify(trip),trip.code,previous]);
    },
    async join(trip, previous, token, member) {
      await checked(`WITH changed AS (
        UPDATE trips SET revision=$1,body=$2 WHERE code=$3 AND revision=$4 RETURNING code
      ) INSERT INTO sessions (token,code,member) SELECT $5,code,$6 FROM changed RETURNING token`,
      [trip.revision,JSON.stringify(trip),trip.code,previous,token,member]);
    }
  };
}

export async function connectPostgres(url) {
  const { neon } = await import('@neondatabase/serverless');
  const sql = neon(url);
  return postgresStore((query, values) => sql.query(query, values, {
    fetchOptions: { signal: AbortSignal.timeout(8000) }
  }));
}

export async function sqliteStore(directory) {
  const { mkdirSync } = await import('node:fs');
  const { DatabaseSync } = await import('node:sqlite');
  mkdirSync(directory, { recursive:true });
  const db = new DatabaseSync(join(directory,'trips.sqlite'));
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS trips(code TEXT PRIMARY KEY, revision INTEGER NOT NULL, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, code TEXT NOT NULL, member TEXT NOT NULL)');
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { fn(); db.exec('COMMIT'); } catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  function update(trip,previous) {
    const result = db.prepare('UPDATE trips SET revision=?,body=? WHERE code=? AND revision=?').run(trip.revision,JSON.stringify(trip),trip.code,previous);
    if (!result.changes) throw conflict();
  }
  const addSession = (token,code,member) => db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(token,code,member);
  return {
    kind:'sqlite',
    async findTrip(code) { const row = db.prepare('SELECT body FROM trips WHERE code=?').get(code); return row ? JSON.parse(row.body) : null; },
    async findSession(token) { return db.prepare('SELECT code,member FROM sessions WHERE token=?').get(token) || null; },
    async create(trip,token,member) {
      transaction(() => { db.prepare('INSERT INTO trips VALUES(?,?,?)').run(trip.code,trip.revision,JSON.stringify(trip)); addSession(token,trip.code,member); });
    },
    async save(trip,previous) { update(trip,previous); },
    async join(trip,previous,token,member) { transaction(() => { update(trip,previous); addSession(token,trip.code,member); }); },
    close() { db.close(); }
  };
}

let storePromise;
export function getStore() {
  if (!storePromise) {
    storePromise = (async () => {
      if (process.env.DATABASE_URL) return connectPostgres(process.env.DATABASE_URL);
      // Never silently fall back to a temporary/local database on Vercel.
      if (process.env.VERCEL) throw Error('DATABASE_URL is required on Vercel.');
      const root = fileURLToPath(new URL('.',import.meta.url));
      return sqliteStore(resolve(process.env.DATA_DIR || join(root,'data')));
    })().catch(error => { storePromise = undefined; throw error; });
  }
  return storePromise;
}
