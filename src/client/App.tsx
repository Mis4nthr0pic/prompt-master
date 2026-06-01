import { useState, useEffect, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Prompt, Project, GitCommit, AppSettings } from '../shared/types';
import { api, gitStatusLabel, gitStatusColor } from './api';

function GitBadge({ status }: { status: Prompt['gitStatus'] }) {
  return (
    <span className="git-badge">
      <span className="git-dot" style={{ background: gitStatusColor(status) }} />
      {gitStatusLabel(status)}
    </span>
  );
}

function Toast({ message, type, onClose }: { message: string; type: 'success' | 'error'; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 3000);
    return () => clearTimeout(t);
  }, [onClose]);
  return <div className={`toast ${type}`}>{message}</div>;
}

function SettingsModal({
  settings,
  onSave,
  onClose,
}: {
  settings: AppSettings;
  onSave: (s: Partial<AppSettings>) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState(settings);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Settings</h2>
        <div className="form-group">
          <label>Default Git Remote</label>
          <input
            value={form.defaultGitRemote || ''}
            onChange={(e) => setForm({ ...form, defaultGitRemote: e.target.value || null })}
            placeholder="https://github.com/you/prompts.git"
          />
        </div>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={form.autoCommitOnSave}
            onChange={(e) => setForm({ ...form, autoCommitOnSave: e.target.checked })}
          />
          Auto-commit on save
        </label>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={form.autoPushOnSave}
            onChange={(e) => setForm({ ...form, autoPushOnSave: e.target.checked })}
          />
          Auto-push on save (requires remote)
        </label>
        <div className="modal-actions">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={() => { onSave(form); onClose(); }}>
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
}

function NewPromptModal({
  onCreate,
  onClose,
}: {
  onCreate: (content: string) => Promise<void>;
  onClose: () => void;
}) {
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(false);
  const [aiAvailable, setAiAvailable] = useState(false);

  useEffect(() => {
    api.aiStatus().then((r) => setAiAvailable(r.available)).catch(() => {});
  }, []);

  const handleCreate = async () => {
    if (!content.trim()) return;
    setLoading(true);
    try {
      await onCreate(content);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>New Prompt</h2>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>
          Paste your prompt — OpenRouter will assign the title, project, and tags.
        </p>
        {!aiAvailable && (
          <p style={{ fontSize: 13, color: 'var(--warning)', marginBottom: 12 }}>
            Add OPENROUTER_API_KEY to .env to enable auto-categorization.
          </p>
        )}
        <div className="form-group">
          <label>Prompt content</label>
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Write your implementation prompt here…"
            rows={14}
            style={{ fontFamily: 'var(--font-mono)', fontSize: 13 }}
            autoFocus
          />
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={onClose} disabled={loading}>Cancel</button>
          <button
            className="btn btn-primary"
            onClick={handleCreate}
            disabled={loading || !content.trim() || !aiAvailable}
          >
            {loading ? 'Categorizing…' : 'Save Prompt'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [selectedProject, setSelectedProject] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showNewPrompt, setShowNewPrompt] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [viewMode, setViewMode] = useState<'edit' | 'split' | 'preview'>('split');
  const [history, setHistory] = useState<GitCommit[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);

  const [editContent, setEditContent] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const selected = prompts.find((p) => p.id === selectedId) ?? null;

  const loadProjects = useCallback(async () => {
    const data = await api.getProjects();
    setProjects(data);
  }, []);

  const loadPrompts = useCallback(async () => {
    const params: Record<string, string> = {};
    if (search) params.q = search;
    if (selectedProject) params.project = selectedProject;
    const data = await api.getPrompts(params);
    setPrompts(data);
  }, [search, selectedProject]);

  useEffect(() => {
    loadProjects();
    api.getSettings().then(setSettings).catch(console.error);
  }, [loadProjects]);

  useEffect(() => {
    loadPrompts();
  }, [loadPrompts]);

  useEffect(() => {
    if (selected) {
      setEditContent(selected.content);
      setDirty(false);
      api.getPrompt(selected.id).then((p) => setPushError(p.pushError || null)).catch(() => {});
      api.getHistory(selected.id).then(setHistory).catch(() => setHistory([]));
    }
  }, [selected?.id]);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
  };

  const handleCreate = async (content: string) => {
    try {
      const prompt = await api.createPrompt({ content, autoCategorize: true });
      setShowNewPrompt(false);
      await loadPrompts();
      await loadProjects();
      setSelectedId(prompt.id);
      setSelectedProject(prompt.projectName);
      showToast(`Saved as "${prompt.title}" in ${prompt.projectName}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create', 'error');
      throw err;
    }
  };

  const handleSave = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      const updated = await api.updatePrompt(selected.id, {
        content: editContent,
        autoCategorize: true,
      });
      setDirty(false);
      await loadPrompts();
      setSelectedId(updated.id);
      showToast(`Saved — "${updated.title}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCommit = async () => {
    if (!selected) return;
    try {
      await api.commitPrompt(selected.id);
      await loadPrompts();
      showToast('Committed');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Commit failed', 'error');
    }
  };

  const handlePush = async () => {
    if (!selected) return;
    try {
      const result = await api.pushPrompt(selected.id);
      await loadPrompts();
      if (result.error) {
        setPushError(result.error);
        showToast(result.error, 'error');
      } else {
        setPushError(null);
        showToast('Pushed to remote');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Push failed', 'error');
    }
  };

  const handleCopy = async () => {
    if (!selected) return;
    await navigator.clipboard.writeText(editContent);
    showToast('Copied to clipboard');
  };

  const handleOpenFolder = async () => {
    if (!selected) return;
    try {
      await api.openProjectFolder(selected.projectName);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to open folder', 'error');
    }
  };

  const handleDelete = async () => {
    if (!selected || !confirm('Delete this prompt? The file will be removed.')) return;
    try {
      await api.deletePrompt(selected.id);
      setSelectedId(null);
      await loadPrompts();
      await loadProjects();
      showToast('Prompt deleted');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="sidebar-header">
          <h1>Prompt Master</h1>
          <p>Your prompt vault</p>
        </div>
        <nav className="sidebar-nav">
          <button
            className={`nav-item ${selectedProject === null ? 'active' : ''}`}
            onClick={() => setSelectedProject(null)}
          >
            All Projects
          </button>
          {projects.map((p) => (
            <button
              key={p.slug}
              className={`nav-item ${selectedProject === p.name ? 'active' : ''}`}
              onClick={() => setSelectedProject(p.name)}
            >
              <span>{p.name}</span>
              <span className="count">{p.promptCount}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <button className="btn btn-sm" style={{ width: '100%' }} onClick={() => setShowSettings(true)}>
            ⚙ Settings
          </button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <input
            className="search-input"
            placeholder="Search prompts by title, content, tags…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="topbar-actions">
            <button className="btn btn-primary" onClick={() => setShowNewPrompt(true)}>
              + New Prompt
            </button>
          </div>
        </header>

        <div className="content">
          <div className="prompt-list">
            {prompts.length === 0 ? (
              <div className="empty-state" style={{ padding: 32 }}>
                <p>No prompts yet</p>
              </div>
            ) : (
              prompts.map((p) => (
                <div
                  key={p.id}
                  className={`prompt-item ${selectedId === p.id ? 'active' : ''}`}
                  onClick={() => setSelectedId(p.id)}
                >
                  <h3>{p.title}</h3>
                  <div className="meta">
                    <span>{p.projectName}</span>
                    <span>{p.updatedAt}</span>
                  </div>
                  {p.tags.length > 0 && (
                    <div className="tags">
                      {p.tags.map((t) => (
                        <span key={t} className="tag">{t}</span>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {selected ? (
            <div className="editor-panel">
              <div className="editor-header">
                <h2 className="title-display">{selected.title}</h2>
                <GitBadge status={selected.gitStatus} />
                {pushError && (
                  <span style={{ color: 'var(--danger)', fontSize: 12 }} title={pushError}>
                    ⚠ {pushError.slice(0, 60)}
                  </span>
                )}
              </div>

              <div className="editor-toolbar">
                <button className="btn btn-primary btn-sm" onClick={handleSave} disabled={saving}>
                  {saving ? 'Categorizing…' : `Save${dirty ? ' •' : ''}`}
                </button>
                <button className="btn btn-sm" onClick={handleCommit}>Commit</button>
                <button className="btn btn-sm" onClick={handlePush}>Push</button>
                <button className="btn btn-sm" onClick={handleCopy}>Copy</button>
                <button className="btn btn-sm" onClick={handleOpenFolder}>Open Folder</button>
                <button className="btn btn-sm" onClick={() => setShowHistory(!showHistory)}>
                  History
                </button>
                <button className="btn btn-sm btn-danger" onClick={handleDelete}>Delete</button>
                <div style={{ marginLeft: 'auto' }} className="split-toggle">
                  <button className={viewMode === 'edit' ? 'active' : ''} onClick={() => setViewMode('edit')}>Edit</button>
                  <button className={viewMode === 'split' ? 'active' : ''} onClick={() => setViewMode('split')}>Split</button>
                  <button className={viewMode === 'preview' ? 'active' : ''} onClick={() => setViewMode('preview')}>Preview</button>
                </div>
              </div>

              <div className="editor-body">
                {(viewMode === 'edit' || viewMode === 'split') && (
                  <textarea
                    className="editor-textarea"
                    value={editContent}
                    onChange={(e) => { setEditContent(e.target.value); setDirty(true); }}
                    spellCheck={false}
                  />
                )}
                {(viewMode === 'preview' || viewMode === 'split') && (
                  <div className="editor-preview">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{editContent}</ReactMarkdown>
                  </div>
                )}
              </div>

              {showHistory && history.length > 0 && (
                <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border)', maxHeight: 200, overflowY: 'auto' }}>
                  <h4 style={{ fontSize: 13, marginBottom: 8 }}>Git History</h4>
                  <ul className="history-list">
                    {history.map((c) => (
                      <li key={c.hash}>
                        <span className="hash">{c.hash}</span> {c.message}
                        <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>{c.date} — {c.author}</div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="editor-meta">
                <span>Project: {selected.projectName}</span>
                {selected.tags.length > 0 && (
                  <span className="meta-tags">
                    {selected.tags.map((t) => (
                      <span key={t} className="tag">{t}</span>
                    ))}
                  </span>
                )}
                {selected.description && (
                  <span title={selected.description}>{selected.description}</span>
                )}
                <span>Created: {selected.createdAt}</span>
                <span>Updated: {selected.updatedAt}</span>
                <span title={selected.filePath}>File: …{selected.filePath.slice(-40)}</span>
              </div>
            </div>
          ) : (
            <div className="empty-state">
              <h2>Select a prompt</h2>
              <p>Choose from the list or create a new one</p>
              <button className="btn btn-primary" onClick={() => setShowNewPrompt(true)}>
                + New Prompt
              </button>
            </div>
          )}
        </div>
      </main>

      {showSettings && settings && (
        <SettingsModal
          settings={settings}
          onSave={async (s) => {
            const updated = await api.saveSettings(s);
            setSettings(updated);
            showToast('Settings saved');
          }}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showNewPrompt && (
        <NewPromptModal
          onCreate={handleCreate}
          onClose={() => setShowNewPrompt(false)}
        />
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
