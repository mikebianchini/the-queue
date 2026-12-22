import type {
  EmailSettingsResponse,
  QueueItem,
  TaskEventActor,
  TaskNote,
  UpdateEmailConfigInput,
  Workspace,
  WorkspaceEmailSettings,
} from '../../src/types/queue';
import {
  buildClientQueueUrl,
  isValidSingleEmail,
  parseEmailList,
} from '../../src/lib/emailDraft';
import { recordTaskEvent } from './timeline';

export interface EmailEnv {
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_FROM_NAME?: string;
  EMAIL_REPLY_TO?: string;
}

interface EmailConfigRow {
  id: number;
  resend_api_key: string | null;
  from_email: string | null;
  from_name: string | null;
  reply_to: string | null;
  timezone: string;
  auto_enabled: number;
  notify_on_shipped: number;
  notify_on_started: number;
  notify_on_builder_note: number;
  last_sent_at: string | null;
  last_error: string | null;
  updated_at: string;
}

interface WorkspaceEmailRow {
  workspace_slug: string;
  emails_json: string;
  auto_notify: number;
}

export interface InternalEmailConfigState {
  configured: boolean;
  effectiveApiKey: string;
  hasApiKey: boolean;
  apiKeySource: 'ui' | 'env' | null;
  fromEmail: string;
  fromName: string;
  replyTo: string;
  timezone: string;
  autoEnabled: boolean;
  notifyOnShipped: boolean;
  notifyOnStarted: boolean;
  notifyOnBuilderNote: boolean;
  lastSentAt: string | null;
  lastError: string | null;
  workspaces: Record<string, WorkspaceEmailSettings>;
}

const DEFAULT_TIMEZONE = 'America/Los_Angeles';
const DEFAULT_FROM_NAME = 'The Queue';

let emailTablesReady = false;

export async function ensureEmailTables(db: D1Database): Promise<void> {
  if (emailTablesReady) return;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS email_config (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          resend_api_key TEXT,
          from_email TEXT,
          from_name TEXT,
          reply_to TEXT,
          timezone TEXT NOT NULL DEFAULT 'America/Los_Angeles',
          auto_enabled INTEGER NOT NULL DEFAULT 1,
          notify_on_shipped INTEGER NOT NULL DEFAULT 1,
          notify_on_started INTEGER NOT NULL DEFAULT 1,
          notify_on_builder_note INTEGER NOT NULL DEFAULT 1,
          last_sent_at TEXT,
          last_error TEXT,
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
      )
      .run();
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS workspace_email_settings (
          workspace_slug TEXT PRIMARY KEY REFERENCES workspaces(slug) ON DELETE CASCADE,
          emails_json TEXT NOT NULL DEFAULT '[]',
          auto_notify INTEGER NOT NULL DEFAULT 1,
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
      )
      .run();
    emailTablesReady = true;
  } catch (err) {
    emailTablesReady = false;
    throw err;
  }
}

export function sanitizeHeaderValue(raw: string): string {
  return raw.replace(/[\r\n]+/g, ' ').trim();
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeAccentColor(raw?: string | null): string {
  const trimmed = (raw ?? '').trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(trimmed) ? trimmed : '#111827';
}

export function formatFromHeader(fromEmail: string, fromName: string): string {
  const safeEmail = sanitizeHeaderValue(fromEmail);
  const safeName = sanitizeHeaderValue(fromName).replace(/"/g, '');
  if (!safeEmail) return '';
  if (safeEmail.includes('<') && safeEmail.includes('>')) {
    return safeEmail;
  }
  return safeName ? `"${safeName}" <${safeEmail}>` : safeEmail;
}

function validateTimeZone(raw?: string | null): string {
  const candidate = (raw ?? '').trim();
  if (!candidate) return DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate });
    return candidate;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

function parseTimestampMs(raw?: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)
    ? `${trimmed.replace(' ', 'T')}Z`
    : trimmed;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? null : ms;
}

export function formatEmailDateTime(iso: string | null | undefined, timeZone: string): string {
  const ms = parseTimestampMs(iso);
  if (ms === null) return '';
  const dt = new Date(ms);
  const safeTz = validateTimeZone(timeZone);
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: safeTz,
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(dt);
  } catch {
    return dt.toUTCString();
  }
}

function parseStoredEmails(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parseEmailList(parsed.filter((v): v is string => typeof v === 'string')).valid;
  } catch {
    return [];
  }
}

export function toPublicEmailSettings(state: InternalEmailConfigState): EmailSettingsResponse {
  return {
    configured: state.configured,
    hasApiKey: state.hasApiKey,
    apiKeySource: state.apiKeySource,
    fromEmail: state.fromEmail,
    fromName: state.fromName,
    replyTo: state.replyTo,
    timezone: state.timezone,
    autoEnabled: state.autoEnabled,
    notifyOnShipped: state.notifyOnShipped,
    notifyOnStarted: state.notifyOnStarted,
    notifyOnBuilderNote: state.notifyOnBuilderNote,
    lastSentAt: state.lastSentAt,
    lastError: state.lastError,
    workspaces: state.workspaces,
  };
}

export async function getEmailConfigState(
  db: D1Database,
  env: EmailEnv,
): Promise<InternalEmailConfigState> {
  await ensureEmailTables(db);
  const [configRow, wsRows] = await Promise.all([
    db.prepare('SELECT * FROM email_config WHERE id = 1').first<EmailConfigRow>(),
    db.prepare('SELECT workspace_slug, emails_json, auto_notify FROM workspace_email_settings').all<WorkspaceEmailRow>(),
  ]);

  const dbKey = configRow?.resend_api_key?.trim() || '';
  const envKey = env.RESEND_API_KEY?.trim() || '';
  const effectiveApiKey = dbKey || envKey;
  const apiKeySource: 'ui' | 'env' | null = dbKey ? 'ui' : envKey ? 'env' : null;
  const fromEmail = configRow?.from_email?.trim() || env.EMAIL_FROM?.trim() || '';
  const fromName = configRow?.from_name?.trim() || env.EMAIL_FROM_NAME?.trim() || DEFAULT_FROM_NAME;
  const replyTo = configRow?.reply_to?.trim() || env.EMAIL_REPLY_TO?.trim() || '';
  const timezone = validateTimeZone(configRow?.timezone);

  const workspaces: Record<string, WorkspaceEmailSettings> = {};
  for (const row of wsRows.results ?? []) {
    workspaces[row.workspace_slug] = {
      emails: parseStoredEmails(row.emails_json),
      autoNotify: row.auto_notify !== 0,
    };
  }

  return {
    configured: Boolean(effectiveApiKey && fromEmail),
    effectiveApiKey,
    hasApiKey: Boolean(effectiveApiKey),
    apiKeySource,
    fromEmail,
    fromName,
    replyTo,
    timezone,
    autoEnabled: configRow ? configRow.auto_enabled !== 0 : true,
    notifyOnShipped: configRow ? configRow.notify_on_shipped !== 0 : true,
    notifyOnStarted: configRow ? configRow.notify_on_started !== 0 : true,
    notifyOnBuilderNote: configRow ? configRow.notify_on_builder_note !== 0 : true,
    lastSentAt: configRow?.last_sent_at ?? null,
    lastError: configRow?.last_error ?? null,
    workspaces,
  };
}

export async function saveEmailConfig(
  db: D1Database,
  env: EmailEnv,
  input: UpdateEmailConfigInput,
): Promise<EmailSettingsResponse> {
  await ensureEmailTables(db);
  const existing = await db.prepare('SELECT * FROM email_config WHERE id = 1').first<EmailConfigRow>();

  let nextApiKey: string | null = existing?.resend_api_key ?? null;
  if (input.resendApiKey !== undefined) {
    if (input.resendApiKey === null) {
      nextApiKey = null;
    } else {
      const cleaned = sanitizeHeaderValue(input.resendApiKey);
      nextApiKey = cleaned ? cleaned : null;
    }
  }

  let nextFromEmail: string | null = existing?.from_email ?? null;
  if (input.fromEmail !== undefined) {
    const cleaned = sanitizeHeaderValue(input.fromEmail);
    if (!cleaned) {
      nextFromEmail = null;
    } else {
      const parsed = parseEmailList(cleaned);
      if (parsed.invalid.length > 0 || parsed.valid.length !== 1) {
        throw new Error('Enter a valid From Email address (e.g., updates@yourdomain.com).');
      }
      nextFromEmail = cleaned.includes('<') && cleaned.includes('>') ? cleaned : parsed.valid[0];
    }
  }

  const nextFromName =
    input.fromName !== undefined
      ? sanitizeHeaderValue(input.fromName) || null
      : (existing?.from_name ?? null);

  let nextReplyTo: string | null = existing?.reply_to ?? null;
  if (input.replyTo !== undefined) {
    const cleaned = sanitizeHeaderValue(input.replyTo);
    if (!cleaned) {
      nextReplyTo = null;
    } else {
      if (!isValidSingleEmail(cleaned)) {
        throw new Error('Enter a valid Reply-To email address.');
      }
      nextReplyTo = parseEmailList(cleaned).valid[0];
    }
  }

  const nextTimezone =
    input.timezone !== undefined
      ? validateTimeZone(input.timezone)
      : validateTimeZone(existing?.timezone);

  const nextAutoEnabled =
    input.autoEnabled !== undefined
      ? (input.autoEnabled ? 1 : 0)
      : (existing ? existing.auto_enabled : 1);

  const nextNotifyOnShipped =
    input.notifyOnShipped !== undefined
      ? (input.notifyOnShipped ? 1 : 0)
      : (existing ? existing.notify_on_shipped : 1);

  const nextNotifyOnStarted =
    input.notifyOnStarted !== undefined
      ? (input.notifyOnStarted ? 1 : 0)
      : (existing ? existing.notify_on_started : 1);

  const nextNotifyOnBuilderNote =
    input.notifyOnBuilderNote !== undefined
      ? (input.notifyOnBuilderNote ? 1 : 0)
      : (existing ? existing.notify_on_builder_note : 1);

  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO email_config
        (id, resend_api_key, from_email, from_name, reply_to, timezone, auto_enabled, notify_on_shipped, notify_on_started, notify_on_builder_note, last_sent_at, last_error, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         resend_api_key = excluded.resend_api_key,
         from_email = excluded.from_email,
         from_name = excluded.from_name,
         reply_to = excluded.reply_to,
         timezone = excluded.timezone,
         auto_enabled = excluded.auto_enabled,
         notify_on_shipped = excluded.notify_on_shipped,
         notify_on_started = excluded.notify_on_started,
         notify_on_builder_note = excluded.notify_on_builder_note,
         updated_at = excluded.updated_at`,
    )
    .bind(
      nextApiKey,
      nextFromEmail,
      nextFromName,
      nextReplyTo,
      nextTimezone,
      nextAutoEnabled,
      nextNotifyOnShipped,
      nextNotifyOnStarted,
      nextNotifyOnBuilderNote,
      existing?.last_sent_at ?? null,
      existing?.last_error ?? null,
      now,
    )
    .run();

  return toPublicEmailSettings(await getEmailConfigState(db, env));
}

export async function getWorkspaceEmailSettings(
  db: D1Database,
  slug: string,
): Promise<WorkspaceEmailSettings> {
  await ensureEmailTables(db);
  const row = await db
    .prepare('SELECT emails_json, auto_notify FROM workspace_email_settings WHERE workspace_slug = ?')
    .bind(slug)
    .first<{ emails_json: string; auto_notify: number }>();
  if (!row) {
    return { emails: [], autoNotify: true };
  }
  return {
    emails: parseStoredEmails(row.emails_json),
    autoNotify: row.auto_notify !== 0,
  };
}

export async function saveWorkspaceEmailSettings(
  db: D1Database,
  slug: string,
  emails: string[],
  autoNotify?: boolean,
): Promise<WorkspaceEmailSettings> {
  await ensureEmailTables(db);
  const existing = await db
    .prepare('SELECT auto_notify FROM workspace_email_settings WHERE workspace_slug = ?')
    .bind(slug)
    .first<{ auto_notify: number }>();
  const normalizedEmails = parseEmailList(emails).valid;
  const nextAuto = autoNotify !== undefined ? autoNotify : (existing ? existing.auto_notify !== 0 : true);
  const now = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO workspace_email_settings (workspace_slug, emails_json, auto_notify, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(workspace_slug) DO UPDATE SET
         emails_json = excluded.emails_json,
         auto_notify = excluded.auto_notify,
         updated_at = excluded.updated_at`,
    )
    .bind(slug, JSON.stringify(normalizedEmails), nextAuto ? 1 : 0, now)
    .run();

  return { emails: normalizedEmails, autoNotify: nextAuto };
}

export async function deleteWorkspaceEmailSettings(db: D1Database, slug: string): Promise<void> {
  await ensureEmailTables(db);
  await db
    .prepare('DELETE FROM workspace_email_settings WHERE workspace_slug = ?')
    .bind(slug)
    .run();
}

function getStatusBadgeStyle(status: QueueItem['status']): { label: string; bg: string; fg: string } {
  switch (status) {
    case 'done':
      return { label: 'Shipped', bg: '#ECFDF5', fg: '#047857' };
    case 'building':
      return { label: 'Building Now', bg: '#EEF2FF', fg: '#4338CA' };
    case 'on_hold':
      return { label: 'On Hold', bg: '#FFFBEB', fg: '#B45309' };
    case 'future':
      return { label: 'Future', bg: '#F5F3FF', fg: '#6D28D9' };
    case 'later':
    default:
      return { label: 'Up Next', bg: '#F1F5F9', fg: '#334155' };
  }
}

function buildEmailShell(params: {
  accentColor: string;
  brandTitle: string;
  badgeText: string;
  badgeBg: string;
  badgeFg: string;
  heading: string;
  contentHtml: string;
  ctaUrl: string;
  ctaLabel: string;
  footerText: string;
}): string {
  const safeAccent = sanitizeAccentColor(params.accentColor);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(params.heading)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F4F6F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:#F4F6F9;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:540px;background-color:#FFFFFF;border-radius:18px;overflow:hidden;border:1px solid #E2E8F0;box-shadow:0 4px 20px rgba(15,23,42,0.05);">
          <tr>
            <td style="height:4px;background-color:${safeAccent};font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:26px 28px 10px 28px;">
              <table role="presentation" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                  <td style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#64748B;">
                    ${escapeHtml(params.brandTitle)}
                  </td>
                  <td align="right">
                    <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:${params.badgeBg};color:${params.badgeFg};font-size:12px;font-weight:600;">
                      ${escapeHtml(params.badgeText)}
                    </span>
                  </td>
                </tr>
              </table>
              <h1 style="margin:16px 0 0 0;font-size:21px;line-height:1.3;font-weight:700;color:#0F172A;letter-spacing:-0.02em;">
                ${escapeHtml(params.heading)}
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding:12px 28px 24px 28px;font-size:14.5px;line-height:1.6;color:#334155;">
              ${params.contentHtml}
              <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:24px;">
                <tr>
                  <td style="border-radius:999px;background-color:#0F172A;">
                    <a href="${escapeHtml(params.ctaUrl)}" target="_blank" rel="noreferrer" style="display:inline-block;padding:11px 20px;font-size:13.5px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:999px;">
                      ${escapeHtml(params.ctaLabel)}
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px;background-color:#F8FAFC;border-top:1px solid #E2E8F0;font-size:12px;line-height:1.5;color:#64748B;">
              ${escapeHtml(params.footerText)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderTaskUpdateEmail(params: {
  trigger: 'shipped' | 'started' | 'builder_note' | 'manual';
  workspace: Workspace;
  item: QueueItem;
  baseUrl: string;
  timeZone: string;
  note?: TaskNote | null;
  customSubject?: string;
  customMessage?: string | null;
}): { subject: string; html: string; text: string } {
  const { trigger, workspace, item, baseUrl, timeZone, note, customSubject, customMessage } = params;
  const wsName = workspace.name || item.workspaceSlug;
  const queueUrl = buildClientQueueUrl(baseUrl, workspace.slug || item.workspaceSlug);
  const badge = getStatusBadgeStyle(item.status);

  let defaultSubject: string;
  let intro: string;
  let badgeText = badge.label;
  let badgeBg = badge.bg;
  let badgeFg = badge.fg;

  if (trigger === 'shipped') {
    defaultSubject = `Shipped: ${item.title} · ${wsName}`;
    intro = 'Good news — this task has been shipped and is ready for you to review.';
    badgeText = 'Shipped';
    badgeBg = '#ECFDF5';
    badgeFg = '#047857';
  } else if (trigger === 'started') {
    defaultSubject = `Started work: ${item.title} · ${wsName}`;
    intro = 'Work is now underway on this task. We will follow up once it ships.';
    badgeText = 'Building Now';
    badgeBg = '#EEF2FF';
    badgeFg = '#4338CA';
  } else if (trigger === 'builder_note') {
    defaultSubject = `New reply: ${item.title} · ${wsName}`;
    intro = `${note?.authorName || 'Mike'} posted a new comment on this task.`;
    badgeText = 'New Comment';
    badgeBg = '#E0F2FE';
    badgeFg = '#0369A1';
  } else {
    defaultSubject =
      item.status === 'done'
        ? `Shipped: ${item.title} · ${wsName}`
        : item.status === 'building'
          ? `Started work: ${item.title} · ${wsName}`
          : item.status === 'on_hold'
            ? `On hold: ${item.title} · ${wsName}`
            : `Update: ${item.title} · ${wsName}`;
    intro = `Quick update on this task in your ${wsName} queue.`;
  }

  const subject = sanitizeHeaderValue(customSubject?.trim() || defaultSubject);
  const calloutBody = (trigger === 'builder_note' ? note?.body : customMessage)?.trim() || '';
  const trimmedDesc = item.description?.trim() ?? '';
  const showDesc = Boolean(trimmedDesc && trimmedDesc.toLowerCase() !== item.title.trim().toLowerCase());

  const timelineRows: Array<{ label: string; value: string }> = [];
  if (item.createdAt) {
    timelineRows.push({ label: 'Requested', value: formatEmailDateTime(item.createdAt, timeZone) });
  }
  if (item.startedAt) {
    timelineRows.push({ label: 'Started', value: formatEmailDateTime(item.startedAt, timeZone) });
  }
  if (item.completedAt) {
    timelineRows.push({ label: 'Shipped', value: formatEmailDateTime(item.completedAt, timeZone) });
  }

  const calloutHtml = calloutBody
    ? `<div style="margin:14px 0 0 0;padding:13px 16px;border-radius:12px;background-color:#F8FAFC;border-left:3px solid ${sanitizeAccentColor(workspace.accentColor)};color:#0F172A;font-size:14px;line-height:1.55;white-space:pre-wrap;">${escapeHtml(calloutBody)}</div>`
    : '';

  const descHtml = showDesc
    ? `<p style="margin:14px 0 0 0;color:#475569;font-size:14px;line-height:1.55;">${escapeHtml(trimmedDesc)}</p>`
    : '';

  const timelineHtml =
    timelineRows.length > 0
      ? `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin-top:18px;border:1px solid #E2E8F0;border-radius:12px;overflow:hidden;border-collapse:separate;">
          ${timelineRows
            .map(
              (row, idx) => `<tr>
                <td style="padding:9px 14px;font-size:12.5px;font-weight:600;color:#64748B;${idx > 0 ? 'border-top:1px solid #F1F5F9;' : ''}background-color:#F8FAFC;width:96px;">${escapeHtml(row.label)}</td>
                <td style="padding:9px 14px;font-size:12.5px;color:#0F172A;${idx > 0 ? 'border-top:1px solid #F1F5F9;' : ''}text-align:right;font-variant-numeric:tabular-nums;">${escapeHtml(row.value)}</td>
              </tr>`,
            )
            .join('')}
        </table>`
      : '';

  const contentHtml = `
    <p style="margin:0;">${escapeHtml(intro)}</p>
    ${calloutHtml}
    ${descHtml}
    ${timelineHtml}
  `;

  const html = buildEmailShell({
    accentColor: workspace.accentColor ?? '#111827',
    brandTitle: wsName,
    badgeText,
    badgeBg,
    badgeFg,
    heading: item.title,
    contentHtml,
    ctaUrl: queueUrl,
    ctaLabel: 'View in Your Queue →',
    footerText: `Sent from The Queue for ${wsName}. Reply directly to this email if you have any questions.`,
  });

  const textLines: string[] = [`Hi ${wsName},`, '', intro];
  if (calloutBody) {
    textLines.push('', calloutBody);
  }
  textLines.push('', `Task: ${item.title}`, `Status: ${badge.label}`);
  if (showDesc) {
    textLines.push('', trimmedDesc);
  }
  if (timelineRows.length > 0) {
    textLines.push('', 'Timeline:', ...timelineRows.map((r) => `• ${r.label}: ${r.value}`));
  }
  textLines.push('', `View in your queue: ${queueUrl}`);

  return { subject, html, text: textLines.join('\n') };
}

function renderDigestSectionHtml(
  title: string,
  dotColor: string,
  rows: Array<{ title: string; meta?: string }>,
): string {
  if (rows.length === 0) return '';
  return `<div style="margin-top:18px;">
    <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#64748B;margin-bottom:8px;">
      <span style="display:inline-block;width:7px;height:7px;border-radius:999px;background-color:${dotColor};margin-right:6px;vertical-align:middle;"></span>${escapeHtml(title)}
    </div>
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border:1px solid #E2E8F0;border-radius:12px;border-collapse:separate;overflow:hidden;">
      ${rows
        .map(
          (row, idx) => `<tr>
            <td style="padding:10px 14px;font-size:13.5px;font-weight:600;color:#0F172A;${idx > 0 ? 'border-top:1px solid #F1F5F9;' : ''}">
              ${escapeHtml(row.title)}
              ${row.meta ? `<div style="font-size:12px;font-weight:400;color:#64748B;margin-top:2px;">${escapeHtml(row.meta)}</div>` : ''}
            </td>
          </tr>`,
        )
        .join('')}
    </table>
  </div>`;
}

export function renderClientDigestEmail(params: {
  workspace: Workspace;
  items: QueueItem[];
  baseUrl: string;
  timeZone: string;
  customSubject?: string;
  customMessage?: string | null;
}): { subject: string; html: string; text: string } {
  const { workspace, items, baseUrl, timeZone, customSubject, customMessage } = params;
  const wsName = workspace.name || workspace.slug;
  const queueUrl = buildClientQueueUrl(baseUrl, workspace.slug);
  const subject = sanitizeHeaderValue(customSubject?.trim() || `Queue Update · ${wsName}`);

  const building = items.filter((i) => i.status === 'building');
  const shipped = items
    .filter((i) => i.status === 'done')
    .sort((a, b) => {
      const msA = parseTimestampMs(a.completedAt ?? a.updatedAt) ?? 0;
      const msB = parseTimestampMs(b.completedAt ?? b.updatedAt) ?? 0;
      return msB - msA;
    })
    .slice(0, 5);
  const upNext = items
    .filter((i) => i.status === 'later')
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .slice(0, 5);

  const noteText = customMessage?.trim() || '';
  const intro = noteText || "Here's the latest snapshot of your project queue.";

  const sectionsHtml = [
    renderDigestSectionHtml(
      'Building Now',
      '#4F46E5',
      building.map((i) => ({
        title: i.title,
        meta: i.startedAt ? `Started ${formatEmailDateTime(i.startedAt, timeZone)}` : undefined,
      })),
    ),
    renderDigestSectionHtml(
      'Recently Shipped',
      '#10B981',
      shipped.map((i) => ({
        title: i.title,
        meta: i.completedAt ? `Shipped ${formatEmailDateTime(i.completedAt, timeZone)}` : undefined,
      })),
    ),
    renderDigestSectionHtml(
      'Up Next',
      '#94A3B8',
      upNext.map((i) => ({ title: i.title })),
    ),
  ].join('');

  const contentHtml = `
    <p style="margin:0;white-space:pre-wrap;">${escapeHtml(intro)}</p>
    ${sectionsHtml || '<p style="margin:14px 0 0 0;color:#64748B;">Your queue is all clear right now.</p>'}
  `;

  const html = buildEmailShell({
    accentColor: workspace.accentColor ?? '#111827',
    brandTitle: wsName,
    badgeText: 'Queue Update',
    badgeBg: '#F1F5F9',
    badgeFg: '#334155',
    heading: `Latest updates for ${wsName}`,
    contentHtml,
    ctaUrl: queueUrl,
    ctaLabel: 'Open Your Queue →',
    footerText: `Sent from The Queue for ${wsName}. Reply directly to this email if you have any questions.`,
  });

  const textLines: string[] = [`Hi ${wsName},`, '', intro, ''];
  if (building.length > 0) {
    textLines.push('Building Now:');
    for (const i of building) {
      const meta = i.startedAt ? ` (started ${formatEmailDateTime(i.startedAt, timeZone)})` : '';
      textLines.push(`• ${i.title}${meta}`);
    }
    textLines.push('');
  }
  if (shipped.length > 0) {
    textLines.push('Recently Shipped:');
    for (const i of shipped) {
      const meta = i.completedAt ? ` (shipped ${formatEmailDateTime(i.completedAt, timeZone)})` : '';
      textLines.push(`• ${i.title}${meta}`);
    }
    textLines.push('');
  }
  if (upNext.length > 0) {
    textLines.push('Up Next:');
    for (const i of upNext) {
      textLines.push(`• ${i.title}`);
    }
    textLines.push('');
  }
  if (building.length === 0 && shipped.length === 0 && upNext.length === 0) {
    textLines.push('Your queue is all clear right now.', '');
  }
  textLines.push(`Open your full queue: ${queueUrl}`);

  return { subject, html, text: textLines.join('\n') };
}

export function renderTestEmail(params: {
  fromName: string;
  baseUrl: string;
  timeZone: string;
}): { subject: string; html: string; text: string } {
  const sentAt = formatEmailDateTime(new Date().toISOString(), params.timeZone);
  const subject = `${sanitizeHeaderValue(params.fromName || DEFAULT_FROM_NAME)} · Email Test`;
  const html = buildEmailShell({
    accentColor: '#10B981',
    brandTitle: params.fromName || DEFAULT_FROM_NAME,
    badgeText: 'Connected',
    badgeBg: '#ECFDF5',
    badgeFg: '#047857',
    heading: 'Client email updates are live',
    contentHtml: `<p style="margin:0;">Resend is connected and ready to deliver task updates from The Queue.</p><p style="margin:12px 0 0 0;font-size:13px;color:#64748B;">Sent at ${escapeHtml(sentAt)}</p>`,
    ctaUrl: `${params.baseUrl.replace(/\/$/, '')}/admin`,
    ctaLabel: 'Open Admin Console →',
    footerText: 'This is a test message sent from The Queue Admin settings.',
  });
  const text = `Client email updates are live!\n\nResend is connected and ready to deliver task updates from The Queue.\nSent at ${sentAt}\n\nAdmin console: ${params.baseUrl.replace(/\/$/, '')}/admin`;
  return { subject, html, text };
}

export async function sendViaResend(params: {
  apiKey: string;
  from: string;
  to: string[];
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ ok: true; id: string } | { ok: false; error: string; status: number }> {
  try {
    const payload: Record<string, unknown> = {
      from: sanitizeHeaderValue(params.from),
      to: params.to,
      subject: sanitizeHeaderValue(params.subject),
      html: params.html,
      text: params.text,
    };
    if (params.replyTo?.trim()) {
      payload.reply_to = sanitizeHeaderValue(params.replyTo);
    }

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${sanitizeHeaderValue(params.apiKey)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data = (await res.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
      error?: string | { message?: string };
    };

    if (!res.ok) {
      const message =
        (typeof data.message === 'string' && data.message) ||
        (typeof data.error === 'string' && data.error) ||
        (typeof data.error === 'object' && data.error?.message) ||
        `Resend API returned HTTP ${res.status}`;
      return { ok: false, error: message, status: res.status };
    }

    return { ok: true, id: data.id ?? 'sent' };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error calling Resend',
      status: 502,
    };
  }
}

export async function recordDeliveryOutcome(
  db: D1Database,
  result: { ok: boolean; error?: string },
): Promise<void> {
  await ensureEmailTables(db);
  const now = new Date().toISOString();
  const safeError = result.error ? result.error.slice(0, 300) : null;
  if (result.ok) {
    await db
      .prepare(
        `INSERT INTO email_config (id, last_sent_at, last_error, updated_at)
         VALUES (1, ?, NULL, ?)
         ON CONFLICT(id) DO UPDATE SET
           last_sent_at = excluded.last_sent_at,
           last_error = NULL,
           updated_at = excluded.updated_at`,
      )
      .bind(now, now)
      .run();
  } else {
    await db
      .prepare(
        `INSERT INTO email_config (id, last_error, updated_at)
         VALUES (1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           last_error = excluded.last_error,
           updated_at = excluded.updated_at`,
      )
      .bind(safeError, now)
      .run();
  }
}

export async function maybeSendAutoClientEmail(
  db: D1Database,
  env: EmailEnv,
  params: {
    trigger: 'shipped' | 'started' | 'builder_note';
    item: QueueItem;
    workspace?: Workspace | null;
    note?: TaskNote | null;
    baseUrl: string;
    actor?: TaskEventActor;
  },
): Promise<{ sent: boolean; skippedReason?: string; error?: string }> {
  const state = await getEmailConfigState(db, env);
  if (!state.autoEnabled) return { sent: false, skippedReason: 'auto_disabled' };
  if (params.trigger === 'shipped' && !state.notifyOnShipped) {
    return { sent: false, skippedReason: 'shipped_disabled' };
  }
  if (params.trigger === 'started' && !state.notifyOnStarted) {
    return { sent: false, skippedReason: 'started_disabled' };
  }
  if (params.trigger === 'builder_note' && !state.notifyOnBuilderNote) {
    return { sent: false, skippedReason: 'builder_note_disabled' };
  }
  if (!state.configured) return { sent: false, skippedReason: 'not_configured' };

  const wsSettings = state.workspaces[params.item.workspaceSlug];
  if (!wsSettings || !wsSettings.autoNotify) {
    return { sent: false, skippedReason: 'workspace_auto_disabled' };
  }
  if (wsSettings.emails.length === 0) {
    return { sent: false, skippedReason: 'no_recipients' };
  }

  let workspace = params.workspace ?? null;
  if (!workspace) {
    const wsRow = await db
      .prepare(
        'SELECT slug, name, subtitle, logo_url, title_font, accent_color, website_url FROM workspaces WHERE slug = ?',
      )
      .bind(params.item.workspaceSlug)
      .first<{
        slug: string;
        name: string;
        subtitle: string | null;
        logo_url: string | null;
        title_font: string | null;
        accent_color?: string | null;
        website_url?: string | null;
      }>();
    workspace = wsRow
      ? {
          slug: wsRow.slug,
          name: wsRow.name,
          subtitle: wsRow.subtitle ?? undefined,
          logoUrl: wsRow.logo_url ?? undefined,
          titleFont: wsRow.title_font ?? undefined,
          accentColor: wsRow.accent_color ?? undefined,
          websiteUrl: wsRow.website_url ?? undefined,
        }
      : { slug: params.item.workspaceSlug, name: params.item.workspaceSlug };
  }

  const rendered = renderTaskUpdateEmail({
    trigger: params.trigger,
    workspace,
    item: params.item,
    baseUrl: params.baseUrl,
    timeZone: state.timezone,
    note: params.note ?? null,
  });

  const from = formatFromHeader(state.fromEmail, state.fromName);
  const res = await sendViaResend({
    apiKey: state.effectiveApiKey,
    from,
    to: wsSettings.emails,
    replyTo: state.replyTo || undefined,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
  });

  await recordDeliveryOutcome(db, { ok: res.ok, error: res.ok ? undefined : res.error });
  if (!res.ok) {
    return { sent: false, error: res.error };
  }

  const triggerLabel =
    params.trigger === 'shipped'
      ? 'Shipped'
      : params.trigger === 'started'
        ? 'Started'
        : 'Reply';
  const count = wsSettings.emails.length;
  await recordTaskEvent(db, {
    itemId: params.item.id,
    type: 'emailed',
    fromStatus: params.item.status,
    toStatus: params.item.status,
    actor: params.actor ?? 'builder',
    detail: `Auto: ${triggerLabel} · ${count} ${count === 1 ? 'recipient' : 'recipients'}`,
  });

  return { sent: true };
}
