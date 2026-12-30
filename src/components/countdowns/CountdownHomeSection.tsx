import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  CalendarClock,
  Check,
  Compass,
  Globe,
  Heart,
  Plus,
  RefreshCw,
  Sparkles,
  Users,
} from 'lucide-react';
import type { CountdownEvent, CountdownSnapshot } from '../../types/countdown';
import CardAtmosphereLayer, { prefersReducedMotionDefault } from './CardAtmosphereLayer';
import QuickShareOgDropdown from './QuickShareOgDropdown';
import {
  COUNTDOWN_CATEGORIES,
  COUNTDOWN_THEMES,
  computeCountdownSnapshot,
  formatCountdownCompact,
  getBrowserTimeZone,
  getStageLabel,
} from '../../lib/countdowns/countdownEngine';
import { resolveEventArtworkUrl } from '../../lib/countdowns/eventArtwork';
import {
  fetchCountdowns,
  fetchMyCountdowns,
  getAuthoritativeNowMs,
  joinCountdown,
  loadSavedEventIds,
  syncServerClock,
  toggleSavedEventId,
} from '../../lib/countdowns/countdownClient';

interface CountdownHomeSectionProps {
  firebaseUid?: string | null;
  defaultDisplayName?: string;
  onOpenStage: (eventId: string) => void;
  onOpenExplore: (presetCategory?: string) => void;
  onOpenCreate: () => void;
  onOpenMyCountdowns: () => void;
  onToast: (message: string) => void;
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

function categoryLabel(id: string): string {
  return COUNTDOWN_CATEGORIES.find(c => c.id === id)?.label || id;
}

export default function CountdownHomeSection({
  firebaseUid,
  defaultDisplayName,
  onOpenStage,
  onOpenExplore,
  onOpenCreate,
  onOpenMyCountdowns,
  onToast,
}: CountdownHomeSectionProps) {
  const [events, setEvents] = useState<CountdownEvent[]>([]);
  const [personalEvents, setPersonalEvents] = useState<CountdownEvent[]>([]);
  const [joinedIds, setJoinedIds] = useState<string[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>(() => loadSavedEventIds());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => getAuthoritativeNowMs());
  const [heroAtmosphereOn, setHeroAtmosphereOn] = useState<boolean>(() => !prefersReducedMotionDefault());
  const [cardAtmosphereMap, setCardAtmosphereMap] = useState<Record<string, boolean>>({});
  const viewerTimeZone = useMemo(() => getBrowserTimeZone(), []);

  const toggleCardAtmosphere = (eventId: string) => {
    setCardAtmosphereMap(prev => ({ ...prev, [eventId]: !prev[eventId] }));
  };

  const loadHomeData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await syncServerClock();
      const [catalog, mine] = await Promise.all([
        fetchCountdowns({ sort: 'featured', pageSize: 24 }, firebaseUid),
        fetchMyCountdowns(firebaseUid).catch(() => ({ created: [], joined: [] })),
      ]);
      setEvents(Array.isArray(catalog.events) ? catalog.events : []);
      setJoinedIds(
        Array.from(
          new Set([
            ...(Array.isArray(catalog.joinedIds) ? catalog.joinedIds : []),
            ...(Array.isArray(mine.joined) ? mine.joined.map(e => e.id) : []),
          ])
        )
      );
      setPersonalEvents(Array.isArray(mine.created) ? mine.created : []);
      setNowMs(getAuthoritativeNowMs());
    } catch (err) {
      setEvents([]);
      setPersonalEvents([]);
      setError(err instanceof Error ? err.message : 'Could not load celebrations right now.');
    } finally {
      setLoading(false);
    }
  }, [firebaseUid]);

  useEffect(() => {
    void loadHomeData();
  }, [loadHomeData]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(getAuthoritativeNowMs());
    }, 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncServerClock().then(() => setNowMs(getAuthoritativeNowMs()));
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const snapshots = useMemo(() => {
    const map = new Map<string, CountdownSnapshot>();
    const all = [...events, ...personalEvents];
    for (const ev of all) {
      if (!map.has(ev.id)) {
        map.set(ev.id, computeCountdownSnapshot(ev, nowMs, viewerTimeZone));
      }
    }
    return map;
  }, [events, personalEvents, nowMs, viewerTimeZone]);

  const featuredEvent = useMemo(() => {
    const featured = events.filter(e => e.featured);
    if (featured.length > 0) return featured[0];
    return events[0] || personalEvents[0] || null;
  }, [events, personalEvents]);

  const upcomingEvents = useMemo(() => {
    return events
      .filter(e => e.id !== featuredEvent?.id)
      .sort((a, b) => {
        const sa = snapshots.get(a.id);
        const sb = snapshots.get(b.id);
        return (sa?.remainingMs ?? Number.MAX_SAFE_INTEGER) - (sb?.remainingMs ?? Number.MAX_SAFE_INTEGER);
      })
      .slice(0, 6);
  }, [events, featuredEvent, snapshots]);

  const communityActive = useMemo(() => {
    return events
      .filter(e => (e.metrics?.verifiedParticipants ?? 0) > 0 || (e.metrics?.wishCount ?? 0) > 0)
      .sort(
        (a, b) =>
          (b.metrics?.verifiedParticipants ?? 0) +
          (b.metrics?.wishCount ?? 0) -
          ((a.metrics?.verifiedParticipants ?? 0) + (a.metrics?.wishCount ?? 0))
      )
      .slice(0, 3);
  }, [events]);

  const recentlyJoined = useMemo(() => {
    const all = new Map<string, CountdownEvent>();
    for (const e of [...events, ...personalEvents]) all.set(e.id, e);
    return joinedIds
      .map(id => all.get(id))
      .filter((e): e is CountdownEvent => Boolean(e))
      .slice(0, 4);
  }, [events, personalEvents, joinedIds]);

  const spotlightEvent = useMemo(() => {
    const candidate = events.find(
      e => e.id !== featuredEvent?.id && (e.category === 'cultural' || e.category === 'seasonal' || e.category === 'national')
    );
    return candidate || upcomingEvents[0] || null;
  }, [events, featuredEvent, upcomingEvents]);

  const handleQuickJoin = async (ev: CountdownEvent) => {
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
      onToast(res.alreadyJoined ? `You are already counting down to ${ev.title}.` : `Joined ${ev.title}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to join countdown.');
    } finally {
      setJoiningId(null);
    }
  };

  const handleToggleSave = (ev: CountdownEvent) => {
    const next = toggleSavedEventId(ev.id);
    setSavedIds(next);
    onToast(next.includes(ev.id) ? `Saved ${ev.title} to My Countdowns.` : `Removed ${ev.title} from saved.`);
  };

  if (loading) {
    return (
      <section className="cd-discovery-section" aria-label="Living Countdowns">
        <div className="cd-hero-skeleton" role="status" aria-live="polite">
          <div className="cd-skeleton-line wide" />
          <div className="cd-skeleton-line medium" />
          <div className="cd-skeleton-clock" />
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="cd-discovery-section" aria-label="Living Countdowns">
        <div className="cd-empty-panel" role="alert">
          <h3>Moments We Count Together</h3>
          <p className="muted">{error}</p>
          <div className="row gap-sm">
            <button type="button" className="btn btn-primary" onClick={() => void loadHomeData()}>
              <RefreshCw size={15} /> Try again
            </button>
            <button type="button" className="btn btn-soft" onClick={() => onOpenExplore()}>
              Open Explore Universe
            </button>
            <button type="button" className="btn btn-soft" onClick={onOpenCreate}>
              Create Personal Countdown
            </button>
          </div>
        </div>
      </section>
    );
  }

  const featuredSnap = featuredEvent ? snapshots.get(featuredEvent.id) : null;
  const featuredTheme = featuredEvent
    ? COUNTDOWN_THEMES[featuredEvent.visual?.themeId] || COUNTDOWN_THEMES['new-year']
    : COUNTDOWN_THEMES['new-year'];
  const featuredArtwork = featuredEvent ? resolveEventArtworkUrl(featuredEvent) : null;
  const featuredJoined = featuredEvent ? joinedIds.includes(featuredEvent.id) : false;

  return (
    <section className="cd-discovery-section" aria-label="Moments We Count Together">
      {/* Featured Living Countdown Hero */}
      {featuredEvent && featuredSnap && (
        <div
          className={`cd-featured-hero ${heroAtmosphereOn ? 'is-atmosphere-on' : ''}`}
          style={{
            background: featuredTheme.surfaceBg,
            color: featuredTheme.textPrimary,
          }}
        >
          <div className="cd-featured-hero-bg-clip" aria-hidden="true">
            {featuredArtwork && (
              <img
                src={featuredArtwork}
                alt=""
                aria-hidden="true"
                className="cd-featured-hero-img"
                referrerPolicy="no-referrer"
              />
            )}
            <div className="cd-featured-hero-scrim" style={{ background: featuredTheme.scrim }} />
            <CardAtmosphereLayer
              enabled={heroAtmosphereOn}
              theme={featuredTheme}
              particleStyle={featuredEvent.visual?.particleStyle || 'gold-dust'}
            />
          </div>
          <div className="cd-featured-hero-inner">
            <div className="cd-featured-copy">
              <p className="cd-eyebrow" style={{ color: featuredTheme.accent }}>
                Moments We Count Together · {categoryLabel(featuredEvent.category)}
              </p>
              <h2 className="cd-featured-title">{featuredEvent.title}</h2>
              <p className="cd-featured-subtitle" style={{ color: featuredTheme.textMuted }}>
                {featuredEvent.subtitle || featuredEvent.description}
              </p>
              <div className="cd-featured-meta" style={{ color: featuredTheme.textMuted }}>
                <span>
                  <CalendarClock size={15} /> {featuredSnap.targetDateFormatted} · {featuredSnap.targetTimeFormatted}
                </span>
                <span>
                  <Globe size={15} /> {featuredEvent.locationLabel || 'Global'} ({featuredSnap.effectiveTimeZone})
                </span>
                <span>
                  <Users size={15} />{' '}
                  {(featuredEvent.metrics?.verifiedParticipants ?? 0) > 0
                    ? `${(featuredEvent.metrics?.verifiedParticipants ?? 0).toLocaleString()} counting down`
                    : 'Be the first to join'}
                </span>
              </div>

              <div className="cd-hero-actions">
                <button
                  type="button"
                  className="cd-btn-stage"
                  onClick={() => onOpenStage(featuredEvent.id)}
                >
                  Enter celebration stage <ArrowRight size={16} />
                </button>
                <button
                  type="button"
                  className={`cd-btn-ghost ${featuredJoined ? 'is-active' : ''}`}
                  disabled={joiningId === featuredEvent.id}
                  onClick={() => handleQuickJoin(featuredEvent)}
                >
                  {featuredJoined ? (
                    <>
                      <Check size={15} /> Counting down
                    </>
                  ) : (
                    <>
                      <Heart size={15} /> Join countdown
                    </>
                  )}
                </button>
                <QuickShareOgDropdown
                  event={featuredEvent}
                  snapshot={featuredSnap}
                  artworkUrl={featuredArtwork}
                  variant="hero"
                  align="left"
                  onToast={onToast}
                />
                <button
                  type="button"
                  className={`cd-btn-ghost cd-atmo-btn ${heroAtmosphereOn ? 'is-active' : ''}`}
                  aria-pressed={heroAtmosphereOn}
                  aria-label={
                    heroAtmosphereOn
                      ? `Turn off ambient lighting and particles for ${featuredEvent.title}`
                      : `Turn on ambient lighting and particles for ${featuredEvent.title}`
                  }
                  onClick={() => setHeroAtmosphereOn(prev => !prev)}
                >
                  <Sparkles size={15} /> {heroAtmosphereOn ? 'Atmosphere on' : 'Atmosphere off'}
                </button>
              </div>
            </div>

            <div className="cd-featured-clock-panel" aria-live="off">
              <div className="cd-stage-caption" style={{ color: featuredTheme.accent }}>
                {getStageLabel(featuredSnap.stage)}
              </div>
              <div className="cd-clock-grid">
                <div className="cd-clock-unit">
                  <span className="cd-clock-num">{featuredSnap.days}</span>
                  <span className="cd-clock-lbl">Days</span>
                </div>
                <div className="cd-clock-unit">
                  <span className="cd-clock-num">{pad2(featuredSnap.hours)}</span>
                  <span className="cd-clock-lbl">Hours</span>
                </div>
                <div className="cd-clock-unit">
                  <span className="cd-clock-num">{pad2(featuredSnap.minutes)}</span>
                  <span className="cd-clock-lbl">Min</span>
                </div>
                <div className="cd-clock-unit">
                  <span className="cd-clock-num">{pad2(featuredSnap.seconds)}</span>
                  <span className="cd-clock-lbl">Sec</span>
                </div>
              </div>
              <div className="cd-progress-track" aria-hidden="true">
                <div
                  className="cd-progress-fill"
                  style={{ width: `${Math.max(4, featuredSnap.progressPercent)}%`, background: featuredTheme.accent }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Entry Actions */}
      <div className="cd-quick-bar">
        <button type="button" className="cd-quick-action" onClick={onOpenCreate}>
          <Plus size={17} />
          <div>
            <strong>Create personal countdown</strong>
            <span>Birthday, anniversary, wedding, or private milestone</span>
          </div>
        </button>
        <button type="button" className="cd-quick-action" onClick={() => onOpenExplore()}>
          <Compass size={17} />
          <div>
            <strong>Explore event universe</strong>
            <span>Worldwide, national, cultural, religious & seasonal</span>
          </div>
        </button>
        <button type="button" className="cd-quick-action" onClick={onOpenMyCountdowns}>
          <CalendarClock size={17} />
          <div>
            <strong>My countdowns</strong>
            <span>
              {personalEvents.length} personal · {joinedIds.length} joined · {savedIds.length} saved
            </span>
          </div>
        </button>
      </div>

      {/* Upcoming Celebrations Grid */}
      <div className="cd-shelf">
        <div className="cd-shelf-head">
          <div>
            <p className="eyebrow">UPCOMING CELEBRATIONS</p>
            <h3>Moments arriving across the year</h3>
          </div>
          <button type="button" className="btn btn-soft" onClick={() => onOpenExplore()}>
            Explore all celebrations <ArrowRight size={15} />
          </button>
        </div>

        <div className="cd-card-grid">
          {upcomingEvents.map(ev => {
            const snap = snapshots.get(ev.id);
            const theme = COUNTDOWN_THEMES[ev.visual?.themeId] || COUNTDOWN_THEMES['personal-evergreen'];
            const art = resolveEventArtworkUrl(ev);
            const isJoined = joinedIds.includes(ev.id);
            const isSaved = savedIds.includes(ev.id);
            const isAtmosphereOn = Boolean(cardAtmosphereMap[ev.id]);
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
                    <img src={art} alt="" aria-hidden="true" className="cd-event-card-img" referrerPolicy="no-referrer" />
                  )}
                  <div className="cd-event-card-scrim" />
                  <CardAtmosphereLayer
                    enabled={isAtmosphereOn}
                    theme={theme}
                    particleStyle={ev.visual?.particleStyle || 'gold-dust'}
                    compact
                  />
                  <div className="cd-event-card-top">
                    <span className="cd-event-cat">{categoryLabel(ev.category)}</span>
                    <span className="cd-event-clock-chip">{snap ? formatCountdownCompact(snap) : '—'}</span>
                  </div>
                  <div className="cd-event-card-bottom">
                    <h4>{ev.title}</h4>
                    <p>{snap?.targetDateFormatted || ev.locationLabel || 'Global'}</p>
                  </div>
                </div>
                <div className="cd-event-card-body">
                  <p className="cd-event-desc">{ev.subtitle || ev.description}</p>
                  <div className="cd-event-card-meta">
                    <span>
                      {(ev.metrics?.verifiedParticipants ?? 0) > 0
                        ? `${ev.metrics?.verifiedParticipants ?? 0} joined`
                        : 'Open gathering'}
                    </span>
                    <span>·</span>
                    <span>{ev.metrics?.wishCount ?? 0} wishes</span>
                  </div>
                  <div className="cd-event-card-actions">
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenStage(ev.id)}>
                      Open stage
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${isJoined ? 'btn-soft' : 'btn-ghost'}`}
                      disabled={joiningId === ev.id}
                      onClick={() => handleQuickJoin(ev)}
                    >
                      {isJoined ? 'Joined' : 'Join'}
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
                        snapshot={snap || null}
                        artworkUrl={art}
                        variant="card"
                        align="right"
                        onToast={onToast}
                      />
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => handleToggleSave(ev)}
                        aria-label={isSaved ? `Remove ${ev.title} bookmark` : `Save ${ev.title}`}
                        title={isSaved ? 'Saved' : 'Save'}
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
      </div>

      {/* Personal & Community Row */}
      <div className="cd-dual-grid">
        <div className="cd-panel">
          <div className="cd-panel-head">
            <div>
              <p className="eyebrow">PERSONAL COUNTDOWNS</p>
              <h4>Your private & shared milestones</h4>
            </div>
            <button type="button" className="btn btn-soft btn-sm" onClick={onOpenCreate}>
              <Plus size={14} /> New
            </button>
          </div>
          {personalEvents.length === 0 ? (
            <div className="cd-inline-empty">
              <p>Create a bespoke countdown for a birthday, wedding, graduation, reunion, or personal goal—keep it private or invite loved ones with a secure link.</p>
              <button type="button" className="btn btn-primary btn-sm" onClick={onOpenCreate}>
                Start Personal Countdown Studio
              </button>
            </div>
          ) : (
            <ul className="cd-compact-list">
              {personalEvents.slice(0, 4).map(ev => {
                const snap = snapshots.get(ev.id);
                return (
                  <li key={ev.id} className="cd-compact-item">
                    <div>
                      <strong>{ev.title}</strong>
                      <span>
                        {ev.privacy} · {snap ? formatCountdownCompact(snap) : '—'}
                      </span>
                    </div>
                    <button type="button" className="btn btn-soft btn-sm" onClick={() => onOpenStage(ev.id)}>
                      Open
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="cd-panel">
          <div className="cd-panel-head">
            <div>
              <p className="eyebrow">COMMUNITY GATHERING</p>
              <h4>{recentlyJoined.length > 0 ? 'Your joined celebrations' : 'Active with the community'}</h4>
            </div>
            <button type="button" className="btn btn-soft btn-sm" onClick={onOpenMyCountdowns}>
              View all
            </button>
          </div>
          {recentlyJoined.length > 0 ? (
            <ul className="cd-compact-list">
              {recentlyJoined.map(ev => {
                const snap = snapshots.get(ev.id);
                return (
                  <li key={ev.id} className="cd-compact-item">
                    <div>
                      <strong>{ev.title}</strong>
                      <span>
                        {snap ? formatCountdownCompact(snap) : '—'} · {ev.metrics?.verifiedParticipants ?? 0} joined
                      </span>
                    </div>
                    <button type="button" className="btn btn-soft btn-sm" onClick={() => onOpenStage(ev.id)}>
                      Stage
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : communityActive.length > 0 ? (
            <ul className="cd-compact-list">
              {communityActive.map(ev => {
                const snap = snapshots.get(ev.id);
                return (
                  <li key={ev.id} className="cd-compact-item">
                    <div>
                      <strong>{ev.title}</strong>
                      <span>
                        {ev.metrics?.verifiedParticipants ?? 0} participants · {ev.metrics?.wishCount ?? 0} wishes ·{' '}
                        {snap ? formatCountdownCompact(snap) : '—'}
                      </span>
                    </div>
                    <button type="button" className="btn btn-soft btn-sm" onClick={() => onOpenStage(ev.id)}>
                      Join
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="cd-inline-empty">
              <p>Every count on A Year of Us is real—join any upcoming celebration and leave the first wish to gather others around the moment.</p>
              <button type="button" className="btn btn-soft btn-sm" onClick={() => onOpenExplore()}>
                Browse gatherings
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Special Celebration Spotlight */}
      {spotlightEvent && (
        <div className="cd-spotlight-band">
          <div className="cd-spotlight-copy">
            <p className="eyebrow">
              <Sparkles size={13} /> SPECIAL CELEBRATION SPOTLIGHT
            </p>
            <h3>{spotlightEvent.title}</h3>
            <p>{spotlightEvent.description}</p>
          </div>
          <div className="cd-spotlight-right">
            <div className="cd-spotlight-timer">
              {snapshots.get(spotlightEvent.id)
                ? formatCountdownCompact(snapshots.get(spotlightEvent.id)!)
                : '—'}
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onOpenStage(spotlightEvent.id)}
            >
              Experience stage <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
