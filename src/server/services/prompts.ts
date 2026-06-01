import fs from 'fs';
import path from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';
import type {
  GitStatus,
  Prompt,
  SavePromptInput,
  SearchFilters,
  UpdatePromptInput,
} from '../../shared/types.js';
import {
  getAppSettings,
  getPromptById,
  getPromptByFilePath,
  insertPrompt,
  searchPrompts as dbSearch,
  updatePromptRecord,
  deletePromptRecord,
  listProjects as dbListProjects,
} from '../db.js';
import {
  buildPromptFilename,
  ensureDir,
  formatDate,
  parsePromptFile,
  PROJECTS_DIR,
  serializePromptFile,
  slugifyName,
  uniqueFilePath,
} from '../utils.js';
import {
  commitChanges,
  ensureProjectStructure,
  getCommitHistory,
  getGitStatus,
  getProjectDir,
  initGitIfNeeded,
  pushToRemote,
  readProjectMetadata,
  writeProjectMetadata,
} from './git.js';
import { categorizePrompt } from './ai.js';

const execAsync = promisify(exec);

const pushErrors = new Map<number, string>();

function displayProjectName(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

async function resolveMetadata(
  content: string,
  opts?: { keepProject?: string }
): Promise<{ title: string; projectName: string; tags: string[]; description: string }> {
  const existingProjects = dbListProjects().map((p) => p.name);
  const suggestion = await categorizePrompt(content, existingProjects);
  if (!suggestion) {
    throw new Error('AI categorization requires OPENROUTER_API_KEY in .env');
  }
  return {
    title: suggestion.title,
    projectName: opts?.keepProject ?? displayProjectName(suggestion.projectName),
    tags: suggestion.tags,
    description: suggestion.description,
  };
}

export async function createPrompt(input: SavePromptInput): Promise<Prompt> {
  const autoCategorize =
    input.autoCategorize ?? (!input.title?.trim() || !input.projectName?.trim());

  let title = input.title?.trim() || '';
  let projectName = input.projectName?.trim() || '';
  let tags = input.tags || [];
  let description = input.description || '';

  if (autoCategorize) {
    const meta = await resolveMetadata(input.content);
    title = meta.title;
    projectName = meta.projectName;
    tags = meta.tags;
    description = meta.description;
  }

  if (!title || !projectName) {
    throw new Error('Title and project could not be determined');
  }

  const settings = getAppSettings();
  const projectSlug = slugifyName(projectName);
  const remoteUrl = settings.defaultGitRemote || null;

  const projectDir = ensureProjectStructure(
    projectSlug,
    projectName,
    remoteUrl
  );
  const promptsDir = path.join(projectDir, 'prompts');
  ensureDir(promptsDir);

  const now = formatDate();
  const filename = buildPromptFilename(title, now);
  const filePath = uniqueFilePath(promptsDir, filename);

  const fileContent = serializePromptFile(
    {
      title,
      tags,
      created: now,
      updated: now,
    },
    input.content
  );

  fs.writeFileSync(filePath, fileContent, 'utf-8');

  await initGitIfNeeded(projectDir);

  let gitStatus: GitStatus = 'not_initialized';
  const shouldCommit = input.autoCommit ?? settings.autoCommitOnSave;
  const shouldPush = input.autoPush ?? settings.autoPushOnSave;

  if (shouldCommit) {
    await commitChanges(projectDir, `Add prompt: ${title}`);
    gitStatus = 'clean';

    const metadata = readProjectMetadata(projectDir);
    const projectRemote = metadata?.remoteUrl || remoteUrl;

    if (shouldPush && projectRemote) {
      const pushResult = await pushToRemote(projectDir, projectRemote);
      if (pushResult.success) {
        gitStatus = 'pushed';
      } else {
        gitStatus = 'push_failed';
      }
    }
  } else {
    const statusResult = await getGitStatus(projectDir, remoteUrl, null);
    gitStatus = statusResult.status;
  }

  const prompt = insertPrompt({
    title,
    description,
    content: input.content,
    tags,
    projectName,
    filePath,
    gitStatus,
    remoteUrl,
    archived: false,
    createdAt: now,
    updatedAt: now,
  });

  if (gitStatus === 'push_failed') {
    pushErrors.set(prompt.id, 'Push failed on save');
  }

  return prompt;
}

export async function updatePrompt(
  id: number,
  input: UpdatePromptInput
): Promise<Prompt | null> {
  const existing = getPromptById(id);
  if (!existing) return null;

  const settings = getAppSettings();
  const now = formatDate();
  const content = input.content ?? existing.content;
  const autoCategorize = input.autoCategorize ?? true;

  let title = input.title ?? existing.title;
  let tags = input.tags ?? existing.tags;
  let description = input.description ?? existing.description;

  if (autoCategorize && input.content !== undefined) {
    const meta = await resolveMetadata(content, { keepProject: existing.projectName });
    title = meta.title;
    tags = meta.tags;
    description = meta.description;
  }

  const fileContent = serializePromptFile(
    {
      title,
      tags,
      created: existing.createdAt,
      updated: now,
    },
    content
  );

  fs.writeFileSync(existing.filePath, fileContent, 'utf-8');

  const projectDir = getProjectDir(slugifyName(existing.projectName));
  let gitStatus = existing.gitStatus;
  const shouldCommit = input.autoCommit ?? settings.autoCommitOnSave;
  const shouldPush = input.autoPush ?? settings.autoPushOnSave;

  if (shouldCommit) {
    await commitChanges(projectDir, `Update prompt: ${title}`);
    gitStatus = 'clean';
    pushErrors.delete(id);

    const metadata = readProjectMetadata(projectDir);
    const remoteUrl = metadata?.remoteUrl || existing.remoteUrl;

    if (shouldPush && remoteUrl) {
      const pushResult = await pushToRemote(projectDir, remoteUrl);
      gitStatus = pushResult.success ? 'pushed' : 'push_failed';
      if (!pushResult.success && pushResult.error) {
        pushErrors.set(id, pushResult.error);
      }
    }
  } else {
    gitStatus = 'uncommitted';
  }

  return updatePromptRecord(id, {
    title,
    content,
    tags,
    description,
    gitStatus,
    updatedAt: now,
  });
}

export async function savePromptOnly(
  id: number,
  input: UpdatePromptInput
): Promise<Prompt | null> {
  return updatePrompt(id, { ...input, autoCommit: false, autoPush: false });
}

export async function commitPrompt(id: number): Promise<Prompt | null> {
  const existing = getPromptById(id);
  if (!existing) return null;

  const projectDir = getProjectDir(slugifyName(existing.projectName));
  await commitChanges(projectDir, `Commit prompt: ${existing.title}`);
  pushErrors.delete(id);

  return updatePromptRecord(id, { gitStatus: 'clean' });
}

export async function pushPrompt(id: number): Promise<{
  prompt: Prompt | null;
  error?: string;
}> {
  const existing = getPromptById(id);
  if (!existing) return { prompt: null };

  const projectDir = getProjectDir(slugifyName(existing.projectName));
  const metadata = readProjectMetadata(projectDir);
  const remoteUrl =
    metadata?.remoteUrl || existing.remoteUrl || getAppSettings().defaultGitRemote;

  if (!remoteUrl) {
    return { prompt: existing, error: 'No Git remote configured' };
  }

  const result = await pushToRemote(projectDir, remoteUrl);
  if (result.success) {
    pushErrors.delete(id);
    const prompt = updatePromptRecord(id, {
      gitStatus: 'pushed',
      remoteUrl,
    });
    return { prompt };
  }

  pushErrors.set(id, result.error || 'Push failed');
  const prompt = updatePromptRecord(id, { gitStatus: 'push_failed' });
  return { prompt, error: result.error };
}

export function deletePrompt(id: number): boolean {
  const existing = getPromptById(id);
  if (!existing) return false;

  if (fs.existsSync(existing.filePath)) {
    fs.unlinkSync(existing.filePath);
  }

  pushErrors.delete(id);
  return deletePromptRecord(id);
}

export function archivePrompt(id: number): Prompt | null {
  return updatePromptRecord(id, { archived: true });
}

export function search(filters: SearchFilters): Prompt[] {
  return dbSearch(filters);
}

export async function listProjectsWithStatus() {
  const projects = dbListProjects();
  return Promise.all(
    projects.map(async (p) => {
      const projectDir = getProjectDir(slugifyName(p.name));
      const metadata = readProjectMetadata(projectDir);
      const remoteUrl = metadata?.remoteUrl || p.remoteUrl;
      const { status } = await getGitStatus(projectDir, remoteUrl, null);
      return {
        name: p.name,
        slug: slugifyName(p.name),
        promptCount: p.promptCount,
        remoteUrl,
        gitStatus: status,
      };
    })
  );
}

export async function getPromptHistory(id: number) {
  const prompt = getPromptById(id);
  if (!prompt) return [];
  const projectDir = getProjectDir(slugifyName(prompt.projectName));
  return getCommitHistory(projectDir, prompt.filePath);
}

export function readPromptFromFile(filePath: string): {
  title: string;
  content: string;
  tags: string[];
} {
  const raw = fs.readFileSync(filePath, 'utf-8');
  const { frontmatter, content } = parsePromptFile(raw);
  return {
    title: frontmatter.title,
    content,
    tags: frontmatter.tags,
  };
}

export async function setProjectRemote(
  projectName: string,
  remoteUrl: string | null
): Promise<void> {
  const projectDir = getProjectDir(slugifyName(projectName));
  ensureDir(projectDir);
  const metadata = readProjectMetadata(projectDir) || {
    name: projectName,
    remoteUrl: null,
    createdAt: new Date().toISOString(),
  };
  writeProjectMetadata(projectDir, { ...metadata, remoteUrl });
}

export function getProjectFolderPath(projectName: string): string {
  return getProjectDir(slugifyName(projectName));
}

export async function openProjectFolder(projectName: string): Promise<void> {
  const folder = getProjectFolderPath(projectName);
  const platform = process.platform;
  const cmd =
    platform === 'darwin'
      ? `open "${folder}"`
      : platform === 'win32'
        ? `explorer "${folder}"`
        : `xdg-open "${folder}"`;
  await execAsync(cmd);
}

export function getPushError(id: number): string | null {
  return pushErrors.get(id) ?? null;
}

export function syncFromFilesystem(): void {
  ensureDir(PROJECTS_DIR);
  const projectDirs = fs
    .readdirSync(PROJECTS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory());

  for (const projectDir of projectDirs) {
    const promptsDir = path.join(PROJECTS_DIR, projectDir.name, 'prompts');
    if (!fs.existsSync(promptsDir)) continue;

    const files = fs
      .readdirSync(promptsDir)
      .filter((f) => f.endsWith('.md'));

    for (const file of files) {
      const filePath = path.join(promptsDir, file);
      if (getPromptByFilePath(filePath)) continue;

      const raw = fs.readFileSync(filePath, 'utf-8');
      const { frontmatter, content } = parsePromptFile(raw);
      const metadata = readProjectMetadata(
        path.join(PROJECTS_DIR, projectDir.name)
      );

      insertPrompt({
        title: frontmatter.title,
        description: '',
        content,
        tags: frontmatter.tags,
        projectName: metadata?.name || projectDir.name,
        filePath,
        gitStatus: 'clean',
        remoteUrl: metadata?.remoteUrl || null,
        archived: false,
        createdAt: frontmatter.created,
        updatedAt: frontmatter.updated,
      });
    }
  }
}
