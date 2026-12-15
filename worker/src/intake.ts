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
  return words.length > 8 ? words.slice(0, 8).join(' ') : clean;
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

    const response = await fetch('https://generativelanguage.googleapis.com/v1/interactions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': trimmedKey,
      },
      body: JSON.stringify({
        model: 'gemini-4-hydrogen',
        input: prompt,
        store: false,
      }),
    });

    if (!response.ok) {
      return fallbackAnalyze(rawInput, existingOpen);
    }

    const data = (await response.json()) as {
      outputs?: Array<{ text?: string }>;
      steps?: Array<{
        type?: string;
        content?: Array<{ type?: string; text?: string }>;
      }>;
    };

    const textParts: string[] = [];
    if (Array.isArray(data.steps)) {
      for (const step of data.steps) {
        if (step.type === 'model_output' && Array.isArray(step.content)) {
          for (const part of step.content) {
            if (part.type === 'text' && part.text) textParts.push(part.text);
          }
        }
      }
    }
    if (textParts.length === 0 && Array.isArray(data.outputs)) {
      for (const out of data.outputs) {
        if (out.text) textParts.push(out.text);
      }
    }

    const fullText = textParts.join('\n').trim();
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
  const candidate = toConciseHeadline(firstLine.split(/[.!?]/)[0] || firstLine, null);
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

    const response = await fetch('https://generativelanguage.googleapis.com/v1/interactions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': trimmedKey,
      },
      body: JSON.stringify({
        model: 'gemini-4-hydrogen',
        input: prompt,
        store: false,
      }),
    });

    if (!response.ok) {
      return fallbackSuggestTitle(currentTitle, trimmedNotes);
    }

    const data = (await response.json()) as {
      outputs?: Array<{ text?: string }>;
      steps?: Array<{
        type?: string;
        content?: Array<{ type?: string; text?: string }>;
      }>;
    };

    const textParts: string[] = [];
    if (Array.isArray(data.steps)) {
      for (const step of data.steps) {
        if (step.type === 'model_output' && Array.isArray(step.content)) {
          for (const part of step.content) {
            if (part.type === 'text' && part.text) textParts.push(part.text);
          }
        }
      }
    }
    if (textParts.length === 0 && Array.isArray(data.outputs)) {
      for (const out of data.outputs) {
        if (out.text) textParts.push(out.text);
      }
    }

    const fullText = textParts.join('\n').trim();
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
