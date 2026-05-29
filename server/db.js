import fs from 'node:fs';
import path from 'node:path';
import initSqlJs from 'sql.js';

const dataDir = path.resolve('server/data');
const dbPath = path.join(dataDir, 'resume-agent.sqlite');
let SQL;
let db;

export async function initDb() {
  fs.mkdirSync(dataDir, { recursive: true });
  SQL = await initSqlJs();
  if (fs.existsSync(dbPath)) {
    db = new SQL.Database(fs.readFileSync(dbPath));
  } else {
    db = new SQL.Database();
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS master_resume (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      file_name TEXT NOT NULL,
      file_type TEXT NOT NULL,
      text TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      job_title TEXT NOT NULL,
      company_name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      match_score INTEGER NOT NULL,
      notes TEXT DEFAULT '',
      job_description TEXT NOT NULL,
      analysis_json TEXT NOT NULL,
      customized_resume TEXT NOT NULL,
      cover_letter TEXT NOT NULL
    );
  `);
  persistDb();
}

export function persistDb() {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(dbPath, Buffer.from(db.export()));
}

export function saveMasterResume({ fileName, fileType, text }) {
  db.run(
    `INSERT INTO master_resume (id, file_name, file_type, text, updated_at)
     VALUES (1, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       file_name = excluded.file_name,
       file_type = excluded.file_type,
       text = excluded.text,
       updated_at = excluded.updated_at`,
    [fileName, fileType, text, new Date().toISOString()]
  );
  persistDb();
}

export function getMasterResume() {
  const row = db.exec('SELECT * FROM master_resume WHERE id = 1');
  return toObjects(row)[0] || null;
}

export function createVersion(version) {
  db.run(
    `INSERT INTO versions (
      job_title, company_name, created_at, match_score, notes, job_description,
      analysis_json, customized_resume, cover_letter
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      version.jobTitle,
      version.companyName,
      new Date().toISOString(),
      version.matchScore,
      version.notes || '',
      version.jobDescription,
      JSON.stringify(version.analysis),
      version.customizedResume,
      version.coverLetter
    ]
  );
  persistDb();
  return db.exec('SELECT id FROM versions ORDER BY id DESC LIMIT 1')[0].values[0][0];
}

export function listVersions() {
  return toObjects(
    db.exec(`SELECT id, job_title, company_name, created_at, match_score, notes
             FROM versions ORDER BY datetime(created_at) DESC`)
  );
}

export function getVersion(id) {
  const version = toObjects(db.exec('SELECT * FROM versions WHERE id = ?', [id]))[0];
  if (!version) return null;
  return {
    ...version,
    analysis: JSON.parse(version.analysis_json)
  };
}

export function updateVersion(id, patch) {
  const existing = getVersion(id);
  if (!existing) return null;
  db.run(
    `UPDATE versions SET customized_resume = ?, cover_letter = ?, notes = ? WHERE id = ?`,
    [
      patch.customizedResume ?? existing.customized_resume,
      patch.coverLetter ?? existing.cover_letter,
      patch.notes ?? existing.notes,
      id
    ]
  );
  persistDb();
  return getVersion(id);
}

function toObjects(result) {
  if (!result || !result.length) return [];
  const [{ columns, values }] = result;
  return values.map((row) =>
    Object.fromEntries(row.map((value, index) => [columns[index], value]))
  );
}
