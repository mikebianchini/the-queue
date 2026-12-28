import React, { useRef, useState } from 'react';
import { ArrowUp, Camera, Loader2, X } from 'lucide-react';
import { IMAGE_ERROR_MESSAGE, prepareImage } from '../../lib/prepareImage';

interface InputBarProps {
  onSubmit: (rawInput: string, screenshotUrl: string | null) => Promise<boolean>;
  onImageError: (message: string) => void;
  isSubmitting: boolean;
}

export const InputBar: React.FC<InputBarProps> = ({ onSubmit, onImageError, isSubmitting }) => {
  const [text, setText] = useState('');
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null);
  const [isPreparingImage, setIsPreparingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const canSend = text.trim().length > 0 && !isSubmitting && !isPreparingImage;

  const adjustHeight = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setIsPreparingImage(true);
    try {
      setScreenshotUrl(await prepareImage(file));
    } catch {
      onImageError(IMAGE_ERROR_MESSAGE);
    } finally {
      setIsPreparingImage(false);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canSend) return;
    const payloadText = text.trim();
    const payloadImage = screenshotUrl;
    setText('');
    setScreenshotUrl(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    const sent = await onSubmit(payloadText, payloadImage);
    if (!sent) {
      setText(payloadText);
      setScreenshotUrl(payloadImage);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 pt-6 md:sticky md:inset-x-auto"
      style={{
        paddingBottom: 'max(env(safe-area-inset-bottom), 16px)',
        backgroundImage: 'var(--glass-fade-bottom)',
      }}
    >
      <div className="mx-auto max-w-md px-4">
        {/* Optional screenshot thumbnail preview */}
        {screenshotUrl && (
          <div className="liquid-glass-pill pointer-events-auto mb-2.5 inline-flex items-center gap-2 rounded-2xl p-1.5">
            <img
              src={screenshotUrl}
              alt="Screenshot preview"
              className="h-12 w-12 rounded-xl object-cover"
            />
            <button
              type="button"
              aria-label="Remove screenshot"
              onClick={() => setScreenshotUrl(null)}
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

        {/* Floating Apple Liquid Glass Pill */}
        <form
          onSubmit={handleSubmit}
          className="liquid-glass-pill pointer-events-auto flex items-end gap-2 rounded-[28px] px-2.5 py-2"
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
            aria-label="Attach screenshot"
            onClick={() => fileInputRef.current?.click()}
            disabled={isSubmitting}
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-all hover:opacity-80 active:scale-90 disabled:opacity-40"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Camera size={20} strokeWidth={1.8} />
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              adjustHeight();
            }}
            onKeyDown={handleKeyDown}
            placeholder={screenshotUrl ? 'Describe this image to send...' : 'Add to The Queue...'}
            disabled={isSubmitting}
            className="max-h-28 min-h-[36px] flex-1 resize-none bg-transparent py-[7px] text-[15px] leading-[1.35] outline-none placeholder:opacity-55"
            style={{ color: 'var(--text-primary)' }}
          />

          <button
            type="submit"
            aria-label="Send to The Queue"
            disabled={!canSend}
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-all duration-150 active:scale-90 disabled:cursor-default disabled:opacity-25"
            style={{
              backgroundColor: 'var(--accent-ink)',
              color: 'var(--accent-ink-fg)',
            }}
          >
            {isSubmitting || isPreparingImage ? (
              <Loader2 size={17} className="animate-spin" />
            ) : (
              <ArrowUp size={18} strokeWidth={2.4} />
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
