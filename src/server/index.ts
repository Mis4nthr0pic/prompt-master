import dotenv from 'dotenv';
dotenv.config();

import fs from 'fs';
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { promptsRouter, settingsRouter, projectsRouter } from './routes/index.js';
import { getDb } from './db.js';
import { syncFromFilesystem } from './services/prompts.js';
import { ensureDir, PROJECTS_DIR } from './utils.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3847;

ensureDir(PROJECTS_DIR);
getDb();
syncFromFilesystem();

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

app.use('/api/prompts', promptsRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/projects', projectsRouter);

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

const clientDist = path.join(process.cwd(), 'dist/client');
app.use(express.static(clientDist));
app.get('*', (_req, res) => {
  const indexPath = path.join(clientDist, 'index.html');
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.json({ message: 'Prompt Master API running. Start client with npm run dev:client' });
  }
});

app.listen(PORT, () => {
  console.log(`Prompt Master server running at http://localhost:${PORT}`);
});

export default app;
