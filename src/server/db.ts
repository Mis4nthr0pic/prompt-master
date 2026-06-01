import fs from 'fs';
import Database from 'better-sqlite3';
import { DB_PATH, ensureDir } from './utils.js';
import type { AppSettings, GitStatus, Prompt } from '../shared/types.js';

interface PromptRow {
  id: number;
  title: string;
  description: string;
  content: string;
  tags: string;
  project_name: string;
  file_path: string;
  git_status: GitStatus;
  remote_url: string | null;
  archived: number;
  created_at: string;
  updated_at: string;
}

function rowToPrompt(row: PromptRow): Prompt {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    content: row.content,
    tags: JSON.parse(row.tags || '[]') as string[],
    projectName: row.project_name,
    filePath: row.file_path,
    gitStatus: row.git_status,
    remoteUrl: row.remote_url,
    archived: row.archived === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

let db: Database.Database;

export function getDb(): Database.Database {
  if (!db) {
    ensureDir(process.cwd());
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    initSchema(db);
  }
  return db;
}

function initSchema(database: Database.Database): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS prompts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]',
      project_name TEXT NOT NULL,
      file_path TEXT NOT NULL UNIQUE,
      git_status TEXT NOT NULL DEFAULT 'not_initialized',
      remote_url TEXT,
      archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_prompts_project ON prompts(project_name);
    CREATE INDEX IF NOT EXISTS idx_prompts_title ON prompts(title);
    CREATE INDEX IF NOT EXISTS idx_prompts_archived ON prompts(archived);
  `);
}

export function insertPrompt(
  prompt: Omit<Prompt, 'id'>
): Prompt {
  const database = getDb();
  const stmt = database.prepare(`
    INSERT INTO prompts (
      title, description, content, tags, project_name, file_path,
      git_status, remote_url, archived, created_at, updated_at
    ) VALUES (
      @title, @description, @content, @tags, @projectName, @filePath,
      @gitStatus, @remoteUrl, @archived, @createdAt, @updatedAt
    )
  `);

  const result = stmt.run({
    title: prompt.title,
    description: prompt.description,
    content: prompt.content,
    tags: JSON.stringify(prompt.tags),
    projectName: prompt.projectName,
    filePath: prompt.filePath,
    gitStatus: prompt.gitStatus,
    remoteUrl: prompt.remoteUrl,
    archived: prompt.archived ? 1 : 0,
    createdAt: prompt.createdAt,
    updatedAt: prompt.updatedAt,
  });

  return { ...prompt, id: Number(result.lastInsertRowid) };
}

export function updatePromptRecord(
  id: number,
  updates: Partial<Omit<Prompt, 'id'>>
): Prompt | null {
  const existing = getPromptById(id);
  if (!existing) return null;

  const merged = { ...existing, ...updates, id };
  const database = getDb();

  database.prepare(`
    UPDATE prompts SET
      title = @title,
      description = @description,
      content = @content,
      tags = @tags,
      project_name = @projectName,
      file_path = @filePath,
      git_status = @gitStatus,
      remote_url = @remoteUrl,
      archived = @archived,
      updated_at = @updatedAt
    WHERE id = @id
  `).run({
    id,
    title: merged.title,
    description: merged.description,
    content: merged.content,
    tags: JSON.stringify(merged.tags),
    projectName: merged.projectName,
    filePath: merged.filePath,
    gitStatus: merged.gitStatus,
    remoteUrl: merged.remoteUrl,
    archived: merged.archived ? 1 : 0,
    updatedAt: merged.updatedAt,
  });

  return merged;
}

export function getPromptById(id: number): Prompt | null {
  const row = getDb()
    .prepare('SELECT * FROM prompts WHERE id = ?')
    .get(id) as PromptRow | undefined;
  return row ? rowToPrompt(row) : null;
}

export function getPromptByFilePath(filePath: string): Prompt | null {
  const row = getDb()
    .prepare('SELECT * FROM prompts WHERE file_path = ?')
    .get(filePath) as PromptRow | undefined;
  return row ? rowToPrompt(row) : null;
}

export function deletePromptRecord(id: number): boolean {
  const result = getDb().prepare('DELETE FROM prompts WHERE id = ?').run(id);
  return result.changes > 0;
}

export function searchPrompts(filters: {
  query?: string;
  project?: string;
  tags?: string[];
  fromDate?: string;
  toDate?: string;
  includeArchived?: boolean;
}): Prompt[] {
  const conditions: string[] = [];
  const params: Record<string, string | number> = {};

  if (!filters.includeArchived) {
    conditions.push('archived = 0');
  }

  if (filters.project) {
    conditions.push('project_name = @project');
    params.project = filters.project;
  }

  if (filters.fromDate) {
    conditions.push('created_at >= @fromDate');
    params.fromDate = filters.fromDate;
  }

  if (filters.toDate) {
    conditions.push('created_at <= @toDate');
    params.toDate = filters.toDate;
  }

  if (filters.query) {
    conditions.push(
      '(title LIKE @query OR description LIKE @query OR content LIKE @query OR tags LIKE @query OR project_name LIKE @query)'
    );
    params.query = `%${filters.query}%`;
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = getDb()
    .prepare(`SELECT * FROM prompts ${where} ORDER BY updated_at DESC`)
    .all(params) as PromptRow[];

  let prompts = rows.map(rowToPrompt);

  if (filters.tags?.length) {
    prompts = prompts.filter((p) =>
      filters.tags!.some((tag) =>
        p.tags.some((t) => t.toLowerCase() === tag.toLowerCase())
      )
    );
  }

  return prompts;
}

export function listProjects(): {
  name: string;
  promptCount: number;
  remoteUrl: string | null;
}[] {
  const rows = getDb()
    .prepare(`
      SELECT project_name as name, COUNT(*) as promptCount,
             MAX(remote_url) as remoteUrl
      FROM prompts
      WHERE archived = 0
      GROUP BY project_name
      ORDER BY name ASC
    `)
    .all() as { name: string; promptCount: number; remoteUrl: string | null }[];

  return rows;
}

export function getSetting(key: string): string | null {
  const row = getDb()
    .prepare('SELECT value FROM settings WHERE key = ?')
    .get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

export function setSetting(key: string, value: string): void {
  getDb()
    .prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    )
    .run(key, value);
}

export function getAppSettings(): AppSettings {
  return {
    defaultGitRemote: getSetting('defaultGitRemote'),
    autoCommitOnSave: getSetting('autoCommitOnSave') !== 'false',
    autoPushOnSave: getSetting('autoPushOnSave') === 'true',
  };
}

export function saveAppSettings(settings: Partial<AppSettings>): AppSettings {
  if (settings.defaultGitRemote !== undefined) {
    setSetting('defaultGitRemote', settings.defaultGitRemote ?? '');
  }
  if (settings.autoCommitOnSave !== undefined) {
    setSetting('autoCommitOnSave', String(settings.autoCommitOnSave));
  }
  if (settings.autoPushOnSave !== undefined) {
    setSetting('autoPushOnSave', String(settings.autoPushOnSave));
  }
  return getAppSettings();
}

export function closeDb(): void {
  if (db) {
    db.close();
  }
}

/** Test helper: reset database */
export function resetDbForTests(testDbPath: string): Database.Database {
  if (db) db.close();
  if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
  db = new Database(testDbPath);
  initSchema(db);
  return db;
}
