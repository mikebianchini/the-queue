import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Loader2,
  Mail,
  Send,
  Smartphone,
  X,
} from 'lucide-react';
import {
  fetchPushPublicKey,
  fetchPushStatus,
  sendTestPushApi,
} from '../../lib/api';
import {
  disablePushNotifications,
  enablePushNotifications,
  getCurrentPushSubscription,
  isIosDevice,
  isPushSupported,
  isStandalonePwa,
  updatePushPreferences,
} from '../../lib/pushNotifications';
import type { EmailSettingsResponse } from '../../types/queue';
import { EmailSettingsPanel } from './EmailSettingsPanel';

interface PushNotificationModalProps {
  open: boolean;
  onClose: () => void;
  onStatusChange?: (subscribed: boolean) => void;
  initialTab?: 'push' | 'email';
  emailSettings?: EmailSettingsResponse | null;
  emailSettingsLoading?: boolean;
  onEmailSettingsChange?: (next: EmailSettingsResponse) => void;
}

export const PushNotificationModal: React.FC<PushNotificationModalProps> = ({
  open,
  onClose,
  onStatusChange,
  initialTab = 'push',
  emailSettings = null,
  emailSettingsLoading = false,
  onEmailSettingsChange,
}) => {
  const [activeTab, setActiveTab] = useState<'push' | 'email'>(initialTab);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'enable' | 'disable' | 'test' | 'prefs' | null>(null);
  const [supported, setSupported] = useState(true);
  const [iosNeedsInstall, setIosNeedsInstall] = useState(false);
  const [localDev, setLocalDev] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [subscribed, setSubscribed] = useState(false);
  const [subscriptionCount, setSubscriptionCount] = useState(0);
  const [notifyNewTasks, setNotifyNewTasks] = useState(true);
  const [notifyClientComments, setNotifyClientComments] = useState(true);
  const [prefetchedKey, setPrefetchedKey] = useState<string | null>(null);
  const [currentEndpoint, setCurrentEndpoint] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ message: string; isError?: boolean } | null>(null);

  const loadState = useCallback(async () => {
    setLoading(true);
    setNotice(null);
    const pushSupported = isPushSupported();
    const ios = isIosDevice();
    const standalone = isStandalonePwa();

    setSupported(pushSupported);
    setIosNeedsInstall(ios && !standalone && !pushSupported);
    setPermission(
      typeof Notification !== 'undefined' ? Notification.permission : 'default',
    );

    try {
      const [keyRes, localSub] = await Promise.all([
        fetchPushPublicKey().catch(() => ({ publicKey: null, localDev: false })),
        pushSupported ? getCurrentPushSubscription() : Promise.resolve(null),
      ]);

      setPrefetchedKey(keyRes.publicKey ?? null);
      setLocalDev(Boolean(keyRes.localDev));
      const endpoint = localSub?.endpoint ?? null;
      setCurrentEndpoint(endpoint);

      const status = await fetchPushStatus(endpoint).catch(() => null);
      if (status) {
        setSubscriptionCount(status.subscriptionCount);
        setNotifyNewTasks(status.notifyNewTasks);
        setNotifyClientComments(status.notifyClientComments);
        const isActive = Boolean(localSub && status.subscribed);
        setSubscribed(isActive);
        onStatusChange?.(isActive);
      } else {
        setSubscribed(Boolean(localSub));
        onStatusChange?.(Boolean(localSub));
      }
    } finally {
      setLoading(false);
    }
  }, [onStatusChange]);

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    void loadState();
  }, [open, initialTab, loadState]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleEnable = async () => {
    if (busy) return;
    setBusy('enable');
    setNotice(null);
    try {
      const { status, subscription } = await enablePushNotifications({
        prefetchedPublicKey: prefetchedKey,
        notifyNewTasks,
        notifyClientComments,
      });
      setPermission('granted');
      setSubscribed(status.subscribed);
      setSubscriptionCount(status.subscriptionCount);
      setNotifyNewTasks(status.notifyNewTasks);
      setNotifyClientComments(status.notifyClientComments);
      setCurrentEndpoint(subscription.endpoint);
      onStatusChange?.(status.subscribed);
      setNotice({ message: 'Notifications enabled on this device.' });
    } catch (err) {
      if (err instanceof Error && err.message === 'PERMISSION_DENIED') {
        setPermission('denied');
        setNotice({
          message: 'Permission blocked. Allow notifications in your device settings to enable alerts.',
          isError: true,
        });
      } else {
        setNotice({
          message: err instanceof Error ? err.message : 'Could not enable notifications.',
          isError: true,
        });
      }
    } finally {
      setBusy(null);
    }
  };

  const handleDisable = async () => {
    if (busy) return;
    setBusy('disable');
    setNotice(null);
    try {
      const status = await disablePushNotifications();
      setSubscribed(false);
      setCurrentEndpoint(null);
      if (status) {
        setSubscriptionCount(status.subscriptionCount);
      }
      onStatusChange?.(false);
      setNotice({ message: 'Notifications turned off on this device.' });
    } catch (err) {
      setNotice({
        message: err instanceof Error ? err.message : 'Could not disable notifications.',
        isError: true,
      });
    } finally {
      setBusy(null);
    }
  };

  const handleTogglePref = async (field: 'tasks' | 'comments') => {
    const nextTasks = field === 'tasks' ? !notifyNewTasks : notifyNewTasks;
    const nextComments = field === 'comments' ? !notifyClientComments : notifyClientComments;
    setNotifyNewTasks(nextTasks);
    setNotifyClientComments(nextComments);

    if (!subscribed) return;
    setBusy('prefs');
    setNotice(null);
    try {
      const status = await updatePushPreferences({
        notifyNewTasks: nextTasks,
        notifyClientComments: nextComments,
      });
      setSubscriptionCount(status.subscriptionCount);
      setNotifyNewTasks(status.notifyNewTasks);
      setNotifyClientComments(status.notifyClientComments);
    } catch (err) {
      // Revert toggle on failure
      setNotifyNewTasks(notifyNewTasks);
      setNotifyClientComments(notifyClientComments);
      setNotice({
        message: err instanceof Error ? err.message : 'Could not update preference.',
        isError: true,
      });
    } finally {
      setBusy(null);
    }
  };

  const handleTest = async () => {
    if (busy) return;
    setBusy('test');
    setNotice(null);
    try {
      const res = await sendTestPushApi(currentEndpoint);
      if (res.sent > 0) {
        setNotice({
          message: `Test notification sent (${res.sent} delivered${res.pruned > 0 ? `, pruned ${res.pruned} stale` : ''}).`,
        });
      } else {
        setNotice({
          message: res.errors[0] || 'No active push devices matched.',
          isError: true,
        });
      }
    } catch (err) {
      setNotice({
        message: err instanceof Error ? err.message : 'Test notification failed.',
        isError: true,
      });
    } finally {
      setBusy(null);
    }
  };

  const renderToggle = (
    checked: boolean,
    label: string,
    description: string,
    onToggle: () => void,
  ) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={busy === 'prefs'}
      onClick={onToggle}
      className="liquid-glass-row flex w-full cursor-pointer items-center justify-between gap-3 rounded-[16px] px-3.5 py-3 text-left transition-colors disabled:opacity-60"
      style={{
        backgroundColor: 'var(--glass-subtle)',
        border: '1px solid var(--border-hairline)',
      }}
    >
      <div className="min-w-0">
        <p className="text-[13.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
          {label}
        </p>
        <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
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
    <div
      className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[8px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Notifications and Email Settings"
        onClick={(e) => e.stopPropagation()}
        className="liquid-glass-sheet flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-[28px]"
      >
        {/* Header */}
        <div
          className="space-y-3 px-6 py-4"
          style={{ borderBottom: '1px solid var(--glass-divider)' }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span
                className="flex h-8 w-8 items-center justify-center rounded-full"
                style={{
                  backgroundColor:
                    activeTab === 'email'
                      ? emailSettings?.configured
                        ? 'rgba(16, 185, 129, 0.14)'
                        : 'rgba(14, 165, 233, 0.14)'
                      : subscribed
                        ? 'rgba(16, 185, 129, 0.14)'
                        : 'var(--glass-subtle)',
                  color:
                    activeTab === 'email'
                      ? emailSettings?.configured
                        ? '#10b981'
                        : '#0284c7'
                      : subscribed
                        ? '#10b981'
                        : 'var(--text-primary)',
                }}
              >
                {activeTab === 'email' ? (
                  <Mail size={15.5} strokeWidth={2.2} />
                ) : subscribed ? (
                  <BellRing size={16} strokeWidth={2.2} />
                ) : (
                  <Bell size={16} strokeWidth={2.2} />
                )}
              </span>
              <div>
                <h2 className="text-[15.5px] font-semibold tracking-[-0.015em]" style={{ color: 'var(--text-primary)' }}>
                  {activeTab === 'email' ? 'Client Emails' : 'Notifications'}
                </h2>
                <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                  {activeTab === 'email'
                    ? 'Automatic & manual updates via Resend'
                    : 'Instant lock-screen alerts on this device'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications modal"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-opacity hover:opacity-80"
              style={{ backgroundColor: 'var(--glass-subtle)', color: 'var(--text-secondary)' }}
            >
              <X size={14} />
            </button>
          </div>

          {/* Segmented Pill Switcher */}
          <div className="liquid-glass-well grid grid-cols-2 rounded-full p-[3px]">
            <button
              type="button"
              onClick={() => setActiveTab('push')}
              className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full py-1.5 text-[12px] font-semibold transition-all ${
                activeTab === 'push' ? 'liquid-glass-thumb' : ''
              }`}
              style={{
                color: activeTab === 'push' ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              <Bell size={12.5} strokeWidth={2.2} />
              <span>My Alerts</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('email')}
              className={`relative inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full py-1.5 text-[12px] font-semibold transition-all ${
                activeTab === 'email' ? 'liquid-glass-thumb' : ''
              }`}
              style={{
                color: activeTab === 'email' ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              <Mail size={12.5} strokeWidth={2.2} />
              <span>Client Emails</span>
              {emailSettings?.configured && emailSettings?.autoEnabled && (
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-emerald-500"
                />
              )}
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="space-y-4 overflow-y-auto px-6 py-5">
          {activeTab === 'email' ? (
            <EmailSettingsPanel
              settings={emailSettings}
              loading={emailSettingsLoading}
              onSettingsChange={(next) => onEmailSettingsChange?.(next)}
            />
          ) : loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 size={20} className="animate-spin" style={{ color: 'var(--text-tertiary)' }} />
            </div>
          ) : iosNeedsInstall ? (
            <div
              className="space-y-3 rounded-[18px] p-4"
              style={{
                backgroundColor: 'var(--glass-subtle)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <div className="flex items-center gap-2">
                <Smartphone size={16} style={{ color: 'var(--text-primary)' }} />
                <p className="text-[13.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Add to Home Screen on iPhone
                </p>
              </div>
              <p className="text-[12.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Apple requires web apps to be installed to your Home Screen before delivering push notifications.
              </p>
              <ol className="list-decimal space-y-1.5 pl-4 text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
                <li>
                  Tap the <strong style={{ color: 'var(--text-primary)' }}>Share</strong> button in Safari, then choose{' '}
                  <strong style={{ color: 'var(--text-primary)' }}>Add to Home Screen</strong>.
                </li>
                <li>
                  Open <strong style={{ color: 'var(--text-primary)' }}>Queue Admin</strong> from your Home Screen and tap the bell icon to enable alerts.
                </li>
              </ol>
            </div>
          ) : !supported ? (
            <div
              className="space-y-2 rounded-[18px] p-4"
              style={{
                backgroundColor: 'var(--glass-subtle)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <div className="flex items-center gap-2">
                <BellOff size={16} style={{ color: 'var(--text-secondary)' }} />
                <p className="text-[13.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Push notifications unavailable
                </p>
              </div>
              <p className="text-[12.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                This browser context does not support Web Push. Open the deployed HTTPS site in Safari, Chrome, Edge, or Firefox (or install it to your iPhone Home Screen).
              </p>
            </div>
          ) : (
            <>
              {/* Status summary pill */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${
                    subscribed
                      ? 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-300'
                      : permission === 'denied'
                        ? 'bg-rose-500/14 text-rose-700 dark:text-rose-300'
                        : ''
                  }`}
                  style={
                    subscribed || permission === 'denied'
                      ? undefined
                      : {
                          backgroundColor: 'var(--glass-subtle)',
                          color: 'var(--text-secondary)',
                        }
                  }
                >
                  {subscribed ? (
                    <>
                      <CheckCircle2 size={12.5} />
                      <span>Enabled on this device</span>
                    </>
                  ) : permission === 'denied' ? (
                    <>
                      <BellOff size={12.5} />
                      <span>Permission blocked</span>
                    </>
                  ) : (
                    <>
                      <Bell size={12.5} />
                      <span>Not enabled on this device</span>
                    </>
                  )}
                </span>

                <span className="text-[11.5px] font-medium tabular-nums" style={{ color: 'var(--text-tertiary)' }}>
                  {subscriptionCount === 0
                    ? 'No active devices'
                    : `Active on ${subscriptionCount} ${subscriptionCount === 1 ? 'device' : 'devices'}`}
                </span>
              </div>

              {localDev && (
                <div className="rounded-[14px] bg-amber-500/12 px-3.5 py-2.5 text-[12px] text-amber-800 dark:text-amber-300">
                  Running on local dev — push delivery runs from the deployed HTTPS Worker.
                </div>
              )}

              {permission === 'denied' && !subscribed && (
                <div
                  className="rounded-[16px] p-3.5 text-[12.5px] leading-relaxed"
                  style={{
                    backgroundColor: 'var(--glass-subtle)',
                    border: '1px solid var(--border-hairline)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {isIosDevice() ? (
                    <>
                      Open <strong style={{ color: 'var(--text-primary)' }}>Settings → Notifications → Queue Admin</strong> and turn on <strong style={{ color: 'var(--text-primary)' }}>Allow Notifications</strong>, then return here.
                    </>
                  ) : (
                    <>
                      Allow notifications for this site in your browser&apos;s address bar / Site Settings, then reload and tap Enable again.
                    </>
                  )}
                </div>
              )}

              {/* Event preference toggles */}
              <div className="space-y-2">
                <p
                  className="px-0.5 text-[11px] font-semibold uppercase tracking-[0.07em]"
                  style={{ color: 'var(--text-tertiary)' }}
                >
                  Alert me for
                </p>
                {renderToggle(
                  notifyNewTasks,
                  'New customer tasks',
                  'When a customer submits a task from the queue link',
                  () => void handleTogglePref('tasks'),
                )}
                {renderToggle(
                  notifyClientComments,
                  'Customer comments & replies',
                  'When a customer replies or uploads an image in a thread',
                  () => void handleTogglePref('comments'),
                )}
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

              {/* Actions */}
              <div className="flex flex-col gap-2 pt-1">
                {subscribed ? (
                  <>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => void handleTest()}
                      className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-semibold transition-transform active:scale-[0.98] disabled:opacity-50"
                      style={{
                        backgroundColor: 'var(--accent-ink)',
                        color: 'var(--accent-ink-fg)',
                      }}
                    >
                      {busy === 'test' ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Send size={13.5} strokeWidth={2.2} />
                      )}
                      <span>{busy === 'test' ? 'Sending…' : 'Send Test Notification'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => void handleDisable()}
                      className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-medium transition-opacity hover:opacity-100 active:scale-[0.98] disabled:opacity-50"
                      style={{
                        backgroundColor: 'var(--glass-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {busy === 'disable' ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <BellOff size={13} />
                      )}
                      <span>Disable on This Device</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={busy !== null || permission === 'denied' || localDev}
                    onClick={() => void handleEnable()}
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-semibold transition-transform active:scale-[0.98] disabled:opacity-45"
                    style={{
                      backgroundColor: 'var(--accent-ink)',
                      color: 'var(--accent-ink-fg)',
                    }}
                  >
                    {busy === 'enable' ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <BellRing size={14} strokeWidth={2.2} />
                    )}
                    <span>{busy === 'enable' ? 'Enabling…' : 'Enable Notifications'}</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
