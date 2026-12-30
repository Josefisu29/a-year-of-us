import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Archive,
  BookOpen,
  Check,
  Database,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Link2,
  Lock,
  LogOut,
  MailCheck,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import CelebrationMotionStudio from './CelebrationMotionStudio';
import CountdownMessageStudio from './CountdownMessageStudio';
import CountdownMediaStudio from './CountdownMediaStudio';
import {
  AdminDeliveryMonitorPanel,
  AdminGoodwillStudioPanel,
  AdminParticipantsPanel,
  AdminShareAnalyticsPanel,
} from './AdminOperationsPanels';
import type {
  CountdownAuditLogEntry,
  CountdownEvent,
  CountdownWish,
  CountdownWishReport,
} from '../../types/countdown';
import {
  CountdownApiError,
  claimAdminPasscode,
  deleteCountdown,
  fetchAdminOverview,
  fetchAdminStatus,
  loginAdminPasscode,
  moderateAdminWish,
  setAdminSessionToken,
  triggerAdminCatalogSeed,
  updateCountdown,
} from '../../lib/countdowns/countdownClient';
import {
  subscribeAdminRealtime,
  subscribeLocalSync,
} from '../../lib/countdowns/countdownRealtime';

interface EventAdminConsoleProps {
  onCreateGeneralEvent: () => void;
  onEditEvent: (event: CountdownEvent) => void;
  onOpenStage: (eventId: string) => void;
  onToast: (message: string) => void;
}

export default function EventAdminConsole({
  onCreateGeneralEvent,
  onEditEvent,
  onOpenStage,
  onToast,
}: EventAdminConsoleProps) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [actorLabel, setActorLabel] = useState('Administrator');
  const [needsFirstRunClaim, setNeedsFirstRunClaim] = useState(false);
  const [configuredViaEnv, setConfiguredViaEnv] = useState(false);

  const [passcode, setPasscode] = useState('');
  const [labelInput, setLabelInput] = useState('Platform Admin');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [events, setEvents] = useState<CountdownEvent[]>([]);
  const [totals, setTotals] = useState({
    totalEvents: 0,
    generalEvents: 0,
    personalEvents: 0,
    verifiedParticipants: 0,
    totalWishes: 0,
    totalShares: 0,
    totalStageVisits: 0,
    openReports: 0,
    pendingWishes: 0,
  });
  const [pendingWishes, setPendingWishes] = useState<CountdownWish[]>([]);
  const [openReports, setOpenReports] = useState<CountdownWishReport[]>([]);
  const [regionalBreakdown, setRegionalBreakdown] = useState<{ countryCode: string; count: number }[]>([]);
  const [auditLogs, setAuditLogs] = useState<CountdownAuditLogEntry[]>([]);
  const [activeTab, setActiveTab] = useState<
    | 'events'
    | 'participants'
    | 'goodwill'
    | 'monitor'
    | 'motion-studio'
    | 'message-studio'
    | 'media-studio'
    | 'share-analytics'
    | 'moderation'
    | 'audit'
  >('events');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [seedingCatalog, setSeedingCatalog] = useState(false);

  const loadOverview = useCallback(
    async (silent = false) => {
      try {
        const data = await fetchAdminOverview();
        setEvents(data.events);
        setTotals(data.totals);
        setPendingWishes(data.pendingWishes);
        setOpenReports(data.openReports);
        setRegionalBreakdown(data.regionalBreakdown);
        setAuditLogs(data.auditLogs);
      } catch (err) {
        if (!silent) {
          onToast(err instanceof Error ? err.message : 'Unable to fetch admin overview.');
        }
      }
    },
    [onToast]
  );

  const checkStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const st = await fetchAdminStatus();
      setIsAdmin(st.isAdmin);
      if (st.actorLabel) setActorLabel(st.actorLabel);
      setNeedsFirstRunClaim(st.needsFirstRunClaim);
      setConfiguredViaEnv(st.configuredViaEnv);
      if (st.isAdmin) {
        await loadOverview();
      }
    } catch (err) {
      if (err instanceof CountdownApiError && err.isNonApiHtml) {
        setAuthError('Event Admin Console requires the Express backend server.');
      } else {
        setAuthError(err instanceof Error ? err.message : 'Could not verify admin status.');
      }
    } finally {
      setStatusLoading(false);
    }
  }, [loadOverview]);

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  useEffect(() => {
    if (!isAdmin) return;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (refreshTimer !== null) return;
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        void loadOverview(true);
      }, 250);
    };
    const unsubAdmin = subscribeAdminRealtime(
      msg => {
        if (
          msg.type === 'admin:overview_dirty' ||
          msg.type === 'catalog:synced' ||
          msg.type === 'animations:updated' ||
          msg.type === 'event:updated' ||
          msg.type === 'event:deleted' ||
          msg.type === 'wish:added' ||
          msg.type === 'wish:updated' ||
          msg.type === 'wish:deleted' ||
          msg.type === 'event:reaction'
        ) {
          scheduleRefresh();
        }
      },
      () => {
        void loadOverview(true);
      }
    );
    const unsubLocal = subscribeLocalSync(sig => {
      if (
        sig.kind === 'event-updated' ||
        sig.kind === 'event-deleted' ||
        sig.kind === 'wish-added' ||
        sig.kind === 'wish-updated' ||
        sig.kind === 'wish-deleted' ||
        sig.kind === 'animations-updated'
      ) {
        scheduleRefresh();
      }
    });
    return () => {
      unsubAdmin();
      unsubLocal();
      if (refreshTimer !== null) {
        clearTimeout(refreshTimer);
      }
    };
  }, [isAdmin, loadOverview]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (passcode.trim().length < 6) {
      setAuthError(
        needsFirstRunClaim
          ? 'Please choose an admin passcode of at least 12 characters.'
          : 'Enter your administrator passcode.'
      );
      return;
    }
    setAuthBusy(true);
    try {
      if (needsFirstRunClaim) {
        const res = await claimAdminPasscode(passcode.trim(), labelInput.trim() || 'Platform Admin');
        setActorLabel(res.actorLabel);
        setIsAdmin(true);
        setNeedsFirstRunClaim(false);
        onToast('Administrator access configured and unlocked.');
      } else {
        const res = await loginAdminPasscode(passcode.trim(), labelInput.trim() || 'Platform Admin');
        setActorLabel(res.actorLabel);
        setIsAdmin(true);
        onToast('Administrator session unlocked.');
      }
      setPasscode('');
      await loadOverview();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLockSession = () => {
    setAdminSessionToken('');
    setIsAdmin(false);
    setEvents([]);
    setAuditLogs([]);
    onToast('Administrator session locked.');
  };

  const handleToggleFeatured = async (ev: CountdownEvent) => {
    try {
      await updateCountdown(ev.id, { featured: !ev.featured }, { asAdmin: true });
      await loadOverview();
      onToast(!ev.featured ? `Featured "${ev.title}".` : `Unfeatured "${ev.title}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleToggleLifecycle = async (ev: CountdownEvent, nextStatus: 'published' | 'draft' | 'archived') => {
    try {
      await updateCountdown(ev.id, { lifecycleStatus: nextStatus }, { asAdmin: true });
      await loadOverview();
      onToast(`Set "${ev.title}" to ${nextStatus}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const handleDeleteEvent = async (ev: CountdownEvent) => {
    try {
      await deleteCountdown(ev.id, { asAdmin: true });
      setConfirmDeleteId(null);
      await loadOverview();
      onToast(`Removed "${ev.title}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleModerate = async (
    eventId: string,
    wishId: string,
    decision: 'approved' | 'hidden' | 'removed'
  ) => {
    try {
      await moderateAdminWish(eventId, wishId, decision);
      await loadOverview();
      onToast(`Wish marked as ${decision}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Moderation failed.');
    }
  };

  const handleSyncCatalog = async () => {
    setSeedingCatalog(true);
    try {
      const res = await triggerAdminCatalogSeed();
      await loadOverview();
      onToast(
        `Official catalog synced: +${res.addedCount} restored, ${res.updatedStoryCount} stories updated (${res.totalGeneralEvents} official events).`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Catalog sync failed.');
    } finally {
      setSeedingCatalog(false);
    }
  };

  if (statusLoading) {
    return (
      <div className="cd-empty-panel" role="status">
        <div className="loader-orbit" />
        <p>Checking administrator authorization…</p>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="cd-admin-gate">
        <div className="cd-panel cd-admin-auth-card">
          <div className="cd-admin-lock-head">
            <ShieldCheck size={24} />
            <div>
              <p className="eyebrow">SERVER-VERIFIED ACCESS</p>
              <h2>Event Experience Administration</h2>
            </div>
          </div>

          <p className="muted">
            {needsFirstRunClaim
              ? 'First-run administrator setup: create a strong server-side passcode (at least 12 characters). Once claimed, only verified admins can manage official celebrations, moderate wishes, and read audit logs.'
              : configuredViaEnv
                ? 'Administrator access is secured by COUNTDOWN_ADMIN_SECRET on the server. Sign in below to start an in-memory admin session.'
                : 'Sign in with your configured administrator passcode to manage official countdowns, moderation queues, and analytics.'}
          </p>

          <form onSubmit={handleAuthSubmit} className="cd-form-section">
            <label className="cd-field">
              <span>Administrator label</span>
              <input
                type="text"
                value={labelInput}
                onChange={e => setLabelInput(e.target.value)}
                maxLength={60}
              />
            </label>
            <label className="cd-field">
              <span>{needsFirstRunClaim ? 'Create admin passcode (min 12 chars)' : 'Administrator passcode'}</span>
              <input
                type="password"
                value={passcode}
                onChange={e => setPasscode(e.target.value)}
                placeholder={needsFirstRunClaim ? 'Enter a strong 12+ character passcode' : 'Enter passcode'}
                autoComplete="current-password"
              />
            </label>

            {authError && (
              <p className="cd-error-text" role="alert">
                {authError}
              </p>
            )}

            <button type="submit" className="btn btn-primary" disabled={authBusy}>
              <Lock size={15} />{' '}
              {authBusy
                ? 'Verifying…'
                : needsFirstRunClaim
                  ? 'Claim Admin Passcode & Unlock'
                  : 'Unlock Admin Console'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="cd-admin-page">
      <header className="cd-page-header">
        <div>
          <p className="eyebrow">EVENT EXPERIENCE ADMINISTRATION · {actorLabel.toUpperCase()}</p>
          <h2>Platform Celebrations & Moderation</h2>
          <p className="muted">
            Manage official general events, feature spotlights, moderate Wish Wall reports, and inspect real platform analytics.
          </p>
        </div>
        <div className="row gap-sm" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary" onClick={onCreateGeneralEvent}>
            <Plus size={15} /> Create General Event
          </button>
          <button
            type="button"
            className="btn btn-soft"
            onClick={() => void handleSyncCatalog()}
            disabled={seedingCatalog}
          >
            <Database size={15} /> {seedingCatalog ? 'Syncing…' : 'Sync Official Catalog'}
          </button>
          <button type="button" className="btn btn-soft" onClick={() => void loadOverview()}>
            <RefreshCw size={15} /> Refresh
          </button>
          <button type="button" className="btn btn-ghost" onClick={handleLockSession}>
            <LogOut size={15} /> Lock session
          </button>
        </div>
      </header>

      {/* Genuine Platform Analytics Strip */}
      <div className="cd-admin-kpis">
        <div className="cd-kpi-card">
          <span>Total Events</span>
          <strong>{totals.totalEvents}</strong>
          <small>
            {totals.generalEvents} official · {totals.personalEvents} personal
          </small>
        </div>
        <div className="cd-kpi-card">
          <span>Verified Participants</span>
          <strong>{totals.verifiedParticipants.toLocaleString()}</strong>
          <small>Idempotent server-verified joins</small>
        </div>
        <div className="cd-kpi-card">
          <span>Wishes Shared</span>
          <strong>{totals.totalWishes.toLocaleString()}</strong>
          <small>{totals.pendingWishes} awaiting review</small>
        </div>
        <div className="cd-kpi-card">
          <span>Stage Visits & Shares</span>
          <strong>{totals.totalStageVisits.toLocaleString()}</strong>
          <small>{totals.totalShares} shares · {totals.openReports} open reports</small>
        </div>
      </div>

      {/* Sub-navigation across Admin Studios & Operations */}
      <div className="cd-category-strip" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'events'}
          className={`cd-cat-btn ${activeTab === 'events' ? 'active' : ''}`}
          onClick={() => setActiveTab('events')}
        >
          Event Studio ({events.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'participants'}
          className={`cd-cat-btn ${activeTab === 'participants' ? 'active' : ''}`}
          onClick={() => setActiveTab('participants')}
        >
          <Users size={14} /> Participants
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'goodwill'}
          className={`cd-cat-btn ${activeTab === 'goodwill' ? 'active' : ''}`}
          onClick={() => setActiveTab('goodwill')}
        >
          <MailCheck size={14} /> Goodwill & Templates
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'monitor'}
          className={`cd-cat-btn ${activeTab === 'monitor' ? 'active' : ''}`}
          onClick={() => setActiveTab('monitor')}
        >
          <Activity size={14} /> Delivery & Ops
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'motion-studio'}
          className={`cd-cat-btn ${activeTab === 'motion-studio' ? 'active' : ''}`}
          onClick={() => setActiveTab('motion-studio')}
        >
          <Sparkles size={14} /> Motion Studio (30)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'message-studio'}
          className={`cd-cat-btn ${activeTab === 'message-studio' ? 'active' : ''}`}
          onClick={() => setActiveTab('message-studio')}
        >
          <BookOpen size={14} /> Message Studio
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'media-studio'}
          className={`cd-cat-btn ${activeTab === 'media-studio' ? 'active' : ''}`}
          onClick={() => setActiveTab('media-studio')}
        >
          <ImageIcon size={14} /> Media Studio
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'share-analytics'}
          className={`cd-cat-btn ${activeTab === 'share-analytics' ? 'active' : ''}`}
          onClick={() => setActiveTab('share-analytics')}
        >
          <Link2 size={14} /> Share Analytics
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'moderation'}
          className={`cd-cat-btn ${activeTab === 'moderation' ? 'active' : ''}`}
          onClick={() => setActiveTab('moderation')}
        >
          Moderation ({pendingWishes.length + openReports.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'audit'}
          className={`cd-cat-btn ${activeTab === 'audit' ? 'active' : ''}`}
          onClick={() => setActiveTab('audit')}
        >
          Analytics & Audit ({auditLogs.length})
        </button>
      </div>

      {activeTab === 'participants' && (
        <AdminParticipantsPanel events={events} onToast={onToast} />
      )}

      {activeTab === 'goodwill' && (
        <AdminGoodwillStudioPanel
          events={events}
          onUpdated={() => void loadOverview(true)}
          onToast={onToast}
        />
      )}

      {activeTab === 'monitor' && (
        <AdminDeliveryMonitorPanel onToast={onToast} />
      )}

      {activeTab === 'motion-studio' && (
        <CelebrationMotionStudio
          isAdminMode
          events={events}
          onPublished={() => void loadOverview()}
          onOpenStage={onOpenStage}
          onToast={onToast}
        />
      )}

      {activeTab === 'message-studio' && (
        <CountdownMessageStudio
          events={events}
          onUpdated={() => void loadOverview()}
          onToast={onToast}
        />
      )}

      {activeTab === 'media-studio' && (
        <CountdownMediaStudio
          events={events}
          onUpdated={() => void loadOverview()}
          onToast={onToast}
        />
      )}

      {activeTab === 'share-analytics' && (
        <AdminShareAnalyticsPanel onToast={onToast} />
      )}

      {activeTab === 'events' && (
        <div className="cd-panel">
          <div className="cd-dashboard-list">
            {events.map(ev => (
              <div key={ev.id} className="cd-dashboard-row">
                <div className="cd-dashboard-row-main">
                  <div className="cd-status-line">
                    <span className={`cd-status-tag status-${ev.lifecycleStatus === 'archived' ? 'archived' : 'upcoming'}`}>
                      {ev.lifecycleStatus}
                    </span>
                    <span className="muted">
                      {ev.kind} · {ev.category} · {ev.privacy}
                    </span>
                    {ev.featured && <span className="cd-featured-mark">Featured</span>}
                  </div>
                  <h4>{ev.title}</h4>
                  <p className="muted">
                    {ev.locationLabel} ({ev.timeZone}) · {ev.metrics.verifiedParticipants} participants ·{' '}
                    {ev.metrics.wishCount} wishes · {ev.metrics.stageVisits} stage visits
                  </p>
                </div>
                <div className="cd-dashboard-row-right">
                  <div className="row gap-xs">
                    <button type="button" className="btn btn-soft btn-sm" onClick={() => onOpenStage(ev.id)}>
                      <Eye size={13} /> Stage
                    </button>
                    <button type="button" className="btn btn-soft btn-sm" onClick={() => onEditEvent(ev)}>
                      <Pencil size={13} /> Edit
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${ev.featured ? 'btn-primary' : 'btn-ghost'}`}
                      onClick={() => void handleToggleFeatured(ev)}
                      title="Toggle Featured"
                    >
                      <Star size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() =>
                        void handleToggleLifecycle(ev, ev.lifecycleStatus === 'published' ? 'draft' : 'published')
                      }
                      title={ev.lifecycleStatus === 'published' ? 'Unpublish' : 'Publish'}
                    >
                      {ev.lifecycleStatus === 'published' ? <EyeOff size={13} /> : <Check size={13} />}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => void handleToggleLifecycle(ev, 'archived')}
                      title="Archive"
                    >
                      <Archive size={13} />
                    </button>
                    {confirmDeleteId === ev.id ? (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => void handleDeleteEvent(ev)}
                      >
                        Confirm
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setConfirmDeleteId(ev.id)}
                        title="Delete"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {regionalBreakdown.length > 0 && (
            <div className="cd-subblock">
              <h4>Regional participation across all events</h4>
              <div className="cd-country-list">
                {regionalBreakdown.map(r => (
                  <span key={r.countryCode} className="cd-country-item">
                    {r.countryCode} · <strong>{r.count}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'moderation' && (
        <div className="cd-dual-grid">
          <div className="cd-panel">
            <p className="eyebrow">WISH MODERATION QUEUE</p>
            <h3>Pending or flagged wishes ({pendingWishes.length})</h3>
            {pendingWishes.length === 0 ? (
              <div className="cd-inline-empty">
                <p>No wishes currently require moderation review.</p>
              </div>
            ) : (
              <div className="cd-wish-list">
                {pendingWishes.map(w => (
                  <div key={w.id} className="cd-wish-card">
                    <div className="cd-wish-head">
                      <strong>{w.authorName}</strong>
                      <span className="muted">
                        Status: {w.moderationStatus} · Reports: {w.reportCount}
                      </span>
                    </div>
                    <p className="cd-wish-body">{w.message}</p>
                    <div className="row gap-xs">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => void handleModerate(w.eventId, w.id, 'approved')}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={() => void handleModerate(w.eventId, w.id, 'hidden')}
                      >
                        Hide
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => void handleModerate(w.eventId, w.id, 'removed')}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="cd-panel">
            <p className="eyebrow">COMMUNITY REPORTS</p>
            <h3>Open wish reports ({openReports.length})</h3>
            {openReports.length === 0 ? (
              <div className="cd-inline-empty">
                <p>Zero open reports—all community wish walls are clear.</p>
              </div>
            ) : (
              <div className="cd-wish-list">
                {openReports.map(rep => (
                  <div key={rep.id} className="cd-wish-card">
                    <div className="cd-wish-head">
                      <strong>Wish {rep.wishId.slice(0, 12)}</strong>
                      <span className="muted">{new Date(rep.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="cd-wish-body">Reason: {rep.reason}</p>
                    <div className="row gap-xs">
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={() => void handleModerate(rep.eventId, rep.wishId, 'approved')}
                      >
                        Dismiss & Approve
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => void handleModerate(rep.eventId, rep.wishId, 'removed')}
                      >
                        Remove Wish
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'audit' && (
        <div className="cd-panel">
          <p className="eyebrow">IMMUTABLE AUDIT LOG</p>
          <h3>Administrative & moderation history</h3>
          {auditLogs.length === 0 ? (
            <div className="cd-inline-empty">
              <p>No administrative actions recorded yet.</p>
            </div>
          ) : (
            <ul className="cd-notif-list">
              {auditLogs.map(entry => (
                <li key={entry.id} className="cd-notif-item">
                  <div>
                    <strong>
                      {entry.actorLabel} · <code>{entry.action}</code>
                    </strong>
                    <p>{entry.summary}</p>
                    <span className="muted">
                      {entry.targetType}:{entry.targetId} · {new Date(entry.createdAt).toLocaleString()}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
