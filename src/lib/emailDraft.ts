import type { QueueItem, Workspace } from '../types/queue';
import { formatDateTime, parseTimestamp } from './dateTime';
import { STATUS_META } from './taskMeta';

export const EMAIL_REGEX = /^[^\s@<>",;:]+@[^\s@<>",;:]+\.[^\s@<>",;:]{2,}$/;
const MAX_EMAILS = 20;
const MAX_EMAIL_LENGTH = 254;
const MAX_MAILTO_BODY_LENGTH = 1800;

export function parseEmailList(input: string | string[] | null | undefined): {
  valid: string[];
  invalid: string[];
} {
  const tokens: string[] = [];
  if (Array.isArray(input)) {
    for (const entry of input) {
      if (typeof entry !== 'string') continue;
      tokens.push(...entry.split(/(?:[,;]|\r?\n)+/));
    }
  } else if (typeof input === 'string') {
    tokens.push(...input.split(/(?:[,;]|\r?\n)+/));
  }

  const valid: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();

  for (const rawToken of tokens) {
    const trimmed = rawToken.trim();
    if (!trimmed) continue;

    if (/[\r\n]/.test(trimmed)) {
      invalid.push(trimmed);
      continue;
    }

    // Support "Display Name <email@domain.com>" format
    let candidate = trimmed;
    const angleMatch = trimmed.match(/^[^<>]*<([^<>]+)>$/);
    if (angleMatch) {
      candidate = angleMatch[1].trim();
    }

    const normalized = candidate.toLowerCase();
    if (
      normalized.length > MAX_EMAIL_LENGTH ||
      /[\r\n]/.test(normalized) ||
      !EMAIL_REGEX.test(normalized)
    ) {
      invalid.push(trimmed);
      continue;
    }

    if (!seen.has(normalized)) {
      seen.add(normalized);
      if (valid.length < MAX_EMAILS) {
        valid.push(normalized);
      }
    }
  }

  return { valid, invalid };
}

export function isValidSingleEmail(raw: string): boolean {
  const { valid, invalid } = parseEmailList(raw);
  return invalid.length === 0 && valid.length === 1;
}

export function buildClientQueueUrl(baseUrl: string, workspaceSlug: string): string {
  return `${baseUrl.replace(/\/$/, '')}/?w=${encodeURIComponent(workspaceSlug)}`;
}

export function buildTaskEmailDraft(params: {
  item: QueueItem;
  workspace?: Workspace;
  baseUrl: string;
  customMessage?: string;
  formatTime?: (iso?: string | null) => string;
}): { subject: string; body: string } {
  const { item, workspace, baseUrl, customMessage, formatTime } = params;
  const wsName = workspace?.name || item.workspaceSlug;
  const fmt = formatTime ?? formatDateTime;
  const statusLabel = STATUS_META[item.status]?.label ?? item.status;

  let subject: string;
  switch (item.status) {
    case 'done':
      subject = `Shipped: ${item.title} · ${wsName}`;
      break;
    case 'building':
      subject = `Started work: ${item.title} · ${wsName}`;
      break;
    case 'on_hold':
      subject = `On hold: ${item.title} · ${wsName}`;
      break;
    default:
      subject = `Update: ${item.title} · ${wsName}`;
      break;
  }

  const lines: string[] = [`Hi ${wsName},`, ''];

  if (customMessage && customMessage.trim()) {
    lines.push(customMessage.trim(), '');
  } else if (item.status === 'done') {
    lines.push('Quick update — this task has been shipped:', '');
  } else if (item.status === 'building') {
    lines.push('Quick update — work is now underway on this task:', '');
  } else if (item.status === 'on_hold') {
    lines.push('Quick update — this task is currently on hold:', '');
  } else {
    lines.push('Quick update on your task:', '');
  }

  lines.push(`${item.title}`);
  lines.push(`Status: ${statusLabel}`);

  const trimmedDesc = item.description?.trim() ?? '';
  if (trimmedDesc && trimmedDesc.toLowerCase() !== item.title.trim().toLowerCase()) {
    lines.push('', trimmedDesc);
  }

  const timelineLines: string[] = [];
  if (item.createdAt) timelineLines.push(`• Requested: ${fmt(item.createdAt)}`);
  if (item.startedAt) timelineLines.push(`• Started: ${fmt(item.startedAt)}`);
  if (item.completedAt) timelineLines.push(`• Shipped: ${fmt(item.completedAt)}`);
  if (timelineLines.length > 0) {
    lines.push('', 'Timeline:', ...timelineLines);
  }

  const queueUrl = buildClientQueueUrl(baseUrl, item.workspaceSlug);
  lines.push('', `View in your queue: ${queueUrl}`);

  return { subject, body: lines.join('\n') };
}

export function buildClientDigestDraft(params: {
  workspace: Workspace;
  items: QueueItem[];
  baseUrl: string;
  customMessage?: string;
  formatTime?: (iso?: string | null) => string;
}): { subject: string; body: string } {
  const { workspace, items, baseUrl, customMessage, formatTime } = params;
  const fmt = formatTime ?? formatDateTime;

  const building = items.filter((i) => i.status === 'building');
  const shipped = items
    .filter((i) => i.status === 'done')
    .sort((a, b) => {
      const msA = parseTimestamp(a.completedAt ?? a.updatedAt)?.getTime() ?? 0;
      const msB = parseTimestamp(b.completedAt ?? b.updatedAt)?.getTime() ?? 0;
      return msB - msA;
    })
    .slice(0, 5);
  const upNext = items
    .filter((i) => i.status === 'later')
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .slice(0, 5);

  const subject = `Queue Update · ${workspace.name}`;
  const lines: string[] = [`Hi ${workspace.name},`, ''];

  if (customMessage && customMessage.trim()) {
    lines.push(customMessage.trim(), '');
  } else {
    lines.push("Here's the latest snapshot of your project queue:", '');
  }

  if (building.length > 0) {
    lines.push('Building Now:');
    for (const item of building) {
      const stamp = item.startedAt ? ` (started ${fmt(item.startedAt)})` : '';
      lines.push(`• ${item.title}${stamp}`);
    }
    lines.push('');
  }

  if (shipped.length > 0) {
    lines.push('Recently Shipped:');
    for (const item of shipped) {
      const stamp = item.completedAt ? ` (shipped ${fmt(item.completedAt)})` : '';
      lines.push(`• ${item.title}${stamp}`);
    }
    lines.push('');
  }

  if (upNext.length > 0) {
    lines.push('Up Next:');
    for (const item of upNext) {
      lines.push(`• ${item.title}`);
    }
    lines.push('');
  }

  if (building.length === 0 && shipped.length === 0 && upNext.length === 0) {
    lines.push('Your queue is all clear right now.', '');
  }

  const queueUrl = buildClientQueueUrl(baseUrl, workspace.slug);
  lines.push(`View your full queue: ${queueUrl}`);

  return { subject, body: lines.join('\n') };
}

export function buildMailtoUrl(params: {
  to: string[];
  subject: string;
  body: string;
}): string {
  const { to, subject, body } = params;
  const safeBody =
    body.length > MAX_MAILTO_BODY_LENGTH
      ? `${body.slice(0, MAX_MAILTO_BODY_LENGTH - 1).trimEnd()}…`
      : body;
  const recipients = to.map((email) => email.trim()).filter(Boolean).join(',');
  return `mailto:${recipients}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(safeBody)}`;
}
