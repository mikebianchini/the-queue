import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';
import {
  fetchWorkspaceClaudeStatus,
  saveWorkspaceClaudeConfig,
  testWorkspaceClaudeConnection,
  type TestClaudeResult,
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
  const [status, setStatus] = useState<WorkspaceClaudeStatus | null>(null);
  const [checking, setChecking] = useState(true);
  const [fireUrl, setFireUrl] = useState(workspace.claudeFireUrl ?? '');
  const [fireToken, setFireToken] = useState('');
  const [savingStep2, setSavingStep2] = useState(false);
  const [step2Notice, setStep2Notice] = useState<{
    message: string;
    isError?: boolean;
  } | null>(null);
  const [savingMcp, setSavingMcp] = useState(false);
  const [generatedMcpKey, setGeneratedMcpKey] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestClaudeResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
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

  const handleSaveFireConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!fireUrl.trim() && !fireToken.trim()) || savingStep2) return;
    setSavingStep2(true);
    setStep2Notice(null);
    try {
      const payload: { claudeFireUrl?: string; claudeFireToken?: string } = {};
      if (fireUrl.trim()) payload.claudeFireUrl = fireUrl.trim();
      if (fireToken.trim()) payload.claudeFireToken = fireToken.trim();

      const nextStatus = await saveWorkspaceClaudeConfig(workspace.slug, payload);
      setStatus(nextStatus);
      if (fireUrl.trim()) {
        await onSaveFireUrl(workspace.slug, fireUrl.trim());
      }
      setFireToken('');
      setStep2Notice({ message: 'Saved! Ready to send tasks to Claude.' });
    } catch (err) {
      setStep2Notice({
        message: err instanceof Error ? err.message : 'Could not save config',
        isError: true,
      });
    } finally {
      setSavingStep2(false);
    }
  };

  const handleGenerateAndSaveMcp = async () => {
    if (savingMcp) return;
    setSavingMcp(true);
    try {
      const key = generateSecretKey(32);
      const nextStatus = await saveWorkspaceClaudeConfig(workspace.slug, {
        mcpKey: key,
      });
      setStatus(nextStatus);
      setGeneratedMcpKey(key);
    } finally {
      setSavingMcp(false);
    }
  };

  const handleTestConnection = async () => {
    if (testing) return;
    setTesting(true);
    setTestResult(null);
    setTestError(null);
    try {
      const result = await testWorkspaceClaudeConnection(workspace.slug, true);
      setTestResult(result);
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'Test failed');
    } finally {
      setTesting(false);
    }
  };

  const origin =
    typeof window !== 'undefined' && window.location.origin.startsWith('http')
      ? window.location.origin
      : 'https://the-queue.mikebianchini.workers.dev';

  const connectorUrl = generatedMcpKey
    ? `${origin}/mcp/c/${encodeURIComponent(workspace.slug)}/${generatedMcpKey}`
    : null;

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
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {badge(Boolean(status?.hasFireUrl), 'Fire URL')}
            {badge(Boolean(status?.hasFireToken), 'Fire Token')}
            {badge(Boolean(status?.hasMcpKey), 'MCP Connector Key')}
          </div>

          <button
            type="button"
            disabled={testing || !status?.hasFireUrl || !status?.hasFireToken}
            onClick={() => void handleTestConnection()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold transition-transform active:scale-95 disabled:opacity-40"
            style={{
              backgroundColor: 'var(--accent-ink)',
              color: 'var(--accent-ink-fg)',
            }}
            title="Send a harmless test ping to Claude and verify MCP readiness"
          >
            {testing ? (
              <Loader2 size={11} className="animate-spin" />
            ) : (
              <Send size={11} />
            )}
            <span>{testing ? 'Testing…' : 'Test Connection'}</span>
          </button>
        </div>

        {(testResult || testError) && (
          <div
            className={`mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-[14px] px-3 py-2 text-[12px] font-medium ${
              testError || testResult?.fireOk === false
                ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            <span>
              {testError
                ? testError
                : `${testResult?.fireMessage}${testResult?.mcpOk ? ` · MCP ready (${testResult.taskCount} tasks)` : ' · MCP key not set yet'}`}
            </span>
            {testResult?.sessionUrl && (
              <a
                href={testResult.sessionUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-1 font-semibold underline"
              >
                Open Test Thread
                <ExternalLink size={11} />
              </a>
            )}
          </div>
        )}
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

      {/* Step 2: Paste Fire URL & Fire Token (No Terminal Needed!) */}
      <form
        onSubmit={handleSaveFireConfig}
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
          2 · Paste Fire URL &amp; Fire Token
        </div>

        <div className="space-y-1">
          <label
            className="text-[11px] font-semibold"
            style={{ color: 'var(--text-secondary)' }}
          >
            Claude Fire URL
          </label>
          <input
            type="url"
            value={fireUrl}
            onChange={(e) => setFireUrl(e.target.value)}
            placeholder="https://api.anthropic.com/v1/routines/.../fire"
            className="w-full rounded-[12px] px-3 py-2 text-[12.5px] outline-none"
            style={{
              backgroundColor: 'var(--glass-surface-strong)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-hairline)',
            }}
          />
        </div>

        <div className="space-y-1">
          <label
            className="text-[11px] font-semibold"
            style={{ color: 'var(--text-secondary)' }}
          >
            Claude Fire Token{' '}
            {status?.hasFireToken && (
              <span className="font-normal text-emerald-600 dark:text-emerald-400">
                (already saved — paste to replace)
              </span>
            )}
          </label>
          <input
            type="password"
            value={fireToken}
            onChange={(e) => setFireToken(e.target.value)}
            placeholder={
              status?.hasFireToken
                ? '••••••••••••••••••••••••'
                : 'Paste token from Claude API trigger...'
            }
            className="w-full rounded-[12px] px-3 py-2 text-[12.5px] outline-none"
            style={{
              backgroundColor: 'var(--glass-surface-strong)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-hairline)',
            }}
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          {step2Notice ? (
            <span
              className={`text-[11.5px] font-medium ${
                step2Notice.isError
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {step2Notice.message}
            </span>
          ) : (
            <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
              Stored securely server-side · never shown in public API
            </span>
          )}

          <button
            type="submit"
            disabled={(!fireUrl.trim() && !fireToken.trim()) || savingStep2}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-transform active:scale-95 disabled:opacity-40"
            style={{
              backgroundColor: 'var(--accent-ink)',
              color: 'var(--accent-ink-fg)',
            }}
          >
            {savingStep2 && <Loader2 size={12} className="animate-spin" />}
            <span>Save</span>
          </button>
        </div>
      </form>

      {/* Step 3: 1-Click Generate & Save Per-Client MCP Connector */}
      <div
        className="space-y-3 rounded-[18px] p-3.5"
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
            3 · Add MCP Connector in Claude
          </span>
          <button
            type="button"
            disabled={savingMcp}
            onClick={() => void handleGenerateAndSaveMcp()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] font-semibold transition-transform active:scale-95 disabled:opacity-50"
            style={{
              backgroundColor: 'var(--accent-ink)',
              color: 'var(--accent-ink-fg)',
            }}
          >
            {savingMcp ? (
              <Loader2 size={12} className="animate-spin" />
            ) : (
              <KeyRound size={12} />
            )}
            <span>
              {generatedMcpKey || status?.hasMcpKey
                ? 'Generate New MCP Link'
                : 'Generate & Save MCP Link'}
            </span>
          </button>
        </div>

        {connectorUrl ? (
          <div className="space-y-1.5">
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
            <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
              ✓ Saved immediately — no Terminal command needed. Copy this URL now (for security it won&apos;t be shown again after you close this modal).
            </p>
          </div>
        ) : (
          <p className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
            {status?.hasMcpKey
              ? '✓ MCP connector key is active. Click "Generate New MCP Link" only if you need to rotate it.'
              : 'Click "Generate & Save MCP Link" to create and save this client\'s private connector URL instantly — no Terminal required.'}
          </p>
        )}
      </div>
    </div>
  );
};
