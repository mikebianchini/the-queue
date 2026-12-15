#!/usr/bin/env node
/**
 * The Queue — Local Mac Agent Bridge
 * Polls Cloudflare D1 (/api/dispatches?status=pending) every 5 seconds.
 * - For `antigravity`: spawns a live Antigravity conversation (via ConversationService if running inside Antigravity, or `agy` CLI).
 * - For `claude_local`: opens a macOS Terminal window running `claude` in the client's bound folder.
 *
 * Usage:
 *   npm run bridge
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const API_BASE = (process.env.QUEUE_API_URL || 'https://the-queue.mikebianchini.workers.dev').replace(/\/$/, '');
const POLL_MS = Number.parseInt(process.env.POLL_MS || '5000', 10);

async function updateDispatch(id, patch) {
  await fetch(`${API_BASE}/api/dispatches/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
}

async function spawnAntigravityChat(dispatch) {
  const lsAddr = process.env.ANTIGRAVITY_LS_ADDRESS;
  const csrf = process.env.ANTIGRAVITY_CSRF_TOKEN;

  if (lsAddr && csrf) {
    const res = await fetch(`http://${lsAddr}/product.v1.ConversationService/CreateConversation`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Connect-Protocol-Version': '1',
        'x-antigravity-csrf-token': csrf,
      },
      body: JSON.stringify({
        title: `Queue: ${dispatch.workspaceSlug}`,
        prompt: [{ text: dispatch.prompt }],
        tags: ['the-queue', dispatch.workspaceSlug],
      }),
    });
    if (!res.ok) {
      throw new Error(`Antigravity CreateConversation HTTP ${res.status}`);
    }
    const data = await res.json();
    return data?.conversation?.id || 'created';
  }

  // Fallback: open macOS Terminal with `agy` in the bound folder
  const folder = dispatch.targetPath || '~';
  const safePrompt = dispatch.prompt.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n+/g, ' ');
  const appleScript = `tell application "Terminal" to do script "cd ${folder} && agy \\"${safePrompt}\\""`;
  await execFileAsync('osascript', ['-e', appleScript]);
  return 'terminal-agy';
}

async function spawnClaudeLocal(dispatch) {
  const folder = dispatch.targetPath || '~';
  const safePrompt = dispatch.prompt.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n+/g, ' ');
  const appleScript = `tell application "Terminal" to do script "cd ${folder} && claude \\"${safePrompt}\\""`;
  await execFileAsync('osascript', ['-e', appleScript]);
  return 'terminal-claude';
}

async function pollOnce() {
  try {
    const res = await fetch(`${API_BASE}/api/dispatches?status=pending`);
    if (!res.ok) return;
    const { dispatches = [] } = await res.json();

    for (const dispatch of dispatches) {
      if (dispatch.agent === 'claude_cloud') continue; // Handled in the cloud by Cloudflare Worker
      console.log(`[Bridge] Processing ${dispatch.agent} dispatch ${dispatch.id} (${dispatch.workspaceSlug})...`);
      try {
        if (dispatch.agent === 'antigravity') {
          await spawnAntigravityChat(dispatch);
        } else if (dispatch.agent === 'claude_local') {
          await spawnClaudeLocal(dispatch);
        }
        await updateDispatch(dispatch.id, { status: 'dispatched' });
        console.log(`[Bridge] ✔ Dispatched ${dispatch.id}`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[Bridge] ✘ Failed ${dispatch.id}:`, msg);
        await updateDispatch(dispatch.id, { status: 'failed', error: msg });
      }
    }
  } catch (err) {
    console.warn('[Bridge] Poll error:', err instanceof Error ? err.message : err);
  }
}

console.log(`[The Queue Bridge] Watching ${API_BASE} every ${POLL_MS / 1000}s...`);
await pollOnce();
setInterval(pollOnce, POLL_MS);
