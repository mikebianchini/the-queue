import type { ItemStatus, QueueItem } from '../../src/types/queue';

/**
 * Per-client MCP endpoint: /mcp/c/<slug>/<key>
 *
 * Meant to be added as a custom connector in that client's own Claude project, so a
 * thread working on a Queue task can read the latest client notes, reply to the
 * client, and move the task. Every tool is locked to one workspace slug.
 */
export interface ClientMcpHandlers {
  listItems: (status?: ItemStatus) => Promise<QueueItem[]>;
  getItem: (id: string) => Promise<QueueItem | null>;
  updateStatus: (id: string, status: ItemStatus) => Promise<QueueItem | null>;
  addBuilderNote: (id: string, body: string) => Promise<QueueItem | null>;
}

const STATUSES: ItemStatus[] = ['later', 'building', 'on_hold', 'future', 'done'];
const SUPPORTED_PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];

/** Worker secret holding a client's MCP link key, e.g. QUEUE_MCP_KEY_GFUCHSELITE */
export function mcpKeySecretName(slug: string): string {
  return `QUEUE_MCP_KEY_${slug.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;
}

/** Constant-time string compare so the key can't be guessed by timing. */
export function keysMatch(given: string, expected: string): boolean {
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

/** Trim a task to what Claude needs; image data URLs are replaced with a marker. */
function forClaude(item: QueueItem) {
  return {
    id: item.id,
    title: item.title,
    description: item.description,
    taskNotes: item.notesText ?? null,
    taskNoteImageCount: item.notesImages?.length ?? 0,
    originalClientNote: item.rawInput,
    status: item.status,
    category: item.category,
    hasScreenshot: Boolean(item.screenshotUrl),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    comments: (item.notes ?? []).map((n) => ({
      from: n.author === 'builder' ? `${n.authorName} (builder)` : `${n.authorName} (client)`,
      body: n.body,
      hasImage: Boolean(n.imageUrl),
      at: n.createdAt,
    })),
  };
}

function tools(clientName: string) {
  return [
    {
      name: 'list_tasks',
      description: `List ${clientName}'s tasks in The Queue, with their conversation notes. Without a status it returns open tasks only (Up Next and Building Now); pass status "done" for shipped ones.`,
      inputSchema: {
        type: 'object',
        properties: { status: { type: 'string', enum: STATUSES } },
      },
    },
    {
      name: 'get_task',
      description: `Read one ${clientName} task with its full, latest conversation notes. Use the Queue Item ID from the task prompt. Call this before finishing work to catch notes the client added after the task was sent.`,
      inputSchema: {
        type: 'object',
        required: ['itemId'],
        properties: { itemId: { type: 'string', description: 'The Queue Item ID.' } },
      },
    },
    {
      name: 'reply_to_client',
      description: `Post a reply on a ${clientName} task. The client sees it in their Queue app, from Mike. Keep it short, plain and client-friendly.`,
      inputSchema: {
        type: 'object',
        required: ['itemId', 'body'],
        properties: {
          itemId: { type: 'string', description: 'The Queue Item ID.' },
          body: { type: 'string', description: 'The reply text the client will read.' },
        },
      },
    },
    {
      name: 'set_task_status',
      description: `Move a ${clientName} task to "later" (Up Next), "building" (Building Now), or "done" (Shipped).`,
      inputSchema: {
        type: 'object',
        required: ['itemId', 'status'],
        properties: {
          itemId: { type: 'string', description: 'The Queue Item ID.' },
          status: { type: 'string', enum: STATUSES },
        },
      },
    },
  ];
}

function rpcResult(id: unknown, result: unknown): Response {
  return Response.json({ jsonrpc: '2.0', id, result });
}

function rpcError(id: unknown, code: number, message: string): Response {
  return Response.json({ jsonrpc: '2.0', id, error: { code, message } });
}

function toolText(id: unknown, value: unknown, isError = false): Response {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  return rpcResult(id, { content: [{ type: 'text', text }], isError });
}

export async function handleClientMcpRequest(
  request: Request,
  clientName: string,
  handlers: ClientMcpHandlers,
): Promise<Response> {
  if (request.method !== 'POST') {
    // Stateless server: no SSE stream to offer.
    return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } });
  }

  const payload = (await request.json().catch(() => null)) as {
    id?: string | number | null;
    method?: string;
    params?: { name?: string; arguments?: Record<string, unknown>; protocolVersion?: string };
  } | null;

  if (!payload || typeof payload.method !== 'string') {
    return rpcError(null, -32700, 'Parse error');
  }

  // Notifications (no id) get no body.
  if (payload.id === undefined || payload.method.startsWith('notifications/')) {
    return new Response(null, { status: 202 });
  }

  const id = payload.id;

  switch (payload.method) {
    case 'initialize': {
      const requested = payload.params?.protocolVersion;
      return rpcResult(id, {
        protocolVersion:
          requested && SUPPORTED_PROTOCOLS.includes(requested) ? requested : SUPPORTED_PROTOCOLS[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'the-queue', version: '1.1.0' },
        instructions: `Tools for ${clientName}'s tasks in The Queue. Check get_task for new client notes before you finish a task, and use reply_to_client to tell the client what changed.`,
      });
    }
    case 'ping':
      return rpcResult(id, {});
    case 'tools/list':
      return rpcResult(id, { tools: tools(clientName) });
    case 'tools/call':
      break;
    default:
      return rpcError(id, -32601, `Method not found: ${payload.method}`);
  }

  const name = payload.params?.name;
  const args = payload.params?.arguments ?? {};
  const itemId = typeof args.itemId === 'string' ? args.itemId.trim() : '';
  const notFound = () => toolText(id, `No ${clientName} task with id "${itemId}".`, true);

  if (name === 'list_tasks') {
    const status = STATUSES.includes(args.status as ItemStatus) ? (args.status as ItemStatus) : undefined;
    const items = await handlers.listItems(status);
    return toolText(id, (status ? items : items.filter((i) => i.status !== 'done')).map(forClaude));
  }

  if (name === 'get_task') {
    const item = await handlers.getItem(itemId);
    return item ? toolText(id, forClaude(item)) : notFound();
  }

  if (name === 'reply_to_client') {
    const body = typeof args.body === 'string' ? args.body.trim() : '';
    if (!body) return toolText(id, 'body is required', true);
    const item = await handlers.addBuilderNote(itemId, body);
    return item ? toolText(id, 'Reply posted.') : notFound();
  }

  if (name === 'set_task_status') {
    if (!STATUSES.includes(args.status as ItemStatus)) {
      return toolText(id, 'status must be later, building, or done', true);
    }
    const item = await handlers.updateStatus(itemId, args.status as ItemStatus);
    return item ? toolText(id, `Task moved to ${item.status}.`) : notFound();
  }

  return rpcError(id, -32602, `Unknown tool: ${String(name)}`);
}
