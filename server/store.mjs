// Account and cloud-save storage on Node's built-in SQLite (no packages).
// The database file lives in DATA_DIR, which on Railway should be a mounted Volume.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

export function openStore(dataDir) {
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(join(dataDir, 'bannerfall.db'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      pass_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
    CREATE TABLE IF NOT EXISTS saves (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      meta TEXT NOT NULL,
      data TEXT NOT NULL,
      version INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS saves_user ON saves(user_id);
  `);
  const q = {
    userByName: db.prepare('SELECT id, username, pass_hash FROM users WHERE username = ?'),
    userById: db.prepare('SELECT id, username, pass_hash FROM users WHERE id = ?'),
    addUser: db.prepare('INSERT INTO users (username, pass_hash, created_at) VALUES (?, ?, ?)'),
    setPass: db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?'),
    delUser: db.prepare('DELETE FROM users WHERE id = ?'),
    addSession: db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'),
    session: db.prepare('SELECT s.user_id, s.expires_at, u.username FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?'),
    touchSession: db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?'),
    delSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    delUserSessions: db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?'),
    purgeSessions: db.prepare('DELETE FROM sessions WHERE expires_at < ?'),
    listSaves: db.prepare('SELECT id, name, meta, version, updated_at, length(data) AS size FROM saves WHERE user_id = ? ORDER BY updated_at DESC'),
    countSaves: db.prepare('SELECT COUNT(*) AS n FROM saves WHERE user_id = ?'),
    getSave: db.prepare('SELECT id, name, meta, data, version, updated_at FROM saves WHERE id = ? AND user_id = ?'),
    addSave: db.prepare('INSERT INTO saves (id, user_id, name, meta, data, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)'),
    putSave: db.prepare('UPDATE saves SET name = ?, meta = ?, data = ?, version = version + 1, updated_at = ? WHERE id = ? AND user_id = ?'),
    delSave: db.prepare('DELETE FROM saves WHERE id = ? AND user_id = ?'),
  };
  return { db, q, close: () => db.close() };
}
