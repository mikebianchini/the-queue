import React, { useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronRight,
  Globe,
  Link2,
  Loader2,
  Mail,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { importWorkspaceBrandApi } from '../../lib/api';
import { parseEmailList } from '../../lib/emailDraft';
import type { EmailSettingsResponse, UpsertWorkspaceInput, Workspace } from '../../types/queue';
import { ClaudeSetupWizard } from './ClaudeSetupWizard';

interface ClientManagerModalProps {
  open: boolean;
  workspaces: Workspace[];
  emailSettings?: EmailSettingsResponse | null;
  onOpenEmailSettings?: () => void;
  onEmailClientDigest?: (workspace: Workspace) => void;
  onClose: () => void;
  onCreate: (input: UpsertWorkspaceInput) => Promise<void>;
  onUpdate: (slug: string, patch: UpsertWorkspaceInput) => Promise<void>;
  onDelete: (slug: string) => Promise<void>;
}

const FONT_OPTIONS = [
  { value: '', label: 'Default (Inter)' },
  { value: 'Allo', label: 'Allo' },
  { value: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans' },
];

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 32);
}

export const ClientManagerModal: React.FC<ClientManagerModalProps> = ({
  open,
  workspaces,
  emailSettings = null,
  onOpenEmailSettings,
  onEmailClientDigest,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}) => {
  const [editingSlug, setEditingSlug] = useState<string | null>(null);
  const [setupClaudeSlug, setSetupClaudeSlug] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [contactEmailsInput, setContactEmailsInput] = useState('');
  const [emailAutoNotify, setEmailAutoNotify] = useState(true);
  const [subtitle, setSubtitle] = useState('');
  const [titleFont, setTitleFont] = useState('');
  const [googleFontUrl, setGoogleFontUrl] = useState('');
  const [accentColor, setAccentColor] = useState('');
  const [swatches, setSwatches] = useState<string[]>([]);
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [repoPath, setRepoPath] = useState('');
  const [githubRepo, setGithubRepo] = useState('');
  const [claudeProjectUrl, setClaudeProjectUrl] = useState('');
  const [claudeFireUrl, setClaudeFireUrl] = useState('');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [isPullingBrand, setIsPullingBrand] = useState(false);
  const [brandPullNotice, setBrandPullNotice] = useState<{
    message: string;
    isError?: boolean;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteSlug, setConfirmDeleteSlug] = useState<string | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const parsedContactEmails = parseEmailList(contactEmailsInput);

  const resetForm = () => {
    setEditingSlug(null);
    setIsAdding(false);
    setName('');
    setSlug('');
    setSlugTouched(false);
    setContactEmailsInput('');
    setEmailAutoNotify(true);
    setSubtitle('');
    setTitleFont('');
    setGoogleFontUrl('');
    setAccentColor('');
    setSwatches([]);
    setWebsiteUrl('');
    setRepoPath('');
    setGithubRepo('');
    setClaudeProjectUrl('');
    setClaudeFireUrl('');
    setLogoUrl(null);
    setBrandPullNotice(null);
  };

  const startAdd = () => {
    resetForm();
    setIsAdding(true);
  };

  const startEdit = (ws: Workspace) => {
    setIsAdding(false);
    setEditingSlug(ws.slug);
    setName(ws.name);
    setSlug(ws.slug);
    setSlugTouched(true);
    setContactEmailsInput((ws.contactEmails ?? []).join(', '));
    setEmailAutoNotify(ws.emailAutoNotify ?? true);
    setSubtitle(ws.subtitle ?? '');
    setTitleFont(ws.titleFont ?? '');
    setGoogleFontUrl(ws.googleFontUrl ?? '');
    setAccentColor(ws.accentColor ?? '');
    setSwatches(ws.accentColor ? [ws.accentColor] : []);
    setWebsiteUrl(ws.websiteUrl ?? '');
    setRepoPath(ws.repoPath ?? '');
    setGithubRepo(ws.githubRepo ?? '');
    setClaudeProjectUrl(ws.claudeProjectUrl ?? '');
    setClaudeFireUrl(ws.claudeFireUrl ?? '');
    setLogoUrl(ws.logoUrl ?? null);
    setBrandPullNotice(null);
  };

  const handlePullBrand = async () => {
    if ((!websiteUrl.trim() && !githubRepo.trim()) || isPullingBrand) return;
    setIsPullingBrand(true);
    setBrandPullNotice(null);
    try {
      const brand = await importWorkspaceBrandApi({
        websiteUrl: websiteUrl.trim() || undefined,
        githubRepo: githubRepo.trim() || undefined,
      });

      if (brand.name && (!name.trim() || isAdding)) {
        setName(brand.name);
        if (!editingSlug && !slugTouched) {
          setSlug(slugify(brand.name));
        }
      }
      if (brand.subtitle) setSubtitle(brand.subtitle);
      if (brand.logoUrl) setLogoUrl(brand.logoUrl);
      if (brand.titleFont) setTitleFont(brand.titleFont);
      if (brand.googleFontUrl) setGoogleFontUrl(brand.googleFontUrl);
      if (brand.accentColor) setAccentColor(brand.accentColor);
      if (brand.swatches?.length > 0) setSwatches(brand.swatches);
      if (brand.websiteUrl) setWebsiteUrl(brand.websiteUrl);
      if (brand.githubRepo) setGithubRepo(brand.githubRepo);
      if (brand.repoPath && !repoPath.trim()) setRepoPath(brand.repoPath);

      if (brand.sources.length > 0) {
        setBrandPullNotice({
          message: `Pulled details from ${brand.sources.join(' & ')}`,
        });
      } else {
        setBrandPullNotice({
          message: 'Could not reach that URL or repo — double-check the address.',
          isError: true,
        });
      }
    } catch (err) {
      setBrandPullNotice({
        message: err instanceof Error ? err.message : 'Brand import failed',
        isError: true,
      });
    } finally {
      setIsPullingBrand(false);
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving || parsedContactEmails.invalid.length > 0) return;
    setSaving(true);
    try {
      const payload: UpsertWorkspaceInput = {
        slug: editingSlug ?? (slug.trim() || slugify(name)),
        name: name.trim(),
        subtitle: subtitle.trim(),
        titleFont: titleFont || null,
        googleFontUrl: googleFontUrl.trim() || null,
        accentColor: accentColor.trim() || null,
        websiteUrl: websiteUrl.trim() || null,
        repoPath: repoPath.trim() || null,
        githubRepo: githubRepo.trim() || null,
        claudeProjectUrl: claudeProjectUrl.trim() || null,
        claudeFireUrl: claudeFireUrl.trim() || null,
        logoUrl,
        contactEmails: parsedContactEmails.valid,
        emailAutoNotify,
      };
      if (editingSlug) {
        await onUpdate(editingSlug, payload);
      } else {
        await onCreate(payload);
      }
      resetForm();
    } finally {
      setSaving(false);
    }
  };

  const handleCopyClientLink = async (wsSlug: string) => {
    const link = `${window.location.origin}/?w=${encodeURIComponent(wsSlug)}`;
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = link;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedSlug(wsSlug);
    window.setTimeout(() => setCopiedSlug(null), 1800);
  };

  const showingForm = isAdding || editingSlug !== null;
  const setupWorkspace = setupClaudeSlug
    ? workspaces.find((w) => w.slug === setupClaudeSlug) ?? null
    : null;

  return (
    <div
      className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[8px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Manage Clients"
        onClick={(e) => e.stopPropagation()}
        className="liquid-glass-sheet flex max-h-[85dvh] w-full max-w-lg flex-col rounded-[28px] overflow-hidden"
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-6 py-4"
          style={{ borderBottom: '1px solid var(--glass-divider)' }}
        >
          <div>
            <h2
              className="text-[18px] font-semibold tracking-[-0.02em]"
              style={{ color: 'var(--text-primary)' }}
            >
              Manage Clients
            </h2>
            <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
              Add, edit, or remove client workspaces and logos
            </p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full"
            style={{
              backgroundColor: 'var(--glass-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {setupWorkspace ? (
            <ClaudeSetupWizard
              workspace={setupWorkspace}
              onBack={() => setSetupClaudeSlug(null)}
              onSaveFireUrl={async (wsSlug, nextFireUrl) => {
                await onUpdate(wsSlug, {
                  name: setupWorkspace.name,
                  claudeFireUrl: nextFireUrl,
                });
              }}
            />
          ) : showingForm ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex items-center justify-between">
                <span
                  className="text-[12px] font-semibold uppercase tracking-[0.06em]"
                  style={{ color: 'var(--text-tertiary)' }}
                >
                  {editingSlug ? `Edit ${editingSlug}` : 'New Client'}
                </span>
                <button
                  type="button"
                  onClick={resetForm}
                  className="cursor-pointer text-[12px] font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Cancel
                </button>
              </div>

              {/* Auto-Pull Brand & Details from Website + GitHub Repo */}
              <div
                className="space-y-3 rounded-[18px] p-3.5"
                style={{
                  backgroundColor: 'var(--glass-subtle)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Globe size={13} style={{ color: 'var(--text-tertiary)' }} />
                    <span
                      className="text-[11px] font-semibold uppercase tracking-[0.06em]"
                      style={{ color: 'var(--text-tertiary)' }}
                    >
                      Auto-Fill from Repo &amp; Website
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={(!websiteUrl.trim() && !githubRepo.trim()) || isPullingBrand}
                    onClick={() => void handlePullBrand()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold transition-transform active:scale-95 disabled:opacity-40"
                    style={{
                      backgroundColor: 'var(--accent-ink)',
                      color: 'var(--accent-ink-fg)',
                    }}
                  >
                    {isPullingBrand ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      <Sparkles size={12} />
                    )}
                    <span>{isPullingBrand ? 'Scanning…' : 'Pull Brand & Details'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label
                      className="text-[11px] font-semibold"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Client Website URL
                    </label>
                    <input
                      type="text"
                      value={websiteUrl}
                      onChange={(e) => setWebsiteUrl(e.target.value)}
                      placeholder="https://clientwebsite.com"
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
                      className="text-[11px] font-semibold"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      GitHub Repo
                    </label>
                    <input
                      type="text"
                      value={githubRepo}
                      onChange={(e) => setGithubRepo(e.target.value)}
                      placeholder="owner/repo"
                      className="w-full rounded-[12px] px-3 py-2 text-[13px] outline-none"
                      style={{
                        backgroundColor: 'var(--glass-surface-strong)',
                        color: 'var(--text-primary)',
                        border: '1px solid var(--border-hairline)',
                      }}
                    />
                  </div>
                </div>

                {brandPullNotice && (
                  <div
                    className={`rounded-[12px] px-3 py-1.5 text-[11.5px] font-medium ${
                      brandPullNotice.isError
                        ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                        : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {brandPullNotice.message}
                  </div>
                )}
              </div>

              {/* Logo Picker */}
              <div className="flex items-center gap-3.5">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt="Client logo preview"
                    className="h-14 w-14 rounded-[14px] object-cover"
                    style={{ boxShadow: '0 4px 12px rgba(0,0,0,0.16)' }}
                  />
                ) : (
                  <div
                    className="flex h-14 w-14 items-center justify-center rounded-[14px] text-[15px] font-bold"
                    style={{
                      backgroundColor: 'var(--glass-subtle)',
                      color: 'var(--text-secondary)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  >
                    {(name || 'CL').slice(0, 2).toUpperCase()}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="liquid-glass-card inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <Camera size={13} />
                    {logoUrl ? 'Change Logo' : 'Upload Logo'}
                  </button>
                  {logoUrl && (
                    <button
                      type="button"
                      onClick={() => setLogoUrl(null)}
                      className="cursor-pointer text-[12px] font-medium text-rose-500"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>

              {/* Name */}
              <div className="space-y-1">
                <label
                  className="text-[12px] font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Client Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!editingSlug && !slugTouched) {
                      setSlug(slugify(e.target.value));
                    }
                  }}
                  placeholder="e.g., GF Elite"
                  className="w-full rounded-[14px] px-3.5 py-2.5 text-[14px] outline-none"
                  style={{
                    backgroundColor: 'var(--glass-subtle)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-hairline)',
                  }}
                />
              </div>

              {/* URL Slug */}
              <div className="space-y-1">
                <label
                  className="text-[12px] font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  URL Slug (`/?w=...`)
                </label>
                <input
                  type="text"
                  required
                  disabled={Boolean(editingSlug)}
                  value={slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setSlug(slugify(e.target.value));
                  }}
                  placeholder="e.g., gfuchselite"
                  className="w-full rounded-[14px] px-3.5 py-2.5 text-[14px] outline-none disabled:opacity-55"
                  style={{
                    backgroundColor: 'var(--glass-subtle)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-hairline)',
                  }}
                />
              </div>

              {/* Client Contact Email(s) */}
              <div className="space-y-2">
                <div className="space-y-1">
                  <label
                    className="text-[12px] font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Client Contact Email(s)
                  </label>
                  <input
                    type="text"
                    inputMode="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={contactEmailsInput}
                    onChange={(e) => setContactEmailsInput(e.target.value)}
                    placeholder="owner@client.com, manager@client.com"
                    className="w-full rounded-[14px] px-3.5 py-2.5 text-[13.5px] outline-none"
                    style={{
                      backgroundColor: 'var(--glass-subtle)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  />
                  {parsedContactEmails.invalid.length > 0 ? (
                    <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      Invalid email{parsedContactEmails.invalid.length > 1 ? 's' : ''}:{' '}
                      {parsedContactEmails.invalid.join(', ')}
                    </p>
                  ) : (
                    <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                      Separate multiple contacts with commas. Used for automatic and manual updates.
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={emailAutoNotify}
                  onClick={() => setEmailAutoNotify((v) => !v)}
                  className="liquid-glass-row flex w-full cursor-pointer items-center justify-between gap-3 rounded-[14px] px-3.5 py-2.5 text-left"
                  style={{
                    backgroundColor: 'var(--glass-subtle)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Automatic update emails
                    </p>
                    <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      Send updates when tasks start, ship, or get replies
                    </p>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-[22px] w-10 shrink-0 items-center rounded-full transition-colors ${
                      emailAutoNotify ? 'bg-emerald-500' : 'bg-slate-400/40 dark:bg-white/15'
                    }`}
                  >
                    <span
                      className={`inline-block h-[18px] w-[18px] transform rounded-full bg-white shadow transition-transform ${
                        emailAutoNotify ? 'translate-x-[20px]' : 'translate-x-[2px]'
                      }`}
                    />
                  </span>
                </button>
              </div>

              {/* Subtitle */}
              <div className="space-y-1">
                <label
                  className="text-[12px] font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Subtitle (optional)
                </label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="e.g., Baseball & Softball Training App"
                  className="w-full rounded-[14px] px-3.5 py-2.5 text-[14px] outline-none"
                  style={{
                    backgroundColor: 'var(--glass-subtle)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-hairline)',
                  }}
                />
              </div>

              {/* Title Font & Accent Color */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    className="text-[12px] font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Client Title Font
                  </label>
                  <select
                    value={titleFont}
                    onChange={(e) => setTitleFont(e.target.value)}
                    className="w-full rounded-[14px] px-3.5 py-2.5 text-[14px] outline-none"
                    style={{
                      backgroundColor: 'var(--glass-subtle)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  >
                    {FONT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                    {titleFont &&
                      !FONT_OPTIONS.some((o) => o.value === titleFont) && (
                        <option value={titleFont}>{titleFont} (Pulled)</option>
                      )}
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    className="text-[12px] font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Brand Accent Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={accentColor || '#10B981'}
                      onChange={(e) => setAccentColor(e.target.value.toUpperCase())}
                      aria-label="Pick brand accent color"
                      className="h-10 w-10 shrink-0 cursor-pointer rounded-[12px] border-0 bg-transparent p-0"
                    />
                    <input
                      type="text"
                      value={accentColor}
                      onChange={(e) => setAccentColor(e.target.value)}
                      placeholder="#10B981"
                      className="min-w-0 flex-1 rounded-[14px] px-3 py-2.5 font-mono text-[13px] outline-none"
                      style={{
                        backgroundColor: 'var(--glass-subtle)',
                        color: 'var(--text-primary)',
                        border: '1px solid var(--border-hairline)',
                      }}
                    />
                  </div>
                  {swatches.length > 0 && (
                    <div className="flex items-center gap-1.5 pt-1">
                      {swatches.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setAccentColor(hex)}
                          title={hex}
                          className={`h-5 w-5 cursor-pointer rounded-full border-2 transition-transform hover:scale-110 ${
                            accentColor.toUpperCase() === hex.toUpperCase()
                              ? 'scale-110 border-zinc-900 dark:border-white'
                              : 'border-transparent'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Project Binding for Claude Code & Antigravity */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    className="text-[12px] font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Local Project Folder
                  </label>
                  <input
                    type="text"
                    value={repoPath}
                    onChange={(e) => setRepoPath(e.target.value)}
                    placeholder="e.g., ~/Projects/Gfuchselite"
                    className="w-full rounded-[14px] px-3.5 py-2.5 text-[13px] outline-none"
                    style={{
                      backgroundColor: 'var(--glass-subtle)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <label
                    className="text-[12px] font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    GitHub Repo
                  </label>
                  <input
                    type="text"
                    value={githubRepo}
                    onChange={(e) => setGithubRepo(e.target.value)}
                    placeholder="e.g., mikebianchini/Gfuchselite"
                    className="w-full rounded-[14px] px-3.5 py-2.5 text-[13px] outline-none"
                    style={{
                      backgroundColor: 'var(--glass-subtle)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  />
                </div>
              </div>

              {/* Claude Project URL */}
              <div className="space-y-1">
                <label
                  className="text-[12px] font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Claude Project URL
                </label>
                <input
                  type="url"
                  value={claudeProjectUrl}
                  onChange={(e) => setClaudeProjectUrl(e.target.value)}
                  placeholder="https://claude.ai/code/project/..."
                  className="w-full rounded-[14px] px-3.5 py-2.5 text-[13px] outline-none"
                  style={{
                    backgroundColor: 'var(--glass-subtle)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-hairline)',
                  }}
                />
              </div>

              {/* Claude scheduled task Fire URL (API trigger) */}
              <div className="space-y-1">
                <label
                  className="text-[12px] font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Claude Fire URL
                </label>
                <input
                  type="url"
                  value={claudeFireUrl}
                  onChange={(e) => setClaudeFireUrl(e.target.value)}
                  placeholder="https://api.anthropic.com/v1/claude_code/routines/.../fire"
                  className="w-full rounded-[14px] px-3.5 py-2.5 text-[13px] outline-none"
                  style={{
                    backgroundColor: 'var(--glass-subtle)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-hairline)',
                  }}
                />
                <p className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                  Token goes in a Worker secret: CLAUDE_FIRE_TOKEN_
                  {(editingSlug ?? (slug.trim() || slugify(name)) ?? '')
                    .toUpperCase()
                    .replace(/[^A-Z0-9]+/g, '_') || 'SLUG'}
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={resetForm}
                  className="liquid-glass-card cursor-pointer rounded-full px-4 py-2 text-[13px] font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!name.trim() || saving || parsedContactEmails.invalid.length > 0}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-5 py-2 text-[13px] font-semibold disabled:opacity-40"
                  style={{
                    backgroundColor: 'var(--accent-ink)',
                    color: 'var(--accent-ink-fg)',
                  }}
                >
                  {saving && <Loader2 size={14} className="animate-spin" />}
                  {editingSlug ? 'Save Changes' : 'Create Client'}
                </button>
              </div>
            </form>
          ) : (
            <>
              {onOpenEmailSettings && (
                <button
                  type="button"
                  onClick={onOpenEmailSettings}
                  className="liquid-glass-row flex w-full cursor-pointer items-center justify-between gap-2 rounded-[16px] px-3.5 py-2.5 text-left transition-opacity hover:opacity-95"
                  style={{
                    backgroundColor: 'var(--glass-subtle)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                        emailSettings?.configured && emailSettings?.autoEnabled
                          ? 'bg-emerald-500/14 text-emerald-600 dark:text-emerald-400'
                          : ''
                      }`}
                      style={
                        emailSettings?.configured && emailSettings?.autoEnabled
                          ? undefined
                          : {
                              backgroundColor: 'var(--glass-surface-strong)',
                              color: 'var(--text-secondary)',
                            }
                      }
                    >
                      <Mail size={12} strokeWidth={2.2} />
                    </span>
                    <span className="truncate text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {emailSettings?.configured
                        ? emailSettings.autoEnabled
                          ? 'Client Emails · Resend Auto-On'
                          : 'Client Emails · Resend Manual'
                        : 'Client Emails · Setup Resend'}
                    </span>
                  </div>
                  <ChevronRight size={14} className="shrink-0 opacity-55" style={{ color: 'var(--text-secondary)' }} />
                </button>
              )}

              <div className="space-y-2.5">
                {workspaces.map((ws) => (
                  <div
                    key={ws.slug}
                    className="liquid-glass-card flex flex-wrap items-center justify-between gap-3 rounded-[18px] px-4 py-3"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      {ws.logoUrl ? (
                        <img
                          src={ws.logoUrl}
                          alt={`${ws.name} logo`}
                          className="h-9 w-9 shrink-0 rounded-[10px] object-cover"
                        />
                      ) : (
                        <div
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-[12px] font-bold"
                          style={{
                            backgroundColor: 'var(--glass-subtle)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {ws.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div
                          className="truncate text-[14px] font-semibold"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {ws.name}
                        </div>
                        <div
                          className="truncate text-[11px]"
                          style={{ color: 'var(--text-tertiary)' }}
                        >
                          /?w={ws.slug}
                          {ws.githubRepo ? ` · ${ws.githubRepo}` : ''}
                          {ws.repoPath ? ` · ${ws.repoPath}` : ''}
                        </div>
                        {ws.contactEmails && ws.contactEmails.length > 0 && (
                          <div
                            className="mt-0.5 flex items-center gap-1.5 truncate text-[11px]"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <Mail size={10} className="shrink-0 opacity-70" />
                            <span className="truncate">
                              {ws.contactEmails[0]}
                              {ws.contactEmails.length > 1
                                ? ` +${ws.contactEmails.length - 1}`
                                : ''}
                            </span>
                            {ws.emailAutoNotify === false && (
                              <span
                                className="shrink-0 rounded-full px-1.5 py-[1px] text-[9.5px] font-semibold"
                                style={{
                                  backgroundColor: 'var(--glass-subtle)',
                                  color: 'var(--text-tertiary)',
                                }}
                              >
                                Auto off
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setSetupClaudeSlug(ws.slug)}
                        title="Connect this client's Claude project"
                        className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition-colors hover:opacity-90 ${
                          ws.claudeFireUrl
                            ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                            : ''
                        }`}
                        style={
                          ws.claudeFireUrl
                            ? undefined
                            : {
                                backgroundColor: 'var(--glass-subtle)',
                                color: 'var(--text-secondary)',
                              }
                        }
                      >
                        <Sparkles size={11} />
                        <span>{ws.claudeFireUrl ? 'Claude ✓' : 'Claude'}</span>
                      </button>

                      {onEmailClientDigest && (
                        <button
                          type="button"
                          onClick={() => onEmailClientDigest(ws)}
                          title={
                            ws.contactEmails?.length
                              ? `Email queue update to ${ws.contactEmails.join(', ')}`
                              : 'Email queue update'
                          }
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-colors hover:opacity-80"
                          style={{
                            backgroundColor: 'var(--glass-subtle)',
                            color: ws.contactEmails?.length ? '#0284c7' : 'var(--text-secondary)',
                          }}
                        >
                          <Mail size={13.5} />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleCopyClientLink(ws.slug)}
                        title="Copy client link"
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-colors hover:opacity-80"
                        style={{
                          backgroundColor: 'var(--glass-subtle)',
                          color:
                            copiedSlug === ws.slug
                              ? '#10B981'
                              : 'var(--text-secondary)',
                        }}
                      >
                        {copiedSlug === ws.slug ? (
                          <Check size={14} />
                        ) : (
                          <Link2 size={14} />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => startEdit(ws)}
                        title="Edit client"
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-colors hover:opacity-80"
                        style={{
                          backgroundColor: 'var(--glass-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <Pencil size={13} />
                      </button>

                      {confirmDeleteSlug === ws.slug ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await onDelete(ws.slug);
                            setConfirmDeleteSlug(null);
                          }}
                          className="cursor-pointer rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          Delete?
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSlug(ws.slug)}
                          title="Delete client"
                          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-rose-500/80 transition-colors hover:text-rose-600"
                          style={{ backgroundColor: 'var(--glass-subtle)' }}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={startAdd}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full py-2.5 text-[13px] font-semibold transition-transform active:scale-[0.99]"
                style={{
                  backgroundColor: 'var(--accent-ink)',
                  color: 'var(--accent-ink-fg)',
                }}
              >
                <Plus size={15} strokeWidth={2.4} />
                Add New Client
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
