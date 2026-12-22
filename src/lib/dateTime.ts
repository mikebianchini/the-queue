import type { QueueItem, TaskEvent } from '../types/queue';

/**
 * Safari-safe UTC timestamp parser.
 * Normalizes SQLite `YYYY-MM-DD HH:MM:SS` strings to ISO-8601 UTC (`T...Z`).
 */
export function parseTimestamp(raw?: string | null): Date | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)
    ? `${trimmed.replace(' ', 'T')}Z`
    : trimmed;
  const dt = new Date(normalized);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

/**
 * Exact local date + time: "Dec 22, 1:45 PM" (includes year if not current year).
 */
export function formatDateTime(raw?: string | null): string {
  const dt = parseTimestamp(raw);
  if (!dt) return '';
  const now = new Date();
  const sameYear = dt.getFullYear() === now.getFullYear();
  return dt.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * Compact local date + time: "Today, 1:45 PM", "Yesterday, 1:45 PM", or "Dec 22, 1:45 PM".
 */
export function formatCompactDateTime(raw?: string | null): string {
  const dt = parseTimestamp(raw);
  if (!dt) return '';
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetStart = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
  const diffDays = Math.round((todayStart - targetStart) / 86_400_000);
  const time = dt.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });

  if (diffDays === 0) return `Today, ${time}`;
  if (diffDays === 1) return `Yesterday, ${time}`;
  return formatDateTime(raw);
}

/**
 * Compact duration between two timestamps: "<1m", "18m", "2h 15m", "3d 4h".
 */
export function formatDuration(startRaw?: string | null, endRaw?: string | null): string | null {
  const start = parseTimestamp(startRaw);
  const end = parseTimestamp(endRaw);
  if (!start || !end) return null;
  const diffMs = end.getTime() - start.getTime();
  if (diffMs < 0) return null;

  const totalMins = Math.floor(diffMs / 60_000);
  if (totalMins < 1) return '<1m';
  if (totalMins < 60) return `${totalMins}m`;

  const totalHours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (totalHours < 24) {
    return mins > 0 ? `${totalHours}h ${mins}m` : `${totalHours}h`;
  }

  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
}

export type TimelineTone = 'emerald' | 'amber' | 'indigo' | 'sky' | 'slate';

export interface TimelineEntry {
  id: string;
  label: string;
  detail: string | null;
  tone: TimelineTone;
  createdAt: string;
  kind: 'created' | 'started' | 'paused' | 'future' | 'queued' | 'shipped' | 'dispatched' | 'emailed';
}

function mapEventToEntry(
  event: TaskEvent,
  audience: 'admin' | 'client',
  seenBuilding: boolean,
): TimelineEntry | null {
  const detail = audience === 'admin' ? (event.detail ?? null) : null;

  if (event.type === 'dispatched') {
    if (audience === 'client') return null;
    return {
      id: event.id,
      label: event.detail?.trim() || 'Dispatched to agent',
      detail: null,
      tone: 'indigo',
      createdAt: event.createdAt,
      kind: 'dispatched',
    };
  }

  if (event.type === 'emailed') {
    if (audience === 'client') return null;
    return {
      id: event.id,
      label: 'Emailed client',
      detail: event.detail?.trim() || null,
      tone: 'sky',
      createdAt: event.createdAt,
      kind: 'emailed',
    };
  }

  if (event.type === 'created') {
    const label =
      audience === 'client'
        ? event.toStatus === 'building'
          ? 'Added & started work'
          : event.toStatus === 'done'
            ? 'Added as shipped'
            : 'Requested'
        : event.actor === 'client'
          ? 'Submitted by client'
          : event.toStatus === 'building'
            ? 'Created & started work'
            : event.toStatus === 'done'
              ? 'Created as shipped'
              : 'Created';

    return {
      id: event.id,
      label,
      detail,
      tone: event.toStatus === 'building' || event.toStatus === 'done' ? 'emerald' : 'slate',
      createdAt: event.createdAt,
      kind: event.toStatus === 'done' ? 'shipped' : event.toStatus === 'building' ? 'started' : 'created',
    };
  }

  // status_changed
  switch (event.toStatus) {
    case 'building':
      return {
        id: event.id,
        label: seenBuilding ? 'Resumed work' : 'Started work',
        detail,
        tone: 'emerald',
        createdAt: event.createdAt,
        kind: 'started',
      };
    case 'done':
      return {
        id: event.id,
        label: 'Shipped',
        detail,
        tone: 'emerald',
        createdAt: event.createdAt,
        kind: 'shipped',
      };
    case 'on_hold':
      return {
        id: event.id,
        label: 'Put on hold',
        detail,
        tone: 'amber',
        createdAt: event.createdAt,
        kind: 'paused',
      };
    case 'future':
      return {
        id: event.id,
        label: 'Moved to Future',
        detail,
        tone: 'indigo',
        createdAt: event.createdAt,
        kind: 'future',
      };
    case 'later':
    default:
      return {
        id: event.id,
        label: event.fromStatus === 'done' ? 'Reopened to Up Next' : 'Moved to Up Next',
        detail,
        tone: 'slate',
        createdAt: event.createdAt,
        kind: 'queued',
      };
  }
}

export function buildTaskTimeline(
  item: QueueItem,
  audience: 'admin' | 'client',
): TimelineEntry[] {
  const events: TaskEvent[] = [...(item.events ?? [])];

  // Synthesize baseline milestones for legacy tasks created before item_events existed
  if (!events.some((e) => e.type === 'created') && item.createdAt) {
    events.push({
      id: `synth-created-${item.id}`,
      type: 'created',
      toStatus:
        item.status === 'building' && item.startedAt === item.createdAt
          ? 'building'
          : 'later',
      actor: 'client',
      createdAt: item.createdAt,
    });
  }

  const hasBuildingEvent = events.some(
    (e) =>
      (e.type === 'created' || e.type === 'status_changed') &&
      e.toStatus === 'building',
  );
  if (item.startedAt && !hasBuildingEvent) {
    const createdEvent = events.find((e) => e.type === 'created');
    const matchesCreatedBuilding =
      createdEvent?.toStatus === 'building' && createdEvent.createdAt === item.startedAt;
    if (!matchesCreatedBuilding) {
      events.push({
        id: `synth-started-${item.id}`,
        type: 'status_changed',
        fromStatus: 'later',
        toStatus: 'building',
        actor: 'builder',
        createdAt: item.startedAt,
      });
    }
  }

  const hasDoneEvent = events.some(
    (e) =>
      (e.type === 'created' || e.type === 'status_changed') &&
      e.toStatus === 'done',
  );
  if (item.completedAt && !hasDoneEvent) {
    events.push({
      id: `synth-done-${item.id}`,
      type: 'status_changed',
      fromStatus: item.startedAt ? 'building' : 'later',
      toStatus: 'done',
      actor: 'builder',
      createdAt: item.completedAt,
    });
  }

  // Sort chronologically ascending (stable order for ties: created first)
  events.sort((a, b) => {
    const msA = parseTimestamp(a.createdAt)?.getTime() ?? 0;
    const msB = parseTimestamp(b.createdAt)?.getTime() ?? 0;
    if (msA !== msB) return msA - msB;
    if (a.type === 'created' && b.type !== 'created') return -1;
    if (b.type === 'created' && a.type !== 'created') return 1;
    return 0;
  });

  const entries: TimelineEntry[] = [];
  let seenBuilding = false;
  for (const ev of events) {
    const entry = mapEventToEntry(ev, audience, seenBuilding);
    if (!entry) continue;
    if (entry.kind === 'started') {
      seenBuilding = true;
    }
    entries.push(entry);
  }

  return entries;
}

export function getTimelineDurationBadge(
  item: QueueItem,
  nowIso: string = new Date().toISOString(),
): string | null {
  if (item.status === 'done' && item.completedAt) {
    if (item.startedAt) {
      const startMs = parseTimestamp(item.startedAt)?.getTime() ?? null;
      const endMs = parseTimestamp(item.completedAt)?.getTime() ?? null;
      if (startMs !== null && endMs !== null && startMs < endMs) {
        const dur = formatDuration(item.startedAt, item.completedAt);
        if (dur) return `Built in ${dur}`;
      }
    }
    const totalDur = formatDuration(item.createdAt, item.completedAt);
    return totalDur ? `Shipped in ${totalDur}` : null;
  }

  if (item.status === 'building' && item.startedAt) {
    const activeDur = formatDuration(item.startedAt, nowIso);
    return activeDur ? `Active · ${activeDur}` : null;
  }

  return null;
}
