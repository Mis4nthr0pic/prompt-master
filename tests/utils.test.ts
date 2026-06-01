import fs from 'fs';
import path from 'path';
import os from 'os';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  slugifyName,
  buildPromptFilename,
  uniqueFilePath,
  serializePromptFile,
  parsePromptFile,
  ensureDir,
} from '../src/server/utils.js';

describe('utils', () => {
  it('slugifies names safely', () => {
    expect(slugifyName('Fix Backend API')).toBe('fix-backend-api');
    expect(slugifyName('Hello World!')).toBe('hello-world');
  });

  it('builds prompt filenames with date prefix', () => {
    const filename = buildPromptFilename('Fix Backend API', '2026-06-01');
    expect(filename).toBe('2026-06-01-fix-backend-api.md');
  });

  it('serializes and parses prompt files with frontmatter', () => {
    const content = serializePromptFile(
      {
        title: 'Fix Backend API',
        tags: ['backend', 'api'],
        created: '2026-06-01',
        updated: '2026-06-01',
      },
      'Refactor the API endpoints.'
    );

    expect(content).toContain('title: Fix Backend API');
    expect(content).toContain('tags: [backend, api]');
    expect(content).toContain('Refactor the API endpoints.');

    const parsed = parsePromptFile(content);
    expect(parsed.frontmatter.title).toBe('Fix Backend API');
    expect(parsed.frontmatter.tags).toEqual(['backend', 'api']);
    expect(parsed.content).toBe('Refactor the API endpoints.');
  });

  it('avoids overwriting existing files', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-test-'));
    const base = '2026-06-01-fix-backend-api.md';
    fs.writeFileSync(path.join(tmpDir, base), 'first');

    const unique = uniqueFilePath(tmpDir, base);
    expect(path.basename(unique)).toBe('2026-06-01-fix-backend-api-1.md');

    fs.rmSync(tmpDir, { recursive: true });
  });
});

describe('folder creation', () => {
  let tmpRoot: string;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-folder-'));
  });

  afterEach(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('creates project folder structure', () => {
    const projectSlug = 'sample-project';
    const projectDir = path.join(tmpRoot, 'projects', projectSlug);
    const promptsDir = path.join(projectDir, 'prompts');

    ensureDir(promptsDir);

    expect(fs.existsSync(promptsDir)).toBe(true);

    const readmePath = path.join(projectDir, 'README.md');
    fs.writeFileSync(readmePath, '# Sample\n');
    expect(fs.existsSync(readmePath)).toBe(true);
  });

  it('writes prompt markdown file to prompts directory', () => {
    const promptsDir = path.join(tmpRoot, 'projects', 'my-project', 'prompts');
    ensureDir(promptsDir);

    const filePath = path.join(promptsDir, '2026-06-01-test-prompt.md');
    const content = serializePromptFile(
      { title: 'Test', tags: [], created: '2026-06-01', updated: '2026-06-01' },
      'Prompt body'
    );
    fs.writeFileSync(filePath, content);

    expect(fs.existsSync(filePath)).toBe(true);
    const parsed = parsePromptFile(fs.readFileSync(filePath, 'utf-8'));
    expect(parsed.content).toBe('Prompt body');
  });
});
