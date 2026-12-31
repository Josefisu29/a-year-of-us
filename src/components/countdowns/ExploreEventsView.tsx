import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  CalendarClock,
  Check,
  Globe,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';
import type { CountdownCategory, CountdownEvent, CountdownListQuery } from '../../types/countdown';
import CardAtmosphereLayer from './CardAtmosphereLayer';
import QuickShareOgDropdown from './QuickShareOgDropdown';
import {
  COMMON_TIMEZONES,
  COUNTDOWN_CATEGORIES,
  COUNTDOWN_THEMES,
  REGION_OPTIONS,
  computeCountdownSnapshot,
  formatCountdownCompact,
  getBrowserTimeZone,
  getRegionDefaultTimeZone,
  getStageLabel,
  getTimeZoneOffsetSummary,
} from '../../lib/countdowns/countdownEngine';
import { resolveEventArtworkUrl } from '../../lib/countdowns/eventArtwork';
import {
  fetchCountdowns,
  getAuthoritativeNowMs,
  getOrCreateParticipantId,
  joinCountdown,
  loadSavedEventIds,
  subscribeAuthoritativeTick,
  syncServerClock,
  toggleSavedEventId,
} from '../../lib/countdowns/countdownClient';
import { getBackendMountedHint } from '../../lib/countdowns/countdownClock';
import {
  subscribeCatalogRealtime,
  subscribeLocalSync,
  type CountdownRealtimeEventMessage,
} from '../../lib/countdowns/countdownRealtime';
import { subscribeFirestorePublicCountdowns } from '../../lib/countdowns/serverlessCountdownSource';

interface ExploreEventsViewProps {
  firebaseUid?: string | null;
  defaultDisplayName?: string;
  initialCategory?: string;
  onOpenStage: (eventId: string) => void;
  onOpenCreate: () => void;
  onToast: (message: string) => void;
}

export default function ExploreEventsView({
  firebaseUid,
  defaultDisplayName,
  initialCategory,
  onOpenStage,
  onOpenCreate,
  onToast,
}: ExploreEventsViewProps) {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [category, setCategory] = useState<CountdownCategory | 'all'>(
    (initialCategory as CountdownCategory) || 'all'
  );
  const [region, setRegion] = useState('ALL');
  const [dateFilter, setDateFilter] = useState<CountdownListQuery['dateFilter']>('all');
  const [kind, setKind] = useState<'all' | 'general' | 'personal'>('all');
  const [sort, setSort] = useState<CountdownListQuery['sort']>('featured');
  const [page, setPage] = useState(1);

  const [events, setEvents] = useState<CountdownEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [joinedIds, setJoinedIds] = useState<string[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>(() => loadSavedEventIds());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => getAuthoritativeNowMs());
  const [cardAtmosphereMap, setCardAtmosphereMap] = useState<Record<string, boolean>>({});
  const [viewingTimeZone, setViewingTimeZone] = useState<string>('');
  const viewerTimeZone = useMemo(() => getBrowserTimeZone(), []);
  const regionDefaultTz = useMemo(() => getRegionDefaultTimeZone(region), [region]);
  const activeDisplayTimeZone = viewingTimeZone || regionDefaultTz || viewerTimeZone;
  const overrideDisplayTimeZone = viewingTimeZone || regionDefaultTz || undefined;
  const participantId = useMemo(() => getOrCreateParticipantId(firebaseUid), [firebaseUid]);
  const requestSeqRef = useRef(0);
  const resyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasLoadedOnceRef = useRef(false);
  const pageSize = 12;

  useEffect(() => {
    if (initialCategory) {
      setCategory(initialCategory as CountdownCategory);
      setPage(1);
    }
  }, [initialCategory]);

  const toggleCardAtmosphere = (eventId: string) => {
    setCardAtmosphereMap(prev => ({ ...prev, [eventId]: !prev[eventId] }));
  };

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 220);
    return () => window.clearTimeout(t);
  }, [search]);

  const loadCatalog = useCallback(
    async (silent = false) => {
      const reqId = ++requestSeqRef.current;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        await syncServerClock();
        const res = await fetchCountdowns(
          {
            search: debouncedSearch || undefined,
            category,
            region,
            dateFilter,
            kind,
            sort,
            page,
            pageSize,
            timeZone: activeDisplayTimeZone,
          },
          firebaseUid
        );
        if (reqId !== requestSeqRef.current) return;
        hasLoadedOnceRef.current = true;
        setEvents(Array.isArray(res.events) ? res.events : []);
        setTotal(typeof res.total === 'number' ? res.total : 0);
        setJoinedIds(Array.isArray(res.joinedIds) ? res.joinedIds : []);
        setNowMs(getAuthoritativeNowMs());
      } catch (err) {
        if (reqId !== requestSeqRef.current) return;
        if (!silent) {
          setEvents([]);
          setTotal(0);
          setError(err instanceof Error ? err.message : 'Unable to load the Event Universe right now.');
        }
      } finally {
        if (!silent && reqId === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [debouncedSearch, category, region, dateFilter, kind, sort, page, firebaseUid, activeDisplayTimeZone]
  );

  useEffect(() => {
    void loadCatalog(hasLoadedOnceRef.current);
    return () => {
      requestSeqRef.current += 1;
    };
  }, [loadCatalog]);

  useEffect(() => {
    return subscribeAuthoritativeTick(setNowMs);
  }, []);

  useEffect(() => {
    const scheduleSilentResync = () => {
      if (resyncTimerRef.current !== null) return;
      resyncTimerRef.current = setTimeout(() => {
        resyncTimerRef.current = null;
        void loadCatalog(true);
      }, 250);
    };

    const handleRealtimeMsg = (msg: CountdownRealtimeEventMessage) => {
      if ((msg.type === 'catalog:upsert' || msg.type === 'event:updated') && msg.event) {
        const incoming = msg.event;
        if (msg.membershipChangedFor?.participantId === participantId) {
          const action = msg.membershipChangedFor.action;
          setJoinedIds(prev =>
            action === 'joined'
              ? prev.includes(incoming.id)
                ? prev
                : [...prev, incoming.id]
              : prev.filter(id => id !== incoming.id)
          );
        }
        const stillPublic = incoming.privacy === 'public' && incoming.lifecycleStatus === 'published';
        setEvents(prev => {
          const idx = prev.findIndex(e => e.id === incoming.id);
          if (idx >= 0) {
            if (!stillPublic) {
              scheduleSilentResync();
              return prev.filter(e => e.id !== incoming.id);
            }
            const next = prev.slice();
            next[idx] = incoming;
            return next;
          }
          if (stillPublic) {
            scheduleSilentResync();
          }
          return prev;
        });
        return;
      }

      if ((msg.type === 'catalog:remove' || msg.type === 'event:deleted') && msg.eventId) {
        const removedId = msg.eventId;
        setEvents(prev => prev.filter(e => e.id !== removedId));
        setJoinedIds(prev => prev.filter(id => id !== removedId));
        scheduleSilentResync();
        return;
      }

      if (msg.type === 'event:presence' && msg.eventId && typeof msg.liveViewers === 'number') {
        const live = msg.liveViewers;
        const targetId = msg.eventId;
        setEvents(prev =>
          prev.map(ev =>
            ev.id === targetId ? { ...ev, metrics: { ...ev.metrics, liveViewers: live } } : ev
          )
        );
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
        setEvents(prev =>
          prev.map(ev =>
            ev.id === targetId ? { ...ev, metrics: { ...ev.metrics, ...nextMetrics } } : ev
          )
        );
        return;
      }

      if (msg.type === 'catalog:synced') {
        void loadCatalog(true);
      }
    };

    const unsubCatalog = subscribeCatalogRealtime(handleRealtimeMsg, () => {
      void loadCatalog(true);
    });
    const unsubLocal = subscribeLocalSync(sig => {
      if (sig.kind === 'saved-ids') {
        setSavedIds(sig.savedIds);
      } else if (sig.kind === 'catalog-upsert') {
        handleRealtimeMsg({ type: 'catalog:upsert', event: sig.event });
      } else if (sig.kind === 'catalog-remove' || sig.kind === 'event-deleted') {
        handleRealtimeMsg({ type: 'event:deleted', eventId: sig.eventId });
      } else if (sig.kind === 'event-updated') {
        handleRealtimeMsg({
          type: 'event:updated',
          event: sig.event,
          membershipChangedFor: sig.membershipChangedFor,
        });
      }
    });

    let unsubFirestore = () => {};
    if (getBackendMountedHint()?.available === false) {
      unsubFirestore = subscribeFirestorePublicCountdowns(() => {
        scheduleSilentResync();
      });
    }

    return () => {
      unsubCatalog();
      unsubLocal();
      unsubFirestore();
      if (resyncTimerRef.current !== null) {
        clearTimeout(resyncTimerRef.current);
        resyncTimerRef.current = null;
      }
    };
  }, [participantId, loadCatalog]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const handleResetFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setCategory('all');
    setRegion('ALL');
    setViewingTimeZone('');
    setDateFilter('all');
    setKind('all');
    setSort('featured');
    setPage(1);
  };

  const handleJoin = async (ev: CountdownEvent) => {
    if (joiningId) return;
    setJoiningId(ev.id);
    try {
      const res = await joinCountdown(
        ev.id,
        {
          displayName: defaultDisplayName || 'Community Member',
          showDisplayName: true,
        },
        firebaseUid
      );
      setJoinedIds(prev => (prev.includes(ev.id) ? prev : [...prev, ev.id]));
      setEvents(prev => prev.map(item => (item.id === ev.id ? res.event : item)));
      onToast(res.alreadyJoined ? `Already counting down to ${ev.title}.` : `Joined ${ev.title}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not join countdown.');
    } finally {
      setJoiningId(null);
    }
  };

  const handleSave = (ev: CountdownEvent) => {
    const next = toggleSavedEventId(ev.id);
    setSavedIds(next);
    onToast(next.includes(ev.id) ? `Saved ${ev.title}.` : `Removed ${ev.title} from saved.`);
  };

  return (
    <div className="cd-explore-page">
      <header className="cd-page-header">
        <div>
          <p className="eyebrow">THE EVENT UNIVERSE</p>
          <h2>Explore celebrations around the world</h2>
          <p className="muted">
            Discover worldwide milestones, national holidays, cultural festivals, seasonal transitions, and shared gatherings—every clock synced to authoritative time.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={onOpenCreate}>
          <Plus size={16} /> Create personal countdown
        </button>
      </header>

      {/* Search & Filter Controls */}
      <div className="cd-filter-bar">
        <div className="cd-search-box">
          <Search size={16} />
          <input
            type="search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search New Year, Christmas, Independence Day, Eid, birthdays…"
            aria-label="Search countdown celebrations"
          />
        </div>

        <div className="cd-filter-selects">
          <label className="cd-select-wrap">
            <span>Region</span>
            <select
              aria-label="Filter by region"
              value={region}
              onChange={e => {
                setRegion(e.target.value);
                setViewingTimeZone('');
                setPage(1);
              }}
            >
              {REGION_OPTIONS.map(r => (
                <option key={r.code} value={r.code}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>

          <label className="cd-select-wrap">
            <span>Location clock</span>
            <select
              aria-label="Clock viewing timezone"
              value={viewingTimeZone}
              onChange={e => {
                setViewingTimeZone(e.target.value);
                setPage(1);
              }}
            >
              <option value="">
                {regionDefaultTz
                  ? `Region default (${regionDefaultTz} · ${getTimeZoneOffsetSummary(regionDefaultTz, nowMs)})`
                  : `My local clock (${viewerTimeZone} · ${getTimeZoneOffsetSummary(viewerTimeZone, nowMs)})`}
              </option>
              {!COMMON_TIMEZONES.some(tz => tz.id === viewerTimeZone) && (
                <option value={viewerTimeZone}>
                  Detected: {viewerTimeZone} ({getTimeZoneOffsetSummary(viewerTimeZone, nowMs)})
                </option>
              )}
              {COMMON_TIMEZONES.map(tz => (
                <option key={tz.id} value={tz.id}>
                  {tz.label} ({getTimeZoneOffsetSummary(tz.id, nowMs)})
                </option>
              ))}
            </select>
          </label>

          <label className="cd-select-wrap">
            <span>When</span>
            <select
              value={dateFilter}
              onChange={e => {
                setDateFilter(e.target.value as CountdownListQuery['dateFilter']);
                setPage(1);
              }}
            >
              <option value="all">All dates</option>
              <option value="upcoming">Upcoming</option>
              <option value="today">Today</option>
              <option value="week">Within 7 days</option>
              <option value="month">Within 30 days</option>
              <option value="live">Happening now</option>
              <option value="celebrated">Celebrated / Afterglow</option>
            </select>
          </label>

          <label className="cd-select-wrap">
            <span>Collection</span>
            <select
              value={kind}
              onChange={e => {
                setKind(e.target.value as 'all' | 'general' | 'personal');
                setPage(1);
              }}
            >
              <option value="all">All public events</option>
              <option value="general">Official celebrations</option>
              <option value="personal">Community personal</option>
            </select>
          </label>

          <label className="cd-select-wrap">
            <span>Sort</span>
            <select
              value={sort}
              onChange={e => {
                setSort(e.target.value as CountdownListQuery['sort']);
                setPage(1);
              }}
            >
              <option value="featured">Featured first</option>
              <option value="upcoming">Soonest upcoming</option>
              <option value="popular">Most joined</option>
              <option value="newest">Newest added</option>
            </select>
          </label>
        </div>
      </div>

      {/* Category Filter Strip */}
      <div className="cd-category-strip" role="tablist" aria-label="Celebration categories">
        <button
          type="button"
          role="tab"
          aria-selected={category === 'all'}
          className={`cd-cat-btn ${category === 'all' ? 'active' : ''}`}
          onClick={() => {
            setCategory('all');
            setPage(1);
          }}
        >
          All categories
        </button>
        {COUNTDOWN_CATEGORIES.map(c => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={category === c.id}
            className={`cd-cat-btn ${category === c.id ? 'active' : ''}`}
            onClick={() => {
              setCategory(c.id);
              setPage(1);
            }}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* Result Summary */}
      <div className="cd-result-meta">
        <span>
          {loading
            ? 'Loading celebrations…'
            : error
              ? 'Unable to load celebrations'
              : `${total} ${total === 1 ? 'celebration' : 'celebrations'} found · Clock: ${activeDisplayTimeZone} (${getTimeZoneOffsetSummary(activeDisplayTimeZone, nowMs)})`}
        </span>
        {(debouncedSearch || category !== 'all' || region !== 'ALL' || viewingTimeZone !== '' || dateFilter !== 'all' || kind !== 'all') && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={handleResetFilters}>
            Reset filters
          </button>
        )}
      </div>

      {/* Loading State */}
      {loading && (
        <div className="cd-card-grid" aria-busy="true">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="cd-card-skeleton">
              <div className="cd-skeleton-media" />
              <div className="cd-skeleton-line wide" />
              <div className="cd-skeleton-line medium" />
            </div>
          ))}
        </div>
      )}

      {/* Error State (strictly separated from empty results) */}
      {!loading && error && (
        <div className="cd-empty-panel" role="alert" data-testid="explore-error-state">
          <h3>Could not load celebrations</h3>
          <p className="muted">{error}</p>
          <button type="button" className="btn btn-primary" onClick={() => void loadCatalog()}>
            <RefreshCw size={15} /> Try again
          </button>
        </div>
      )}

      {/* Empty / No Results State */}
      {!loading && !error && events.length === 0 && (
        <div className="cd-empty-panel" data-testid="explore-empty-state">
          <Sparkles size={28} />
          <h3>No celebrations match those filters</h3>
          <p className="muted">
            Try clearing your search or region filter, or create your own personal countdown for a date that matters to you.
          </p>
          <div className="row gap-sm">
            <button type="button" className="btn btn-soft" onClick={handleResetFilters}>
              Show all celebrations
            </button>
            <button type="button" className="btn btn-primary" onClick={onOpenCreate}>
              <Plus size={15} /> Create personal countdown
            </button>
          </div>
        </div>
      )}

      {/* Event Cards Grid */}
      {!loading && !error && events.length > 0 && (
        <>
          <div className="cd-card-grid">
            {events.map(ev => {
              const snap = computeCountdownSnapshot(ev, nowMs, activeDisplayTimeZone, overrideDisplayTimeZone);
              const theme = COUNTDOWN_THEMES[ev.visual?.themeId] || COUNTDOWN_THEMES['personal-evergreen'];
              const art = resolveEventArtworkUrl(ev);
              const isJoined = joinedIds.includes(ev.id);
              const isSaved = savedIds.includes(ev.id);
              const isAtmosphereOn = Boolean(cardAtmosphereMap[ev.id]);
              const catName = COUNTDOWN_CATEGORIES.find(c => c.id === ev.category)?.label || ev.category;
              const verifiedParticipants = ev.metrics?.verifiedParticipants ?? 0;
              const wishCount = ev.metrics?.wishCount ?? 0;

              return (
                <article
                  key={ev.id}
                  className={`cd-event-card ${isAtmosphereOn ? 'is-atmosphere-on' : ''}`}
                >
                  <div
                    className="cd-event-card-media"
                    style={{ background: theme.surfaceBg }}
                    onClick={() => onOpenStage(ev.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenStage(ev.id);
                      }
                    }}
                  >
                    {art && (
                      <img
                        src={art}
                        alt=""
                        aria-hidden="true"
                        className="cd-event-card-img"
                        referrerPolicy="no-referrer"
                      />
                    )}
                    <div className="cd-event-card-scrim" />
                    <CardAtmosphereLayer
                      enabled={isAtmosphereOn}
                      theme={theme}
                      particleStyle={ev.visual?.particleStyle || 'gold-motes'}
                      compact
                    />
                    <div className="cd-event-card-top">
                      <span className="cd-event-cat">{catName}</span>
                      <span className="cd-event-clock-chip">{formatCountdownCompact(snap)}</span>
                    </div>
                    <div className="cd-event-card-bottom">
                      <h4>{ev.title}</h4>
                      <p>
                        <CalendarClock size={12} /> {snap.targetDateFormatted} · {snap.targetTimeFormatted}
                      </p>
                    </div>
                  </div>
                  <div className="cd-event-card-body">
                    <p className="cd-event-desc">{ev.subtitle || ev.description || 'Shared celebration countdown'}</p>
                    <div className="cd-event-card-meta">
                      <span>
                        <Globe size={13} />{' '}
                        {snap.anchorTimeZone && snap.anchorTimeZone !== snap.effectiveTimeZone
                          ? `${ev.locationLabel || snap.anchorTimeZone} → ${snap.effectiveTimeZone}`
                          : `${ev.locationLabel || 'Global'} (${snap.effectiveTimeZone})`}
                      </span>
                      <span>·</span>
                      <span>{getStageLabel(snap.stage)}</span>
                    </div>
                    <div className="cd-event-card-meta">
                      <span>
                        <Users size={13} />{' '}
                        {verifiedParticipants > 0
                          ? `${verifiedParticipants} counting down`
                          : 'Be first to join'}
                      </span>
                      <span>·</span>
                      <span>{wishCount} wishes</span>
                    </div>
                    <div className="cd-event-card-actions">
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenStage(ev.id)}>
                        Enter stage <ArrowRight size={14} />
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${isJoined ? 'btn-soft' : 'btn-ghost'}`}
                        disabled={joiningId === ev.id}
                        onClick={() => handleJoin(ev)}
                      >
                        {isJoined ? (
                          <>
                            <Check size={14} /> Joined
                          </>
                        ) : (
                          'Join'
                        )}
                      </button>
                      <div className="cd-card-util-actions">
                        <button
                          type="button"
                          className={`btn btn-ghost btn-sm cd-atmo-btn-card ${isAtmosphereOn ? 'is-active' : ''}`}
                          aria-pressed={isAtmosphereOn}
                          aria-label={
                            isAtmosphereOn
                              ? `Turn off ambient lighting and particles for ${ev.title}`
                              : `Turn on ambient lighting and particles for ${ev.title}`
                          }
                          title={isAtmosphereOn ? 'Ambient lighting & particles on' : 'Toggle ambient lighting & particles'}
                          onClick={() => toggleCardAtmosphere(ev.id)}
                        >
                          <Sparkles size={14} />
                        </button>
                        <QuickShareOgDropdown
                          event={ev}
                          snapshot={snap}
                          artworkUrl={art}
                          variant="card"
                          align="right"
                          onToast={onToast}
                        />
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => handleSave(ev)}
                          aria-label={isSaved ? `Remove ${ev.title} bookmark` : `Save ${ev.title}`}
                        >
                          <Bookmark size={14} fill={isSaved ? 'currentColor' : 'none'} />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="cd-pagination">
              <button
                type="button"
                className="btn btn-soft btn-sm"
                disabled={page <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span>
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                className="btn btn-soft btn-sm"
                disabled={page >= totalPages}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
