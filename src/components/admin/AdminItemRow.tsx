import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Camera,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  Mail,
  MessageCircle,
  Pencil,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { dispatchToAgentApi, suggestTaskTitle } from '../../lib/api';
import { formatCompactDateTime } from '../../lib/dateTime';
import { downloadImage } from '../../lib/downloadImage';
import { IMAGE_ERROR_MESSAGE, prepareImage } from '../../lib/prepareImage';
import { buildClaudeCodePrompt } from '../../lib/promptBuilder';
import { ItemIconBadge } from '../../lib/itemIcon';
import { ALL_STATUS_ORDER, detectTaskCategory, STATUS_META } from '../../lib/taskMeta';
import { CATEGORY_META, CategoryIcon, StatusIcon } from '../TaskMetaIcons';
import { TaskTimeline } from '../TaskTimeline';
import {
  NoteReactionBadges,
  NoteReactionPicker,
  QuickReactionBar,
} from '../NoteReactions';
import type {
  QueueItem,
  UpdateItemPatch,
  Workspace,
} from '../../types/queue';

interface AdminItemRowProps {
  item: QueueItem;
  workspace?: Workspace;
  showWorkspaceBadge: boolean;
  onUpdate: (id: string, patch: UpdateItemPatch) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onAddBuilderNote: (
    itemId: string,
    body: string,
    imageUrl: string | null,
  ) => Promise<void>;
  onDeleteNote: (itemId: string, noteId: string) => Promise<void>;
  onRemoveNoteImage: (itemId: string, noteId: string) => Promise<void>;
  onToggleNoteReaction: (itemId: string, noteId: string, emoji: string) => Promise<void>;
  onToggleScreenshotReaction: (itemId: string, emoji: string) => Promise<void>;
  onEmailUpdate?: (item: QueueItem) => void;
  autoExpand?: boolean;
}

export const AdminItemRow: React.FC<AdminItemRowProps> = ({
  item,
  workspace,
  showWorkspaceBadge,
  onUpdate,
  onDelete,
  onAddBuilderNote,
  onDeleteNote,
  onRemoveNoteImage,
  onToggleNoteReaction,
  onToggleScreenshotReaction,
  onEmailUpdate,
  autoExpand = false,
}) => {
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);
  const [isDispatching, setIsDispatching] = useState(false);
  const [dispatchResult, setDispatchResult] = useState<{
    message: string;
    url?: string | null;
    isError?: boolean;
  } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{
    url: string;
    filename: string;
    noteId?: string;
    isScreenshot?: boolean;
    onRemove?: () => Promise<void>;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [expanded, setExpanded] = useState(autoExpand);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(item.title);
  const [isSavingTitle, setIsSavingTitle] = useState(false);
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const cardRef = useRef<HTMLElement>(null);
  const statusMenuRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!autoExpand) return;
    setExpanded(true);
    const timer = window.setTimeout(() => {
      cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [autoExpand]);

  useEffect(() => {
    setTitleDraft(item.title);
  }, [item.id, item.title]);

  useEffect(() => {
    if (isEditingTitle) {
      titleInputRef.current?.focus();
      titleInputRef.current?.select();
    }
  }, [isEditingTitle]);

  const handleSaveTitle = async () => {
    const next = titleDraft.trim();
    if (!next || next === item.title) {
      setTitleDraft(item.title);
      setIsEditingTitle(false);
      return;
    }
    setIsSavingTitle(true);
    try {
      await onUpdate(item.id, {
        title: next,
        category: detectTaskCategory(next),
      });
      setIsEditingTitle(false);
    } finally {
      setIsSavingTitle(false);
    }
  };

  useEffect(() => {
    if (!statusMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (statusMenuRef.current && !statusMenuRef.current.contains(e.target as Node)) {
        setStatusMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [statusMenuOpen]);
  const [replyText, setReplyText] = useState('');
  const [replyImage, setReplyImage] = useState<string | null>(null);
  const [isReplying, setIsReplying] = useState(false);
  const [notesDraft, setNotesDraft] = useState(item.notesText ?? '');
  const [notesSaveState, setNotesSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [suggestedTitle, setSuggestedTitle] = useState<string | null>(null);
  const [isApplyingTitle, setIsApplyingTitle] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const notesFileInputRef = useRef<HTMLInputElement>(null);

  const notes = item.notes ?? [];
  const notesImages = item.notesImages ?? [];
  const hasTaskNotes = Boolean((item.notesText ?? '').trim() || notesImages.length > 0);

  useEffect(() => {
    setNotesDraft(item.notesText ?? '');
  }, [item.id, item.notesText]);

  const handleSaveTaskNotes = async () => {
    const trimmed = notesDraft.trim();
    const current = (item.notesText ?? '').trim();
    if (trimmed === current) return;
    setNotesSaveState('saving');
    try {
      await onUpdate(item.id, { notesText: trimmed || null });
      setNotesSaveState('saved');
      window.setTimeout(() => setNotesSaveState('idle'), 1800);
      if (trimmed.length >= 10) {
        const suggestion = await suggestTaskTitle({
          currentTitle: item.title,
          notesText: trimmed,
          description: item.description,
        });
        if (suggestion && suggestion.toLowerCase() !== item.title.trim().toLowerCase()) {
          setSuggestedTitle(suggestion);
        }
      } else {
        setSuggestedTitle(null);
      }
    } catch {
      setNotesSaveState('idle');
    }
  };

  const handleApplySuggestedTitle = async () => {
    if (!suggestedTitle || isApplyingTitle) return;
    setIsApplyingTitle(true);
    try {
      await onUpdate(item.id, {
        title: suggestedTitle,
        category: detectTaskCategory(suggestedTitle),
      });
      setSuggestedTitle(null);
    } finally {
      setIsApplyingTitle(false);
    }
  };

  const handleAddNoteImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const dataUrl = await prepareImage(file);
      await onUpdate(item.id, { notesImages: [...notesImages, dataUrl] });
    } catch {
      window.alert(IMAGE_ERROR_MESSAGE);
    }
  };

  const handleRemoveTaskNoteImage = async (index: number) => {
    const nextImages = notesImages.filter((_, idx) => idx !== index);
    await onUpdate(item.id, { notesImages: nextImages });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const dataUrl = await prepareImage(file);
      setReplyImage(dataUrl);
    } catch {
      window.alert(IMAGE_ERROR_MESSAGE);
    }
  };

  const handleBuilderReply = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = replyText.trim();
    const image = replyImage;
    if ((!body && !image) || isReplying) return;
    setReplyText('');
    setReplyImage(null);
    setIsReplying(true);
    try {
      await onAddBuilderNote(item.id, body, image);
    } catch {
      setReplyText(body);
      setReplyImage(image);
      window.alert('Could not send note. Try again');
    } finally {
      setIsReplying(false);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedLabel(label);
    window.setTimeout(() => setCopiedLabel(null), 2000);
  };

  const handleCopyPrompt = async () => {
    const trimmedNotes = notesDraft.trim();
    if (trimmedNotes !== (item.notesText ?? '').trim()) {
      await handleSaveTaskNotes();
    }
    const itemWithLatestNotes = { ...item, notesText: trimmedNotes || null };
    await copyText(buildClaudeCodePrompt(itemWithLatestNotes, workspace), 'Copied');
  };

  const handleSendToClaude = async () => {
    setIsDispatching(true);
    setDispatchResult(null);
    try {
      const trimmedNotes = notesDraft.trim();
      if (trimmedNotes !== (item.notesText ?? '').trim()) {
        await handleSaveTaskNotes();
      }
      const itemWithLatestNotes = { ...item, notesText: trimmedNotes || null };
      const res = await dispatchToAgentApi({
        itemId: item.id,
        agent: 'claude_project',
        prompt: buildClaudeCodePrompt(itemWithLatestNotes, workspace),
      });
      const failed = res.dispatch?.status === 'failed';
      if (failed) {
        setDispatchResult({
          message: res.dispatch?.error || 'Could not reach the Claude project',
          isError: true,
        });
        return;
      }
      if (item.status !== 'building') {
        await onUpdate(item.id, { status: 'building' });
      }
      setDispatchResult({
        message: `Sent to ${workspace?.name ?? 'client'} Claude project`,
        url: res.dispatch?.externalUrl ?? null,
      });
    } catch (err) {
      setDispatchResult({
        message: err instanceof Error ? err.message : 'Send failed',
        isError: true,
      });
    } finally {
      setIsDispatching(false);
    }
  };

  const currentStatusMeta = STATUS_META[item.status] ?? STATUS_META.later;

  return (
    <article
      ref={cardRef}
      className={`liquid-glass-card rounded-[22px] px-5 py-4 ${
        statusMenuOpen ? 'relative z-20' : ''
      }`}
    >
      {/* Main Row: Icon + Title/Description on Left, Scannable Status Pill on Right */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="shrink-0 cursor-pointer"
            aria-label="Toggle task details"
          >
            <ItemIconBadge item={item} size="md" />
          </button>
          <div className="min-w-0 flex-1">
            {isEditingTitle ? (
              <div className="flex items-center gap-1.5">
                <input
                  ref={titleInputRef}
                  type="text"
                  value={titleDraft}
                  disabled={isSavingTitle}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSaveTitle();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setTitleDraft(item.title);
                      setIsEditingTitle(false);
                    }
                  }}
                  className="min-w-0 flex-1 rounded-[12px] px-2.5 py-1 text-[15px] font-semibold outline-none"
                  style={{
                    backgroundColor: 'var(--glass-subtle)',
                    border: '1px solid var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="button"
                  disabled={isSavingTitle || !titleDraft.trim()}
                  onClick={() => void handleSaveTitle()}
                  className="shrink-0 cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold disabled:opacity-40"
                  style={{
                    backgroundColor: 'var(--accent-ink)',
                    color: 'var(--accent-ink-fg)',
                  }}
                >
                  {isSavingTitle ? <Loader2 size={11} className="animate-spin" /> : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTitleDraft(item.title);
                    setIsEditingTitle(false);
                  }}
                  aria-label="Cancel rename"
                  className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full"
                  style={{
                    backgroundColor: 'var(--glass-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <X size={12} />
                </button>
              </div>
            ) : (
              <div className="group/title flex items-start gap-1.5">
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  className="min-w-0 cursor-pointer text-left"
                >
                  <h3
                    className="text-[15.5px] font-semibold leading-snug tracking-[-0.015em]"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {item.title}
                  </h3>
                </button>
                <button
                  type="button"
                  aria-label="Rename task"
                  title="Rename task"
                  onClick={() => {
                    setTitleDraft(item.title);
                    setIsEditingTitle(true);
                  }}
                  className="mt-0.5 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full opacity-45 transition-opacity hover:opacity-100"
                  style={{ color: 'var(--text-tertiary)' }}
                >
                  <Pencil size={12} strokeWidth={2.1} />
                </button>
              </div>
            )}
            {item.description && (
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="block w-full cursor-pointer text-left"
              >
                <p
                  className={`mt-0.5 text-[13.5px] leading-relaxed ${expanded ? '' : 'line-clamp-2'}`}
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {item.description}
                </p>
              </button>
            )}
          </div>
        </div>

        {/* Scannable Icon Status Pill + Popover */}
        <div ref={statusMenuRef} className="relative shrink-0 self-start">
          <button
            type="button"
            onClick={() => setStatusMenuOpen((v) => !v)}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold transition-transform active:scale-95 ${currentStatusMeta.pillClass}`}
            title="Change task status"
          >
            <StatusIcon status={item.status} size={13} />
            <span>{currentStatusMeta.label}</span>
            <ChevronDown size={12} strokeWidth={2.3} className="opacity-70" />
          </button>

          {statusMenuOpen && (
            <div
              className="liquid-glass-pill animate-row-in absolute right-0 top-10 z-30 w-40 space-y-0.5 rounded-[16px] p-1.5 shadow-xl"
              style={{
                backgroundColor: 'var(--glass-surface-strong)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              {ALL_STATUS_ORDER.map((statusKey) => {
                const meta = STATUS_META[statusKey];
                const active = item.status === statusKey;
                return (
                  <button
                    key={statusKey}
                    type="button"
                    onClick={() => {
                      setStatusMenuOpen(false);
                      void onUpdate(item.id, { status: statusKey });
                    }}
                    className="liquid-glass-row flex w-full cursor-pointer items-center justify-between rounded-[11px] px-2.5 py-1.5 text-[12px] font-semibold"
                    style={{
                      backgroundColor: active ? 'var(--glass-subtle)' : undefined,
                      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    <span className="inline-flex items-center gap-2">
                      <span className={meta.textClass}>
                        <StatusIcon status={statusKey} size={13} />
                      </span>
                      <span>{meta.label}</span>
                    </span>
                    {active && <Check size={12} strokeWidth={2.5} />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Quiet Action & Metadata Footer */}
      <div
        className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 pt-3"
        style={{ borderTop: '1px solid var(--glass-divider)' }}
      >
        {/* Left: Whisper-quiet inline metadata (no pill clutter) */}
        <div
          className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]"
          style={{ color: 'var(--text-tertiary)' }}
        >
          {showWorkspaceBadge && (
            <>
              {workspace?.logoUrl ? (
                <img
                  src={workspace.logoUrl}
                  alt={workspace.name}
                  title={workspace.name}
                  className="h-5 w-5 shrink-0 rounded-[6px] object-cover shadow-sm"
                  style={{
                    boxShadow: workspace.accentColor
                      ? `0 0 0 1px ${workspace.accentColor}55`
                      : '0 0 0 1px rgba(15, 23, 42, 0.1)',
                  }}
                />
              ) : (
                <span
                  title={workspace?.name ?? item.workspaceSlug}
                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] text-[9px] font-bold uppercase"
                  style={
                    workspace?.accentColor
                      ? {
                          backgroundColor: `${workspace.accentColor}20`,
                          color: workspace.accentColor,
                          border: `1px solid ${workspace.accentColor}45`,
                        }
                      : {
                          backgroundColor: 'var(--glass-subtle)',
                          color: 'var(--text-secondary)',
                          border: '1px solid var(--border-hairline)',
                        }
                  }
                >
                  {(workspace?.name ?? item.workspaceSlug)
                    .split(/\s+/)
                    .map((w) => w[0])
                    .join('')
                    .slice(0, 2)}
                </span>
              )}
              <span aria-hidden="true">·</span>
            </>
          )}

          <span
            className={`inline-flex items-center gap-1 font-medium ${CATEGORY_META[item.category].textClass}`}
          >
            <CategoryIcon category={item.category} size={11.5} />
            <span>{CATEGORY_META[item.category].label}</span>
          </span>

          {item.screenshotUrl && (
            <>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setExpanded(true)}
                className="inline-flex cursor-pointer items-center gap-1 transition-opacity hover:opacity-80"
                title="View attached screenshot"
              >
                <ImageIcon size={12} />
                <span>Photo</span>
              </button>
            </>
          )}

          {hasTaskNotes && (
            <>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="inline-flex cursor-pointer items-center gap-1 font-medium transition-opacity hover:opacity-80"
                style={{ color: 'var(--text-secondary)' }}
                title="View or edit task notes"
              >
                <FileText size={12} strokeWidth={2} />
                <span>Notes</span>
              </button>
            </>
          )}

          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1 transition-colors hover:opacity-100"
            style={{
              color: notes.length > 0 || expanded ? 'var(--text-primary)' : 'var(--text-tertiary)',
            }}
          >
            <MessageCircle size={12} strokeWidth={2} />
            <span className="font-medium tabular-nums">
              {notes.length > 0
                ? `${notes.length} ${notes.length === 1 ? 'comment' : 'comments'}`
                : 'Comments'}
            </span>
          </button>

          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className={`inline-flex cursor-pointer items-center gap-1 font-medium tabular-nums transition-opacity hover:opacity-100 ${
              (item.status === 'done' && item.completedAt) ||
              (item.status === 'building' && item.startedAt)
                ? 'text-emerald-600 dark:text-emerald-400'
                : ''
            }`}
            style={
              (item.status === 'done' && item.completedAt) ||
              (item.status === 'building' && item.startedAt)
                ? undefined
                : { color: 'var(--text-tertiary)' }
            }
            title="View full task timeline"
          >
            <Clock size={11.5} strokeWidth={2} />
            <span>
              {item.status === 'done' && item.completedAt
                ? `Shipped ${formatCompactDateTime(item.completedAt)}`
                : item.status === 'building' && item.startedAt
                  ? `Started ${formatCompactDateTime(item.startedAt)}`
                  : item.status === 'on_hold' && item.startedAt
                    ? `Started ${formatCompactDateTime(item.startedAt)}`
                    : `Added ${formatCompactDateTime(item.createdAt)}`}
            </span>
          </button>
        </div>

        {/* Right: Clean hierarchy — subtle Email & Copy, primary Send to Claude, quiet Delete */}
        <div className="flex items-center gap-1.5">
          {onEmailUpdate && (
            <button
              type="button"
              onClick={() => onEmailUpdate(item)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium transition-opacity hover:opacity-100 active:scale-95"
              style={{
                backgroundColor: 'var(--glass-subtle)',
                color: 'var(--text-secondary)',
              }}
              title={
                workspace?.contactEmails?.length
                  ? `Email update to ${workspace.contactEmails.join(', ')}`
                  : 'Email update (add client email)'
              }
            >
              <Mail size={12} strokeWidth={2} />
              <span className="hidden sm:inline">Email</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleCopyPrompt()}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium transition-opacity hover:opacity-100 active:scale-95"
            style={{
              backgroundColor: 'var(--glass-subtle)',
              color: copiedLabel ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
            title="Copy structured prompt"
          >
            {copiedLabel ? (
              <>
                <Check size={12} strokeWidth={2.4} />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy size={12} strokeWidth={2} />
                <span>Copy</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isDispatching}
            onClick={() => void handleSendToClaude()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold transition-transform active:scale-95 disabled:opacity-50"
            style={{
              backgroundColor: 'var(--accent-ink)',
              color: 'var(--accent-ink-fg)',
            }}
            title="Start a thread in this client's Claude project"
          >
            {isDispatching ? (
              <Loader2 size={12} className="animate-spin" />
            ) : (
              <Send size={11.5} strokeWidth={2.2} />
            )}
            <span>Send to Claude</span>
          </button>

          {confirmDelete ? (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={isDeleting}
                onClick={async () => {
                  setIsDeleting(true);
                  try {
                    await onDelete(item.id);
                  } finally {
                    setIsDeleting(false);
                    setConfirmDelete(false);
                  }
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white transition-transform active:scale-95 disabled:opacity-50"
              >
                {isDeleting ? <Loader2 size={11} className="animate-spin" /> : 'Delete?'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full"
                style={{
                  backgroundColor: 'var(--glass-subtle)',
                  color: 'var(--text-secondary)',
                }}
                aria-label="Cancel delete"
              >
                <X size={12} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label="Delete task"
              title="Delete task"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full opacity-45 transition-all hover:text-rose-500 hover:opacity-100 active:scale-90"
              style={{ color: 'var(--text-tertiary)' }}
            >
              <Trash2 size={13} strokeWidth={2} />
            </button>
          )}
        </div>
      </div>

      {/* Dispatch Status Banner */}
      {dispatchResult && (
        <div
          className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[14px] px-3.5 py-2 text-[12px] font-medium ${
            dispatchResult.isError
              ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
              : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          <span>{dispatchResult.message}</span>
          {dispatchResult.url && (
            <a
              href={dispatchResult.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold underline"
            >
              Open Issue
              <ExternalLink size={12} />
            </a>
          )}
        </div>
      )}

      {/* Full-width Timeline, Notes & Comments Drawer */}
      {expanded && (
        <div
          className="mt-4 space-y-5 rounded-[18px] p-4"
          style={{
            backgroundColor: 'var(--glass-subtle)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          {/* Per-Task Activity Timeline */}
          <div
            className="pb-4"
            style={{ borderBottom: '1px solid var(--glass-divider)' }}
          >
            <TaskTimeline item={item} audience="admin" />
          </div>

          {/* Admin-Editable Task Notes (Visible to Client, Admin-only Edit) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <FileText size={12} strokeWidth={2.2} style={{ color: 'var(--text-tertiary)' }} />
                <span
                  className="text-[10px] font-semibold uppercase tracking-[0.06em]"
                  style={{ color: 'var(--text-tertiary)' }}
                >
                  Notes
                </span>
                <span
                  className="text-[10px]"
                  style={{ color: 'var(--text-tertiary)' }}
                >
                  · Visible to client · Included in prompt
                </span>
              </div>

              <div className="flex items-center gap-2">
                {notesSaveState === 'saving' && (
                  <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                    Saving…
                  </span>
                )}
                {notesSaveState === 'saved' && (
                  <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                    Saved
                  </span>
                )}
                {notesDraft.trim() !== (item.notesText ?? '').trim() &&
                  notesSaveState !== 'saving' && (
                    <button
                      type="button"
                      onClick={() => void handleSaveTaskNotes()}
                      className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                      style={{
                        backgroundColor: 'var(--accent-ink)',
                        color: 'var(--accent-ink-fg)',
                      }}
                    >
                      Save
                    </button>
                  )}
                <input
                  ref={notesFileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAddNoteImageFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => notesFileInputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-80"
                  style={{
                    backgroundColor: 'var(--glass-surface-strong)',
                    border: '1px solid var(--border-hairline)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <Camera size={11} strokeWidth={2} />
                  <span>Add Image</span>
                </button>
              </div>
            </div>

            <textarea
              rows={3}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              onBlur={() => void handleSaveTaskNotes()}
              placeholder="Add specs, links, or working notes for this task..."
              className="w-full resize-y rounded-[14px] px-3.5 py-2.5 text-[13px] leading-relaxed outline-none placeholder:opacity-50"
              style={{
                backgroundColor: 'var(--glass-surface-strong)',
                border: '1px solid var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />

            {suggestedTitle && (
              <div className="animate-row-in flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-violet-500/25 bg-violet-500/10 px-3 py-2 text-[12px]">
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  <Sparkles size={13} className="shrink-0 text-violet-500" />
                  <span className="shrink-0" style={{ color: 'var(--text-secondary)' }}>
                    Update title to
                  </span>
                  <span
                    className="truncate font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                    title={suggestedTitle}
                  >
                    &ldquo;{suggestedTitle}&rdquo;
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isApplyingTitle}
                    onClick={() => void handleApplySuggestedTitle()}
                    className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-transform active:scale-95 disabled:opacity-50"
                    style={{
                      backgroundColor: 'var(--accent-ink)',
                      color: 'var(--accent-ink-fg)',
                    }}
                  >
                    {isApplyingTitle ? 'Updating…' : 'Apply'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSuggestedTitle(null)}
                    className="cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-100"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            {notesImages.length > 0 && (
              <div className="flex flex-wrap gap-2.5">
                {notesImages.map((imgUrl, idx) => (
                  <div
                    key={`${item.id}-note-img-${idx}`}
                    className="relative overflow-hidden rounded-[12px]"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setLightbox({
                          url: imgUrl,
                          filename: `${item.title}-note-${idx + 1}`,
                          onRemove: async () => {
                            await handleRemoveTaskNoteImage(idx);
                            setLightbox(null);
                          },
                        })
                      }
                      className="block cursor-zoom-in"
                    >
                      <img
                        src={imgUrl}
                        alt={`Task note image ${idx + 1}`}
                        className="h-28 w-auto max-w-[200px] rounded-[12px] object-cover"
                      />
                    </button>
                    <div className="absolute right-1.5 top-1.5 flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Download note image"
                        title="Download image"
                        onClick={(e) => {
                          e.stopPropagation();
                          void downloadImage(imgUrl, `${item.title}-note-${idx + 1}`);
                        }}
                        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md transition-colors hover:bg-black/80"
                      >
                        <Download size={11} strokeWidth={2.3} />
                      </button>
                      <button
                        type="button"
                        aria-label="Remove note image"
                        title="Remove image"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleRemoveTaskNoteImage(idx);
                        }}
                        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md transition-colors hover:bg-rose-600"
                      >
                        <X size={11} strokeWidth={2.4} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Comments Section */}
          <div
            className="space-y-3 pt-4"
            style={{ borderTop: '1px solid var(--glass-divider)' }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <MessageCircle size={12} strokeWidth={2.2} style={{ color: 'var(--text-tertiary)' }} />
                <span
                  className="text-[10px] font-semibold uppercase tracking-[0.06em]"
                  style={{ color: 'var(--text-tertiary)' }}
                >
                  Comments
                </span>
              </div>
              <span
                className="text-[11px] tabular-nums"
                style={{ color: 'var(--text-tertiary)' }}
              >
                {notes.length + 1} {notes.length === 0 ? 'comment' : 'comments'}
              </span>
            </div>

          <div className="space-y-2.5">
            {/* Original Client Note */}
            <div className="flex flex-col items-start">
              <div
                className="max-w-[78%] rounded-[16px] rounded-bl-[5px] px-3.5 py-2 text-[13px] leading-relaxed"
                style={{
                  backgroundColor: 'var(--glass-surface-strong)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <p className="whitespace-pre-wrap">{item.rawInput}</p>
              </div>
              <span
                className="mt-1 px-1 text-[10px]"
                style={{ color: 'var(--text-tertiary)' }}
              >
                {workspace?.name ?? item.workspaceSlug} · Original note
              </span>
            </div>

            {/* Follow-up notes */}
            {notes.map((note) => {
              const isBuilder = note.author === 'builder';
              const hasImageOnly = Boolean(note.imageUrl && !note.body);
              return (
                <div
                  key={note.id}
                  className={`animate-row-in flex flex-col ${isBuilder ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[78%] text-[13px] leading-relaxed ${
                      isBuilder
                        ? 'rounded-[16px] rounded-br-[5px]'
                        : 'rounded-[16px] rounded-bl-[5px]'
                    } ${hasImageOnly ? 'p-1.5' : 'px-3.5 py-2'}`}
                    style={
                      isBuilder
                        ? {
                            backgroundColor: 'var(--accent-ink)',
                            color: 'var(--accent-ink-fg)',
                          }
                        : {
                            backgroundColor: 'var(--glass-surface-strong)',
                            color: 'var(--text-primary)',
                            border: '1px solid var(--border-hairline)',
                          }
                    }
                  >
                    {note.imageUrl && (
                      <div className={`relative rounded-[12px] ${note.body ? 'mb-1.5' : ''}`}>
                        <button
                          type="button"
                          onClick={() =>
                            setLightbox({
                              url: note.imageUrl!,
                              filename: `${item.title}-note`,
                              noteId: note.id,
                              onRemove: async () => {
                                await onRemoveNoteImage(item.id, note.id);
                                setLightbox(null);
                              },
                            })
                          }
                          className="block w-full cursor-zoom-in overflow-hidden rounded-[12px]"
                        >
                          <img
                            src={note.imageUrl}
                            alt="Note attachment"
                            className="max-h-48 w-full object-cover"
                          />
                        </button>
                        <div className="absolute right-1.5 top-1.5 flex items-center gap-1">
                          <NoteReactionPicker
                            reactions={note.reactions}
                            currentAuthor="builder"
                            align="right"
                            variant="overlay"
                            onToggle={(emoji) => onToggleNoteReaction(item.id, note.id, emoji)}
                          />
                          <button
                            type="button"
                            aria-label="Download image"
                            title="Download image"
                            onClick={(e) => {
                              e.stopPropagation();
                              void downloadImage(note.imageUrl!, `${item.title}-note`);
                            }}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md transition-colors hover:bg-black/80"
                          >
                            <Download size={12} strokeWidth={2.3} />
                          </button>
                          <button
                            type="button"
                            aria-label="Remove image from note"
                            title="Remove image"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onRemoveNoteImage(item.id, note.id);
                            }}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md transition-colors hover:bg-rose-600"
                          >
                            <X size={12} strokeWidth={2.4} />
                          </button>
                        </div>
                        {(note.reactions?.length ?? 0) > 0 && (
                          <div className="absolute bottom-2 left-2 z-10">
                            <NoteReactionBadges
                              reactions={note.reactions}
                              currentAuthor="builder"
                              align="left"
                              overlay
                              onToggle={(emoji) => onToggleNoteReaction(item.id, note.id, emoji)}
                            />
                          </div>
                        )}
                      </div>
                    )}
                    {note.body && <p className="whitespace-pre-wrap">{note.body}</p>}
                  </div>
                  {!note.imageUrl && (
                    <NoteReactionBadges
                      reactions={note.reactions}
                      currentAuthor="builder"
                      align={isBuilder ? 'right' : 'left'}
                      onToggle={(emoji) => onToggleNoteReaction(item.id, note.id, emoji)}
                    />
                  )}
                  <div className="mt-1 flex items-center gap-2 px-1">
                    <span
                      className="text-[10px]"
                      style={{ color: 'var(--text-tertiary)' }}
                    >
                      {note.authorName}
                    </span>
                    <NoteReactionPicker
                      reactions={note.reactions}
                      currentAuthor="builder"
                      align={isBuilder ? 'right' : 'left'}
                      onToggle={(emoji) => onToggleNoteReaction(item.id, note.id, emoji)}
                    />
                    {confirmDeleteNoteId === note.id ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteNote(item.id, note.id);
                          setConfirmDeleteNoteId(null);
                        }}
                        className="cursor-pointer rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-semibold text-white"
                      >
                        Delete?
                      </button>
                    ) : (
                      <button
                        type="button"
                        aria-label="Delete note"
                        title="Delete note"
                        onClick={() => setConfirmDeleteNoteId(note.id)}
                        className="cursor-pointer opacity-45 transition-opacity hover:text-rose-500 hover:opacity-100"
                        style={{ color: 'var(--text-tertiary)' }}
                      >
                        <Trash2 size={11} strokeWidth={2} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {item.screenshotUrl && (
            <div className="relative inline-block rounded-xl">
              <button
                type="button"
                onClick={() =>
                  setLightbox({
                    url: item.screenshotUrl!,
                    filename: `${item.title}-screenshot`,
                    isScreenshot: true,
                    onRemove: async () => {
                      await onUpdate(item.id, { screenshotUrl: null });
                      setLightbox(null);
                    },
                  })
                }
                className="block cursor-zoom-in overflow-hidden rounded-xl"
              >
                <img
                  src={item.screenshotUrl}
                  alt="Client attachment"
                  className="max-h-56 rounded-xl object-contain"
                />
              </button>
              <div className="absolute right-2 top-2 flex items-center gap-1">
                <NoteReactionPicker
                  reactions={item.screenshotReactions}
                  currentAuthor="builder"
                  align="right"
                  variant="overlay"
                  onToggle={(emoji) => onToggleScreenshotReaction(item.id, emoji)}
                />
                <button
                  type="button"
                  aria-label="Download image"
                  title="Download image"
                  onClick={(e) => {
                    e.stopPropagation();
                    void downloadImage(item.screenshotUrl!, `${item.title}-screenshot`);
                  }}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md transition-colors hover:bg-black/80"
                >
                  <Download size={12} strokeWidth={2.3} />
                </button>
                <button
                  type="button"
                  aria-label="Remove screenshot"
                  title="Remove image"
                  onClick={() => void onUpdate(item.id, { screenshotUrl: null })}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md transition-colors hover:bg-rose-600"
                >
                  <X size={12} strokeWidth={2.4} />
                </button>
              </div>
              {(item.screenshotReactions?.length ?? 0) > 0 && (
                <div className="absolute bottom-2 left-2 z-10">
                  <NoteReactionBadges
                    reactions={item.screenshotReactions}
                    currentAuthor="builder"
                    align="left"
                    overlay
                    onToggle={(emoji) => onToggleScreenshotReaction(item.id, emoji)}
                  />
                </div>
              )}
            </div>
          )}

          {replyImage && (
            <div
              className="inline-flex items-center gap-2 rounded-xl p-1"
              style={{
                backgroundColor: 'var(--glass-surface-strong)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <img
                src={replyImage}
                alt="Reply attachment preview"
                className="h-11 w-11 rounded-lg object-cover"
              />
              <button
                type="button"
                aria-label="Remove attached image"
                onClick={() => setReplyImage(null)}
                className="mr-1 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full"
                style={{
                  backgroundColor: 'var(--glass-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <X size={12} />
              </button>
            </div>
          )}

          {/* Builder Reply Input */}
          <form
            onSubmit={handleBuilderReply}
            className="flex items-center gap-1.5 rounded-full px-1.5 py-1"
            style={{
              backgroundColor: 'var(--glass-surface-strong)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              aria-label="Attach image to reply"
              onClick={() => fileInputRef.current?.click()}
              disabled={isReplying}
              className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full transition-opacity hover:opacity-80 disabled:opacity-40"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Camera size={15} strokeWidth={1.9} />
            </button>
            <input
              type="text"
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Write a comment..."
              disabled={isReplying}
              className="min-w-0 flex-1 bg-transparent py-1 pl-1 text-[13px] outline-none placeholder:opacity-55"
              style={{ color: 'var(--text-primary)' }}
            />
            <button
              type="submit"
              aria-label="Send reply"
              disabled={(!replyText.trim() && !replyImage) || isReplying}
              className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full disabled:opacity-25"
              style={{
                backgroundColor: 'var(--accent-ink)',
                color: 'var(--accent-ink-fg)',
              }}
            >
              {isReplying ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <ArrowUp size={14} strokeWidth={2.4} />
              )}
            </button>
          </form>
          </div>
        </div>
      )}
      {/* Full-size Image Lightbox in Admin Console */}
      {lightbox && (
        <div
          className="animate-fade-in fixed inset-0 z-[60] flex flex-col items-center justify-center gap-4 bg-black/86 p-5 backdrop-blur-md"
          onClick={() => setLightbox(null)}
        >
          <button
            type="button"
            aria-label="Close image"
            onClick={() => setLightbox(null)}
            className="absolute right-5 top-5 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-md"
          >
            <X size={18} />
          </button>
          <img
            src={lightbox.url}
            alt="Full size preview"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[72dvh] max-w-full rounded-2xl object-contain shadow-2xl"
          />
          {(lightbox.isScreenshot || lightbox.noteId) && (
            <QuickReactionBar
              reactions={
                lightbox.isScreenshot
                  ? item.screenshotReactions
                  : notes.find((n) => n.id === lightbox.noteId)?.reactions
              }
              currentAuthor="builder"
              onToggle={(emoji) => {
                if (lightbox.isScreenshot) {
                  return onToggleScreenshotReaction(item.id, emoji);
                }
                if (lightbox.noteId) {
                  return onToggleNoteReaction(item.id, lightbox.noteId, emoji);
                }
              }}
            />
          )}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void downloadImage(lightbox.url, lightbox.filename);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white/15 px-4 py-2 text-[13px] font-semibold text-white backdrop-blur-md ring-1 ring-white/20 transition-transform active:scale-95 hover:bg-white/25"
            >
              <Download size={14} />
              Download
            </button>
            {lightbox.onRemove && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void lightbox.onRemove?.();
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-rose-600/90 px-4 py-2 text-[13px] font-semibold text-white backdrop-blur-md transition-transform active:scale-95"
              >
                <Trash2 size={14} />
                Remove Image
              </button>
            )}
          </div>
        </div>
      )}
    </article>
  );
};
