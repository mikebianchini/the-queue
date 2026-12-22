import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Mail,
  Send,
} from 'lucide-react';
import { sendTestEmailApi, updateEmailConfigApi } from '../../lib/api';
import { formatCompactDateTime } from '../../lib/dateTime';
import { isValidSingleEmail } from '../../lib/emailDraft';
import type { EmailSettingsResponse, UpdateEmailConfigInput } from '../../types/queue';

interface EmailSettingsPanelProps {
  settings: EmailSettingsResponse | null;
  loading: boolean;
  onSettingsChange: (next: EmailSettingsResponse) => void;
}

export const EmailSettingsPanel: React.FC<EmailSettingsPanelProps> = ({
  settings,
  loading,
  onSettingsChange,
}) => {
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [fromEmail, setFromEmail] = useState('');
  const [fromName, setFromName] = useState('The Queue');
  const [replyTo, setReplyTo] = useState('');
  const [testEmail, setTestEmail] = useState('');
  const [busy, setBusy] = useState<'save' | 'toggle' | 'test' | 'clearKey' | null>(null);
  const [notice, setNotice] = useState<{ message: string; isError?: boolean } | null>(null);

  useEffect(() => {
    if (!settings) return;
    setFromEmail(settings.fromEmail || '');
    setFromName(settings.fromName || 'The Queue');
    setReplyTo(settings.replyTo || '');
    setTestEmail((prev) => prev || settings.replyTo || '');
  }, [settings]);

  if (loading && !settings) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 size={20} className="animate-spin" style={{ color: 'var(--text-tertiary)' }} />
      </div>
    );
  }

  const autoEnabled = settings?.autoEnabled ?? true;
  const notifyOnShipped = settings?.notifyOnShipped ?? true;
  const notifyOnStarted = settings?.notifyOnStarted ?? true;
  const notifyOnBuilderNote = settings?.notifyOnBuilderNote ?? true;
  const configured = Boolean(settings?.configured);
  const hasApiKey = Boolean(settings?.hasApiKey);
  const apiKeySource = settings?.apiKeySource ?? null;

  const handleToggle = async (
    field: 'autoEnabled' | 'notifyOnShipped' | 'notifyOnStarted' | 'notifyOnBuilderNote',
    nextVal: boolean,
  ) => {
    if (busy || !settings) return;
    const prev = settings;
    const optimistic: EmailSettingsResponse = {
      ...settings,
      [field]: nextVal,
    };
    onSettingsChange(optimistic);
    setBusy('toggle');
    setNotice(null);
    try {
      const updated = await updateEmailConfigApi({ [field]: nextVal });
      onSettingsChange(updated);
    } catch (err) {
      onSettingsChange(prev);
      setNotice({
        message: err instanceof Error ? err.message : 'Could not update email setting.',
        isError: true,
      });
    } finally {
      setBusy(null);
    }
  };

  const handleSaveSender = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy('save');
    setNotice(null);
    try {
      const browserTz =
        typeof Intl !== 'undefined'
          ? Intl.DateTimeFormat().resolvedOptions().timeZone
          : undefined;
      const payload: UpdateEmailConfigInput = {
        fromEmail: fromEmail.trim(),
        fromName: fromName.trim(),
        replyTo: replyTo.trim(),
        timezone: browserTz,
      };
      if (apiKeyDraft.trim()) {
        payload.resendApiKey = apiKeyDraft.trim();
      }
      const updated = await updateEmailConfigApi(payload);
      onSettingsChange(updated);
      setApiKeyDraft('');
      setNotice({
        message: updated.configured
          ? 'Sender settings saved — Resend is ready.'
          : 'Settings saved. Add both an API key and From Email to enable automatic delivery.',
        isError: !updated.configured,
      });
    } catch (err) {
      setNotice({
        message: err instanceof Error ? err.message : 'Could not save sender settings.',
        isError: true,
      });
    } finally {
      setBusy(null);
    }
  };

  const handleClearKey = async () => {
    if (busy) return;
    setBusy('clearKey');
    setNotice(null);
    try {
      const updated = await updateEmailConfigApi({ resendApiKey: null });
      onSettingsChange(updated);
      setNotice({ message: 'Saved Resend API key cleared.' });
    } catch (err) {
      setNotice({
        message: err instanceof Error ? err.message : 'Could not clear API key.',
        isError: true,
      });
    } finally {
      setBusy(null);
    }
  };

  const handleSendTest = async () => {
    if (busy) return;
    const to = testEmail.trim();
    if (!isValidSingleEmail(to)) {
      setNotice({ message: 'Enter a valid email address to send a test.', isError: true });
      return;
    }
    setBusy('test');
    setNotice(null);
    try {
      const res = await sendTestEmailApi(to);
      if (res.ok) {
        onSettingsChange({
          ...(settings as EmailSettingsResponse),
          lastSentAt: new Date().toISOString(),
          lastError: null,
        });
        setNotice({ message: `Test email sent to ${to}.` });
      } else {
        setNotice({
          message: res.error || 'Could not send test email.',
          isError: true,
        });
      }
    } catch (err) {
      setNotice({
        message: err instanceof Error ? err.message : 'Test email failed.',
        isError: true,
      });
    } finally {
      setBusy(null);
    }
  };

  const renderSwitch = (
    checked: boolean,
    label: string,
    description: string,
    onToggle: () => void,
    disabled = false,
  ) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={busy === 'toggle' || disabled}
      onClick={onToggle}
      className={`liquid-glass-row flex w-full cursor-pointer items-center justify-between gap-3 rounded-[16px] px-3.5 py-2.5 text-left transition-opacity disabled:cursor-not-allowed ${
        disabled ? 'opacity-50' : ''
      }`}
      style={{
        backgroundColor: 'var(--glass-subtle)',
        border: '1px solid var(--border-hairline)',
      }}
    >
      <div className="min-w-0">
        <p className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>
          {label}
        </p>
        <p className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
          {description}
        </p>
      </div>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
          checked ? 'bg-emerald-500' : 'bg-slate-400/40 dark:bg-white/15'
        }`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-[22px]' : 'translate-x-[2px]'
          }`}
        />
      </span>
    </button>
  );

  return (
    <div className="space-y-4">
      {/* Status badge pill */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${
            configured
              ? 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-300'
              : ''
          }`}
          style={
            configured
              ? undefined
              : {
                  backgroundColor: 'var(--glass-subtle)',
                  color: 'var(--text-secondary)',
                }
          }
        >
          {configured ? (
            <>
              <CheckCircle2 size={12.5} />
              <span>Resend Connected</span>
            </>
          ) : (
            <>
              <Mail size={12.5} />
              <span>Mail App Fallback</span>
            </>
          )}
        </span>

        {settings?.lastSentAt && (
          <span
            className="text-[11.5px] font-medium tabular-nums"
            style={{ color: 'var(--text-tertiary)' }}
          >
            Last sent {formatCompactDateTime(settings.lastSentAt)}
          </span>
        )}
      </div>

      {settings?.localDev && (
        <div className="rounded-[14px] bg-amber-500/12 px-3.5 py-2.5 text-[12px] text-amber-800 dark:text-amber-300">
          Running on local dev — settings save locally, while live Resend sending runs from the deployed Worker.
        </div>
      )}

      {settings?.lastError && (
        <div className="flex items-start gap-2 rounded-[14px] bg-amber-500/12 px-3.5 py-2.5 text-[12px] text-amber-800 dark:text-amber-300">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span className="min-w-0 break-words">Last delivery issue: {settings.lastError}</span>
        </div>
      )}

      {/* Automatic Updates toggles */}
      <div className="space-y-2">
        <p
          className="px-0.5 text-[11px] font-semibold uppercase tracking-[0.07em]"
          style={{ color: 'var(--text-tertiary)' }}
        >
          Automatic Updates
        </p>
        {renderSwitch(
          autoEnabled,
          'Automatic client emails',
          'Send updates automatically to clients with saved emails',
          () => void handleToggle('autoEnabled', !autoEnabled),
        )}
        <div className="space-y-1.5 pl-1">
          {renderSwitch(
            notifyOnShipped,
            'Task Shipped',
            'When a task is marked done',
            () => void handleToggle('notifyOnShipped', !notifyOnShipped),
            !autoEnabled,
          )}
          {renderSwitch(
            notifyOnStarted,
            'Work Started',
            'When a task moves to Building Now',
            () => void handleToggle('notifyOnStarted', !notifyOnStarted),
            !autoEnabled,
          )}
          {renderSwitch(
            notifyOnBuilderNote,
            'Builder Comments',
            'When you reply on a task thread',
            () => void handleToggle('notifyOnBuilderNote', !notifyOnBuilderNote),
            !autoEnabled,
          )}
        </div>
      </div>

      {/* Resend Sender Setup */}
      <form
        onSubmit={handleSaveSender}
        className="space-y-3 rounded-[18px] p-3.5"
        style={{
          backgroundColor: 'var(--glass-subtle)',
          border: '1px solid var(--border-hairline)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <p
            className="text-[11px] font-semibold uppercase tracking-[0.07em]"
            style={{ color: 'var(--text-tertiary)' }}
          >
            Resend Sender Setup
          </p>
          {apiKeySource === 'ui' && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleClearKey()}
              className="cursor-pointer text-[11px] font-medium text-rose-500 transition-opacity hover:opacity-80 disabled:opacity-40"
            >
              Clear key
            </button>
          )}
        </div>

        <div className="space-y-1">
          <label
            className="text-[11.5px] font-semibold"
            style={{ color: 'var(--text-secondary)' }}
          >
            Resend API Key
          </label>
          <input
            type="password"
            value={apiKeyDraft}
            onChange={(e) => setApiKeyDraft(e.target.value)}
            autoComplete="new-password"
            placeholder={
              hasApiKey
                ? apiKeySource === 'env'
                  ? 'Configured via Worker secret'
                  : 'Saved (enter new key to replace)'
                : 're_...'
            }
            className="w-full rounded-[12px] px-3 py-2 text-[13px] outline-none"
            style={{
              backgroundColor: 'var(--glass-surface-strong)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-hairline)',
            }}
          />
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="space-y-1">
            <label
              className="text-[11.5px] font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              From Email
            </label>
            <input
              type="email"
              value={fromEmail}
              onChange={(e) => setFromEmail(e.target.value)}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="onboarding@resend.dev"
              className="w-full rounded-[12px] px-3 py-2 text-[13px] outline-none"
              style={{
                backgroundColor: 'var(--glass-surface-strong)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-hairline)',
              }}
            />
          </div>

          <div className="space-y-1">
            <label
              className="text-[11.5px] font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              From Name
            </label>
            <input
              type="text"
              value={fromName}
              onChange={(e) => setFromName(e.target.value)}
              placeholder="Mike · The Queue"
              className="w-full rounded-[12px] px-3 py-2 text-[13px] outline-none"
              style={{
                backgroundColor: 'var(--glass-surface-strong)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-hairline)',
              }}
            />
          </div>
        </div>

        <div className="space-y-1">
          <label
            className="text-[11.5px] font-semibold"
            style={{ color: 'var(--text-secondary)' }}
          >
            Reply-To Email (optional)
          </label>
          <input
            type="email"
            value={replyTo}
            onChange={(e) => setReplyTo(e.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="you@yourdomain.com"
            className="w-full rounded-[12px] px-3 py-2 text-[13px] outline-none"
            style={{
              backgroundColor: 'var(--glass-surface-strong)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-hairline)',
            }}
          />
        </div>

        <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-tertiary)' }}>
          Get a key at resend.com. Use onboarding@resend.dev to test to your own email, or verify your domain to email clients.
        </p>

        <button
          type="submit"
          disabled={busy !== null}
          className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-semibold transition-transform active:scale-[0.98] disabled:opacity-50"
          style={{
            backgroundColor: 'var(--accent-ink)',
            color: 'var(--accent-ink-fg)',
          }}
        >
          {busy === 'save' && <Loader2 size={13} className="animate-spin" />}
          <span>{busy === 'save' ? 'Saving…' : 'Save Sender Settings'}</span>
        </button>
      </form>

      {/* Send Test Email */}
      <div className="space-y-1.5">
        <p
          className="px-0.5 text-[11px] font-semibold uppercase tracking-[0.07em]"
          style={{ color: 'var(--text-tertiary)' }}
        >
          Send Test Email
        </p>
        <div className="flex items-center gap-2">
          <input
            type="email"
            value={testEmail}
            onChange={(e) => setTestEmail(e.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="you@yourdomain.com"
            className="min-w-0 flex-1 rounded-full px-3.5 py-2 text-[13px] outline-none"
            style={{
              backgroundColor: 'var(--glass-subtle)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-hairline)',
            }}
          />
          <button
            type="button"
            disabled={busy !== null || !configured || Boolean(settings?.localDev)}
            onClick={() => void handleSendTest()}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-[12px] font-semibold transition-transform active:scale-95 disabled:opacity-45"
            style={{
              backgroundColor: 'var(--accent-ink)',
              color: 'var(--accent-ink-fg)',
            }}
          >
            {busy === 'test' ? (
              <Loader2 size={12.5} className="animate-spin" />
            ) : (
              <Send size={12} strokeWidth={2.2} />
            )}
            <span>Send Test</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-[14px] px-3.5 py-2.5 text-[12.5px] font-medium ${
            notice.isError
              ? 'bg-amber-500/12 text-amber-800 dark:text-amber-300'
              : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {notice.message}
        </div>
      )}
    </div>
  );
};
