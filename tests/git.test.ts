import fs from 'fs';
import path from 'path';
import os from 'os';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  initGitIfNeeded,
  isGitInitialized,
  commitChanges,
  getGitStatus,
} from '../src/server/services/git.js';
import { ensureDir, serializePromptFile } from '../src/server/utils.js';

describe('Git integration', () => {
  let projectDir: string;

  beforeEach(() => {
    projectDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-git-'));
  });

  afterEach(() => {
    fs.rmSync(projectDir, { recursive: true, force: true });
  });

  it('initializes Git in project folder', async () => {
    expect(await isGitInitialized(projectDir)).toBe(false);
    await initGitIfNeeded(projectDir);
    expect(await isGitInitialized(projectDir)).toBe(true);
    expect(fs.existsSync(path.join(projectDir, '.git'))).toBe(true);
  });

  it('commits prompt files', async () => {
    const promptsDir = path.join(projectDir, 'prompts');
    ensureDir(promptsDir);

    const filePath = path.join(promptsDir, '2026-06-01-test.md');
    fs.writeFileSync(
      filePath,
      serializePromptFile(
        { title: 'Test', tags: [], created: '2026-06-01', updated: '2026-06-01' },
        'Hello world'
      )
    );

    await initGitIfNeeded(projectDir);
    await commitChanges(projectDir, 'Add prompt: Test');

    const status = await getGitStatus(projectDir, null, null);
    expect(status.status).toBe('clean');
  });

  it('reports uncommitted changes', async () => {
    const promptsDir = path.join(projectDir, 'prompts');
    ensureDir(promptsDir);

    await initGitIfNeeded(projectDir);
    await commitChanges(projectDir, 'Initial commit');

    fs.writeFileSync(path.join(promptsDir, 'new.md'), 'uncommitted content');

    const status = await getGitStatus(projectDir, null, null);
    expect(status.status).toBe('uncommitted');
  });
});
