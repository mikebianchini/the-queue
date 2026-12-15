import React, { useRef, useState } from 'react';
import {
  ArrowUp,
  Camera,
  Check,
  ChevronDown,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Send,
  Sparkles,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { dispatchToAgentApi } from '../../lib/api';
import { downloadImage } from '../../lib/downloadImage';
import { buildAgentLaunchCommand, buildClaudeCodePrompt } from '../../lib/promptBuilder';
import { ItemIconBadge } from '../../lib/itemIcon';
import {
  NoteReactionBadges,
  NoteReactionPicker,
  QuickReactionBar,
} from '../NoteReactions';
import type {
  DispatchAgent,
  ItemStatus,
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
}

const STATUS_OPTIONS: { value: ItemStatus; label: string }[] = [
  { value: 'later', label: 'Up Next' },
  { value: 'building', label: 'Building Now' },
  { value: 'done', label: 'Done' },
];

const CATEGORY_STYLES: Record<QueueItem['category'], string> = {
  bug: 'bg-rose-500/12 text-rose-600 dark:text-rose-400',
  tweak: 'bg-sky-500/12 text-sky-600 dark:text-sky-400',
  feature: 'bg-violet-500/12 text-violet-600 dark:text-violet-400',
};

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
}) => {
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);
  const [showPushMenu, setShowPushMenu] = useState(false);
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
  const [expanded, setExpanded] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyImage, setReplyImage] = useState<string | null>(null);
  const [isReplying, setIsReplying] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const notes = item.notes ?? [];

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setReplyImage(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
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
    await copyText(buildClaudeCodePrompt(item, workspace), 'Copied');
  };

  const handleOpenClaudeProject = async () => {
    setShowPushMenu(false);
    const projectUrl = workspace?.claudeProjectUrl?.trim();
    if (!projectUrl) {
      setDispatchResult({
        message: 'Add a Claude Project URL for this client in Manage Clients first.',
        isError: true,
      });
      return;
    }

    const fullPrompt = buildClaudeCodePrompt(item, workspace);
    await copyText(fullPrompt, 'Prompt Copied');

    if (item.status !== 'building') {
      void onUpdate(item.id, { status: 'building' });
    }

    // Append ?q=... so Claude pre-fills the prompt box when supported (clipboard remains a fallback)
    const separator = projectUrl.includes('?') ? '&' : '?';
    const prefillPrompt = fullPrompt.slice(0, 1800);
    const launchUrl = `${projectUrl}${separator}q=${encodeURIComponent(prefillPrompt)}`;

    setDispatchResult({
      message: 'Opening Claude Project (prompt also copied to clipboard)',
      url: launchUrl,
    });

    window.open(launchUrl, '_blank', 'noopener,noreferrer');
  };

  const handlePushToAgent = async (agent: DispatchAgent) => {
    setShowPushMenu(false);
    setIsDispatching(true);
    setDispatchResult(null);

    const fullPrompt = buildClaudeCodePrompt(item, workspace);

    try {
      const res = await dispatchToAgentApi({
        itemId: item.id,
        agent,
        prompt: fullPrompt,
      });

      const failed = res.dispatch?.status === 'failed';
      if (item.status !== 'building' && !failed) {
        await onUpdate(item.id, { status: 'building' });
      }

      if (agent === 'claude_project') {
        if (res.dispatch?.externalUrl) {
          setDispatchResult({
            message: `Sent to ${workspace?.name ?? 'client'} Claude project`,
            url: res.dispatch.externalUrl,
          });
        } else if (failed) {
          setDispatchResult({
            message: res.dispatch?.error || 'Could not reach the Claude project',
            isError: true,
          });
        } else {
          setDispatchResult({ message: 'Sent to Claude project' });
        }
      } else if (agent === 'claude_cloud') {
        if (res.dispatch?.externalUrl) {
          setDispatchResult({
            message: 'Sent to Claude Cloud',
            url: res.dispatch.externalUrl,
          });
        } else if (res.needsGithubToken) {
          await copyText(fullPrompt, 'Prompt Copied');
          setDispatchResult({
            message: 'Set GITHUB_TOKEN secret on Worker for 1-click Cloud Issues',
            isError: true,
          });
        } else if (res.dispatch?.error) {
          setDispatchResult({ message: res.dispatch.error, isError: true });
        }
      } else {
        const cliAgent = agent === 'claude_local' ? 'claude' : 'antigravity';
        await copyText(
          buildAgentLaunchCommand(cliAgent, item, workspace),
          agent === 'antigravity' ? 'Queued for AGY' : 'Queued for Claude',
        );
        setDispatchResult({
          message:
            agent === 'antigravity'
              ? 'Queued for Antigravity Bridge (auto-opens when Mac is awake)'
              : 'Queued for Claude CLI Bridge + command copied',
        });
      }
    } catch (err) {
      setDispatchResult({
        message: err instanceof Error ? err.message : 'Dispatch failed',
        isError: true,
      });
    } finally {
      setIsDispatching(false);
    }
  };

  return (
    <article
      // Each glass card is its own stacking context (backdrop-filter), so lift the
      // whole card while its Push menu is open or the next card paints over the menu.
      className={`liquid-glass-card relative rounded-[22px] p-5 ${showPushMenu ? 'z-40' : 'z-0'}`}
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        {/* Left: Metadata + Title + Description */}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {item.status === 'building' && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-emerald-600 dark:text-emerald-400">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Building
              </span>
            )}

            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.04em] ${CATEGORY_STYLES[item.category]}`}
            >
              {item.category}
            </span>

            {showWorkspaceBadge && (
              <span
                className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                style={{
                  backgroundColor: 'var(--glass-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                {workspace?.name ?? item.workspaceSlug}
              </span>
            )}

            {item.screenshotUrl && (
              <span
                className="inline-flex items-center gap-1 text-[11px] font-medium"
                style={{ color: 'var(--text-tertiary)' }}
              >
                <ImageIcon size={12} />
                Screenshot
              </span>
            )}

            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-80"
              style={{
                backgroundColor: 'var(--glass-subtle)',
                color: notes.length > 0 ? 'var(--text-primary)' : 'var(--text-tertiary)',
              }}
            >
              <MessageCircle size={11} strokeWidth={2} />
              <span className="tabular-nums">
                {notes.length > 0 ? `${notes.length} ${notes.length === 1 ? 'reply' : 'replies'}` : 'Reply'}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex cursor-pointer items-start gap-3 text-left"
          >
            <ItemIconBadge item={item} size="md" />
            <div className="min-w-0 flex-1">
              <h3
                className="text-[16px] font-semibold tracking-[-0.015em]"
                style={{ color: 'var(--text-primary)' }}
              >
                {item.title}
              </h3>
              <p
                className="mt-0.5 text-[14px] leading-relaxed"
                style={{ color: 'var(--text-secondary)' }}
              >
                {item.description}
              </p>
            </div>
          </button>
        </div>

        {/* Right: Status Segmented Control + Copy Prompt */}
        <div className="flex flex-wrap items-center gap-2.5 lg:flex-col lg:items-end">
          {/* Status Toggle */}
          <div className="liquid-glass-well inline-flex rounded-full p-[3px]">
            {STATUS_OPTIONS.map((opt) => {
              const active = item.status === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => void onUpdate(item.id, { status: opt.value })}
                  className={`cursor-pointer rounded-full px-3 py-1.5 text-[12px] font-semibold transition-all ${
                    active ? 'liquid-glass-thumb' : ''
                  }`}
                  style={{
                    color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Copy Prompt + Push to Agent Menu */}
            <div className="relative flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleCopyPrompt()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-transform active:scale-95"
                style={{
                  backgroundColor: 'var(--accent-ink)',
                  color: 'var(--accent-ink-fg)',
                }}
              >
                {copiedLabel ? (
                  <>
                    <Check size={13} strokeWidth={2.5} />
                    {copiedLabel}
                  </>
                ) : (
                  <>
                    <Copy size={13} strokeWidth={2.1} />
                    Copy Prompt
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isDispatching}
                onClick={() => setShowPushMenu((v) => !v)}
                className="liquid-glass-card inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-semibold active:scale-95 disabled:opacity-50"
                style={{ color: 'var(--text-primary)' }}
                title="Push task to Claude Cloud, Antigravity, or Claude CLI"
              >
                {isDispatching ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <Send size={12} strokeWidth={2.1} />
                )}
                <span>Push</span>
                <ChevronDown size={12} strokeWidth={2.2} />
              </button>

              {showPushMenu && (
                <div
                  className="liquid-glass-pill absolute right-0 top-10 z-30 w-68 rounded-[18px] p-1.5"
                  onMouseLeave={() => setShowPushMenu(false)}
                >
                  <div
                    className="truncate px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.06em]"
                    style={{ color: 'var(--text-tertiary)' }}
                  >
                    {workspace?.githubRepo || workspace?.repoPath || workspace?.name || 'Target Project'}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handlePushToAgent('claude_project')}
                    className="liquid-glass-row flex w-full cursor-pointer items-start gap-2.5 rounded-[12px] px-3 py-2 text-left"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <Sparkles size={14} className="mt-0.5 shrink-0 text-orange-500" />
                    <div>
                      <div className="text-[12px] font-semibold">Send to Claude Project</div>
                      <div className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                        Starts a thread in this client&apos;s project · no copy/paste
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleOpenClaudeProject()}
                    className="liquid-glass-row flex w-full cursor-pointer items-start gap-2.5 rounded-[12px] px-3 py-2 text-left"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <ExternalLink size={14} className="mt-0.5 shrink-0 text-violet-500" />
                    <div>
                      <div className="text-[12px] font-semibold">Open in Claude Project</div>
                      <div className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                        Copies prompt & jumps straight to project thread
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handlePushToAgent('claude_cloud')}
                    className="liquid-glass-row flex w-full cursor-pointer items-start gap-2.5 rounded-[12px] px-3 py-2 text-left"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <Cloud size={14} className="mt-0.5 shrink-0 text-sky-500" />
                    <div>
                      <div className="text-[12px] font-semibold">Claude Cloud (24/7)</div>
                      <div className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                        Creates @claude GitHub Issue · works lid closed
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handlePushToAgent('antigravity')}
                    className="liquid-glass-row flex w-full cursor-pointer items-start gap-2.5 rounded-[12px] px-3 py-2 text-left"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <Terminal size={14} className="mt-0.5 shrink-0 text-emerald-500" />
                    <div>
                      <div className="text-[12px] font-semibold">Antigravity Chat (Mac)</div>
                      <div className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                        Queues in D1 · auto-opens chat when Mac wakes
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handlePushToAgent('claude_local')}
                    className="liquid-glass-row flex w-full cursor-pointer items-start gap-2.5 rounded-[12px] px-3 py-2 text-left"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <Terminal size={14} className="mt-0.5 shrink-0 text-amber-500" />
                    <div>
                      <div className="text-[12px] font-semibold">Claude Code CLI (Mac)</div>
                      <div className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                        Queues for bridge + copies terminal command
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            {/* 2-Step Delete Button */}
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
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-rose-600 px-3 py-1.5 text-[12px] font-semibold text-white transition-transform active:scale-95 disabled:opacity-50"
                >
                  {isDeleting ? <Loader2 size={12} className="animate-spin" /> : 'Delete?'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full"
                  style={{
                    backgroundColor: 'var(--glass-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                  aria-label="Cancel delete"
                >
                  <X size={13} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label="Delete task"
                title="Delete task"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-rose-500/80 transition-colors hover:text-rose-600 active:scale-90"
                style={{ backgroundColor: 'var(--glass-subtle)' }}
              >
                <Trash2 size={14} strokeWidth={2} />
              </button>
            )}
          </div>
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

      {/* Full-width Conversation Drawer */}
      {expanded && (
        <div
          className="mt-4 space-y-3 rounded-[18px] p-4"
          style={{
            backgroundColor: 'var(--glass-subtle)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <div className="flex items-center justify-between">
            <span
              className="text-[10px] font-semibold uppercase tracking-[0.06em]"
              style={{ color: 'var(--text-tertiary)' }}
            >
              Conversation
            </span>
            <span
              className="text-[11px] tabular-nums"
              style={{ color: 'var(--text-tertiary)' }}
            >
              {notes.length + 1} {notes.length === 0 ? 'note' : 'notes'}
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
              placeholder="Reply to client..."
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
