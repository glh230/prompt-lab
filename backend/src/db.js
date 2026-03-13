/**
 * Database module — SQLite via better-sqlite3.
 * All schema creation is idempotent (CREATE TABLE IF NOT EXISTS).
 */

const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '../../data/promptlab.db');

// Ensure data directory exists
const fs = require('fs');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);

// Enable WAL mode for better concurrent read performance
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ── Schema ──────────────────────────────────────────────────────────────────

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id          TEXT PRIMARY KEY,
    email       TEXT UNIQUE NOT NULL,
    password    TEXT NOT NULL,
    name        TEXT NOT NULL,
    role        TEXT NOT NULL DEFAULT 'member',
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS prompts (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    description TEXT,
    content     TEXT NOT NULL,
    variables   TEXT NOT NULL DEFAULT '[]',
    tags        TEXT NOT NULL DEFAULT '[]',
    version     INTEGER NOT NULL DEFAULT 1,
    parent_id   TEXT,
    owner_id    TEXT NOT NULL REFERENCES users(id),
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS experiments (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    description   TEXT,
    prompt_a_id   TEXT NOT NULL REFERENCES prompts(id),
    prompt_b_id   TEXT NOT NULL REFERENCES prompts(id),
    model         TEXT NOT NULL DEFAULT 'gpt-4',
    status        TEXT NOT NULL DEFAULT 'draft',
    input_vars    TEXT NOT NULL DEFAULT '{}',
    results       TEXT NOT NULL DEFAULT '{}',
    owner_id      TEXT NOT NULL REFERENCES users(id),
    created_at    TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS runs (
    id              TEXT PRIMARY KEY,
    experiment_id   TEXT NOT NULL REFERENCES experiments(id) ON DELETE CASCADE,
    variant         TEXT NOT NULL,
    input           TEXT NOT NULL,
    output          TEXT NOT NULL,
    latency_ms      INTEGER NOT NULL DEFAULT 0,
    token_count     INTEGER NOT NULL DEFAULT 0,
    score           REAL,
    created_at      TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_prompts_owner   ON prompts(owner_id);
  CREATE INDEX IF NOT EXISTS idx_prompts_parent  ON prompts(parent_id);
  CREATE INDEX IF NOT EXISTS idx_experiments_owner ON experiments(owner_id);
  CREATE INDEX IF NOT EXISTS idx_runs_experiment ON runs(experiment_id);
`);

module.exports = db;
