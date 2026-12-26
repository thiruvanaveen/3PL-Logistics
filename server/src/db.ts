import Database from 'better-sqlite3';
import path from 'path';

// DB_PATH lets hosting point the database at a persistent disk (see render.yaml).
export const db = new Database(process.env.DB_PATH || path.join(__dirname, '..', 'yardflow.db'));
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS shipments (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    ref       TEXT NOT NULL UNIQUE,
    kind      TEXT NOT NULL CHECK (kind IN ('load','unload')),
    party     TEXT NOT NULL,
    site      TEXT NOT NULL,
    pallets   INTEGER NOT NULL,
    done      INTEGER NOT NULL DEFAULT 0,
    status    TEXT NOT NULL DEFAULT 'scheduled',
    createdAt TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

const { n } = db.prepare('SELECT COUNT(*) AS n FROM shipments').get() as { n: number };
if (n === 0) {
  const ins = db.prepare('INSERT INTO shipments (ref, kind, party, site, pallets, done, status) VALUES (?,?,?,?,?,?,?)');
  ins.run('SHP-78431', 'unload', 'Voltary', 'WH-01', 6, 6, 'completed');
  ins.run('SHP-78432', 'load', 'Plainware', 'WH-01', 5, 2, 'in progress');
  ins.run('SHP-78433', 'unload', 'Loom Street', 'WH-02', 4, 0, 'scheduled');
  ins.run('SHP-78434', 'load', 'Pittsburgh Co', 'WH-03', 8, 0, 'scheduled');
}