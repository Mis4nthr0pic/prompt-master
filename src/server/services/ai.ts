import type { AiSuggestion } from '../../shared/types.js';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const DEFAULT_MODEL = 'google/gemini-2.0-flash-lite-001';

function getModel(): string {
  return process.env.OPENROUTER_MODEL?.trim() || DEFAULT_MODEL;
}

export async function categorizePrompt(
  content: string,
  existingProjects: string[] = []
): Promise<AiSuggestion | null> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey?.trim()) {
    return null;
  }

  const truncated = content.slice(0, 4000);
  const projectList =
    existingProjects.length > 0
      ? `\nExisting projects (prefer reusing a matching one): ${existingProjects.join(', ')}`
      : '\nNo existing projects yet — suggest a new project name.';

  try {
    const response = await fetch(OPENROUTER_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'http://localhost:5173',
        'X-Title': 'Prompt Master',
      },
      body: JSON.stringify({
        model: getModel(),
        messages: [
          {
            role: 'system',
            content: `You categorize developer implementation prompts. Assign each prompt to a project folder, a concise title, 2-5 tags, and a one-sentence description.${projectList}

Respond ONLY with valid JSON, no markdown fences:
{"title":"short descriptive title","projectName":"kebab-case-project-name","tags":["tag1","tag2"],"description":"one sentence summary"}

Rules:
- projectName: lowercase, hyphenated, 2-4 words (e.g. "backend-api", "mobile-app")
- Reuse an existing project if the prompt clearly belongs there
- title: action-oriented, under 60 chars`,
          },
          {
            role: 'user',
            content: `Categorize this implementation prompt:\n\n${truncated}`,
          },
        ],
        temperature: 0.3,
        max_tokens: 250,
      }),
    });

    if (!response.ok) {
      console.error('OpenRouter error:', await response.text());
      return null;
    }

    const data = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };

    const raw = data.choices?.[0]?.message?.content?.trim();
    if (!raw) return null;

    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;

    const parsed = JSON.parse(jsonMatch[0]) as AiSuggestion;
    return {
      title: parsed.title || 'Untitled Prompt',
      projectName: formatProjectName(parsed.projectName || 'general'),
      tags: Array.isArray(parsed.tags) ? parsed.tags.slice(0, 8) : [],
      description: parsed.description || '',
    };
  } catch (err) {
    console.error('AI categorization failed:', err);
    return null;
  }
}

function formatProjectName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 48) || 'general';
}

/** @deprecated use categorizePrompt */
export async function suggestTitleAndTags(
  content: string,
  existingProjects: string[] = []
): Promise<AiSuggestion | null> {
  return categorizePrompt(content, existingProjects);
}

export function isAiAvailable(): boolean {
  return Boolean(process.env.OPENROUTER_API_KEY?.trim());
}

export function getAiConfig(): { available: boolean; model: string } {
  return {
    available: isAiAvailable(),
    model: getModel(),
  };
}
