export type GitStatus =
  | 'not_initialized'
  | 'clean'
  | 'uncommitted'
  | 'pushed'
  | 'push_failed';

export interface Prompt {
  id: number;
  title: string;
  description: string;
  content: string;
  tags: string[];
  projectName: string;
  filePath: string;
  gitStatus: GitStatus;
  remoteUrl: string | null;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  name: string;
  slug: string;
  promptCount: number;
  remoteUrl: string | null;
  gitStatus: GitStatus;
}

export interface PromptFrontmatter {
  title: string;
  tags: string[];
  created: string;
  updated: string;
}

export interface GitCommit {
  hash: string;
  message: string;
  date: string;
  author: string;
}

export interface AppSettings {
  defaultGitRemote: string | null;
  autoCommitOnSave: boolean;
  autoPushOnSave: boolean;
}

export interface AiSuggestion {
  title: string;
  projectName: string;
  tags: string[];
  description: string;
}

export interface SearchFilters {
  query?: string;
  project?: string;
  tags?: string[];
  fromDate?: string;
  toDate?: string;
  includeArchived?: boolean;
}

export interface SavePromptInput {
  title?: string;
  description?: string;
  content: string;
  tags?: string[];
  projectName?: string;
  autoCommit?: boolean;
  autoPush?: boolean;
  autoCategorize?: boolean;
}

export interface UpdatePromptInput {
  title?: string;
  description?: string;
  content?: string;
  tags?: string[];
  autoCommit?: boolean;
  autoPush?: boolean;
  autoCategorize?: boolean;
}
