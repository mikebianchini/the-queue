export type ItemStatus = 'later' | 'building' | 'on_hold' | 'future' | 'done';

export type ItemCategory = 'bug' | 'tweak' | 'feature';

export type ScopeStatus = 'included' | 'needs_quote' | 'approved';

export type NoteAuthor = 'client' | 'builder';

export interface NoteReaction {
  emoji: string;
  author: NoteAuthor;
}

export interface TaskNote {
  id: string;
  author: NoteAuthor;
  authorName: string;
  body: string;
  imageUrl?: string | null;
  reactions?: NoteReaction[];
  createdAt: string;
}

export interface Workspace {
  slug: string;
  name: string;
  subtitle?: string;
  logoUrl?: string | null;
  titleFont?: string;
  repoPath?: string;
  githubRepo?: string;
  websiteUrl?: string;
  accentColor?: string;
  googleFontUrl?: string;
  claudeProjectUrl?: string;
  claudeFireUrl?: string;
  contactEmails?: string[];
  emailAutoNotify?: boolean;
}

export interface UpsertWorkspaceInput {
  slug?: string;
  name: string;
  subtitle?: string;
  logoUrl?: string | null;
  titleFont?: string | null;
  repoPath?: string | null;
  githubRepo?: string | null;
  websiteUrl?: string | null;
  accentColor?: string | null;
  googleFontUrl?: string | null;
  claudeProjectUrl?: string | null;
  claudeFireUrl?: string | null;
  contactEmails?: string[];
  emailAutoNotify?: boolean;
}

export type EmailTrigger = 'shipped' | 'started' | 'builder_note' | 'manual' | 'digest';

export interface WorkspaceEmailSettings {
  emails: string[];
  autoNotify: boolean;
}

export interface EmailSettingsResponse {
  configured: boolean;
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
  localDev?: boolean;
}

export interface UpdateEmailConfigInput {
  resendApiKey?: string | null;
  fromEmail?: string;
  fromName?: string;
  replyTo?: string;
  timezone?: string;
  autoEnabled?: boolean;
  notifyOnShipped?: boolean;
  notifyOnStarted?: boolean;
  notifyOnBuilderNote?: boolean;
}

export interface SendEmailUpdateResponse {
  ok: boolean;
  id?: string;
  sentTo?: string[];
  error?: string;
  item?: QueueItem;
  localDev?: boolean;
}

export interface ExtractedBrand {
  name?: string;
  subtitle?: string;
  logoUrl?: string | null;
  titleFont?: string;
  googleFontUrl?: string;
  accentColor?: string;
  swatches: string[];
  websiteUrl?: string;
  githubRepo?: string;
  repoPath?: string;
  sources: string[];
}

export type DispatchAgent = 'claude_cloud' | 'claude_local' | 'antigravity' | 'claude_project';

export type DispatchStatus = 'pending' | 'dispatched' | 'completed' | 'failed';

export interface AgentDispatch {
  id: string;
  itemId: string;
  workspaceSlug: string;
  agent: DispatchAgent;
  status: DispatchStatus;
  targetRepo?: string | null;
  targetPath?: string | null;
  prompt: string;
  externalUrl?: string | null;
  error?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type TaskEventType = 'created' | 'status_changed' | 'dispatched' | 'emailed';

export type TaskEventActor = 'client' | 'builder' | 'agent';

export interface TaskEvent {
  id: string;
  type: TaskEventType;
  fromStatus?: ItemStatus | null;
  toStatus?: ItemStatus | null;
  actor: TaskEventActor;
  detail?: string | null;
  createdAt: string;
}

export interface QueueItem {
  id: string;
  workspaceSlug: string;
  title: string;
  description: string;
  rawInput: string;
  status: ItemStatus;
  starred: boolean;
  sortOrder: number;
  category: ItemCategory;
  scopeStatus: ScopeStatus;
  quoteAmount: number | null;
  screenshotUrl: string | null;
  screenshotReactions?: NoteReaction[];
  notesText?: string | null;
  notesImages?: string[];
  notes: TaskNote[];
  createdAt: string;
  updatedAt: string;
  startedAt?: string | null;
  completedAt: string | null;
  events?: TaskEvent[];
}

export interface IntakeResponse {
  created: QueueItem[];
  skippedDuplicates: number;
  mode: 'gemini' | 'fallback';
}

export interface QueuePayload {
  workspaces: Workspace[];
  items: QueueItem[];
}

export interface UpdateItemPatch {
  status?: ItemStatus;
  starred?: boolean;
  category?: ItemCategory;
  scopeStatus?: ScopeStatus;
  quoteAmount?: number | null;
  screenshotUrl?: string | null;
  notesText?: string | null;
  notesImages?: string[];
  title?: string;
  description?: string;
}
