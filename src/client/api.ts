import type { Prompt, Project, GitCommit, AppSettings, AiSuggestion, GitStatus } from '../shared/types';

const BASE = '/api';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${url}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error || 'Request failed');
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export const api = {
  getPrompts: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<Prompt[]>(`/prompts${qs}`);
  },

  getPrompt: (id: number) =>
    request<Prompt & { pushError?: string }>(`/prompts/${id}`),

  createPrompt: (data: {
    content: string;
    autoCategorize?: boolean;
    autoCommit?: boolean;
    autoPush?: boolean;
  }) =>
    request<Prompt>('/prompts', { method: 'POST', body: JSON.stringify(data) }),

  updatePrompt: (id: number, data: { content: string; autoCategorize?: boolean }) =>
    request<Prompt>(`/prompts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  savePrompt: (id: number, data: Record<string, unknown>) =>
    request<Prompt>(`/prompts/${id}/save`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  commitPrompt: (id: number) =>
    request<Prompt>(`/prompts/${id}/commit`, { method: 'POST' }),

  pushPrompt: (id: number) =>
    request<{ prompt: Prompt; error?: string }>(`/prompts/${id}/push`, {
      method: 'POST',
    }),

  archivePrompt: (id: number) =>
    request<Prompt>(`/prompts/${id}/archive`, { method: 'POST' }),

  deletePrompt: (id: number) =>
    request<void>(`/prompts/${id}`, { method: 'DELETE' }),

  getHistory: (id: number) =>
    request<GitCommit[]>(`/prompts/${id}/history`),

  getProjects: () => request<Project[]>('/prompts/projects'),

  aiSuggest: (content: string) =>
    request<{ suggestion: AiSuggestion | null; available: boolean }>(
      '/prompts/ai/suggest',
      { method: 'POST', body: JSON.stringify({ content }) }
    ),

  aiStatus: () =>
    request<{ available: boolean }>('/prompts/ai/status'),

  getSettings: () => request<AppSettings>('/settings'),

  saveSettings: (settings: Partial<AppSettings>) =>
    request<AppSettings>('/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  setProjectRemote: (name: string, remoteUrl: string | null) =>
    request<{ success: boolean }>(`/projects/${encodeURIComponent(name)}/remote`, {
      method: 'PUT',
      body: JSON.stringify({ remoteUrl }),
    }),

  openProjectFolder: (name: string) =>
    request<{ success: boolean }>(
      `/projects/${encodeURIComponent(name)}/open`,
      { method: 'POST' }
    ),
};

export function gitStatusLabel(status: GitStatus): string {
  const labels: Record<GitStatus, string> = {
    not_initialized: 'Not initialized',
    clean: 'Clean',
    uncommitted: 'Uncommitted changes',
    pushed: 'Pushed',
    push_failed: 'Push failed',
  };
  return labels[status];
}

export function gitStatusColor(status: GitStatus): string {
  const colors: Record<GitStatus, string> = {
    not_initialized: '#6b7280',
    clean: '#22c55e',
    uncommitted: '#f59e0b',
    pushed: '#3b82f6',
    push_failed: '#ef4444',
  };
  return colors[status];
}
