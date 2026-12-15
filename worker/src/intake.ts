import type { ItemCategory, QueueItem } from '../../src/types/queue';

export interface ParsedDraftItem {
  title: string;
  description: string;
  category: ItemCategory;
}

export interface IntakeAnalysis {
  items: ParsedDraftItem[];
  skippedDuplicates: number;
  mode: 'gemini' | 'fallback';
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'to', 'for', 'on', 'in', 'of', 'and', 'or', 'so', 'i', 'we',
  'can', 'please', 'also', 'add', 'make', 'it', 'is', 'are', 'be', 'with',
  'that', 'this', 'my', 'our',
]);

function tokenize(text: string): Set<string> {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 1 && !STOP_WORDS.has(word));
  return new Set(cleaned);
}

function similarity(a: string, b: string): number {
  const setA = tokenize(a);
  const setB = tokenize(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let overlap = 0;
  for (const token of setA) {
    if (setB.has(token)) overlap++;
  }
  const union = new Set([...setA, ...setB]).size;
  return overlap / union;
}

function isDuplicate(
  candidateTitle: string,
  candidateDesc: string,
  existingOpen: QueueItem[],
): boolean {
  const candidateCombined = `${candidateTitle} ${candidateDesc}`;
  for (const item of existingOpen) {
    if (
      similarity(candidateTitle, item.title) >= 0.6 ||
      similarity(candidateCombined, `${item.title} ${item.description}`) >= 0.52
    ) {
      return true;
    }
  }
  return false;
}

function classifyFallback(text: string): ItemCategory {
  const lower = text.toLowerCase();
  if (/\b(bug|broken|can't|cannot|crash|error|fix|blank|invisible|overlap|doesn't|doesnt|stuck|missing text|unreadable|wrong)\b/.test(lower)) {
    return 'bug';
  }
  if (/\b(add|new|sms|reminder|export|integration|field|notification|report|sync|throw|hit|school|email|spanish)\b/.test(lower)) {
    return 'feature';
  }
  return 'tweak';
}

function toConciseHeadline(clause: string, contextPrefix: string | null): string {
  let clean = clause
    .replace(/^[-*•\d.)\s]+/, '')
    .replace(/^(also|and also|plus|oh and|can we|could we|please|i want to|we need to)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (
    contextPrefix &&
    !clean.toLowerCase().includes(contextPrefix.toLowerCase()) &&
    clean.split(' ').length <= 5
  ) {
    clean = `${contextPrefix}: ${clean}`;
  }

  if (clean.length > 0) {
    clean = clean[0].toUpperCase() + clean.slice(1);
  }
  clean = clean.replace(/[.!?]+$/, '');

  const words = clean.split(/\s+/);
  if (words.length <= 8) return clean;
  const sliced = words.slice(0, 8);
  const trailingStop = new Set([
    'as', 'to', 'for', 'of', 'with', 'in', 'on', 'at', 'by', 'from',
    'the', 'a', 'an', 'and', 'or', 'so', 'that', 'this', 'into',
  ]);
  while (sliced.length > 3 && trailingStop.has(sliced[sliced.length - 1].toLowerCase())) {
    sliced.pop();
  }
  return sliced.join(' ');
}

async function callGeminiJson(prompt: string, apiKey: string): Promise<string | null> {
  const models = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.5-flash-lite'];
  for (const model of models) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.2,
            },
          }),
        },
      );
      if (!response.ok) continue;

      const data = (await response.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const parts = data.candidates?.[0]?.content?.parts ?? [];
      const fullText = parts
        .map((p) => p.text || '')
        .join('\n')
        .trim();
      if (fullText) return fullText;
    } catch {
      continue;
    }
  }
  return null;
}

function fallbackAnalyze(rawInput: string, existingOpen: QueueItem[]): IntakeAnalysis {
  const normalized = rawInput.trim();
  if (!normalized) return { items: [], skippedDuplicates: 0, mode: 'fallback' };

  let contextPrefix: string | null = null;
  let body = normalized;
  const prefixMatch = normalized.match(/^([A-Za-z][A-Za-z0-9\s]{1,24})\s*[-–:]\s+(.+)$/s);
  if (prefixMatch) {
    contextPrefix = prefixMatch[1].trim();
    body = prefixMatch[2].trim();
  }

  const rawClauses = body
    .split(/(?:\r?\n+|[.!?]+\s+|;\s+|\s+Also\s+)/i)
    .map((part) => part.trim())
    .filter((part) => part.length >= 3);

  const clauses = rawClauses.length > 0 ? rawClauses : [body];
  const items: ParsedDraftItem[] = [];
  let skippedDuplicates = 0;

  for (const clause of clauses) {
    const title = toConciseHeadline(clause, contextPrefix);
    const description =
      contextPrefix && !clause.toLowerCase().includes(contextPrefix.toLowerCase())
        ? `${contextPrefix}: ${clause.replace(/[.!?]+$/, '')}.`
        : clause;

    if (
      isDuplicate(title, description, existingOpen) ||
      items.some((existing) => similarity(existing.title, title) >= 0.7)
    ) {
      skippedDuplicates += 1;
      continue;
    }

    items.push({ title, description, category: classifyFallback(clause) });
  }

  return { items, skippedDuplicates, mode: 'fallback' };
}

export async function analyzeWorkerIntake(
  rawInput: string,
  existingOpen: QueueItem[],
  apiKey?: string,
): Promise<IntakeAnalysis> {
  const trimmedKey = apiKey?.trim();
  if (!trimmedKey) {
    return fallbackAnalyze(rawInput, existingOpen);
  }

  try {
    const existingSummary = existingOpen
      .map((item) => `- "${item.title}": ${item.description}`)
      .join('\n');

    const prompt = [
      'You are an ultra-concise product intake assistant for a solo app builder.',
      'Convert the client note below into discrete queue items.',
      '',
      'Rules:',
      '1. Split multi-part brain dumps into separate discrete items.',
      '2. Each title must be crisp, clear, and 5 to 8 words (no trailing period, no prefixes like "Bug:" or "Feature:").',
      '3. Preserve the full actionable detail in description.',
      '4. Classify each item internally as "bug", "tweak", or "feature".',
      '5. Compare against EXISTING OPEN ITEMS below. If a request is already covered by an existing open item, omit it from items and increment skippedDuplicates.',
      '6. Return ONLY valid JSON matching: {"items":[{"title":"...","description":"...","category":"bug|tweak|feature"}],"skippedDuplicates":0}',
      '',
      'EXISTING OPEN ITEMS:',
      existingSummary || '(none)',
      '',
      'CLIENT NOTE:',
      rawInput,
    ].join('\n');

    const fullText = await callGeminiJson(prompt, trimmedKey);
    if (!fullText) {
      return fallbackAnalyze(rawInput, existingOpen);
    }

    const jsonMatch = fullText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return fallbackAnalyze(rawInput, existingOpen);
    }

    const parsed = JSON.parse(jsonMatch[0]) as {
      items?: Array<{ title?: string; description?: string; category?: string }>;
      skippedDuplicates?: number;
    };

    const validCategories = new Set<ItemCategory>(['bug', 'tweak', 'feature']);
    const cleanedItems: ParsedDraftItem[] = (parsed.items ?? [])
      .filter((item) => typeof item.title === 'string' && item.title.trim().length > 0)
      .map((item) => ({
        title: item.title!.trim(),
        description: item.description?.trim() || item.title!.trim(),
        category: validCategories.has(item.category as ItemCategory)
          ? (item.category as ItemCategory)
          : classifyFallback(item.title!),
      }));

    return {
      items: cleanedItems,
      skippedDuplicates:
        typeof parsed.skippedDuplicates === 'number' && parsed.skippedDuplicates >= 0
          ? parsed.skippedDuplicates
          : 0,
      mode: 'gemini',
    };
  } catch {
    return fallbackAnalyze(rawInput, existingOpen);
  }
}

function fallbackSuggestTitle(currentTitle: string, notesText: string): string | null {
  const firstLine = notesText
    .split(/\n+/)
    .map((l) => l.replace(/^[-•*\d.)\s]+/, '').trim())
    .find((l) => l.length >= 10);
  if (!firstLine) return null;
  const firstSentence = firstLine.split(/(?<=[.!?])\s+/)[0] || firstLine;
  const candidate = toConciseHeadline(firstSentence, null);
  if (!candidate || candidate.length < 8) return null;
  if (candidate.toLowerCase() === currentTitle.trim().toLowerCase()) return null;
  if (similarity(candidate, currentTitle) >= 0.72) return null;
  return candidate;
}

export async function suggestUpdatedTitle(
  currentTitle: string,
  notesText: string,
  description: string,
  apiKey?: string,
): Promise<string | null> {
  const trimmedNotes = notesText.trim();
  if (trimmedNotes.length < 8) return null;

  const trimmedKey = apiKey?.trim();
  if (!trimmedKey) {
    return fallbackSuggestTitle(currentTitle, trimmedNotes);
  }

  try {
    const prompt = [
      'You are an assistant for a client project queue app.',
      'A builder just updated the Task Notes for a task. Decide if the current task title should be updated to better reflect the new notes.',
      'Rules:',
      '1. If the current title is already accurate and clear, return {"suggestedTitle": null}.',
      '2. If the updated notes meaningfully clarify, narrow, or change the task, propose ONE crisp, scannable 4-8 word title (no quotes, no trailing period).',
      '3. Return ONLY valid JSON matching: {"suggestedTitle": "..." | null}',
      '',
      `CURRENT TITLE: ${currentTitle}`,
      description ? `ORIGINAL DESCRIPTION: ${description}` : '',
      `UPDATED NOTES:\n${trimmedNotes}`,
    ]
      .filter(Boolean)
      .join('\n');

    const fullText = await callGeminiJson(prompt, trimmedKey);
    if (!fullText) {
      return fallbackSuggestTitle(currentTitle, trimmedNotes);
    }

    const jsonMatch = fullText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return fallbackSuggestTitle(currentTitle, trimmedNotes);
    }

    const parsed = JSON.parse(jsonMatch[0]) as { suggestedTitle?: string | null };
    const candidate = typeof parsed.suggestedTitle === 'string' ? parsed.suggestedTitle.trim() : null;
    if (!candidate || candidate.toLowerCase() === currentTitle.trim().toLowerCase()) {
      return null;
    }
    return candidate.slice(0, 90);
  } catch {
    return fallbackSuggestTitle(currentTitle, trimmedNotes);
  }
}

/**
 * Auto-creates a clean, crisp 4-8 word task title from a user's raw task input.
 * Preserves the full original input as description if the title was shortened/refined.
 */
export async function generateTitleFromTaskInput(
  rawTaskInput: string,
  notesText: string | null,
  apiKey?: string,
): Promise<{ title: string; description: string }> {
  const cleanInput = rawTaskInput.trim();
  const trimmedKey = apiKey?.trim();

  if (!trimmedKey) {
    const fallbackTitle = toConciseHeadline(cleanInput, null);
    const description =
      fallbackTitle.toLowerCase() !== cleanInput.toLowerCase() ? cleanInput : '';
    return { title: fallbackTitle, description };
  }

  try {
    const prompt = [
      'You are an assistant for a luxury minimalist client project queue app.',
      'Turn the user\'s task input into a crisp, complete, scannable 4-8 word task title.',
      'Rules:',
      '1. Never cut off mid-sentence or end on a dangling word (like "as", "to", "for", "with").',
      '2. Start with a clear action verb when natural (e.g., "Set up", "Fix", "Add", "Update").',
      '3. Keep key specifics (like an email domain, screen name, or feature) concise.',
      '4. Return ONLY valid JSON: {"title": "..."}',
      '',
      `TASK INPUT: ${cleanInput}`,
      notesText?.trim() ? `NOTES: ${notesText.trim()}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const fullText = await callGeminiJson(prompt, trimmedKey);
    const jsonMatch = fullText?.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as { title?: string };
      const generated = parsed.title?.trim();
      if (generated) {
        const description =
          generated.toLowerCase() !== cleanInput.toLowerCase() ? cleanInput : '';
        return { title: generated.slice(0, 90), description };
      }
    }
  } catch {
    // fall through to clean local fallback
  }

  const fallbackTitle = toConciseHeadline(cleanInput, null);
  const description =
    fallbackTitle.toLowerCase() !== cleanInput.toLowerCase() ? cleanInput : '';
  return { title: fallbackTitle, description };
}

function fallbackSummarizeDescription(params: {
  title: string;
  rawInput: string;
  notesText?: string | null;
  comments: Array<{ authorName: string; author: string; body: string }>;
}): string {
  const cleanLine = (s: string) =>
    s
      .split(/\n+/)
      .map((l) => l.replace(/^[-•*\d.)\s]+/, '').trim())
      .filter(Boolean)
      .join(' · ')
      .replace(/\s+/g, ' ')
      .trim();

  const parts: string[] = [];
  if (params.notesText?.trim()) {
    parts.push(cleanLine(params.notesText));
  } else if (
    params.rawInput.trim() &&
    params.rawInput.trim().toLowerCase() !== params.title.trim().toLowerCase()
  ) {
    parts.push(cleanLine(params.rawInput));
  }

  const textComments = params.comments.filter((c) => c.body.trim().length > 0);
  if (textComments.length > 0) {
    const latest = textComments[textComments.length - 1];
    const latestClean = cleanLine(latest.body);
    if (!parts.some((p) => p.toLowerCase().includes(latestClean.toLowerCase().slice(0, 24)))) {
      parts.push(`${latest.authorName}: ${latestClean}`);
    }
  }

  const combined = parts.join(' — ').trim();
  if (!combined) return '';
  if (combined.length <= 160) return combined;
  return `${combined.slice(0, 157).replace(/\s+\S*$/, '')}…`;
}

/**
 * Generates a brief, concise 1-sentence summary of a task's notes and conversation comments.
 */
export async function summarizeTaskDescription(
  params: {
    title: string;
    rawInput: string;
    notesText?: string | null;
    comments: Array<{ authorName: string; author: string; body: string }>;
  },
  apiKey?: string,
): Promise<string> {
  const hasNotes = Boolean(params.notesText?.trim());
  const textComments = params.comments.filter((c) => c.body.trim().length > 0);
  if (!hasNotes && textComments.length === 0) {
    return fallbackSummarizeDescription(params);
  }

  const trimmedKey = apiKey?.trim();
  if (!trimmedKey) {
    return fallbackSummarizeDescription(params);
  }

  try {
    const commentsBlock = textComments
      .map((c) => `- ${c.authorName} (${c.author}): ${c.body.trim()}`)
      .join('\n');

    const prompt = [
      'You are summarizing a task card for a sleek, minimalist project queue app.',
      'Write a single brief, concise summary (1 sentence, max 140 characters) synthesizing the task notes and comments below.',
      'Rules:',
      '1. Focus on the latest agreed plan, key requirements, or current status.',
      '2. Do not repeat the task title verbatim if unnecessary; add useful context.',
      '3. No markdown, no bullet points, no quotes.',
      '4. Return ONLY valid JSON: {"description": "..."}',
      '',
      `TASK TITLE: ${params.title}`,
      params.rawInput.trim() ? `ORIGINAL REQUEST: ${params.rawInput.trim()}` : '',
      hasNotes ? `TASK NOTES:\n${params.notesText!.trim()}` : '',
      commentsBlock ? `COMMENTS:\n${commentsBlock}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const fullText = await callGeminiJson(prompt, trimmedKey);
    const jsonMatch = fullText?.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as { description?: string };
      const summary = parsed.description?.trim();
      if (summary) {
        return summary.slice(0, 180);
      }
    }
  } catch {
    // fall through to clean local summary
  }

  return fallbackSummarizeDescription(params);
}
