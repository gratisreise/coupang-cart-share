import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { TTL_MS } from '../shared/validation.js';
const hash = (value) => createHash('sha256').update(value).digest('hex');
export function createStore(path, now = Date.now) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA secure_delete=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS shares (id TEXT PRIMARY KEY, payload TEXT NOT NULL, payload_hash TEXT NOT NULL,
    owner_hash TEXT NOT NULL, request_key TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS shares_expiry ON shares(expires_at);`);
  return {
    create(payload, token, key) {
      const json = JSON.stringify(payload),
        owner = hash(token),
        digest = hash(json);
      const old = db.prepare('SELECT * FROM shares WHERE request_key = ?').get(key);
      if (old) {
        if (old.owner_hash !== owner || old.payload_hash !== digest) return { conflict: true };
        if (old.revoked || old.expires_at <= now()) return { gone: true };
        return { id: old.id, createdAt: old.created_at, expiresAt: old.expires_at, reused: true };
      }
      const id = randomBytes(24).toString('base64url'),
        createdAt = now(),
        expiresAt = createdAt + TTL_MS;
      db.prepare(
        'INSERT INTO shares(id,payload,payload_hash,owner_hash,request_key,created_at,expires_at) VALUES(?,?,?,?,?,?,?)',
      ).run(id, json, digest, owner, key, createdAt, expiresAt);
      return { id, createdAt, expiresAt, reused: false };
    },
    get(id) {
      const row = db.prepare('SELECT * FROM shares WHERE id=?').get(id);
      if (!row) return null;
      if (row.revoked || row.expires_at <= now()) return { gone: true };
      return {
        id,
        ...JSON.parse(row.payload),
        createdAt: row.created_at,
        expiresAt: row.expires_at,
      };
    },
    revoke(id, token) {
      return (
        db
          .prepare("UPDATE shares SET revoked=1,payload='{}' WHERE id=? AND owner_hash=?")
          .run(id, hash(token)).changes > 0
      );
    },
    cleanup() {
      db.prepare("UPDATE shares SET payload='{}' WHERE expires_at<=? AND payload!='{}'").run(now());
      db.prepare('DELETE FROM shares WHERE expires_at<?').run(now() - 30 * 24 * 60 * 60 * 1000);
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    },
    close() {
      db.close();
    },
  };
}
