import fs from 'fs';
import path from 'path';
import { simpleGit, type SimpleGit } from 'simple-git';
import type { GitCommit, GitStatus } from '../../shared/types.js';
import { readJsonFile, writeJsonFile } from '../utils.js';

interface ProjectMetadata {
  name: string;
  remoteUrl: string | null;
  createdAt: string;
}

export function getProjectDir(projectSlug: string): string {
  return path.join(process.cwd(), 'projects', projectSlug);
}

export function getProjectMetadataPath(projectDir: string): string {
  return path.join(projectDir, 'metadata.json');
}

export function readProjectMetadata(projectDir: string): ProjectMetadata | null {
  return readJsonFile<ProjectMetadata | null>(getProjectMetadataPath(projectDir), null);
}

export function writeProjectMetadata(
  projectDir: string,
  metadata: ProjectMetadata
): void {
  writeJsonFile(getProjectMetadataPath(projectDir), metadata);
}

export function ensureProjectStructure(
  projectSlug: string,
  projectName: string,
  remoteUrl: string | null
): string {
  const projectDir = getProjectDir(projectSlug);
  const promptsDir = path.join(projectDir, 'prompts');
  fs.mkdirSync(promptsDir, { recursive: true });

  const readmePath = path.join(projectDir, 'README.md');
  if (!fs.existsSync(readmePath)) {
    fs.writeFileSync(
      readmePath,
      `# ${projectName}\n\nPrompt Master project vault.\n`,
      'utf-8'
    );
  }

  const existing = readProjectMetadata(projectDir);
  if (!existing) {
    writeProjectMetadata(projectDir, {
      name: projectName,
      remoteUrl,
      createdAt: new Date().toISOString(),
    });
  } else if (remoteUrl && !existing.remoteUrl) {
    writeProjectMetadata(projectDir, { ...existing, remoteUrl });
  }

  return projectDir;
}

function gitFor(projectDir: string): SimpleGit {
  return simpleGit(projectDir);
}

export async function isGitInitialized(projectDir: string): Promise<boolean> {
  return fs.existsSync(path.join(projectDir, '.git'));
}

export async function initGitIfNeeded(projectDir: string): Promise<void> {
  if (!(await isGitInitialized(projectDir))) {
    const git = gitFor(projectDir);
    await git.init();
    const gitignore = path.join(projectDir, '.gitignore');
    if (!fs.existsSync(gitignore)) {
      fs.writeFileSync(gitignore, '.DS_Store\n', 'utf-8');
    }
  }
}

export async function getGitStatus(
  projectDir: string,
  remoteUrl: string | null,
  lastPushError: string | null
): Promise<{ status: GitStatus; error?: string }> {
  if (!(await isGitInitialized(projectDir))) {
    return { status: 'not_initialized' };
  }

  if (lastPushError) {
    return { status: 'push_failed', error: lastPushError };
  }

  const git = gitFor(projectDir);
  const status = await git.status();

  if (!status.isClean()) {
    return { status: 'uncommitted' };
  }

  if (remoteUrl) {
    try {
      const ahead = status.ahead;
      if (ahead > 0) {
        return { status: 'uncommitted' };
      }
      return { status: 'pushed' };
    } catch {
      return { status: 'clean' };
    }
  }

  return { status: 'clean' };
}

export async function commitChanges(
  projectDir: string,
  message: string
): Promise<void> {
  await initGitIfNeeded(projectDir);
  const git = gitFor(projectDir);
  await git.add('.');
  const status = await git.status();
  if (status.staged.length === 0 && status.modified.length === 0) {
    return;
  }
  await git.commit(message);
}

export async function pushToRemote(
  projectDir: string,
  remoteUrl: string
): Promise<{ success: boolean; error?: string }> {
  await initGitIfNeeded(projectDir);
  const git = gitFor(projectDir);

  try {
    const remotes = await git.getRemotes(true);
    const origin = remotes.find((r) => r.name === 'origin');

    if (!origin) {
      await git.addRemote('origin', remoteUrl);
    } else if (origin.refs.fetch !== remoteUrl) {
      await git.removeRemote('origin');
      await git.addRemote('origin', remoteUrl);
    }

    const branch = (await git.branch()).current || 'main';

    try {
      await git.push('origin', branch, ['--set-upstream']);
    } catch {
      await git.push('origin', branch);
    }

    return { success: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { success: false, error: message };
  }
}

export async function getCommitHistory(
  projectDir: string,
  filePath?: string
): Promise<GitCommit[]> {
  if (!(await isGitInitialized(projectDir))) {
    return [];
  }

  const git = gitFor(projectDir);
  try {
    const logOptions = filePath
      ? { file: path.relative(projectDir, filePath), maxCount: 50 }
      : { maxCount: 50 };

    const log = await git.log(logOptions);
    return log.all.map((entry) => ({
      hash: entry.hash.slice(0, 7),
      message: entry.message,
      date: entry.date,
      author: entry.author_name,
    }));
  } catch {
    return [];
  }
}

export function openFolder(projectDir: string): string {
  return projectDir;
}
