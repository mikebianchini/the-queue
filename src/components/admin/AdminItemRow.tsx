import React, { useRef, useState } from 'react';
import {
  ArrowUp,
  Camera,
  Check,
  Copy,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Trash2,
  X,
} from 'lucide-react';
import { buildClaudeCodePrompt } from '../../lib/promptBuilder';
import { ItemIconBadge } from '../../lib/itemIcon';
import type {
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
}) => {
  const [copied, setCopied] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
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

  const handleCopyPrompt = async () => {
    const prompt = buildClaudeCodePrompt(item, workspace);
    try {
      await navigator.clipboard.writeText(prompt);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = prompt;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <article className="liquid-glass-card rounded-[22px] p-5">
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

          {expanded && (
            <div
              className="mt-3 space-y-3 rounded-[18px] p-4"
              style={{
                backgroundColor: 'var(--glass-subtle)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <div
                className="text-[10px] font-semibold uppercase tracking-[0.06em]"
                style={{ color: 'var(--text-tertiary)' }}
              >
                Conversation
              </div>

              <div className="space-y-2.5">
                {/* Original Client Note */}
                <div className="flex flex-col items-start">
                  <div
                    className="max-w-[88%] rounded-[16px] rounded-bl-[5px] px-3.5 py-2 text-[13px] leading-relaxed"
                    style={{
                      backgroundColor: 'var(--glass-surface-strong)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  >
                    <p className="whitespace-pre-wrap">{item.rawInput}</p>
                  </div>
                  <span
                    className="mt-0.5 px-1 text-[10px]"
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
                        className={`max-w-[88%] overflow-hidden text-[13px] leading-relaxed ${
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
                          <img
                            src={note.imageUrl}
                            alt="Note attachment"
                            className={`max-h-48 w-full rounded-[12px] object-cover ${
                              note.body ? 'mb-1.5' : ''
                            }`}
                          />
                        )}
                        {note.body && <p className="whitespace-pre-wrap">{note.body}</p>}
                      </div>
                      <span
                        className="mt-0.5 px-1 text-[10px]"
                        style={{ color: 'var(--text-tertiary)' }}
                      >
                        {note.authorName}
                      </span>
                    </div>
                  );
                })}
              </div>

              {item.screenshotUrl && (
                <img
                  src={item.screenshotUrl}
                  alt="Client attachment"
                  className="max-h-56 rounded-xl object-contain"
                />
              )}

              {replyImage && (
                <div className="inline-flex items-center gap-2 rounded-xl p-1"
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
        </div>

        {/* Right: Status Segmented Control + Quote + Copy Prompt */}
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
            {/* Copy Prompt Button */}
            <button
              type="button"
              onClick={() => void handleCopyPrompt()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-transform active:scale-95"
              style={{
                backgroundColor: 'var(--accent-ink)',
                color: 'var(--accent-ink-fg)',
              }}
            >
              {copied ? (
                <>
                  <Check size={13} strokeWidth={2.5} />
                  Copied
                </>
              ) : (
                <>
                  <Copy size={13} strokeWidth={2.1} />
                  Copy Prompt
                </>
              )}
            </button>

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
    </article>
  );
};
