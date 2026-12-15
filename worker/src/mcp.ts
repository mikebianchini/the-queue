import type { ItemStatus, QueueItem, Workspace } from '../../src/types/queue';

export interface McpHandlers {
  listQueue: (workspaceSlug?: string, status?: ItemStatus) => Promise<{ workspaces: Workspace[]; items: QueueItem[] }>;
  updateItemStatus: (id: string, status: ItemStatus) => Promise<QueueItem | null>;
  addBuilderNote: (itemId: string, body: string, authorName?: string) => Promise<QueueItem | null>;
}

const QUEUE_MCP_TOOLS = [
  {
    name: 'list_queue',
    description: 'List client workspaces and tasks in The Queue. Filter optionally by workspaceSlug (e.g. "gfuchselite") and status ("later", "building", "on_hold", "future", or "done").',
    inputSchema: {
      type: 'object',
      properties: {
        workspaceSlug: { type: 'string', description: 'Client workspace slug (e.g. gfuchselite).' },
        status: { type: 'string', enum: ['later', 'building', 'on_hold', 'future', 'done'] },
      },
    },
  },
  {
    name: 'update_item_status',
    description: 'Move a task between "later" (Up Next), "building" (Building Now), "on_hold" (On Hold), "future" (Future), and "done" (Shipped).',
    inputSchema: {
      type: 'object',
      required: ['id', 'status'],
      properties: {
        id: { type: 'string', description: 'The Queue item ID.' },
        status: { type: 'string', enum: ['later', 'building', 'on_hold', 'future', 'done'] },
      },
    },
  },
  {
    name: 'add_builder_note',
    description: 'Post a conversational reply from the builder onto a task thread so the client sees it in their mobile sheet.',
    inputSchema: {
      type: 'object',
      required: ['itemId', 'body'],
      properties: {
        itemId: { type: 'string', description: 'The Queue item ID.' },
        body: { type: 'string', description: 'The reply message text.' },
        authorName: { type: 'string', description: 'Optional builder display name (defaults to Mike).' },
      },
    },
  },
];

export async function handleMcpRequest(
  request: Request,
  handlers: McpHandlers,
): Promise<Response> {
  const payload = (await request.json().catch(() => ({}))) as {
    jsonrpc?: string;
    id?: string | number | null;
    method?: string;
    params?: {
      name?: string;
      arguments?: Record<string, unknown>;
    };
  };

  const id = payload.id ?? null;

  if (payload.method === 'initialize') {
    return Response.json({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'the-queue-mcp', version: '1.0.0' },
      },
    });
  }

  if (payload.method === 'tools/list') {
    return Response.json({
      jsonrpc: '2.0',
      id,
      result: { tools: QUEUE_MCP_TOOLS },
    });
  }

  if (payload.method === 'tools/call') {
    const toolName = payload.params?.name;
    const args = payload.params?.arguments ?? {};

    if (toolName === 'list_queue') {
      const data = await handlers.listQueue(
        typeof args.workspaceSlug === 'string' ? args.workspaceSlug : undefined,
        typeof args.status === 'string' ? (args.status as ItemStatus) : undefined,
      );
      return Response.json({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
        },
      });
    }

    if (toolName === 'update_item_status') {
      const updated = await handlers.updateItemStatus(
        String(args.id ?? ''),
        String(args.status ?? 'later') as ItemStatus,
      );
      return Response.json({
        jsonrpc: '2.0',
        id,
        result: {
          content: [
            {
              type: 'text',
              text: updated
                ? JSON.stringify(updated, null, 2)
                : 'Item not found',
            },
          ],
          isError: !updated,
        },
      });
    }

    if (toolName === 'add_builder_note') {
      const updated = await handlers.addBuilderNote(
        String(args.itemId ?? ''),
        String(args.body ?? ''),
        typeof args.authorName === 'string' ? args.authorName : undefined,
      );
      return Response.json({
        jsonrpc: '2.0',
        id,
        result: {
          content: [
            {
              type: 'text',
              text: updated
                ? JSON.stringify(updated, null, 2)
                : 'Item not found',
            },
          ],
          isError: !updated,
        },
      });
    }

    return Response.json(
      {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Unknown tool: ${String(toolName)}` },
      },
      { status: 400 },
    );
  }

  return Response.json({
    jsonrpc: '2.0',
    id,
    result: {
      status: 'ok',
      server: 'the-queue-mcp',
      tools: QUEUE_MCP_TOOLS.map((t) => t.name),
    },
  });
}
