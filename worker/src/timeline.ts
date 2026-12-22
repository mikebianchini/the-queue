import type { ItemStatus, TaskEvent, TaskEventActor, TaskEventType } from '../../src/types/queue';

interface ItemEventRow {
  id: string;
  item_id: string;
  event_type: TaskEventType;
  from_status: ItemStatus | null;
  to_status: ItemStatus | null;
  actor: TaskEventActor;
  detail: string | null;
  created_at: string;
}

let timelineTablesReady = false;

export async function ensureTimelineTables(db: D1Database): Promise<void> {
  if (timelineTablesReady) return;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS item_events (
          id TEXT PRIMARY KEY,
          item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
          event_type TEXT NOT NULL,
          from_status TEXT,
          to_status TEXT,
          actor TEXT NOT NULL DEFAULT 'builder',
          detail TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
      )
      .run();
    await db
      .prepare(
        `CREATE INDEX IF NOT EXISTS idx_item_events_item_created
          ON item_events (item_id, created_at ASC)`,
      )
      .run();
    timelineTablesReady = true;
  } catch (err) {
    timelineTablesReady = false;
    throw err;
  }
}

function mapEventRow(row: ItemEventRow): TaskEvent {
  return {
    id: row.id,
    type: row.event_type,
    fromStatus: row.from_status,
    toStatus: row.to_status,
    actor: row.actor,
    detail: row.detail,
    createdAt: row.created_at,
  };
}

export async function recordTaskEvent(
  db: D1Database,
  params: {
    itemId: string;
    type: TaskEventType;
    fromStatus?: ItemStatus | null;
    toStatus?: ItemStatus | null;
    actor: TaskEventActor;
    detail?: string | null;
    createdAt?: string;
  },
): Promise<TaskEvent> {
  await ensureTimelineTables(db);
  const id = `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const createdAt = params.createdAt ?? new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO item_events (id, item_id, event_type, from_status, to_status, actor, detail, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      params.itemId,
      params.type,
      params.fromStatus ?? null,
      params.toStatus ?? null,
      params.actor,
      params.detail ?? null,
      createdAt,
    )
    .run();

  return {
    id,
    type: params.type,
    fromStatus: params.fromStatus ?? null,
    toStatus: params.toStatus ?? null,
    actor: params.actor,
    detail: params.detail ?? null,
    createdAt,
  };
}

export async function loadEventsByItem(
  db: D1Database,
  itemId?: string,
): Promise<Map<string, TaskEvent[]>> {
  await ensureTimelineTables(db);
  const rows = itemId
    ? await db
        .prepare('SELECT * FROM item_events WHERE item_id = ? ORDER BY created_at ASC')
        .bind(itemId)
        .all<ItemEventRow>()
    : await db
        .prepare('SELECT * FROM item_events ORDER BY created_at ASC')
        .all<ItemEventRow>();

  const map = new Map<string, TaskEvent[]>();
  for (const row of rows.results ?? []) {
    const list = map.get(row.item_id) ?? [];
    list.push(mapEventRow(row));
    map.set(row.item_id, list);
  }
  return map;
}

export async function loadEarliestDispatchesByItem(
  db: D1Database,
  itemId?: string,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  try {
    const rows = itemId
      ? await db
          .prepare(
            `SELECT item_id, MIN(created_at) as earliest_at
             FROM agent_dispatches
             WHERE item_id = ? AND status = 'dispatched'
             GROUP BY item_id`,
          )
          .bind(itemId)
          .all<{ item_id: string; earliest_at: string | null }>()
      : await db
          .prepare(
            `SELECT item_id, MIN(created_at) as earliest_at
             FROM agent_dispatches
             WHERE status = 'dispatched'
             GROUP BY item_id`,
          )
          .all<{ item_id: string; earliest_at: string | null }>();

    for (const row of rows.results ?? []) {
      if (row.earliest_at) {
        map.set(row.item_id, row.earliest_at);
      }
    }
  } catch {
    // Gracefully skip if agent_dispatches doesn't exist in an older/test DB
  }
  return map;
}

function toTimestampMs(raw?: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)
    ? `${trimmed.replace(' ', 'T')}Z`
    : trimmed;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? null : ms;
}

export function deriveStartedAt(
  row: {
    status: ItemStatus;
    created_at: string;
    updated_at: string;
    completed_at: string | null;
  },
  events: TaskEvent[],
  earliestDispatchAt?: string | null,
): string | null {
  const firstBuildingEvent = events.find(
    (e) =>
      (e.type === 'status_changed' || e.type === 'created') &&
      e.toStatus === 'building',
  );
  if (firstBuildingEvent) {
    return firstBuildingEvent.createdAt;
  }

  if (earliestDispatchAt) {
    const dispatchMs = toTimestampMs(earliestDispatchAt);
    const completedMs = toTimestampMs(row.completed_at);
    if (
      dispatchMs !== null &&
      (completedMs === null || dispatchMs <= completedMs)
    ) {
      return earliestDispatchAt;
    }
  }

  if (row.status === 'building') {
    return row.updated_at;
  }

  return null;
}
