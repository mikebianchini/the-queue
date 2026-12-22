import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  Mail,
  Send,
  Settings2,
  X,
} from 'lucide-react';
import { sendEmailUpdateApi, updateWorkspaceApi } from '../../lib/api';
import { formatDateTime } from '../../lib/dateTime';
import {
  buildClientDigestDraft,
  buildClientQueueUrl,
  buildMailtoUrl,
  buildTaskEmailDraft,
  parseEmailList,
} from '../../lib/emailDraft';
import { STATUS_META } from '../../lib/taskMeta';
import type { EmailSettingsResponse, QueueItem, Workspace } from '../../types/queue';
import { StatusIcon } from '../TaskMetaIcons';

interface EmailUpdateModalProps {
  open: boolean;
  workspace: Workspace | null;
  item?: QueueItem | null;
  workspaceItems?: QueueItem[];
  emailSettings: EmailSettingsResponse | null;
  onClose: () => void;
  onOpenEmailSettings: () => void;
  onSentItem?: (updatedItem: QueueItem) => void;
  onRecipientsSaved?: (workspaceSlug: string, emails: string[]) => void;
}

export const EmailUpdateModal: React.FC<EmailUpdateModalProps> = ({
  open,
  workspace,
  item = null,
  workspaceItems = [],
  emailSettings,
  onClose,
  onOpenEmailSettings,
  onSentItem,
  onRecipientsSaved,
}) => {
  const [toInput, setToInput] = useState('');
  const [subject, setSubject] = useState('');
  const [customMessage, setCustomMessage] = useState('');
  const [saveRecipients, setSaveRecipients] = useState(false);
  const [busy, setBusy] = useState<'send' | 'mailto' | null>(null);
  const [notice, setNotice] = useState<{ message: string; isError?: boolean } | null>(null);
  const [sentSuccess, setSentSuccess] = useState(false);

  const canSendViaResend = Boolean(emailSettings?.configured && !emailSettings?.localDev);
  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://the-queue.mikebianchini.workers.dev';

  const savedEmails = useMemo(() => {
    if (!workspace) return [];
    const fromSettings = emailSettings?.workspaces[workspace.slug]?.emails;
    return workspace.contactEmails ?? fromSettings ?? [];
  }, [workspace, emailSettings]);

  const parsedTo = useMemo(() => parseEmailList(toInput), [toInput]);

  const recipientsChanged = useMemo(() => {
    if (parsedTo.valid.length === 0) return false;
    const savedSet = [...savedEmails].sort().join(',');
    const nextSet = [...parsedTo.valid].sort().join(',');
    return savedSet !== nextSet;
  }, [parsedTo.valid, savedEmails]);

  useEffect(() => {
    if (!open || !workspace) return;
    setToInput(savedEmails.join(', '));
    setCustomMessage('');
    setNotice(null);
    setSentSuccess(false);
    setBusy(null);
    setSaveRecipients(savedEmails.length === 0);

    const draft = item
      ? buildTaskEmailDraft({ item, workspace, baseUrl: origin })
      : buildClientDigestDraft({ workspace, items: workspaceItems, baseUrl: origin });
    setSubject(draft.subject);
  }, [open, workspace?.slug, item?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !workspace) return null;

  const queueUrl = buildClientQueueUrl(origin, workspace.slug);
  const isDigest = !item;

  const handleSendResend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || parsedTo.invalid.length > 0) return;
    if (parsedTo.valid.length === 0) {
      setNotice({ message: 'Enter at least one recipient email address.', isError: true });
      return;
    }

    setBusy('send');
    setNotice(null);
    try {
      const shouldSave = saveRecipients && recipientsChanged;
      const res = await sendEmailUpdateApi({
        workspaceSlug: workspace.slug,
        itemId: item?.id ?? null,
        to: parsedTo.valid,
        subject: subject.trim(),
        customMessage: customMessage.trim() || null,
        saveRecipientsToWorkspace: shouldSave,
      });

      if (!res.ok) {
        setNotice({ message: res.error || 'Could not send email.', isError: true });
        return;
      }

      if (shouldSave) {
        onRecipientsSaved?.(workspace.slug, parsedTo.valid);
      }
      if (res.item) {
        onSentItem?.(res.item);
      }
      setSentSuccess(true);
      setNotice({
        message: `Email sent to ${(res.sentTo ?? parsedTo.valid).join(', ')}.`,
      });
    } catch (err) {
      setNotice({
        message: err instanceof Error ? err.message : 'Failed to send email.',
        isError: true,
      });
    } finally {
      setBusy(null);
    }
  };

  const handleOpenMailApp = async () => {
    if (busy || parsedTo.invalid.length > 0) return;
    setBusy('mailto');
    setNotice(null);
    try {
      const shouldSave = saveRecipients && recipientsChanged && parsedTo.valid.length > 0;
      if (shouldSave) {
        try {
          await updateWorkspaceApi(workspace.slug, {
            name: workspace.name,
            contactEmails: parsedTo.valid,
          });
          onRecipientsSaved?.(workspace.slug, parsedTo.valid);
        } catch {
          // Proceed opening mail draft even if saving fails
        }
      }

      const draft = item
        ? buildTaskEmailDraft({
            item,
            workspace,
            baseUrl: origin,
            customMessage: customMessage.trim() || undefined,
          })
        : buildClientDigestDraft({
            workspace,
            items: workspaceItems,
            baseUrl: origin,
            customMessage: customMessage.trim() || undefined,
          });

      const mailto = buildMailtoUrl({
        to: parsedTo.valid,
        subject: subject.trim() || draft.subject,
        body: draft.body,
      });
      window.location.href = mailto;
    } finally {
      setBusy(null);
    }
  };

  const digestCounts = {
    building: workspaceItems.filter((i) => i.status === 'building').length,
    done: workspaceItems.filter((i) => i.status === 'done').length,
    later: workspaceItems.filter((i) => i.status === 'later').length,
  };

  return (
    <div
      className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[8px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isDigest ? `Email Queue Update to ${workspace.name}` : `Email Task Update`}
        onClick={(e) => e.stopPropagation()}
        className="liquid-glass-sheet flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-[28px]"
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-6 py-4"
          style={{ borderBottom: '1px solid var(--glass-divider)' }}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
              style={{
                backgroundColor: 'rgba(14, 165, 233, 0.14)',
                color: '#0284c7',
              }}
            >
              <Mail size={15.5} strokeWidth={2.2} />
            </span>
            <div className="min-w-0">
              <h2
                className="truncate text-[15.5px] font-semibold tracking-[-0.015em]"
                style={{ color: 'var(--text-primary)' }}
              >
                {isDigest ? `Email ${workspace.name}` : 'Email Task Update'}
              </h2>
              <p className="truncate text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                {isDigest ? 'Send a queue summary snapshot' : item?.title}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close email modal"
            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full transition-opacity hover:opacity-80"
            style={{ backgroundColor: 'var(--glass-subtle)', color: 'var(--text-secondary)' }}
          >
            <X size={14} />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSendResend} className="space-y-4 overflow-y-auto px-6 py-5">
          {/* To */}
          <div className="space-y-1.5">
            <label
              className="text-[12px] font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              To (comma-separated)
            </label>
            <input
              type="text"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={toInput}
              onChange={(e) => setToInput(e.target.value)}
              placeholder="client@company.com, team@company.com"
              className="w-full rounded-[14px] px-3.5 py-2.5 text-[13.5px] outline-none"
              style={{
                backgroundColor: 'var(--glass-subtle)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-hairline)',
              }}
            />
            {parsedTo.invalid.length > 0 && (
              <p className="text-[11.5px] font-medium text-amber-700 dark:text-amber-300">
                Invalid email{parsedTo.invalid.length > 1 ? 's' : ''}: {parsedTo.invalid.join(', ')}
              </p>
            )}
            {recipientsChanged && (
              <label
                className="flex cursor-pointer items-center gap-2 pt-0.5 text-[12px]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <input
                  type="checkbox"
                  checked={saveRecipients}
                  onChange={(e) => setSaveRecipients(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-emerald-600"
                />
                <span>Save email{parsedTo.valid.length > 1 ? 's' : ''} to {workspace.name}</span>
              </label>
            )}
          </div>

          {/* Subject */}
          <div className="space-y-1">
            <label
              className="text-[12px] font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              Subject
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-[14px] px-3.5 py-2.5 text-[13.5px] outline-none"
              style={{
                backgroundColor: 'var(--glass-subtle)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-hairline)',
              }}
            />
          </div>

          {/* Personal Note */}
          <div className="space-y-1">
            <label
              className="text-[12px] font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              Personal Note (optional)
            </label>
            <textarea
              rows={3}
              value={customMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
              placeholder={
                isDigest
                  ? 'Add a quick intro or next steps...'
                  : 'Add a quick note (e.g., live now — let me know how it looks!)...'
              }
              className="w-full resize-none rounded-[14px] px-3.5 py-2.5 text-[13.5px] outline-none"
              style={{
                backgroundColor: 'var(--glass-subtle)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-hairline)',
              }}
            />
          </div>

          {/* What's Included Summary Strip */}
          <div
            className="space-y-1.5 rounded-[16px] p-3.5 text-[12px]"
            style={{
              backgroundColor: 'var(--glass-subtle)',
              border: '1px solid var(--border-hairline)',
              color: 'var(--text-secondary)',
            }}
          >
            <p
              className="text-[10.5px] font-semibold uppercase tracking-[0.06em]"
              style={{ color: 'var(--text-tertiary)' }}
            >
              Included in email
            </p>
            {item ? (
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      (STATUS_META[item.status] ?? STATUS_META.later).pillClass
                    }`}
                  >
                    <StatusIcon status={item.status} size={11} />
                    <span>{(STATUS_META[item.status] ?? STATUS_META.later).label}</span>
                  </span>
                  <span className="truncate font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {item.title}
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] tabular-nums">
                  {item.createdAt && <span>Requested {formatDateTime(item.createdAt)}</span>}
                  {item.startedAt && <span>Started {formatDateTime(item.startedAt)}</span>}
                  {item.completedAt && <span>Shipped {formatDateTime(item.completedAt)}</span>}
                </div>
              </div>
            ) : (
              <p className="text-[12px]">
                {digestCounts.building} Building Now · {digestCounts.done} Shipped · {digestCounts.later} Up Next
              </p>
            )}
            <p className="truncate text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
              Link: {queueUrl}
            </p>
          </div>

          {notice && (
            <div
              className={`flex items-center gap-2 rounded-[14px] px-3.5 py-2.5 text-[12.5px] font-medium ${
                notice.isError
                  ? 'bg-amber-500/12 text-amber-800 dark:text-amber-300'
                  : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {!notice.isError && <CheckCircle2 size={14} className="shrink-0" />}
              <span>{notice.message}</span>
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-col gap-2 pt-1">
            {canSendViaResend ? (
              <>
                <button
                  type="submit"
                  disabled={busy !== null || parsedTo.invalid.length > 0 || sentSuccess}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-semibold transition-transform active:scale-[0.98] disabled:opacity-45"
                  style={{
                    backgroundColor: 'var(--accent-ink)',
                    color: 'var(--accent-ink-fg)',
                  }}
                >
                  {busy === 'send' ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : sentSuccess ? (
                    <CheckCircle2 size={14} />
                  ) : (
                    <Send size={13.5} strokeWidth={2.2} />
                  )}
                  <span>
                    {busy === 'send'
                      ? 'Sending…'
                      : sentSuccess
                        ? 'Sent!'
                        : 'Send Email'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={busy !== null || parsedTo.invalid.length > 0}
                  onClick={() => void handleOpenMailApp()}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-medium transition-opacity hover:opacity-100 disabled:opacity-45"
                  style={{
                    backgroundColor: 'var(--glass-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <ExternalLink size={12.5} />
                  <span>Open in Mail App</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy !== null || parsedTo.invalid.length > 0}
                  onClick={() => void handleOpenMailApp()}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-semibold transition-transform active:scale-[0.98] disabled:opacity-45"
                  style={{
                    backgroundColor: 'var(--accent-ink)',
                    color: 'var(--accent-ink-fg)',
                  }}
                >
                  {busy === 'mailto' ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <ExternalLink size={13.5} strokeWidth={2.2} />
                  )}
                  <span>Open in Mail App</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenEmailSettings();
                  }}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 py-2 text-[12px] font-medium transition-opacity hover:opacity-100"
                  style={{
                    backgroundColor: 'var(--glass-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <Settings2 size={12.5} />
                  <span>Set up Resend for automatic &amp; 1-click emails</span>
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
