import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Camera, Download, FileText, Loader2, MessageSquare, Trash2, X } from 'lucide-react';
import { formatDateTime } from '../../lib/dateTime';
import { downloadImage } from '../../lib/downloadImage';
import { IMAGE_ERROR_MESSAGE, prepareImage } from '../../lib/prepareImage';
import { ItemIconBadge } from '../../lib/itemIcon';
import { STATUS_META } from '../../lib/taskMeta';
import {
  NoteReactionBadges,
  NoteReactionPicker,
  QuickReactionBar,
} from '../NoteReactions';
import { StatusIcon } from '../TaskMetaIcons';
import { TaskTimeline } from '../TaskTimeline';
import type { QueueItem } from '../../types/queue';

interface ItemDetailSheetProps {
  item: QueueItem | null;
  workspaceName: string;
  variant?: 'sheet' | 'pane';
  autoFocusReply?: boolean;
  onClose: () => void;
  onAddNote: (itemId: string, body: string, imageUrl: string | null) => Promise<boolean>;
  onImageError: (message: string) => void;
  onDeleteNote: (itemId: string, noteId: string) => Promise<void>;
  onRemoveNoteImage: (itemId: string, noteId: string) => Promise<void>;
  onRemoveScreenshot: (itemId: string) => Promise<void>;
  onToggleNoteReaction: (itemId: string, noteId: string, emoji: string) => Promise<void>;
  onToggleScreenshotReaction: (itemId: string, emoji: string) => Promise<void>;
  onDeleteItem: (itemId: string) => Promise<void>;
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export const ItemDetailSheet: React.FC<ItemDetailSheetProps> = ({
  item,
  workspaceName,
  variant = 'sheet',
  autoFocusReply = false,
  onClose,
  onAddNote,
  onDeleteNote,
  onRemoveNoteImage,
  onImageError,
  onRemoveScreenshot,
  onToggleNoteReaction,
  onToggleScreenshotReaction,
  onDeleteItem,
}) => {
  const [replyText, setReplyText] = useState('');
  const [replyImage, setReplyImage] = useState<string | null>(null);
  const [isPreparingImage, setIsPreparingImage] = useState(false);
  const [lightbox, setLightbox] = useState<{
    url: string;
    filename: string;
    noteId?: string;
    isScreenshot?: boolean;
    onRemove?: () => Promise<void>;
  } | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replyInputRef = useRef<HTMLInputElement>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setConfirmDelete(false);
    setConfirmDeleteNoteId(null);
    if (item && autoFocusReply) {
      window.setTimeout(() => replyInputRef.current?.focus(), 220);
    }
  }, [item?.id, autoFocusReply]);

  useEffect(() => {
    if (!item) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightbox) {
          setLightbox(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [item, lightbox, onClose]);

  useEffect(() => {
    if (item) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [item?.id, item?.notes?.length]);

  if (!item) {
    if (variant === 'pane') {
      return (
        <div className="flex h-full flex-col items-center justify-center px-8 text-center">
          <div className="liquid-glass-card max-w-xs rounded-[24px] px-6 py-7">
            <div
              className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl"
              style={{
                backgroundColor: 'var(--glass-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <MessageSquare size={20} strokeWidth={1.8} />
            </div>
            <p
              className="text-[15px] font-semibold tracking-[-0.015em]"
              style={{ color: 'var(--text-primary)' }}
            >
              Select a task
            </p>
            <p
              className="mt-1 text-[13px] leading-relaxed"
              style={{ color: 'var(--text-secondary)' }}
            >
              Tap any item on the left to view notes, screenshots, and reply in real time.
            </p>
          </div>
        </div>
      );
    }
    return null;
  }

  const statusMeta = STATUS_META[item.status] ?? STATUS_META.later;
  const statusLabel = statusMeta.sectionLabel;

  const notes = item.notes ?? [];
  const canSend = (replyText.trim().length > 0 || replyImage !== null) && !isSending && !isPreparingImage;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setIsPreparingImage(true);
    try {
      setReplyImage(await prepareImage(file));
    } catch {
      onImageError(IMAGE_ERROR_MESSAGE);
    } finally {
      setIsPreparingImage(false);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canSend) return;
    const body = replyText.trim();
    const image = replyImage;
    setReplyText('');
    setReplyImage(null);
    setIsSending(true);
    try {
      const sent = await onAddNote(item.id, body, image);
      if (!sent) {
        setReplyText(body);
        setReplyImage(image);
      }
    } finally {
      setIsSending(false);
    }
  };

  const isPane = variant === 'pane';

  const content = (
    <div
      role={isPane ? 'region' : 'dialog'}
      aria-modal={isPane ? undefined : true}
      aria-label={item.title}
      onClick={(e) => e.stopPropagation()}
      className={
        isPane
          ? 'flex h-full w-full flex-col'
          : 'liquid-glass-sheet animate-sheet-up flex max-h-[86dvh] w-full max-w-md flex-col rounded-t-[32px] pt-3'
      }
      style={
        isPane
          ? {
              paddingTop: 'max(env(safe-area-inset-top), 18px)',
            }
          : undefined
      }
    >
      {/* Fixed Header */}
      <div
        className="shrink-0 px-6 pb-4"
        style={{ borderBottom: '1px solid var(--glass-divider)' }}
      >
        {!isPane && (
          <div className="mb-3.5 flex justify-center">
            <div
              className="h-1 w-9 rounded-full"
              style={{ backgroundColor: 'var(--border-hairline)' }}
            />
          </div>
        )}

          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex shrink-0 items-center gap-1.5">
                <span className={statusMeta.textClass}>
                  <StatusIcon status={item.status} size={12} />
                </span>
                <span
                  className={`text-[11px] font-semibold uppercase tracking-[0.07em] ${statusMeta.textClass}`}
                >
                  {statusLabel}
                </span>
              </div>
              <span
                className="truncate text-[11px] font-medium tabular-nums"
                style={{ color: 'var(--text-tertiary)' }}
              >
                {item.status === 'done' && item.completedAt
                  ? `· ${formatDateTime(item.completedAt)}`
                  : item.status === 'building' && (item.startedAt ?? item.updatedAt)
                    ? `· Started ${formatDateTime(item.startedAt ?? item.updatedAt)}`
                    : `· Added ${formatDateTime(item.createdAt)}`}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {confirmDelete ? (
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={async () => {
                    setIsDeleting(true);
                    try {
                      await onDeleteItem(item.id);
                    } finally {
                      setIsDeleting(false);
                      setConfirmDelete(false);
                    }
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white active:scale-95 disabled:opacity-50"
                >
                  {isDeleting ? <Loader2 size={12} className="animate-spin" /> : 'Delete?'}
                </button>
              ) : (
                <button
                  type="button"
                  aria-label="Delete task"
                  onClick={() => setConfirmDelete(true)}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-rose-500/80 transition-opacity hover:opacity-100"
                  style={{ backgroundColor: 'var(--glass-subtle)' }}
                >
                  <Trash2 size={13} strokeWidth={2} />
                </button>
              )}

              {!isPane && (
                <button
                  type="button"
                  aria-label="Close"
                  onClick={onClose}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-opacity hover:opacity-80"
                  style={{
                    backgroundColor: 'var(--glass-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <X size={15} strokeWidth={2.2} />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-start gap-3">
            <ItemIconBadge item={item} size="md" />
            <div className="min-w-0 flex-1">
              <h3
                className="text-[19px] font-semibold leading-snug tracking-[-0.02em]"
                style={{ color: 'var(--text-primary)' }}
              >
                {item.title}
              </h3>

              {item.description && (
                <p
                  className="mt-1.5 text-[14px] leading-relaxed"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {item.description}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Scrollable Conversation & Attachments */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
          {item.screenshotUrl && (
            <div className="group relative rounded-[20px]">
              <button
                type="button"
                onClick={() =>
                  setLightbox({
                    url: item.screenshotUrl!,
                    filename: `${item.title}-screenshot`,
                    isScreenshot: true,
                    onRemove: async () => {
                      await onRemoveScreenshot(item.id);
                      setLightbox(null);
                    },
                  })
                }
                className="block w-full cursor-zoom-in overflow-hidden rounded-[20px]"
              >
                <img
                  src={item.screenshotUrl}
                  alt="Attached screenshot"
                  className="max-h-56 w-full object-cover transition-transform duration-200 group-hover:scale-[1.01]"
                />
              </button>
              <div className="absolute right-2.5 top-2.5 flex items-center gap-1">
                <NoteReactionPicker
                  reactions={item.screenshotReactions}
                  currentAuthor="client"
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
                  <Download size={13} strokeWidth={2.3} />
                </button>
                <button
                  type="button"
                  aria-label="Remove screenshot"
                  title="Remove image"
                  onClick={() => void onRemoveScreenshot(item.id)}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md transition-colors hover:bg-rose-600"
                >
                  <X size={14} strokeWidth={2.4} />
                </button>
              </div>
              {(item.screenshotReactions?.length ?? 0) > 0 && (
                <div className="absolute bottom-2.5 left-2.5 z-10">
                  <NoteReactionBadges
                    reactions={item.screenshotReactions}
                    currentAuthor="client"
                    align="left"
                    overlay
                    onToggle={(emoji) => onToggleScreenshotReaction(item.id, emoji)}
                  />
                </div>
              )}
            </div>
          )}

          {/* Read-Only Task Notes (Admin-authored, visible to anyone) */}
          {(item.notesText?.trim() || (item.notesImages?.length ?? 0) > 0) && (
            <div
              className="space-y-2.5 rounded-[20px] p-4"
              style={{
                backgroundColor: 'var(--glass-subtle)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <div className="flex items-center gap-1.5">
                <FileText size={12} strokeWidth={2.2} style={{ color: 'var(--text-tertiary)' }} />
                <span
                  className="text-[11px] font-semibold uppercase tracking-[0.06em]"
                  style={{ color: 'var(--text-tertiary)' }}
                >
                  Notes
                </span>
              </div>

              {item.notesText?.trim() && (
                <p
                  className="whitespace-pre-wrap text-[14px] leading-relaxed"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {item.notesText}
                </p>
              )}

              {(item.notesImages?.length ?? 0) > 0 && (
                <div className="flex flex-wrap gap-2 pt-0.5">
                  {(item.notesImages ?? []).map((imgUrl, idx) => (
                    <div
                      key={`${item.id}-client-note-img-${idx}`}
                      className="relative overflow-hidden rounded-[14px]"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setLightbox({
                            url: imgUrl,
                            filename: `${item.title}-note-${idx + 1}`,
                          })
                        }
                        className="block cursor-zoom-in"
                      >
                        <img
                          src={imgUrl}
                          alt={`Task note image ${idx + 1}`}
                          className="h-32 w-auto max-w-[240px] rounded-[14px] object-cover"
                        />
                      </button>
                      <button
                        type="button"
                        aria-label="Download image"
                        title="Download image"
                        onClick={(e) => {
                          e.stopPropagation();
                          void downloadImage(imgUrl, `${item.title}-note-${idx + 1}`);
                        }}
                        className="absolute right-1.5 top-1.5 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md transition-colors hover:bg-black/80"
                      >
                        <Download size={12} strokeWidth={2.3} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Task Timeline (customer-facing milestones) */}
          <div
            className="rounded-[20px] p-4"
            style={{
              backgroundColor: 'var(--glass-subtle)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <TaskTimeline item={item} audience="client" />
          </div>

          {/* Comments Thread */}
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <MessageSquare size={12} strokeWidth={2.2} style={{ color: 'var(--text-tertiary)' }} />
                <span
                  className="text-[11px] font-semibold uppercase tracking-[0.06em]"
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

            {/* Opening Client Note Bubble */}
            <div className="flex flex-col items-end">
              <div
                className="max-w-[85%] rounded-[20px] rounded-br-[6px] px-4 py-2.5 text-[14px] leading-relaxed"
                style={{
                  backgroundColor: 'var(--accent-ink)',
                  color: 'var(--accent-ink-fg)',
                }}
              >
                <p className="whitespace-pre-wrap">{item.rawInput}</p>
              </div>
              <span
                className="mt-1 px-1 text-[11px]"
                style={{ color: 'var(--text-tertiary)' }}
              >
                {workspaceName} · {formatRelativeTime(item.createdAt)}
              </span>
            </div>

            {/* Follow-up Notes */}
            {notes.map((note) => {
              const isClient = note.author === 'client';
              const hasImageOnly = Boolean(note.imageUrl && !note.body);
              return (
                <div
                  key={note.id}
                  className={`animate-row-in flex flex-col ${isClient ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] text-[14px] leading-relaxed ${
                      isClient
                        ? 'rounded-[20px] rounded-br-[6px]'
                        : 'rounded-[20px] rounded-bl-[6px]'
                    } ${hasImageOnly ? 'p-1.5' : 'px-4 py-2.5'}`}
                    style={
                      isClient
                        ? {
                            backgroundColor: 'var(--accent-ink)',
                            color: 'var(--accent-ink-fg)',
                          }
                        : {
                            backgroundColor: 'var(--glass-subtle)',
                            color: 'var(--text-primary)',
                            border: '1px solid var(--border-hairline)',
                          }
                    }
                  >
                    {note.imageUrl && (
                      <div className={`group/img relative rounded-[14px] ${note.body ? 'mb-2' : ''}`}>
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
                          className="block w-full cursor-zoom-in overflow-hidden rounded-[14px]"
                        >
                          <img
                            src={note.imageUrl}
                            alt="Note attachment"
                            className="max-h-52 w-full object-cover"
                          />
                        </button>
                        <div className="absolute right-1.5 top-1.5 flex items-center gap-1">
                          <NoteReactionPicker
                            reactions={note.reactions}
                            currentAuthor="client"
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
                              currentAuthor="client"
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
                      currentAuthor="client"
                      align={isClient ? 'right' : 'left'}
                      onToggle={(emoji) => onToggleNoteReaction(item.id, note.id, emoji)}
                    />
                  )}
                  <div className="mt-1 flex items-center gap-2 px-1">
                    <span
                      className="text-[11px]"
                      style={{ color: 'var(--text-tertiary)' }}
                    >
                      {note.authorName} · {formatRelativeTime(note.createdAt)}
                    </span>
                    <NoteReactionPicker
                      reactions={note.reactions}
                      currentAuthor="client"
                      align={isClient ? 'right' : 'left'}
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

            <div ref={threadEndRef} />
          </div>
        </div>

        {/* Pinned Conversational Reply Input with Image Upload */}
        <div
          className="shrink-0 px-4 pt-3"
          style={{
            borderTop: '1px solid var(--glass-divider)',
            paddingBottom: 'max(env(safe-area-inset-bottom), 16px)',
          }}
        >
          {replyImage && (
            <div className="liquid-glass-pill mb-2 inline-flex items-center gap-2 rounded-2xl p-1.5">
              <img
                src={replyImage}
                alt="Attachment preview"
                className="h-12 w-12 rounded-xl object-cover"
              />
              <button
                type="button"
                aria-label="Remove image"
                onClick={() => setReplyImage(null)}
                className="mr-1 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full"
                style={{
                  backgroundColor: 'var(--glass-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <X size={13} strokeWidth={2.4} />
              </button>
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="liquid-glass-pill flex items-center gap-1.5 rounded-full px-1.5 py-1.5"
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
              aria-label="Attach image to note"
              onClick={() => fileInputRef.current?.click()}
              disabled={isSending}
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-opacity hover:opacity-80 active:scale-90 disabled:opacity-40"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Camera size={18} strokeWidth={1.85} />
            </button>

            <input
              ref={replyInputRef}
              type="text"
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Add a comment..."
              disabled={isSending}
              className="min-w-0 flex-1 bg-transparent py-1.5 pl-1 text-[14px] outline-none placeholder:opacity-55"
              style={{ color: 'var(--text-primary)' }}
            />

            <button
              type="submit"
              aria-label="Send note"
              disabled={!canSend}
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-transform active:scale-90 disabled:cursor-default disabled:opacity-25"
              style={{
                backgroundColor: 'var(--accent-ink)',
                color: 'var(--accent-ink-fg)',
              }}
            >
              {isSending || isPreparingImage ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <ArrowUp size={16} strokeWidth={2.4} />
              )}
            </button>
          </form>
        </div>

      {/* Full-size Image Lightbox */}
      {lightbox && (
        <div
          className="animate-fade-in fixed inset-0 z-[60] flex flex-col items-center justify-center gap-4 bg-black/86 p-5 backdrop-blur-md"
          onClick={(e) => {
            e.stopPropagation();
            setLightbox(null);
          }}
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
            className="max-h-[70dvh] max-w-full rounded-2xl object-contain shadow-2xl"
          />
          {(lightbox.isScreenshot || lightbox.noteId) && (
            <QuickReactionBar
              reactions={
                lightbox.isScreenshot
                  ? item.screenshotReactions
                  : notes.find((n) => n.id === lightbox.noteId)?.reactions
              }
              currentAuthor="client"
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
    </div>
  );

  if (isPane) {
    return content;
  }

  return (
    <div
      className="animate-fade-in fixed inset-0 z-50 flex items-end justify-center bg-black/38 backdrop-blur-[8px] md:hidden"
      onClick={onClose}
    >
      {content}
    </div>
  );
};
