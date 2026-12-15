import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  RefreshCw,
  Sparkles,
  Terminal,
} from 'lucide-react';
import {
  fetchWorkspaceClaudeStatus,
  type WorkspaceClaudeStatus,
} from '../../lib/api';
import type { Workspace } from '../../types/queue';

const INTAKE_PROMPT =
  'A new client task from The Queue is in the routine-fire-payload block. Treat it as a request from Mike. First rename this thread to the task\'s title from its "# Task:" line. Use The Queue connector: call get_task with the Queue Item ID to check for new client notes before you start and again before you finish, and use reply_to_client to tell the client what changed. Then do the work. When the work is finished and shipped and you are about to resolve this thread, call set_task_status with status "done" for this task first.';

function generateSecretKey(length = 32): string {
  const alphabet =
    'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

function shellSingleQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

interface ClaudeSetupWizardProps {
  workspace: Workspace;
  onBack: () => void;
  onSaveFireUrl: (slug: string, fireUrl: string) => Promise<void>;
}

export const ClaudeSetupWizard: React.FC<ClaudeSetupWizardProps> = ({
  workspace,
  onBack,
  onSaveFireUrl,
}) => {
  const envSlug = workspace.slug.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
  const fireSecretName = `CLAUDE_FIRE_TOKEN_${envSlug}`;
  const mcpSecretName = `QUEUE_MCP_KEY_${envSlug}`;

  const [status, setStatus] = useState<WorkspaceClaudeStatus | null>(null);
  const [checking, setChecking] = useState(true);
  const [fireUrl, setFireUrl] = useState(workspace.claudeFireUrl ?? '');
  const [savingFireUrl, setSavingFireUrl] = useState(false);
  const [fireUrlSavedToast, setFireUrlSavedToast] = useState(false);
  const [fireTokenDraft, setFireTokenDraft] = useState('');
  const [generatedMcpKey, setGeneratedMcpKey] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const checkStatus = useCallback(async () => {
    setChecking(true);
    try {
      const res = await fetchWorkspaceClaudeStatus(workspace.slug);
      setStatus(res);
    } finally {
      setChecking(false);
    }
  }, [workspace.slug]);

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 1800);
  };

  const handleSaveFireUrl = async () => {
    if (!fireUrl.trim() || savingFireUrl) return;
    setSavingFireUrl(true);
    try {
      await onSaveFireUrl(workspace.slug, fireUrl.trim());
      setFireUrlSavedToast(true);
      window.setTimeout(() => setFireUrlSavedToast(false), 1800);
      await checkStatus();
    } finally {
      setSavingFireUrl(false);
    }
  };

  const origin =
    typeof window !== 'undefined' && window.location.origin.startsWith('http')
      ? window.location.origin
      : 'https://the-queue.mikebianchini.workers.dev';

  const connectorUrl = generatedMcpKey
    ? `${origin}/mcp/c/${encodeURIComponent(workspace.slug)}/${generatedMcpKey}`
    : null;

  // Build one clean combined Terminal command when secrets are ready
  const cmdParts: string[] = [];
  if (fireTokenDraft.trim()) {
    cmdParts.push(
      `printf '%s' ${shellSingleQuote(fireTokenDraft.trim())} | npx wrangler secret put ${fireSecretName}`,
    );
  } else if (!status?.hasFireToken) {
    cmdParts.push(`npx wrangler secret put ${fireSecretName}`);
  }
  if (generatedMcpKey) {
    cmdParts.push(
      `printf '%s' ${shellSingleQuote(generatedMcpKey)} | npx wrangler secret put ${mcpSecretName}`,
    );
  } else if (!status?.hasMcpKey) {
    cmdParts.push(`npx wrangler secret put ${mcpSecretName}`);
  }
  const combinedCommand =
    cmdParts.length > 0 ? `cd ~/the-queue && ${cmdParts.join(' && ')}` : null;

  const badge = (ok: boolean, label: string) => (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
        ok
          ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
          : ''
      }`}
      style={
        ok
          ? undefined
          : {
              backgroundColor: 'var(--glass-subtle)',
              color: 'var(--text-tertiary)',
            }
      }
    >
      <span>{ok ? '✓' : '○'}</span>
      <span>{label}</span>
    </span>
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] font-semibold transition-opacity hover:opacity-80"
          style={{ color: 'var(--text-secondary)' }}
        >
          <ArrowLeft size={14} />
          <span>Back to Clients</span>
        </button>

        <button
          type="button"
          onClick={() => void checkStatus()}
          disabled={checking}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold transition-opacity hover:opacity-80 disabled:opacity-50"
          style={{
            backgroundColor: 'var(--glass-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          <RefreshCw size={11} className={checking ? 'animate-spin' : ''} />
          <span>Check Status</span>
        </button>
      </div>

      <div>
        <h3
          className="text-[16px] font-semibold tracking-[-0.015em]"
          style={{ color: 'var(--text-primary)' }}
        >
          Connect {workspace.name} to Claude
        </h3>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {badge(Boolean(status?.hasFireUrl), 'Fire URL')}
          {badge(Boolean(status?.hasFireToken), 'Fire Token Secret')}
          {badge(Boolean(status?.hasMcpKey), 'MCP Key Secret')}
        </div>
      </div>

      {/* Step 1: Scheduled Task + Intake Prompt */}
      <div
        className="space-y-2.5 rounded-[18px] p-3.5"
        style={{
          backgroundColor: 'var(--glass-subtle)',
          border: '1px solid var(--border-hairline)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className="text-[12.5px] font-semibold"
            style={{ color: 'var(--text-primary)' }}
          >
            1 · Create &ldquo;Queue intake&rdquo; scheduled task in Claude
          </span>
          <div className="flex items-center gap-1.5">
            {workspace.claudeProjectUrl && (
              <a
                href={workspace.claudeProjectUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-opacity hover:opacity-80"
                style={{
                  backgroundColor: 'var(--glass-surface-strong)',
                  border: '1px solid var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                <span>Open Project</span>
                <ExternalLink size={10} />
              </a>
            )}
            <button
              type="button"
              onClick={() => void copyText('prompt', INTAKE_PROMPT)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
              style={{
                backgroundColor: 'var(--accent-ink)',
                color: 'var(--accent-ink-fg)',
              }}
            >
              {copiedId === 'prompt' ? <Check size={11} /> : <Copy size={11} />}
              <span>{copiedId === 'prompt' ? 'Copied' : 'Copy Prompt'}</span>
            </button>
          </div>
        </div>

        <ol
          className="list-decimal space-y-1 pl-4 text-[12px] leading-relaxed"
          style={{ color: 'var(--text-secondary)' }}
        >
          <li>
            Open <strong>{workspace.name}&apos;s Claude Code project</strong> on{' '}
            <code>claude.ai</code>.
          </li>
          <li>
            Create a new <strong>Scheduled Task / Routine</strong> (e.g.{' '}
            <code>Queue intake</code>).
          </li>
          <li>
            Paste the copied intake prompt into its{' '}
            <strong>Prompt / Instructions</strong> box.
          </li>
          <li>
            Add an <strong>API trigger</strong> and save — Claude will give you a{' '}
            <strong>Fire URL</strong> and <strong>token</strong>.
          </li>
        </ol>
      </div>

      {/* Step 2: Fire URL + Optional Token + MCP Key Generator */}
      <div
        className="space-y-3 rounded-[18px] p-3.5"
        style={{
          backgroundColor: 'var(--glass-subtle)',
          border: '1px solid var(--border-hairline)',
        }}
      >
        <div
          className="text-[12.5px] font-semibold"
          style={{ color: 'var(--text-primary)' }}
        >
          2 · Save Fire URL &amp; generate MCP key
        </div>

        <div className="space-y-1">
          <label
            className="text-[11px] font-semibold"
            style={{ color: 'var(--text-secondary)' }}
          >
            Claude Fire URL
          </label>
          <div className="flex items-center gap-2">
            <input
              type="url"
              value={fireUrl}
              onChange={(e) => setFireUrl(e.target.value)}
              placeholder="https://api.anthropic.com/v1/routines/.../fire"
              className="min-w-0 flex-1 rounded-[12px] px-3 py-2 text-[12.5px] outline-none"
              style={{
                backgroundColor: 'var(--glass-surface-strong)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-hairline)',
              }}
            />
            <button
              type="button"
              disabled={!fireUrl.trim() || savingFireUrl}
              onClick={() => void handleSaveFireUrl()}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-3 py-2 text-[11.5px] font-semibold disabled:opacity-40"
              style={{
                backgroundColor: 'var(--accent-ink)',
                color: 'var(--accent-ink-fg)',
              }}
            >
              {savingFireUrl ? (
                <Loader2 size={12} className="animate-spin" />
              ) : fireUrlSavedToast ? (
                <Check size={12} />
              ) : null}
              <span>{fireUrlSavedToast ? 'Saved' : 'Save'}</span>
            </button>
          </div>
        </div>

        <div className="space-y-1">
          <label
            className="text-[11px] font-semibold"
            style={{ color: 'var(--text-secondary)' }}
          >
            Fire Token (optional — stays in browser to build 1-paste command)
          </label>
          <input
            type="password"
            value={fireTokenDraft}
            onChange={(e) => setFireTokenDraft(e.target.value)}
            placeholder="Paste token from Claude API trigger (never saved to DB)..."
            className="w-full rounded-[12px] px-3 py-2 text-[12.5px] outline-none"
            style={{
              backgroundColor: 'var(--glass-surface-strong)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-hairline)',
            }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <span className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
            Per-client MCP connector key
          </span>
          <button
            type="button"
            onClick={() => setGeneratedMcpKey(generateSecretKey(32))}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] font-semibold"
            style={{
              backgroundColor: 'var(--glass-surface-strong)',
              border: '1px solid var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          >
            <KeyRound size={12} />
            <span>
              {generatedMcpKey ? 'Regenerate MCP Key' : 'Generate MCP Key'}
            </span>
          </button>
        </div>
      </div>

      {/* Step 3: Run 1-paste Terminal command & add Connector URL */}
      <div
        className="space-y-3 rounded-[18px] p-3.5"
        style={{
          backgroundColor: 'var(--glass-subtle)',
          border: '1px solid var(--border-hairline)',
        }}
      >
        <div
          className="text-[12.5px] font-semibold"
          style={{ color: 'var(--text-primary)' }}
        >
          3 · Save Worker secrets &amp; add Connector in Claude
        </div>

        {combinedCommand ? (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span
                className="inline-flex items-center gap-1 font-medium"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Terminal size={11} />
                Run once in Terminal on your Mac:
              </span>
              <button
                type="button"
                onClick={() => void copyText('cmd', combinedCommand)}
                className="inline-flex cursor-pointer items-center gap-1 font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                {copiedId === 'cmd' ? <Check size={11} /> : <Copy size={11} />}
                <span>{copiedId === 'cmd' ? 'Copied' : 'Copy Command'}</span>
              </button>
            </div>
            <pre
              className="overflow-x-auto rounded-[12px] p-2.5 font-mono text-[11px] leading-relaxed"
              style={{
                backgroundColor: 'var(--glass-surface-strong)',
                border: '1px solid var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            >
              {combinedCommand}
            </pre>
          </div>
        ) : (
          <p className="text-[12px] text-emerald-600 dark:text-emerald-400">
            ✓ Both Worker secrets ({fireSecretName} &amp; {mcpSecretName}) are already set!
          </p>
        )}

        {connectorUrl ? (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span
                className="inline-flex items-center gap-1 font-medium"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Sparkles size={11} />
                Paste into claude.ai → Settings → Connectors (no sign-in):
              </span>
              <button
                type="button"
                onClick={() => void copyText('mcpUrl', connectorUrl)}
                className="inline-flex cursor-pointer items-center gap-1 font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                {copiedId === 'mcpUrl' ? <Check size={11} /> : <Copy size={11} />}
                <span>{copiedId === 'mcpUrl' ? 'Copied' : 'Copy URL'}</span>
              </button>
            </div>
            <div
              className="truncate rounded-[12px] px-3 py-2 font-mono text-[11px] text-emerald-600 dark:text-emerald-400"
              style={{
                backgroundColor: 'var(--glass-surface-strong)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              {connectorUrl}
            </div>
          </div>
        ) : (
          <p className="text-[11.5px]" style={{ color: 'var(--text-tertiary)' }}>
            Click <strong>Generate MCP Key</strong> in Step 2 to get this client&apos;s custom connector URL.
          </p>
        )}
      </div>
    </div>
  );
};
