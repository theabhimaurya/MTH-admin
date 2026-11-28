import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');
const SCHEMA_PATH = path.join(ROOT_DIR, 'db', 'schema.sql');

let dbInstance = null;

/**
 * Initialize SQLite database, create parent directory if needed, and execute schema.sql.
 * @param {string} [customDbPath]
 * @returns {DatabaseSync}
 */
export function initDatabase(customDbPath) {
  const dbPath = customDbPath || process.env.DB_PATH || path.join(ROOT_DIR, 'data', 'maurya_tent_house.db');
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
  db.exec(schemaSql);
  dbInstance = db;
  return db;
}

/**
 * Return the active database instance, initializing it if needed.
 * @returns {DatabaseSync}
 */
export function getDb() {
  if (!dbInstance) {
    return initDatabase();
  }
  return dbInstance;
}

/**
 * Execute a callback inside an IMMEDIATE SQLite transaction.
 * Rolls back automatically if an error is thrown.
 * @template T
 * @param {DatabaseSync} db
 * @param {() => T} fn
 * @returns {T}
 */
export function withTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback failure if transaction already aborted
    }
    throw err;
  }
}
