import fs from 'fs';
import path from 'path';
import os from 'os';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';

describe('SQLite persistence', () => {
  let dbPath: string;
  let db: Database.Database;

  beforeEach(() => {
    dbPath = path.join(os.tmpdir(), `pm-db-${Date.now()}.db`);
    db = new Database(dbPath);
    db.exec(`
      CREATE TABLE prompts (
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
    `);
  });

  afterEach(() => {
    db.close();
    if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
  });

  it('inserts and retrieves prompt metadata', () => {
    const stmt = db.prepare(`
      INSERT INTO prompts (title, description, content, tags, project_name, file_path, git_status, created_at, updated_at)
      VALUES (@title, @description, @content, @tags, @projectName, @filePath, @gitStatus, @createdAt, @updatedAt)
    `);

    stmt.run({
      title: 'Fix Backend API',
      description: 'API cleanup',
      content: 'Refactor endpoints',
      tags: JSON.stringify(['backend', 'api']),
      projectName: 'sample-project',
      filePath: '/tmp/sample/2026-06-01-fix-backend-api.md',
      gitStatus: 'clean',
      createdAt: '2026-06-01',
      updatedAt: '2026-06-01',
    });

    const row = db.prepare('SELECT * FROM prompts WHERE title = ?').get('Fix Backend API') as {
      title: string;
      tags: string;
      project_name: string;
      git_status: string;
    };

    expect(row.title).toBe('Fix Backend API');
    expect(JSON.parse(row.tags)).toEqual(['backend', 'api']);
    expect(row.project_name).toBe('sample-project');
    expect(row.git_status).toBe('clean');
  });

  it('searches prompts by title and content', () => {
    const insert = db.prepare(`
      INSERT INTO prompts (title, content, description, tags, project_name, file_path, git_status, created_at, updated_at)
      VALUES (?, ?, '', '[]', ?, ?, 'clean', '2026-06-01', '2026-06-01')
    `);

    insert.run('Auth Refactor', 'Implement JWT tokens', 'auth-project', '/tmp/auth.md');
    insert.run('Database Migration', 'Add users table', 'db-project', '/tmp/db.md');

    const results = db
      .prepare(`SELECT title FROM prompts WHERE title LIKE ? OR content LIKE ?`)
      .all('%JWT%', '%JWT%') as { title: string }[];

    expect(results).toHaveLength(1);
    expect(results[0].title).toBe('Auth Refactor');
  });
});
