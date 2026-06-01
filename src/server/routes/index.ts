import { Router } from 'express';
import {
  archivePrompt,
  commitPrompt,
  createPrompt,
  deletePrompt,
  getPromptHistory,
  getProjectFolderPath,
  getPushError,
  listProjectsWithStatus,
  openProjectFolder,
  pushPrompt,
  savePromptOnly,
  search,
  setProjectRemote,
  updatePrompt,
} from '../services/prompts.js';
import { getPromptById } from '../db.js';
import { categorizePrompt, getAiConfig } from '../services/ai.js';
import { getAppSettings, saveAppSettings, listProjects as dbListProjects } from '../db.js';

export const promptsRouter = Router();

promptsRouter.get('/', (req, res) => {
  const prompts = search({
    query: req.query.q as string | undefined,
    project: req.query.project as string | undefined,
    tags: req.query.tags
      ? (req.query.tags as string).split(',').filter(Boolean)
      : undefined,
    fromDate: req.query.from as string | undefined,
    toDate: req.query.to as string | undefined,
    includeArchived: req.query.archived === 'true',
  });
  res.json(prompts);
});

promptsRouter.get('/projects', async (_req, res) => {
  const projects = await listProjectsWithStatus();
  res.json(projects);
});

promptsRouter.get('/ai/status', (_req, res) => {
  res.json(getAiConfig());
});

promptsRouter.post('/ai/suggest', async (req, res) => {
  const { content } = req.body as { content?: string };
  if (!content?.trim()) {
    res.status(400).json({ error: 'Content is required' });
    return;
  }
  const existingProjects = dbListProjects().map((p) => p.name);
  const suggestion = await categorizePrompt(content, existingProjects);
  res.json({ suggestion, ...getAiConfig() });
});

promptsRouter.get('/:id', (req, res) => {
  const prompt = getPromptById(Number(req.params.id));
  if (!prompt) {
    res.status(404).json({ error: 'Prompt not found' });
    return;
  }
  const pushError = getPushError(prompt.id);
  res.json({ ...prompt, pushError });
});

promptsRouter.get('/:id/history', async (req, res) => {
  const history = await getPromptHistory(Number(req.params.id));
  res.json(history);
});

promptsRouter.post('/', async (req, res) => {
  try {
    const body = req.body as { content?: string };
    if (!body.content?.trim()) {
      res.status(400).json({ error: 'Content is required' });
      return;
    }
    const prompt = await createPrompt({ ...req.body, autoCategorize: true });
    res.status(201).json(prompt);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create prompt';
    res.status(500).json({ error: message });
  }
});

promptsRouter.put('/:id', async (req, res) => {
  try {
    const prompt = await updatePrompt(Number(req.params.id), req.body);
    if (!prompt) {
      res.status(404).json({ error: 'Prompt not found' });
      return;
    }
    res.json(prompt);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update prompt';
    res.status(500).json({ error: message });
  }
});

promptsRouter.post('/:id/save', async (req, res) => {
  try {
    const prompt = await savePromptOnly(Number(req.params.id), req.body);
    if (!prompt) {
      res.status(404).json({ error: 'Prompt not found' });
      return;
    }
    res.json(prompt);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to save prompt';
    res.status(500).json({ error: message });
  }
});

promptsRouter.post('/:id/commit', async (req, res) => {
  try {
    const prompt = await commitPrompt(Number(req.params.id));
    if (!prompt) {
      res.status(404).json({ error: 'Prompt not found' });
      return;
    }
    res.json(prompt);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to commit';
    res.status(500).json({ error: message });
  }
});

promptsRouter.post('/:id/push', async (req, res) => {
  try {
    const result = await pushPrompt(Number(req.params.id));
    if (!result.prompt) {
      res.status(404).json({ error: 'Prompt not found' });
      return;
    }
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to push';
    res.status(500).json({ error: message });
  }
});

promptsRouter.post('/:id/archive', (req, res) => {
  const prompt = archivePrompt(Number(req.params.id));
  if (!prompt) {
    res.status(404).json({ error: 'Prompt not found' });
    return;
  }
  res.json(prompt);
});

promptsRouter.delete('/:id', (req, res) => {
  const deleted = deletePrompt(Number(req.params.id));
  if (!deleted) {
    res.status(404).json({ error: 'Prompt not found' });
    return;
  }
  res.status(204).send();
});

export const settingsRouter = Router();

settingsRouter.get('/', (_req, res) => {
  res.json(getAppSettings());
});

settingsRouter.put('/', (req, res) => {
  const settings = saveAppSettings(req.body);
  res.json(settings);
});

export const projectsRouter = Router();

projectsRouter.put('/:name/remote', async (req, res) => {
  const { remoteUrl } = req.body as { remoteUrl?: string | null };
  await setProjectRemote(req.params.name, remoteUrl ?? null);
  res.json({ success: true });
});

projectsRouter.get('/:name/folder', (req, res) => {
  res.json({ path: getProjectFolderPath(req.params.name) });
});

projectsRouter.post('/:name/open', async (req, res) => {
  try {
    await openProjectFolder(req.params.name);
    res.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to open folder';
    res.status(500).json({ error: message });
  }
});
