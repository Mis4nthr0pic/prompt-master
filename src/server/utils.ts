import fs from 'fs';
import path from 'path';
import slugify from 'slugify';
import type { PromptFrontmatter } from '../shared/types.js';

export const ROOT_DIR = path.resolve(process.cwd());
export const PROJECTS_DIR = path.join(ROOT_DIR, 'projects');
export const DB_PATH = path.join(ROOT_DIR, 'prompt-master.db');

export function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function slugifyName(name: string): string {
  return slugify(name, { lower: true, strict: true, trim: true }) || 'untitled';
}

export function formatDate(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function buildPromptFilename(title: string, date = formatDate()): string {
  const slug = slugifyName(title);
  return `${date}-${slug}.md`;
}

export function uniqueFilePath(dir: string, baseFilename: string): string {
  const ext = path.extname(baseFilename);
  const base = path.basename(baseFilename, ext);
  let candidate = path.join(dir, baseFilename);
  let counter = 1;

  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${base}-${counter}${ext}`);
    counter++;
  }

  return candidate;
}

export function serializePromptFile(
  frontmatter: PromptFrontmatter,
  content: string
): string {
  const tagsStr = frontmatter.tags.length
    ? `[${frontmatter.tags.join(', ')}]`
    : '[]';

  return `---
title: ${frontmatter.title}
tags: ${tagsStr}
created: ${frontmatter.created}
updated: ${frontmatter.updated}
---

${content.trim()}\n`;
}

export function parsePromptFile(raw: string): {
  frontmatter: PromptFrontmatter;
  content: string;
} {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) {
    return {
      frontmatter: {
        title: 'Untitled',
        tags: [],
        created: formatDate(),
        updated: formatDate(),
      },
      content: raw.trim(),
    };
  }

  const [, yamlBlock, body] = match;
  const frontmatter: PromptFrontmatter = {
    title: 'Untitled',
    tags: [],
    created: formatDate(),
    updated: formatDate(),
  };

  for (const line of yamlBlock.split('\n')) {
    const titleMatch = line.match(/^title:\s*(.+)$/);
    if (titleMatch) {
      frontmatter.title = titleMatch[1].trim();
      continue;
    }

    const tagsMatch = line.match(/^tags:\s*\[(.*)\]$/);
    if (tagsMatch) {
      frontmatter.tags = tagsMatch[1]
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      continue;
    }

    const createdMatch = line.match(/^created:\s*(.+)$/);
    if (createdMatch) {
      frontmatter.created = createdMatch[1].trim();
      continue;
    }

    const updatedMatch = line.match(/^updated:\s*(.+)$/);
    if (updatedMatch) {
      frontmatter.updated = updatedMatch[1].trim();
    }
  }

  return { frontmatter, content: body.trim() };
}

export function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
  } catch {
    return fallback;
  }
}

export function writeJsonFile(filePath: string, data: unknown): void {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf-8');
}
