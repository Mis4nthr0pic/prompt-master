# Prompt Master

A fast, local-first tool to save, organize, version, and search implementation prompts. Every prompt is saved as a real markdown file with Git versioning.

## Features

- **Save prompts as files** — Each prompt becomes a markdown file with YAML frontmatter under `projects/<project>/prompts/`
- **SQLite metadata** — Fast search by title, content, tags, project, and date
- **Git versioning** — Auto-commit on save, view commit history, manual commit/push
- **Project folders** — Organize prompts by project with per-project Git remotes
- **AI suggestions** — Optional title/tag generation via OpenRouter (Gemini 2.5 Flash Lite)
- **Offline-first** — Works fully offline except for Git push and AI features

## Quick Start

```bash
# Install dependencies
npm install

# Add your OpenRouter API key (optional, for AI title/tags)
# Edit .env and set OPENROUTER_API_KEY=sk-or-...

# Start dev server (API + UI)
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

## Environment Variables

Copy `.env.example` to `.env` (already created):

| Variable | Description |
|----------|-------------|
| `OPENROUTER_API_KEY` | OpenRouter API key for AI categorization |
| `OPENROUTER_MODEL` | OpenRouter model id (default: `google/gemini-2.0-flash-lite-001`) |
| `DEFAULT_GIT_REMOTE` | Optional default Git remote for new projects |
| `PORT` | API server port (default: 3847) |

## Project Structure

```
prompt-master/
├── projects/                  # Prompt vault (Git repos per project)
│   └── sample-project/
│       ├── .git/
│       ├── README.md
│       ├── metadata.json
│       └── prompts/
│           └── 2026-06-01-fix-backend-api.md
├── src/
│   ├── client/                # React UI
│   ├── server/                # Express API, SQLite, Git
│   └── shared/                # Shared types
├── tests/
└── prompt-master.db           # SQLite database (created on first run)
```

## Prompt File Format

```markdown
---
title: Fix Backend API
tags: [backend, cleanup, api]
created: 2026-06-01
updated: 2026-06-01
---

Your prompt content here…
```

## Usage

### Create a Prompt
1. Click **+ New Prompt**
2. Enter project name, title, tags, and content
3. Click **✨ AI** to auto-generate title/tags (requires OpenRouter key)
4. Save — the app creates the folder, writes the file, and commits to Git

### Git Workflow
- **Save** — Writes file + auto-commits (if enabled in Settings)
- **Commit** — Manual Git commit
- **Push** — Push to configured remote (keeps local commit if push fails)
- **Open Folder** — Opens project folder in Finder/Explorer

### Settings
- Default Git remote (applies to new projects)
- Auto-commit on save (enabled by default)
- Auto-push on save (disabled by default)

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start API + UI in development |
| `npm run dev:server` | API only (port 3847) |
| `npm run dev:client` | UI only (port 5173) |
| `npm run build` | Build for production |
| `npm start` | Run production server |
| `npm test` | Run tests |

## Git Status Indicators

| Status | Meaning |
|--------|---------|
| Not initialized | Git not set up yet |
| Clean | All changes committed locally |
| Uncommitted changes | File saved but not committed |
| Pushed | Synced with remote |
| Push failed | Local commit preserved, push error shown |

## Sample Project

A sample project with one prompt is included at `projects/sample-project/`. On first server start, the app syncs filesystem prompts into SQLite automatically.

## License

MIT
