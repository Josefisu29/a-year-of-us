import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowRight,
  Bell,
  BellOff,
  Bookmark,
  CalendarClock,
  Check,
  Clock,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  CountdownEvent,
  CountdownNotificationPrefs,
  CountdownNotificationRecord,
  ScheduledNotificationRecord,
} from '../../types/countdown';
import {
  COMMON_TIMEZONES,
  computeCountdownSnapshot,
  formatCountdownCompact,
  getBrowserTimeZone,
  getTimeZoneOffsetSummary,
  isValidIanaTimeZone,
} from '../../lib/countdowns/countdownEngine';
import {
  deleteCountdown,
  fetchCountdowns,
  fetchMyCountdowns,
  fetchParticipantPreferences,
  fetchServerNotifications,
  getAuthoritativeNowMs,
  getOrCreateParticipantId,
  leaveCountdown,
  loadNotificationLog,
  loadNotificationPrefs,
  loadSavedEventIds,
  markAllServerNotificationsRead,
  saveNotificationLog,
  saveNotificationPrefs,
  saveParticipantPreferences,
  subscribeAuthoritativeTick,
  syncServerClock,
  toggleSavedEventId,
  updateCountdown,
} from '../../lib/countdowns/countdownClient';
import {
  subscribeCatalogRealtime,
  subscribeLocalSync,
  subscribeMineRealtime,
  type CountdownRealtimeEventMessage,
} from '../../lib/countdowns/countdownRealtime';
import { requestLocalNotificationPermission } from '../../lib/localNotifications';
import {
  getRemotePushServerStatus,
  isRemotePushSupported,
  subscribeForRemotePush,
  unsubscribeFromRemotePush,
} from '../../lib/remotePush';

interface MyCountdownsDashboardProps {
  firebaseUid?: string | null;
  onOpenStage: (eventId: string) => void;
  onOpenCreate: () => void;
  onEditEvent: (event: CountdownEvent) => void;
  onOpenExplore: () => void;
  onToast: (message: string) => void;
}

type DashboardTab = 'upcoming' | 'created' | 'saved' | 'notifications';

function statusLabel(status: string): string {
  switch (status) {
    case 'live':
      return 'Live';
    case 'celebrated':
      return 'Celebrated';
    case 'archived':
      return 'Archived';
    default:
      return 'Upcoming';
  }
}

export default function MyCountdownsDashboard({
  firebaseUid,
  onOpenStage,
  onOpenCreate,
  onEditEvent,
  onOpenExplore,
  onToast,
}: MyCountdownsDashboardProps) {
  const [tab, setTab] = useState<DashboardTab>('upcoming');
  const [created, setCreated] = useState<CountdownEvent[]>([]);
  const [joined, setJoined] = useState<CountdownEvent[]>([]);
  const [savedEvents, setSavedEvents] = useState<CountdownEvent[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>(() => loadSavedEventIds());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => getAuthoritativeNowMs());
  const [prefs, setPrefs] = useState<CountdownNotificationPrefs>(() => loadNotificationPrefs());
  const [notifLog, setNotifLog] = useState<CountdownNotificationRecord[]>(() => loadNotificationLog());
  const [serverNotifs, setServerNotifs] = useState<ScheduledNotificationRecord[]>([]);
  const [pushStatus, setPushStatus] = useState<{
    configured: boolean;
    subscribed: boolean;
    busy: boolean;
  }>({ configured: false, subscribed: false, busy: false });
  const browserTz = useMemo(() => getBrowserTimeZone(), []);
  const [previewTimeZone, setPreviewTimeZone] = useState<string>('');
  const activeDashboardTz = useMemo(
    () =>
      previewTimeZone && isValidIanaTimeZone(previewTimeZone)
        ? previewTimeZone
        : isValidIanaTimeZone(prefs.timeZone)
          ? prefs.timeZone
          : browserTz,
    [previewTimeZone, prefs.timeZone, browserTz]
  );
  const participantId = useMemo(() => getOrCreateParticipantId(firebaseUid), [firebaseUid]);

  const loadAll = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        await syncServerClock();
        const [mine, catalog, serverNotifRes, pushSt] = await Promise.all([
          fetchMyCountdowns(firebaseUid),
          fetchCountdowns({ pageSize: 50 }, firebaseUid),
          fetchServerNotifications(firebaseUid),
          getRemotePushServerStatus(participantId).catch(() => ({
            supported: isRemotePushSupported(),
            vapidConfigured: false,
            subscribed: false,
            activeCount: 0,
            expiredCount: 0,
            permission: (typeof Notification !== 'undefined' ? Notification.permission : 'unsupported') as NotificationPermission | 'unsupported',
          })),
        ]);
        setCreated(Array.isArray(mine.created) ? mine.created : []);
        setJoined(Array.isArray(mine.joined) ? mine.joined : []);
        const currentSaved = loadSavedEventIds();
        setSavedIds(currentSaved);
        const byId = new Map<string, CountdownEvent>();
        for (const e of [...catalog.events, ...mine.created, ...mine.joined]) byId.set(e.id, e);
        setSavedEvents(currentSaved.map(id => byId.get(id)).filter((e): e is CountdownEvent => Boolean(e)));
        setNowMs(getAuthoritativeNowMs());
        setNotifLog(loadNotificationLog());
        setServerNotifs(serverNotifRes.notifications || []);
        setPushStatus(prev => ({
          ...prev,
          configured: pushSt.vapidConfigured,
          subscribed: pushSt.subscribed,
        }));
        fetchParticipantPreferences(firebaseUid)
          .then(({ preferences }) => {
            if (!preferences) return;
            setPrefs(prev => {
              const merged: CountdownNotificationPrefs = {
                ...prev,
                enabled: preferences.enabled,
                timeZone: preferences.timeZone || prev.timeZone,
                quietHoursEnabled: preferences.quietHoursEnabled,
                quietHoursStart: preferences.quietHoursStart,
                quietHoursEnd: preferences.quietHoursEnd,
                channels: {
                  ...prev.channels,
                  inApp: preferences.channels.inApp,
                  browserPush: preferences.channels.webPush,
                },
              };
              saveNotificationPrefs(merged);
              return merged;
            });
          })
          .catch(() => {
            // Backend offline — keep local preferences
          });
      } catch (err) {
        if (!silent) {
          const msg = err instanceof Error ? err.message : 'Unable to load your countdowns.';
          setError(msg);
          onToast(msg);
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [firebaseUid, onToast]
  );

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  useEffect(() => {
    return subscribeAuthoritativeTick(setNowMs);
  }, []);

  useEffect(() => {
    const patchListEvent = (list: CountdownEvent[], ev: CountdownEvent) =>
      list.some(x => x.id === ev.id) ? list.map(x => (x.id === ev.id ? ev : x)) : list;

    const patchListMetrics = (list: CountdownEvent[], eventId: string, metrics: CountdownEvent['metrics']) =>
      list.some(x => x.id === eventId)
        ? list.map(x => (x.id === eventId ? { ...x, metrics: { ...x.metrics, ...metrics } } : x))
        : list;

    const handleMsg = (msg: CountdownRealtimeEventMessage) => {
      if ((msg.type === 'event:updated' || msg.type === 'catalog:upsert') && msg.event) {
        const incoming = msg.event;
        setCreated(prev => {
          const idx = prev.findIndex(e => e.id === incoming.id);
          if (idx >= 0) return prev.map(e => (e.id === incoming.id ? incoming : e));
          if (incoming.kind === 'personal' && incoming.ownerId === participantId) {
            return [incoming, ...prev];
          }
          return prev;
        });
        setSavedEvents(prev => patchListEvent(prev, incoming));
        if (msg.membershipChangedFor?.participantId === participantId) {
          const action = msg.membershipChangedFor.action;
          setJoined(prev =>
            action === 'joined'
              ? prev.some(e => e.id === incoming.id)
                ? prev.map(e => (e.id === incoming.id ? incoming : e))
                : [incoming, ...prev]
              : prev.filter(e => e.id !== incoming.id)
          );
        } else {
          setJoined(prev => patchListEvent(prev, incoming));
        }
        return;
      }

      if ((msg.type === 'event:deleted' || msg.type === 'catalog:remove') && msg.eventId) {
        const removedId = msg.eventId;
        setCreated(prev => prev.filter(e => e.id !== removedId));
        setJoined(prev => prev.filter(e => e.id !== removedId));
        setSavedEvents(prev => prev.filter(e => e.id !== removedId));
        return;
      }

      if (msg.type === 'event:presence' && msg.eventId && typeof msg.liveViewers === 'number') {
        const live = msg.liveViewers;
        const targetId = msg.eventId;
        const applyPresence = (list: CountdownEvent[]) =>
          list.map(ev =>
            ev.id === targetId ? { ...ev, metrics: { ...ev.metrics, liveViewers: live } } : ev
          );
        setCreated(applyPresence);
        setJoined(applyPresence);
        setSavedEvents(applyPresence);
        return;
      }

      if (
        (msg.type === 'wish:added' ||
          msg.type === 'wish:updated' ||
          msg.type === 'wish:deleted' ||
          msg.type === 'event:reaction') &&
        msg.eventId &&
        msg.metrics
      ) {
        const nextMetrics = msg.metrics;
        const targetId = msg.eventId;
        setCreated(prev => patchListMetrics(prev, targetId, nextMetrics));
        setJoined(prev => patchListMetrics(prev, targetId, nextMetrics));
        setSavedEvents(prev => patchListMetrics(prev, targetId, nextMetrics));
        return;
      }

      if (msg.type === 'catalog:synced') {
        void loadAll(true);
      }
    };

    const unsubMine = subscribeMineRealtime(participantId, handleMsg, () => {
      void loadAll(true);
    });
    const unsubCatalog = subscribeCatalogRealtime(handleMsg);
    const unsubLocal = subscribeLocalSync(sig => {
      if (sig.kind === 'saved-ids') {
        setSavedIds(sig.savedIds);
        void loadAll(true);
      } else if (sig.kind === 'notif-prefs') {
        setPrefs(sig.prefs);
      } else if (sig.kind === 'notif-log') {
        setNotifLog(sig.records);
      } else if (sig.kind === 'catalog-upsert') {
        handleMsg({ type: 'catalog:upsert', event: sig.event });
      } else if (sig.kind === 'catalog-remove' || sig.kind === 'event-deleted') {
        handleMsg({ type: 'event:deleted', eventId: sig.eventId });
      } else if (sig.kind === 'event-updated') {
        handleMsg({
          type: 'event:updated',
          event: sig.event,
          membershipChangedFor: sig.membershipChangedFor,
        });
      } else if (sig.kind === 'mine-dirty') {
        void loadAll(true);
      }
    });

    return () => {
      unsubMine();
      unsubCatalog();
      unsubLocal();
    };
  }, [participantId, loadAll]);

  const allUpcoming = useMemo(() => {
    const map = new Map<string, CountdownEvent>();
    for (const e of [...created, ...joined]) {
      if (e.lifecycleStatus !== 'archived') map.set(e.id, e);
    }
    return Array.from(map.values()).sort((a, b) => {
      const sa = computeCountdownSnapshot(a, nowMs, activeDashboardTz, previewTimeZone || undefined);
      const sb = computeCountdownSnapshot(b, nowMs, activeDashboardTz, previewTimeZone || undefined);
      return sa.remainingMs - sb.remainingMs;
    });
  }, [created, joined, nowMs, activeDashboardTz, previewTimeZone]);

  const unreadNotifCount = useMemo(
    () => notifLog.filter(n => !n.read).length + serverNotifs.filter(n => !n.read).length,
    [notifLog, serverNotifs]
  );

  const updatePrefs = (patch: Partial<CountdownNotificationPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveNotificationPrefs(next);
    void saveParticipantPreferences(
      {
        enabled: next.enabled,
        timeZone: next.timeZone,
        quietHoursEnabled: next.quietHoursEnabled,
        quietHoursStart: next.quietHoursStart,
        quietHoursEnd: next.quietHoursEnd,
        channels: {
          inApp: next.channels.inApp,
          webPush: next.channels.browserPush,
        },
      },
      firebaseUid
    ).catch(() => {
      // Offline fallback remains stored locally
    });
  };

  const handleToggleBrowserPush = async (checked: boolean) => {
    setPushStatus(prev => ({ ...prev, busy: true }));
    try {
      if (checked) {
        if (isRemotePushSupported() && pushStatus.configured) {
          const result = await subscribeForRemotePush(participantId);
          setPushStatus(prev => ({ ...prev, subscribed: true }));
          onToast(
            result.registeredWithSender
              ? 'Background Web Push notifications enabled on this device.'
              : 'Browser notification subscription created.'
          );
          updatePrefs({ channels: { ...prefs.channels, browserPush: true } });
          return;
        }
        const perm = await requestLocalNotificationPermission();
        if (perm !== 'granted') {
          onToast('Browser notification permission was not granted—in-app reminders remain active.');
          updatePrefs({ channels: { ...prefs.channels, browserPush: false } });
          return;
        }
        onToast('Browser milestone notifications enabled.');
      } else if (pushStatus.subscribed) {
        await unsubscribeFromRemotePush(participantId).catch(() => {});
        setPushStatus(prev => ({ ...prev, subscribed: false }));
        onToast('Background Web Push disabled on this device.');
      }
      updatePrefs({ channels: { ...prefs.channels, browserPush: checked } });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update Web Push subscription.');
      updatePrefs({ channels: { ...prefs.channels, browserPush: false } });
    } finally {
      setPushStatus(prev => ({ ...prev, busy: false }));
    }
  };

  const handleToggleEventNotif = (eventId: string) => {
    const current = prefs.eventOverrides[eventId]?.enabled ?? true;
    updatePrefs({
      eventOverrides: {
        ...prefs.eventOverrides,
        [eventId]: { enabled: !current },
      },
    });
    onToast(!current ? 'Reminders enabled for this countdown.' : 'Reminders muted for this countdown.');
  };

  const handleMarkAllRead = () => {
    const next = notifLog.map(n => ({ ...n, read: true }));
    setNotifLog(next);
    saveNotificationLog(next);
    void markAllServerNotificationsRead(firebaseUid)
      .then(() => {
        setServerNotifs(prev => prev.map(n => (n.read ? n : { ...n, read: true })));
      })
      .catch(() => {});
  };

  const handleLeave = async (ev: CountdownEvent) => {
    try {
      await leaveCountdown(ev.id, firebaseUid);
      setJoined(prev => prev.filter(item => item.id !== ev.id));
      onToast(`Left ${ev.title}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to leave.');
    }
  };

  const handleArchiveToggle = async (ev: CountdownEvent) => {
    const nextStatus = ev.lifecycleStatus === 'archived' ? 'published' : 'archived';
    try {
      const res = await updateCountdown(ev.id, { lifecycleStatus: nextStatus }, { firebaseUid });
      setCreated(prev => prev.map(item => (item.id === ev.id ? res.event : item)));
      onToast(nextStatus === 'archived' ? `Archived ${ev.title}.` : `Restored ${ev.title}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update status.');
    }
  };

  const handleDelete = async (ev: CountdownEvent) => {
    try {
      await deleteCountdown(ev.id, { firebaseUid });
      setCreated(prev => prev.filter(item => item.id !== ev.id));
      setJoined(prev => prev.filter(item => item.id !== ev.id));
      setConfirmDeleteId(null);
      onToast(`Deleted "${ev.title}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete countdown.');
    }
  };

  const handleUnsave = (eventId: string) => {
    const next = toggleSavedEventId(eventId);
    setSavedIds(next);
    setSavedEvents(prev => prev.filter(e => e.id !== eventId));
  };

  return (
    <div className="cd-dashboard-page">
      <header className="cd-page-header">
        <div>
          <p className="eyebrow">PERSONAL DASHBOARD</p>
          <h2>My Countdowns</h2>
          <p className="muted">
            Track upcoming celebrations, manage your personal milestones, and tune Countdown Moments notifications & quiet hours.
          </p>
        </div>
        <div className="row gap-sm" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            aria-label="Dashboard viewing timezone"
            className="cd-dashboard-tz-select"
            value={previewTimeZone}
            onChange={e => setPreviewTimeZone(e.target.value)}
          >
            <option value="">
              My clock ({activeDashboardTz} · {getTimeZoneOffsetSummary(activeDashboardTz, nowMs)})
            </option>
            {COMMON_TIMEZONES.map(tz => (
              <option key={tz.id} value={tz.id}>
                {tz.label} ({getTimeZoneOffsetSummary(tz.id, nowMs)})
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-soft" onClick={onOpenExplore}>
            Explore events
          </button>
          <button type="button" className="btn btn-primary" onClick={onOpenCreate}>
            <Plus size={16} /> New personal countdown
          </button>
        </div>
      </header>

      {/* Dashboard Tabs */}
      <div className="cd-category-strip" role="tablist" aria-label="My countdowns sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'upcoming'}
          className={`cd-cat-btn ${tab === 'upcoming' ? 'active' : ''}`}
          onClick={() => setTab('upcoming')}
        >
          Upcoming & Joined ({allUpcoming.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'created'}
          className={`cd-cat-btn ${tab === 'created' ? 'active' : ''}`}
          onClick={() => setTab('created')}
        >
          Created by me ({created.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'saved'}
          className={`cd-cat-btn ${tab === 'saved' ? 'active' : ''}`}
          onClick={() => setTab('saved')}
        >
          Saved ({savedIds.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'notifications'}
          className={`cd-cat-btn ${tab === 'notifications' ? 'active' : ''}`}
          onClick={() => setTab('notifications')}
        >
          Notifications & Quiet Hours {unreadNotifCount > 0 ? `(${unreadNotifCount})` : ''}
        </button>
      </div>

      {loading ? (
        <div className="cd-empty-panel" role="status">
          <div className="loader-orbit" />
          <p>Loading your countdowns…</p>
        </div>
      ) : error && tab !== 'notifications' ? (
        <div className="cd-empty-panel" role="alert" data-testid="my-countdowns-error-state">
          <h3>Could not load your countdowns</h3>
          <p className="muted">{error}</p>
          <div className="row gap-sm">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void loadAll()}>
              <RefreshCw size={14} /> Try again
            </button>
            <button type="button" className="btn btn-soft btn-sm" onClick={onOpenExplore}>
              Explore celebrations
            </button>
          </div>
        </div>
      ) : (
        <>
          {tab === 'upcoming' && (
            <div className="cd-panel">
              {allUpcoming.length === 0 ? (
                <div className="cd-inline-empty">
                  <h4>No upcoming countdowns yet</h4>
                  <p>Join a celebration from the Event Universe or create your own personal countdown.</p>
                  <div className="row gap-sm">
                    <button type="button" className="btn btn-primary btn-sm" onClick={onOpenCreate}>
                      Create personal countdown
                    </button>
                    <button type="button" className="btn btn-soft btn-sm" onClick={onOpenExplore}>
                      Explore celebrations
                    </button>
                  </div>
                </div>
              ) : (
                <div className="cd-dashboard-list">
                  {allUpcoming.map(ev => {
                    const snap = computeCountdownSnapshot(ev, nowMs, activeDashboardTz, previewTimeZone || undefined);
                    const notifEnabled = prefs.eventOverrides[ev.id]?.enabled ?? true;
                    const isJoinedOnly = joined.some(j => j.id === ev.id) && !created.some(c => c.id === ev.id);
                    return (
                      <div key={ev.id} className="cd-dashboard-row">
                        <div className="cd-dashboard-row-main">
                          <div className="cd-status-line">
                            <span className={`cd-status-tag status-${snap.runtimeStatus}`}>
                              {statusLabel(snap.runtimeStatus)}
                            </span>
                            <span className="muted">
                              {ev.kind === 'personal' ? `${ev.privacy} personal` : 'Official celebration'}
                            </span>
                          </div>
                          <h4>{ev.title}</h4>
                          <p className="muted">
                            <CalendarClock size={13} /> {snap.targetDateFormatted} · {snap.targetTimeFormatted} ·{' '}
                            {snap.anchorTimeZone && snap.anchorTimeZone !== snap.effectiveTimeZone
                              ? `${snap.anchorTimeZone} → ${snap.effectiveTimeZone}`
                              : snap.effectiveTimeZone}
                          </p>
                        </div>
                        <div className="cd-dashboard-row-right">
                          <div className="cd-row-timer">{formatCountdownCompact(snap)}</div>
                          <div className="row gap-xs">
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => handleToggleEventNotif(ev.id)}
                              title={notifEnabled ? 'Mute reminders' : 'Enable reminders'}
                            >
                              {notifEnabled ? <Bell size={14} /> : <BellOff size={14} />}
                            </button>
                            {isJoinedOnly && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => void handleLeave(ev)}
                              >
                                Leave
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => onOpenStage(ev.id)}
                            >
                              Stage <ArrowRight size={14} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'created' && (
            <div className="cd-panel">
              {created.length === 0 ? (
                <div className="cd-inline-empty">
                  <h4>You haven&apos;t created a personal countdown yet</h4>
                  <p>Build a private or shareable countdown for a birthday, wedding, anniversary, or milestone.</p>
                  <button type="button" className="btn btn-primary btn-sm" onClick={onOpenCreate}>
                    <Plus size={14} /> Create personal countdown
                  </button>
                </div>
              ) : (
                <div className="cd-dashboard-list">
                  {created.map(ev => {
                    const snap = computeCountdownSnapshot(ev, nowMs, activeDashboardTz, previewTimeZone || undefined);
                    return (
                      <div key={ev.id} className="cd-dashboard-row">
                        <div className="cd-dashboard-row-main">
                          <div className="cd-status-line">
                            <span className={`cd-status-tag status-${snap.runtimeStatus}`}>
                              {statusLabel(snap.runtimeStatus)}
                            </span>
                            <span className="muted">
                              {ev.lifecycleStatus} · {ev.privacy}
                            </span>
                          </div>
                          <h4>{ev.title}</h4>
                          <p className="muted">
                            {snap.targetDateFormatted} · {snap.targetTimeFormatted} · {ev.metrics?.verifiedParticipants ?? 0} participants ·{' '}
                            {ev.metrics?.wishCount ?? 0} wishes
                          </p>
                        </div>
                        <div className="cd-dashboard-row-right">
                          <div className="cd-row-timer">{formatCountdownCompact(snap)}</div>
                          <div className="row gap-xs">
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenStage(ev.id)}>
                              Open
                            </button>
                            <button type="button" className="btn btn-soft btn-sm" onClick={() => onEditEvent(ev)}>
                              <Pencil size={13} /> Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => void handleArchiveToggle(ev)}
                              title={ev.lifecycleStatus === 'archived' ? 'Restore' : 'Archive'}
                            >
                              <Archive size={13} />
                            </button>
                            {confirmDeleteId === ev.id ? (
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => void handleDelete(ev)}
                              >
                                Confirm delete
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => setConfirmDeleteId(ev.id)}
                                aria-label={`Delete ${ev.title}`}
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'saved' && (
            <div className="cd-panel">
              {savedEvents.length === 0 ? (
                <div className="cd-inline-empty">
                  <h4>No saved celebrations</h4>
                  <p>Bookmark any celebration in Explore to keep it close at hand here.</p>
                  <button type="button" className="btn btn-soft btn-sm" onClick={onOpenExplore}>
                    Browse Explore
                  </button>
                </div>
              ) : (
                <div className="cd-dashboard-list">
                  {savedEvents.map(ev => {
                    const snap = computeCountdownSnapshot(ev, nowMs, activeDashboardTz, previewTimeZone || undefined);
                    return (
                      <div key={ev.id} className="cd-dashboard-row">
                        <div className="cd-dashboard-row-main">
                          <h4>{ev.title}</h4>
                          <p className="muted">
                            {snap.targetDateFormatted} · {snap.targetTimeFormatted} · {ev.locationLabel}
                          </p>
                        </div>
                        <div className="cd-dashboard-row-right">
                          <div className="cd-row-timer">{formatCountdownCompact(snap)}</div>
                          <div className="row gap-xs">
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenStage(ev.id)}>
                              Open stage
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => handleUnsave(ev.id)}
                            >
                              <Bookmark size={14} fill="currentColor" /> Remove
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'notifications' && (
            <div className="cd-dual-grid">
              <div className="cd-panel">
                <p className="eyebrow">COUNTDOWN MOMENTS ENGINE</p>
                <h3>Notification preferences & quiet hours</h3>

                <label className="cd-check-row">
                  <input
                    type="checkbox"
                    checked={prefs.enabled}
                    onChange={e => updatePrefs({ enabled: e.target.checked })}
                  />
                  <span>Enable Countdown Moments reminders</span>
                </label>

                <label className="cd-check-row">
                  <input
                    type="checkbox"
                    checked={prefs.channels.inApp}
                    onChange={e =>
                      updatePrefs({ channels: { ...prefs.channels, inApp: e.target.checked } })
                    }
                  />
                  <span>In-app milestone inbox notifications</span>
                </label>

                <label className="cd-check-row">
                  <input
                    type="checkbox"
                    disabled={pushStatus.busy}
                    checked={prefs.channels.browserPush || pushStatus.subscribed}
                    onChange={e => void handleToggleBrowserPush(e.target.checked)}
                  />
                  <span>
                    Browser Web Push notifications (opt-in)
                    {pushStatus.configured && (
                      <small className="muted">
                        {' '}
                        · {pushStatus.subscribed ? 'Server push active' : 'Server VAPID ready'}
                      </small>
                    )}
                  </span>
                </label>

                <label className="cd-check-row">
                  <input
                    type="checkbox"
                    checked={prefs.personalizedMessages}
                    onChange={e => updatePrefs({ personalizedMessages: e.target.checked })}
                  />
                  <span>Include curated uplifting encouragement messages</span>
                </label>

                <label className="cd-field">
                  <span>Reminder cadence</span>
                  <select
                    value={prefs.frequency}
                    onChange={e =>
                      updatePrefs({
                        frequency: e.target.value as CountdownNotificationPrefs['frequency'],
                      })
                    }
                  >
                    <option value="all">All milestones (7d, 3d, 1d, 6h, 1h, 30m, 10m, 1m, arrival, afterglow)</option>
                    <option value="key-only">Key milestones only (7d, 1d, 1h, arrival)</option>
                    <option value="arrival-only">Arrival & Afterglow only</option>
                  </select>
                </label>

                <div className="cd-subblock">
                  <label className="cd-check-row">
                    <input
                      type="checkbox"
                      checked={prefs.quietHoursEnabled}
                      onChange={e => updatePrefs({ quietHoursEnabled: e.target.checked })}
                    />
                    <span>
                      <Clock size={14} /> Respect quiet hours (defer non-arrival reminders)
                    </span>
                  </label>
                  {prefs.quietHoursEnabled && (
                    <div className="cd-form-two-col">
                      <label className="cd-field">
                        <span>Quiet start hour (0–23)</span>
                        <input
                          type="number"
                          min={0}
                          max={23}
                          value={prefs.quietHoursStart}
                          onChange={e =>
                            updatePrefs({
                              quietHoursStart: Math.max(0, Math.min(23, Number(e.target.value) || 0)),
                            })
                          }
                        />
                      </label>
                      <label className="cd-field">
                        <span>Quiet end hour (0–23)</span>
                        <input
                          type="number"
                          min={0}
                          max={23}
                          value={prefs.quietHoursEnd}
                          onChange={e =>
                            updatePrefs({
                              quietHoursEnd: Math.max(0, Math.min(23, Number(e.target.value) || 0)),
                            })
                          }
                        />
                      </label>
                    </div>
                  )}
                  <label className="cd-field">
                    <span>Quiet-hours &amp; celebration timezone</span>
                    <select
                      value={prefs.timeZone}
                      onChange={e => updatePrefs({ timeZone: e.target.value })}
                    >
                      {!COMMON_TIMEZONES.some(t => t.id === browserTz) && (
                        <option value={browserTz}>
                          {browserTz} ({getTimeZoneOffsetSummary(browserTz, nowMs)})
                        </option>
                      )}
                      {COMMON_TIMEZONES.map(t => (
                        <option key={t.id} value={t.id}>
                          {t.label} ({getTimeZoneOffsetSummary(t.id, nowMs)})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              <div className="cd-panel">
                <div className="cd-panel-head">
                  <div>
                    <p className="eyebrow">DELIVERY LOG</p>
                    <h3>Recent milestone reminders</h3>
                  </div>
                  {unreadNotifCount > 0 && (
                    <button type="button" className="btn btn-soft btn-sm" onClick={handleMarkAllRead}>
                      <Check size={14} /> Mark all read
                    </button>
                  )}
                </div>
                {serverNotifs.length === 0 && notifLog.length === 0 ? (
                  <div className="cd-inline-empty">
                    <p>
                      Server-scheduled confirmations and milestone reminders will appear here automatically as your joined celebrations reach key moments.
                    </p>
                  </div>
                ) : (
                  <ul className="cd-notif-list">
                    {serverNotifs.slice(0, 15).map(n => (
                      <li key={`srv-${n.id}`} className={`cd-notif-item ${n.read ? 'is-read' : ''}`}>
                        <div>
                          <strong>{n.headline}</strong>
                          <p>{n.body}</p>
                          <span className="muted">
                            {n.milestone} · {n.status} · {new Date(n.deliveredAt || n.scheduledForUtc).toLocaleString()}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => onOpenStage(n.eventId)}
                        >
                          Open
                        </button>
                      </li>
                    ))}
                    {notifLog.slice(0, 15).map(n => (
                      <li key={n.id} className={`cd-notif-item ${n.read ? 'is-read' : ''}`}>
                        <div>
                          <strong>{n.headline}</strong>
                          <p>{n.body}</p>
                          <span className="muted">
                            {n.status} · {new Date(n.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => onOpenStage(n.eventId)}
                        >
                          Open
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
