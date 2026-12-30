import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookHeart,
  CalendarClock,
  Check,
  Copy,
  Download,
  Eye,
  Flag,
  Globe,
  Heart,
  Link2,
  Maximize2,
  MessageSquareHeart,
  Minimize2,
  Pencil,
  Send,
  Share2,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  CelebrationMode,
  CountdownEvent,
  CountdownInvitation,
  CountdownStage,
  CountdownWish,
} from '../../types/countdown';
import {
  COMMON_TIMEZONES,
  COUNTDOWN_CATEGORIES,
  COUNTDOWN_THEMES,
  REGION_OPTIONS,
  computeCountdownSnapshot,
  formatCountdownCompact,
  getBrowserTimeZone,
  getStageLabel,
} from '../../lib/countdowns/countdownEngine';
import { isSafeMediaUrl, resolveEventArtworkUrl } from '../../lib/countdowns/eventArtwork';
import {
  createCountdownInvitation,
  fetchCountdownDetail,
  fetchCountdowns,
  fetchWishes,
  getAuthoritativeNowMs,
  joinCountdown,
  leaveCountdown,
  loadSavedEventIds,
  postWish,
  reactToWish,
  reportWish,
  sendLiveHeartbeat,
  syncServerClock,
  toggleSavedEventId,
  trackCountdownAnalytics,
} from '../../lib/countdowns/countdownClient';
import { findHardcodedSoundById } from '../../lib/sound/hardcodedSoundLibrary';
import { resolvePreviewUrlForHardcodedSound } from '../SoundEffectsPickerModal';
import {
  CelebrationAnimationRenderer,
  CelebrationSupportingLayers,
} from '../../celebration-animations/CelebrationAnimationEngine';
import {
  ANIMATION_GROUP_META,
  ANIMATION_REGISTRY,
  getAnimationById,
} from '../../celebration-animations/core/AnimationRegistry';
import { directEventAnimations } from '../../celebration-animations/core/AnimationDirector';
import { AnimationScheduler } from '../../celebration-animations/core/AnimationScheduler';
import {
  fetchPublishedAnimationConfig,
  loadCachedPublishedAnimationConfig,
  loadUserMotionPreferences,
  saveUserMotionPreferences,
  type UserMotionPreferences,
} from '../../celebration-animations/configuration/animationConfigStore';
import type {
  AnimationGroup,
  AnimationId,
  MotionPreference,
  PerformanceProfile,
  PublishedAnimationConfig,
} from '../../celebration-animations/core/types';

interface CinematicCountdownStageProps {
  eventId: string;
  inviteToken?: string;
  firebaseUid?: string | null;
  defaultDisplayName?: string;
  onBack: () => void;
  onOpenStage: (eventId: string) => void;
  onEditEvent: (event: CountdownEvent) => void;
  onSaveAfterglowMemory: (payload: { title: string; note: string; category: string; date: string }) => void;
  onOpenMotionLibrary?: () => void;
  onToast: (message: string) => void;
}

const CELEBRATION_MODES: { id: CelebrationMode; label: string }[] = [
  { id: 'immersive', label: 'Immersive' },
  { id: 'classic', label: 'Classic' },
  { id: 'minimal', label: 'Minimal' },
  { id: 'together', label: 'Together' },
  { id: 'ambient', label: 'Ambient' },
  { id: 'fullscreen', label: 'Fullscreen' },
];

const WISH_REACTIONS = ['✨', '❤️', '🎉', '🙏', '🥂'];

type StageRehearsal = 'live' | 'final-ten-seconds' | 'arrival' | 'afterglow';

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

export default function CinematicCountdownStage({
  eventId,
  inviteToken,
  firebaseUid,
  defaultDisplayName,
  onBack,
  onOpenStage,
  onEditEvent,
  onSaveAfterglowMemory,
  onOpenMotionLibrary,
  onToast,
}: CinematicCountdownStageProps) {
  const [event, setEvent] = useState<CountdownEvent | null>(null);
  const [joined, setJoined] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [countryBreakdown, setCountryBreakdown] = useState<{ countryCode: string; count: number }[]>([]);
  const [recentParticipants, setRecentParticipants] = useState<
    { displayName: string; countryCode?: string; joinedAt: string }[]
  >([]);
  const [nextEvents, setNextEvents] = useState<CountdownEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<CelebrationMode>('immersive');
  const [rehearsal, setRehearsal] = useState<StageRehearsal>('live');
  const [motionPrefs, setMotionPrefs] = useState<UserMotionPreferences>(() => loadUserMotionPreferences());
  const [publishedAnimConfig, setPublishedAnimConfig] = useState<PublishedAnimationConfig>(() =>
    loadCachedPublishedAnimationConfig()
  );
  const [selectedAnimationOverride, setSelectedAnimationOverride] = useState<AnimationId | 'auto'>('auto');
  const schedulerRef = useRef<AnimationScheduler | null>(null);
  const reducedMotion = motionPrefs.motionPreference !== 'full';
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const [selectedTimeZone, setSelectedTimeZone] = useState<string>('');
  const [nowMs, setNowMs] = useState<number>(() => getAuthoritativeNowMs());
  const [liveViewers, setLiveViewers] = useState<number>(0);
  const [savedIds, setSavedIds] = useState<string[]>(() => loadSavedEventIds());

  // Participation & privacy form
  const [showJoinOptions, setShowJoinOptions] = useState(false);
  const [displayName, setDisplayName] = useState(defaultDisplayName || '');
  const [showDisplayName, setShowDisplayName] = useState(true);
  const [countryCode, setCountryCode] = useState('');
  const [joinBusy, setJoinBusy] = useState(false);

  // Wish Wall state
  const [wishes, setWishes] = useState<CountdownWish[]>([]);
  const [wishTotal, setWishTotal] = useState(0);
  const [wishPage, setWishPage] = useState(1);
  const [wishAuthor, setWishAuthor] = useState(defaultDisplayName || '');
  const [wishMessage, setWishMessage] = useState('');
  const [wishBusy, setWishBusy] = useState(false);
  const [reportingWishId, setReportingWishId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');

  // Audio controls (silent by default until user interacts)
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioMuted, setAudioMuted] = useState(false);
  const [audioVolume, setAudioVolume] = useState(0.45);
  const [audioLabel, setAudioLabel] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioObjectUrlRef = useRef<string | null>(null);

  // Share & Invite modal
  const [shareOpen, setShareOpen] = useState(false);
  const [inviteLabel, setInviteLabel] = useState('Friends & Family');
  const [inviteHours, setInviteHours] = useState(168);
  const [inviteMaxUses, setInviteMaxUses] = useState(25);
  const [createdInvite, setCreatedInvite] = useState<CountdownInvitation | null>(null);
  const [inviteBusy, setInviteBusy] = useState(false);

  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const viewerTimeZone = useMemo(() => getBrowserTimeZone(), []);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await syncServerClock();
      const detail = await fetchCountdownDetail(eventId, { inviteToken, firebaseUid });
      setEvent(detail.event);
      setJoined(detail.joined);
      setIsOwner(detail.isOwner);
      setCountryBreakdown(detail.countryBreakdown);
      setRecentParticipants(detail.recentParticipants);
      setLiveViewers(detail.event.metrics.liveViewers || 0);
      setAudioVolume(detail.event.audio.defaultVolume ?? 0.45);
      if (detail.myMembership) {
        setDisplayName(detail.myMembership.displayName);
        setShowDisplayName(detail.myMembership.showDisplayName);
        setCountryCode(detail.myMembership.countryCode || '');
      }
      setNowMs(getAuthoritativeNowMs());
      void trackCountdownAnalytics(detail.event.id, 'stage_visit');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open this countdown stage.');
    } finally {
      setLoading(false);
    }
  }, [eventId, inviteToken, firebaseUid]);

  const loadWishList = useCallback(
    async (pageNum = 1) => {
      try {
        const res = await fetchWishes(eventId, { page: pageNum, pageSize: 12, firebaseUid });
        setWishes(res.wishes);
        setWishTotal(res.total);
        setWishPage(res.page);
      } catch {
        // Non-fatal if wishes disabled
      }
    },
    [eventId, firebaseUid]
  );

  useEffect(() => {
    void loadDetail();
    void loadWishList(1);
    void fetchPublishedAnimationConfig()
      .then(cfg => setPublishedAnimConfig(cfg))
      .catch(() => {
        /* cached/default fallback stays active */
      });
    void fetchCountdowns({ sort: 'upcoming', pageSize: 4 }, firebaseUid)
      .then(res => setNextEvents(res.events.filter(e => e.id !== eventId).slice(0, 3)))
      .catch(() => setNextEvents([]));
  }, [loadDetail, loadWishList, eventId, firebaseUid]);

  // Live clock ticking with visibility resync
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(getAuthoritativeNowMs());
    }, 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncServerClock().then(() => {
          const syncedNow = getAuthoritativeNowMs();
          setNowMs(syncedNow);
          schedulerRef.current?.reconnect(syncedNow);
        });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Live viewers ephemeral heartbeat
  useEffect(() => {
    if (!event) return;
    let active = true;
    const ping = async () => {
      const count = await sendLiveHeartbeat(event.id, firebaseUid);
      if (active && count >= 0) setLiveViewers(count);
    };
    void ping();
    const interval = window.setInterval(() => void ping(), 25_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [event?.id, firebaseUid]);

  // Dynamic page title & public-safe Open Graph metadata (never leaks private countdown details)
  useEffect(() => {
    if (!event) return;
    const previousTitle = document.title;
    if (event.privacy === 'public') {
      document.title = `${event.title} · A Year of Us`;
      const ogTitle = document.querySelector('meta[property="og:title"]');
      const ogDesc = document.querySelector('meta[property="og:description"]');
      ogTitle?.setAttribute('content', `${event.title} — Moments We Count Together`);
      ogDesc?.setAttribute('content', event.subtitle || event.description);
    } else {
      document.title = 'Private Countdown · A Year of Us';
    }
    return () => {
      document.title = previousTitle;
    };
  }, [event]);

  // Cleanup audio on unmount or event switch
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (audioObjectUrlRef.current && audioObjectUrlRef.current.startsWith('blob:')) {
        URL.revokeObjectURL(audioObjectUrlRef.current);
        audioObjectUrlRef.current = null;
      }
    };
  }, [eventId]);

  const realSnapshot = useMemo(() => {
    if (!event) return null;
    return computeCountdownSnapshot(event, nowMs, viewerTimeZone, selectedTimeZone || undefined);
  }, [event, nowMs, viewerTimeZone, selectedTimeZone]);

  // Rehearsal preview allows inspecting Final 10s, Grand Reveal, and Afterglow without mutating the real event
  const effectiveStage: CountdownStage = useMemo(() => {
    if (!realSnapshot) return 'distant';
    if (rehearsal === 'live') return realSnapshot.stage;
    return rehearsal;
  }, [realSnapshot, rehearsal]);

  const displayNumbers = useMemo(() => {
    if (!realSnapshot) return { days: 0, hours: 0, minutes: 0, seconds: 0 };
    if (rehearsal === 'final-ten-seconds') {
      const sec = 10 - (Math.floor(nowMs / 1000) % 10);
      return { days: 0, hours: 0, minutes: 0, seconds: sec };
    }
    if (rehearsal === 'arrival' || rehearsal === 'afterglow') {
      return { days: 0, hours: 0, minutes: 0, seconds: 0 };
    }
    return {
      days: realSnapshot.days,
      hours: realSnapshot.hours,
      minutes: realSnapshot.minutes,
      seconds: realSnapshot.seconds,
    };
  }, [realSnapshot, rehearsal, nowMs]);

  const stageSnapshot = useMemo(() => {
    if (!realSnapshot) return null;
    if (rehearsal === 'live') return realSnapshot;
    return {
      ...realSnapshot,
      stage: effectiveStage,
      days: displayNumbers.days,
      hours: displayNumbers.hours,
      minutes: displayNumbers.minutes,
      seconds: displayNumbers.seconds,
    };
  }, [realSnapshot, rehearsal, effectiveStage, displayNumbers]);

  const directedPlan = useMemo(() => {
    if (!event || !stageSnapshot) return null;
    return directEventAnimations({
      event,
      snapshot: stageSnapshot,
      effectiveStage,
      publishedConfig: publishedAnimConfig,
      manualPrimaryOverride: selectedAnimationOverride,
      motionPreference: mode === 'minimal' ? 'minimal' : motionPrefs.motionPreference,
      performanceProfile: motionPrefs.performanceProfile,
    });
  }, [
    event,
    stageSnapshot,
    effectiveStage,
    publishedAnimConfig,
    selectedAnimationOverride,
    mode,
    motionPrefs.motionPreference,
    motionPrefs.performanceProfile,
  ]);

  // Synchronize AnimationScheduler with stage & motion prefs without ever altering the authoritative clock
  useEffect(() => {
    if (!directedPlan) return;
    if (!schedulerRef.current) {
      schedulerRef.current = new AnimationScheduler(
        [
          {
            id: 'stage-primary-step',
            animationId: directedPlan.primary,
            storyStage: directedPlan.storyMessage.stage,
            durationMs: Math.max(2400, directedPlan.config.durationMs || 4000),
            intensity: directedPlan.config.intensity,
            enabled: true,
          },
        ],
        effectiveStage
      );
    } else {
      schedulerRef.current.transitionStage(effectiveStage, directedPlan.primary);
    }
    const sched = schedulerRef.current;
    if (motionPrefs.motionPreference === 'paused' || motionPrefs.motionPreference === 'minimal') {
      sched.pause();
      sched.seek(0.75);
    } else {
      sched.start(getAuthoritativeNowMs());
    }
  }, [directedPlan?.primary, effectiveStage, motionPrefs.motionPreference]);

  useEffect(() => {
    return () => {
      schedulerRef.current?.dispose();
      schedulerRef.current = null;
    };
  }, []);

  const updateMotionPrefs = (patch: Partial<UserMotionPreferences>) => {
    setMotionPrefs(prev => {
      const next = { ...prev, ...patch };
      saveUserMotionPreferences(next);
      return next;
    });
  };

  const handleToggleAudio = async () => {
    if (!event) return;
    if (audioPlaying && audioRef.current) {
      audioRef.current.pause();
      setAudioPlaying(false);
      return;
    }
    try {
      const trackId = event.audio.ambientTrackId || 'amb-gentle-hearth';
      const entry =
        findHardcodedSoundById(trackId) ||
        findHardcodedSoundById('amb-gentle-hearth') ||
        findHardcodedSoundById('sfx-celebration-chime');
      if (!entry) {
        onToast('Soundtrack preview unavailable.');
        return;
      }
      if (!audioRef.current) {
        const resolved = resolvePreviewUrlForHardcodedSound(entry);
        if (!resolved) {
          onToast('Soundtrack preview unavailable.');
          return;
        }
        if (resolved.revokeAfter) audioObjectUrlRef.current = resolved.url;
        const el = new Audio(resolved.url);
        el.loop = true;
        el.volume = audioMuted ? 0 : audioVolume;
        audioRef.current = el;
        setAudioLabel(entry.title);
      }
      audioRef.current.volume = audioMuted ? 0 : audioVolume;
      await audioRef.current.play();
      setAudioPlaying(true);
    } catch {
      onToast('Tap play again to allow stage audio.');
    }
  };

  const handlePlayArrivalChime = async () => {
    if (!event) return;
    const sfxId = event.audio.arrivalSfxId || 'sfx-celebration-chime';
    const entry = findHardcodedSoundById(sfxId) || findHardcodedSoundById('sfx-celebration-chime');
    if (!entry) return;
    try {
      const resolved = resolvePreviewUrlForHardcodedSound(entry);
      if (!resolved) return;
      const chime = new Audio(resolved.url);
      chime.volume = audioMuted ? 0 : Math.min(1, audioVolume + 0.15);
      if (resolved.revokeAfter) {
        chime.onended = () => {
          try { URL.revokeObjectURL(resolved.url); } catch { /* ignore */ }
        };
      }
      await chime.play();
    } catch {
      // ignore autoplay blocks
    }
  };

  const handleVolumeChange = (nextVol: number) => {
    setAudioVolume(nextVol);
    setAudioMuted(nextVol === 0);
    if (audioRef.current) {
      audioRef.current.volume = nextVol;
    }
  };

  const handleModeChange = async (nextMode: CelebrationMode) => {
    setMode(nextMode);
    if (nextMode === 'fullscreen' && stageContainerRef.current && document.fullscreenElement !== stageContainerRef.current) {
      try {
        await stageContainerRef.current.requestFullscreen();
      } catch {
        // Fallback to expanded CSS viewport styling
      }
    } else if (nextMode !== 'fullscreen' && document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // ignore
      }
    }
  };

  const handleJoinSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!event || joinBusy) return;
    setJoinBusy(true);
    try {
      const res = await joinCountdown(
        event.id,
        {
          displayName: displayName.trim() || defaultDisplayName || 'Community Member',
          showDisplayName,
          countryCode: countryCode || undefined,
          notificationsEnabled: true,
          inviteToken,
        },
        firebaseUid
      );
      setEvent(res.event);
      setJoined(true);
      setShowJoinOptions(false);
      await loadDetail();
      onToast(res.alreadyJoined ? 'Your gathering preferences were updated.' : `You joined ${event.title}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to join right now.');
    } finally {
      setJoinBusy(false);
    }
  };

  const handleLeave = async () => {
    if (!event || joinBusy) return;
    setJoinBusy(true);
    try {
      const res = await leaveCountdown(event.id, firebaseUid);
      setEvent(res.event);
      setJoined(false);
      await loadDetail();
      onToast(`Left ${event.title}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to leave countdown.');
    } finally {
      setJoinBusy(false);
    }
  };

  const handlePostWish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event || wishBusy) return;
    if (!wishMessage.trim()) {
      onToast('Write a celebration wish before posting.');
      return;
    }
    setWishBusy(true);
    try {
      const res = await postWish(
        event.id,
        {
          authorName: wishAuthor.trim() || displayName.trim() || defaultDisplayName || 'Guest',
          message: wishMessage.trim(),
          countryCode: countryCode || undefined,
          inviteToken,
        },
        firebaseUid
      );
      setWishMessage('');
      if (res.wish.moderationStatus === 'pending') {
        onToast('Your wish was submitted and is awaiting host moderation.');
      } else {
        onToast('Your wish is live on the Wish Wall.');
        await loadWishList(1);
        await loadDetail();
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not post your wish.');
    } finally {
      setWishBusy(false);
    }
  };

  const handleReact = async (wishId: string, emoji: string) => {
    if (!event) return;
    try {
      const res = await reactToWish(event.id, wishId, emoji, firebaseUid);
      setWishes(prev => prev.map(w => (w.id === wishId ? res.wish : w)));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to react right now.');
    }
  };

  const handleReportWish = async (wishId: string) => {
    if (!event || !reportReason.trim()) return;
    try {
      await reportWish(event.id, wishId, reportReason.trim(), firebaseUid);
      setReportingWishId(null);
      setReportReason('');
      onToast('Report submitted for moderation review.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to submit report.');
    }
  };

  const shareUrl = useMemo(() => {
    if (!event) return window.location.href;
    const base = `${window.location.origin}${window.location.pathname}#countdown=${encodeURIComponent(event.id)}`;
    if (createdInvite) return `${base}&invite=${encodeURIComponent(createdInvite.token)}`;
    if (inviteToken) return `${base}&invite=${encodeURIComponent(inviteToken)}`;
    return base;
  }, [event, createdInvite, inviteToken]);

  const handleCopyLink = async () => {
    if (!event) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      void trackCountdownAnalytics(event.id, 'share');
      onToast('Shareable countdown link copied.');
    } catch {
      onToast(shareUrl);
    }
  };

  const handleNativeShare = async () => {
    if (!event || !realSnapshot) return;
    void trackCountdownAnalytics(event.id, 'share');
    if (navigator.share) {
      try {
        await navigator.share({
          title: event.privacy === 'public' ? event.title : 'You are invited to a countdown',
          text: `${event.title} — ${formatCountdownCompact(realSnapshot)} · Count down together on A Year of Us.`,
          url: shareUrl,
        });
        return;
      } catch {
        // User cancelled or unsupported
      }
    }
    await handleCopyLink();
  };

  const handleGenerateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event || inviteBusy) return;
    setInviteBusy(true);
    try {
      const res = await createCountdownInvitation(
        event.id,
        { label: inviteLabel, expiresInHours: inviteHours, maxUses: inviteMaxUses },
        { firebaseUid, asAdmin: true }
      );
      setCreatedInvite(res.invitation);
      onToast('Secure invitation link generated.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not create invitation link.');
    } finally {
      setInviteBusy(false);
    }
  };

  const handleDownloadShareCard = () => {
    if (!event || !realSnapshot) return;
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 630;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const theme = COUNTDOWN_THEMES[event.visual.themeId] || COUNTDOWN_THEMES['new-year'];
    const grad = ctx.createLinearGradient(0, 0, 1200, 630);
    grad.addColorStop(0, '#12221c');
    grad.addColorStop(0.55, '#21483d');
    grad.addColorStop(1, '#2b2217');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1200, 630);

    ctx.strokeStyle = 'rgba(226,188,114,0.4)';
    ctx.lineWidth = 2;
    ctx.strokeRect(36, 36, 1128, 558);

    ctx.fillStyle = theme.accent;
    ctx.font = '600 22px Georgia, serif';
    ctx.fillText('A YEAR OF US · MOMENTS WE COUNT TOGETHER', 76, 104);

    ctx.fillStyle = '#fdfbf6';
    ctx.font = '700 58px Georgia, serif';
    ctx.fillText(event.title.slice(0, 42), 76, 206);

    ctx.fillStyle = '#d8dfd7';
    ctx.font = '400 26px system-ui, sans-serif';
    ctx.fillText((event.subtitle || event.locationLabel).slice(0, 74), 76, 260);

    ctx.fillStyle = '#fdfbf6';
    ctx.font = '700 74px Georgia, serif';
    const timerText = `${displayNumbers.days}d  ${pad2(displayNumbers.hours)}h  ${pad2(displayNumbers.minutes)}m  ${pad2(displayNumbers.seconds)}s`;
    ctx.fillText(timerText, 76, 404);

    ctx.fillStyle = theme.accent;
    ctx.font = '500 24px system-ui, sans-serif';
    ctx.fillText(`${realSnapshot.targetDateFormatted} · ${realSnapshot.effectiveTimeZone}`, 76, 476);

    ctx.fillStyle = '#cbd3de';
    ctx.font = '400 20px system-ui, sans-serif';
    ctx.fillText('Count down together on A Year of Us', 76, 540);

    const link = document.createElement('a');
    link.download = `${event.slug || event.id}-countdown-card.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    void trackCountdownAnalytics(event.id, 'share');
    onToast('Celebration share card downloaded.');
  };

  if (loading) {
    return (
      <div className="cd-empty-panel" role="status" aria-live="polite">
        <div className="loader-orbit" />
        <p>Preparing celebration stage…</p>
      </div>
    );
  }

  if (error || !event || !realSnapshot) {
    return (
      <div className="cd-empty-panel">
        <h3>Celebration unavailable</h3>
        <p className="muted">{error || 'This countdown may be private or no longer active.'}</p>
        <button type="button" className="btn btn-primary" onClick={onBack}>
          <ArrowLeft size={15} /> Return to Explore
        </button>
      </div>
    );
  }

  const theme = COUNTDOWN_THEMES[event.visual.themeId] || COUNTDOWN_THEMES['new-year'];
  const artworkUrl = resolveEventArtworkUrl(event);
  const videoUrl =
    event.visual.backgroundVideoUrl && isSafeMediaUrl(event.visual.backgroundVideoUrl)
      ? event.visual.backgroundVideoUrl
      : null;
  const isSaved = savedIds.includes(event.id);
  const isAfterglow = effectiveStage === 'afterglow' || effectiveStage === 'completed';
  const isArrival = effectiveStage === 'arrival';
  const isFinalTen = effectiveStage === 'final-ten-seconds';
  const catLabel = COUNTDOWN_CATEGORIES.find(c => c.id === event.category)?.label || event.category;

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion || !event.visual.enableParallax) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    setParallax({ x: Math.round(nx * 16), y: Math.round(ny * 12) });
  };

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(
    `${event.title} — ${formatCountdownCompact(realSnapshot)}! Count down with me on A Year of Us: ${shareUrl}`
  )}`;

  return (
    <div
      ref={stageContainerRef}
      className={`cd-stage-shell mode-${mode} stage-${effectiveStage} typo-${event.visual.typography}`}
    >
      {/* Top Stage Bar */}
      <div className="cd-stage-topbar">
        <button type="button" className="btn btn-soft btn-sm" onClick={onBack}>
          <ArrowLeft size={15} /> Back
        </button>

        <div className="cd-mode-switcher" role="tablist" aria-label="Celebration display modes">
          {CELEBRATION_MODES.map(m => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              className={`cd-mode-btn ${mode === m.id ? 'active' : ''}`}
              onClick={() => void handleModeChange(m.id)}
            >
              {m.id === 'fullscreen' ? (
                mode === 'fullscreen' ? <Minimize2 size={13} /> : <Maximize2 size={13} />
              ) : null}
              {m.label}
            </button>
          ))}
        </div>

        <div className="cd-stage-top-actions">
          <select
            aria-label="Motion preference"
            className="cd-stage-top-select"
            value={motionPrefs.motionPreference}
            onChange={e => updateMotionPrefs({ motionPreference: e.target.value as MotionPreference })}
            title="Motion accessibility mode"
          >
            <option value="full">Motion: Full</option>
            <option value="reduced">Motion: Reduced</option>
            <option value="minimal">Motion: Minimal</option>
            <option value="paused">Motion: Paused</option>
          </select>
          <select
            aria-label="Graphics performance profile"
            className="cd-stage-top-select"
            value={motionPrefs.performanceProfile}
            onChange={e => updateMotionPrefs({ performanceProfile: e.target.value as PerformanceProfile })}
            title="Performance profile"
          >
            <option value="low">Perf: Low</option>
            <option value="balanced">Perf: Balanced</option>
            <option value="high">Perf: High</option>
          </select>
          {onOpenMotionLibrary && (
            <button type="button" className="btn btn-soft btn-sm" onClick={onOpenMotionLibrary}>
              <Sparkles size={14} /> Motion Library
            </button>
          )}
          {isOwner && (
            <button type="button" className="btn btn-soft btn-sm" onClick={() => onEditEvent(event)}>
              <Pencil size={14} /> Edit
            </button>
          )}
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setShareOpen(true)}>
            <Share2 size={14} /> Share & Invite
          </button>
        </div>
      </div>

      {/* Main Cinematic Stage Canvas */}
      <section
        className={`cd-stage-hero ${isFinalTen ? 'is-final-ten' : ''} ${isArrival ? 'is-arrival' : ''}`}
        style={{ background: theme.surfaceBg, color: theme.textPrimary }}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setParallax({ x: 0, y: 0 })}
      >
        {videoUrl ? (
          <video
            src={videoUrl}
            autoPlay
            loop
            muted
            playsInline
            aria-hidden="true"
            className="cd-stage-backdrop-media"
          />
        ) : artworkUrl ? (
          <img
            src={artworkUrl}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="cd-stage-backdrop-media"
            style={
              reducedMotion
                ? undefined
                : { transform: `scale(1.06) translate3d(${parallax.x}px, ${parallax.y}px, 0)` }
            }
          />
        ) : null}

        <div className="cd-stage-scrim" style={{ background: theme.scrim }} />

        {/* Celebration Animation Engine — Supporting Atmospheric & Celebration Layers */}
        {directedPlan && stageSnapshot && mode !== 'minimal' && motionPrefs.motionPreference !== 'minimal' ? (
          <CelebrationSupportingLayers
            plan={directedPlan}
            baseProps={{
              event,
              snapshot: stageSnapshot,
              displayNumbers,
              theme,
              stage: effectiveStage,
              storyMessage: directedPlan.storyMessage,
              motionPreference: motionPrefs.motionPreference,
              performanceProfile: motionPrefs.performanceProfile,
              paused: motionPrefs.motionPreference === 'paused',
              seekProgress: null,
            }}
          />
        ) : !reducedMotion && mode !== 'minimal' && event.visual.particleStyle !== 'none' ? (
          <div
            className={`cd-particles cd-particles-${event.visual.particleStyle}`}
            aria-hidden="true"
          >
            {Array.from({ length: 16 }).map((_, i) => (
              <span
                key={i}
                className="cd-particle"
                style={{
                  left: `${(i * 6.4 + 3) % 96}%`,
                  animationDelay: `${(i * 0.7) % 6}s`,
                  animationDuration: `${7 + (i % 5) * 2}s`,
                }}
              />
            ))}
          </div>
        ) : null}

        <div className="cd-stage-content">
          <div className="cd-stage-header-meta">
            <span style={{ color: theme.accent }}>
              {catLabel} · {event.locationLabel}
            </span>
            <span className="cd-stage-phase-label">
              {getStageLabel(effectiveStage)}
              {directedPlan ? ` · ${directedPlan.presetName}` : ''}
            </span>
          </div>

          <h1 className="cd-stage-title">{event.title}</h1>
          {mode !== 'minimal' && (
            <p className="cd-stage-subtitle" style={{ color: theme.textMuted }}>
              {event.personalMessage || event.subtitle || event.description}
            </p>
          )}

          {/* Synchronized Message of the Moment */}
          {directedPlan && mode !== 'minimal' && !isArrival && !isAfterglow && (
            <div className="ca-stage-story-ribbon" role="status" aria-live="polite">
              <span className="ca-story-kicker" style={{ color: theme.accent }}>
                {directedPlan.storyMessage.kicker}
              </span>
              <p className="ca-story-line">
                <strong>{directedPlan.storyMessage.headline}</strong> — {directedPlan.storyMessage.body}
              </p>
            </div>
          )}

          {/* Grand Reveal OR Afterglow OR Live Clock powered by CelebrationAnimationEngine */}
          {isArrival ? (
            <div className="cd-grand-reveal" role="status" aria-live="polite">
              {directedPlan && stageSnapshot && mode !== 'minimal' && motionPrefs.motionPreference !== 'minimal' ? (
                <div className="ca-stage-primary-slot">
                  <CelebrationAnimationRenderer
                    animationId={directedPlan.primary}
                    event={event}
                    snapshot={stageSnapshot}
                    displayNumbers={displayNumbers}
                    theme={theme}
                    stage={effectiveStage}
                    storyMessage={directedPlan.storyMessage}
                    config={directedPlan.config}
                    motionPreference={motionPrefs.motionPreference}
                    performanceProfile={motionPrefs.performanceProfile}
                    paused={motionPrefs.motionPreference === 'paused'}
                    seekProgress={null}
                  />
                </div>
              ) : (
                <>
                  <p className="cd-reveal-kicker" style={{ color: theme.accent }}>
                    <Sparkles size={18} /> THE MOMENT HAS ARRIVED
                  </p>
                  <h2 className="cd-reveal-headline">{event.afterglow.greetingHeadline}</h2>
                  <p className="cd-reveal-body">{event.afterglow.celebrationMessage}</p>
                </>
              )}
              <div className="cd-reveal-actions">
                <button type="button" className="cd-btn-stage" onClick={() => void handlePlayArrivalChime()}>
                  <Volume2 size={16} /> Play celebration chime
                </button>
                <button type="button" className="cd-btn-ghost" onClick={() => setShareOpen(true)}>
                  <Share2 size={16} /> Share this moment
                </button>
              </div>
            </div>
          ) : isAfterglow ? (
            <div className="cd-afterglow-hero">
              {directedPlan && stageSnapshot && mode !== 'minimal' && motionPrefs.motionPreference !== 'minimal' ? (
                <div className="ca-stage-primary-slot">
                  <CelebrationAnimationRenderer
                    animationId={directedPlan.primary}
                    event={event}
                    snapshot={stageSnapshot}
                    displayNumbers={displayNumbers}
                    theme={theme}
                    stage={effectiveStage}
                    storyMessage={directedPlan.storyMessage}
                    config={directedPlan.config}
                    motionPreference={motionPrefs.motionPreference}
                    performanceProfile={motionPrefs.performanceProfile}
                    paused={motionPrefs.motionPreference === 'paused'}
                    seekProgress={null}
                  />
                </div>
              ) : (
                <>
                  <p className="cd-reveal-kicker" style={{ color: theme.accent }}>
                    AFTERGLOW · CELEBRATED
                  </p>
                  <h2 className="cd-reveal-headline">{event.afterglow.greetingHeadline}</h2>
                  <p className="cd-reveal-body">{event.afterglow.celebrationMessage}</p>
                </>
              )}
              <p className="cd-afterglow-thanks" style={{ color: theme.textMuted }}>
                {event.afterglow.thankYouMessage}
              </p>
              <div className="cd-reveal-actions">
                {event.afterglow.allowMemoryPreservation && (
                  <button
                    type="button"
                    className="cd-btn-stage"
                    onClick={() =>
                      onSaveAfterglowMemory({
                        title: `${event.title} — Celebrated`,
                        note: `${event.afterglow.greetingHeadline}\n${event.afterglow.celebrationMessage}`,
                        category: 'Celebration',
                        date: new Date().toISOString().slice(0, 10),
                      })
                    }
                  >
                    <BookHeart size={16} /> Save moment to Memory Library
                  </button>
                )}
                <button type="button" className="cd-btn-ghost" onClick={() => setShareOpen(true)}>
                  <Share2 size={16} /> Share keepsake link
                </button>
              </div>
            </div>
          ) : (
            <div className={`cd-stage-clock-wrap style-${event.visual.countdownStyle}`}>
              {directedPlan && stageSnapshot && mode !== 'minimal' && motionPrefs.motionPreference !== 'minimal' ? (
                <>
                  <div className="ca-stage-primary-slot">
                    <CelebrationAnimationRenderer
                      animationId={directedPlan.primary}
                      event={event}
                      snapshot={stageSnapshot}
                      displayNumbers={displayNumbers}
                      theme={theme}
                      stage={effectiveStage}
                      storyMessage={directedPlan.storyMessage}
                      config={directedPlan.config}
                      motionPreference={motionPrefs.motionPreference}
                      performanceProfile={motionPrefs.performanceProfile}
                      paused={motionPrefs.motionPreference === 'paused'}
                      seekProgress={null}
                    />
                  </div>
                  {/* If user previews a non-clock animation on stage, keep a compact live readout visible */}
                  {(() => {
                    const activeMeta = getAnimationById(directedPlan.primary);
                    if (
                      activeMeta &&
                      activeMeta.group !== 'countdown' &&
                      directedPlan.primary !== '08-giant-numeral-takeover' &&
                      directedPlan.primary !== '09-pulse-beat-numbers' &&
                      directedPlan.primary !== '10-particle-number-morph'
                    ) {
                      return (
                        <div className="ca-stage-companion-clock" style={{ color: theme.accent }}>
                          {displayNumbers.days}d · {pad2(displayNumbers.hours)}h · {pad2(displayNumbers.minutes)}m ·{' '}
                          {pad2(displayNumbers.seconds)}s
                        </div>
                      );
                    }
                    return null;
                  })()}
                </>
              ) : isFinalTen ? (
                <div className="cd-final-ten-callout" style={{ color: theme.accent }}>
                  <span className="cd-final-ten-digit">{displayNumbers.seconds}</span>
                  <span>SECONDS TO ARRIVAL</span>
                </div>
              ) : (
                <div className="cd-stage-clock-grid">
                  <div className="cd-stage-unit">
                    <span className="cd-stage-num">{displayNumbers.days}</span>
                    <span className="cd-stage-lbl">Days</span>
                  </div>
                  <div className="cd-stage-unit">
                    <span className="cd-stage-num">{pad2(displayNumbers.hours)}</span>
                    <span className="cd-stage-lbl">Hours</span>
                  </div>
                  <div className="cd-stage-unit">
                    <span className="cd-stage-num">{pad2(displayNumbers.minutes)}</span>
                    <span className="cd-stage-lbl">Minutes</span>
                  </div>
                  <div className="cd-stage-unit">
                    <span className="cd-stage-num">{pad2(displayNumbers.seconds)}</span>
                    <span className="cd-stage-lbl">Seconds</span>
                  </div>
                </div>
              )}

              <div className="cd-stage-schedule" style={{ color: theme.textMuted }}>
                <span>
                  <CalendarClock size={15} /> {realSnapshot.targetDateFormatted} · {realSnapshot.targetTimeFormatted}
                </span>
                <span>·</span>
                <span>
                  <Globe size={15} /> {realSnapshot.effectiveTimeZone}
                </span>
              </div>
            </div>
          )}

          {/* Stage Footer Controls (Join, Save, Audio, Timezone Switch, Rehearsal Preview) */}
          <div className="cd-stage-controls-bar">
            <div className="cd-stage-primary-cta">
              {event.participation.allowJoin && (
                <>
                  {joined ? (
                    <button
                      type="button"
                      className="cd-btn-ghost is-active"
                      disabled={joinBusy}
                      onClick={() => void handleLeave()}
                    >
                      <Check size={15} /> Counting down · Leave
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="cd-btn-stage"
                      disabled={joinBusy}
                      onClick={() => setShowJoinOptions(s => !s)}
                    >
                      <Heart size={15} /> Join this countdown
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                className="cd-btn-ghost"
                onClick={() => {
                  const next = toggleSavedEventId(event.id);
                  setSavedIds(next);
                  onToast(next.includes(event.id) ? 'Saved to My Countdowns.' : 'Removed from saved.');
                }}
              >
                <Bookmark size={15} fill={isSaved ? 'currentColor' : 'none'} />
                {isSaved ? 'Saved' : 'Save'}
              </button>
            </div>

            <div className="cd-stage-utility-controls">
              {/* Audio Controls (silent by default until user clicks Play) */}
              <div className="cd-audio-pill">
                <button type="button" className="cd-btn-ghost" onClick={() => void handleToggleAudio()}>
                  {audioPlaying && !audioMuted ? <Volume2 size={15} /> : <VolumeX size={15} />}
                  {audioPlaying ? (audioLabel || 'Pause audio') : 'Play ambience'}
                </button>
                {audioPlaying && (
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={audioMuted ? 0 : audioVolume}
                    onChange={e => handleVolumeChange(Number(e.target.value))}
                    aria-label="Stage ambience volume"
                    className="cd-volume-slider"
                  />
                )}
              </div>

              {event.allowTimezoneSwitch && (
                <select
                  aria-label="Preview countdown in another timezone"
                  className="cd-tz-select"
                  value={selectedTimeZone}
                  onChange={e => setSelectedTimeZone(e.target.value)}
                >
                  <option value="">My timezone ({viewerTimeZone})</option>
                  {COMMON_TIMEZONES.map(tz => (
                    <option key={tz.id} value={tz.id}>
                      {tz.label}
                    </option>
                  ))}
                </select>
              )}

              <select
                aria-label="Select celebration animation experience"
                className="cd-tz-select"
                value={selectedAnimationOverride}
                onChange={e => setSelectedAnimationOverride(e.target.value as AnimationId | 'auto')}
              >
                <option value="auto">
                  Director Auto{directedPlan ? ` (${getAnimationById(directedPlan.primary)?.code || ''})` : ''}
                </option>
                {(Object.keys(ANIMATION_GROUP_META) as AnimationGroup[]).map(groupKey => (
                  <optgroup key={groupKey} label={ANIMATION_GROUP_META[groupKey].label}>
                    {ANIMATION_REGISTRY.filter(a => a.group === groupKey).map(a => (
                      <option key={a.id} value={a.id}>
                        {a.code} · {a.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>

              <select
                aria-label="Stage choreography preview"
                className="cd-tz-select"
                value={rehearsal}
                onChange={e => setRehearsal(e.target.value as StageRehearsal)}
              >
                <option value="live">Live clock</option>
                <option value="final-ten-seconds">Preview: Final 10s</option>
                <option value="arrival">Preview: Grand Reveal</option>
                <option value="afterglow">Preview: Afterglow</option>
              </select>
            </div>
          </div>

          {/* Inline Join Privacy Options */}
          {showJoinOptions && !joined && (
            <form className="cd-join-drawer" onSubmit={handleJoinSubmit}>
              <div className="cd-join-fields">
                <label>
                  <span>Display name</span>
                  <input
                    type="text"
                    value={displayName}
                    onChange={e => setDisplayName(e.target.value)}
                    placeholder="Your name or nickname"
                    maxLength={80}
                  />
                </label>
                <label>
                  <span>Country (optional)</span>
                  <select value={countryCode} onChange={e => setCountryCode(e.target.value)}>
                    <option value="">Prefer not to share</option>
                    {REGION_OPTIONS.filter(r => r.code !== 'ALL' && r.code !== 'GLOBAL').map(r => (
                      <option key={r.code} value={r.code}>
                        {r.label} ({r.code})
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="cd-check-row">
                <input
                  type="checkbox"
                  checked={showDisplayName}
                  onChange={e => setShowDisplayName(e.target.checked)}
                />
                <span>Show my name in the gathering participant list (uncheck to count anonymously)</span>
              </label>
              <div className="row gap-sm">
                <button type="submit" className="cd-btn-stage" disabled={joinBusy}>
                  {joinBusy ? 'Joining…' : 'Confirm & Join Gathering'}
                </button>
                <button type="button" className="cd-btn-ghost" onClick={() => setShowJoinOptions(false)}>
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      {/* The Gathering: Genuine Community Metrics + Wish Wall (hidden only in Ambient / Minimal focus unless user scrolls) */}
      {mode !== 'minimal' && (
        <section className="cd-gathering-layout" aria-label="The Gathering">
          <div className="cd-gathering-sidebar">
            <div className="cd-panel">
              <p className="eyebrow">THE GATHERING</p>
              <h3>Counting down together</h3>
              <div className="cd-metrics-grid">
                <div className="cd-metric-box">
                  <span className="cd-metric-num">{event.metrics.verifiedParticipants.toLocaleString()}</span>
                  <span className="cd-metric-lbl">
                    <Users size={13} /> Verified participants
                  </span>
                </div>
                <div className="cd-metric-box">
                  <span className="cd-metric-num">{Math.max(1, liveViewers).toLocaleString()}</span>
                  <span className="cd-metric-lbl">
                    <Eye size={13} /> Live on stage now
                  </span>
                </div>
                <div className="cd-metric-box">
                  <span className="cd-metric-num">{event.metrics.wishCount.toLocaleString()}</span>
                  <span className="cd-metric-lbl">
                    <MessageSquareHeart size={13} /> Wishes shared
                  </span>
                </div>
              </div>

              {event.participation.allowCountryRepresentation && countryBreakdown.length > 0 && (
                <div className="cd-subblock">
                  <h4>Countries represented</h4>
                  <div className="cd-country-list">
                    {countryBreakdown.map(c => (
                      <span key={c.countryCode} className="cd-country-item">
                        {c.countryCode} · <strong>{c.count}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {event.participation.showParticipantList && (
                <div className="cd-subblock">
                  <h4>Recent participants</h4>
                  {recentParticipants.length === 0 ? (
                    <p className="muted">Be the first person to join this gathering.</p>
                  ) : (
                    <ul className="cd-participant-list">
                      {recentParticipants.map((p, i) => (
                        <li key={`${p.displayName}-${i}`}>
                          <strong>{p.displayName}</strong>
                          {p.countryCode ? <span>{p.countryCode}</span> : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {isAfterglow && event.afterglow.showNextCelebrations && nextEvents.length > 0 && (
              <div className="cd-panel">
                <p className="eyebrow">NEXT ON THE CALENDAR</p>
                <h4>Keep counting together</h4>
                <ul className="cd-compact-list">
                  {nextEvents.map(ne => (
                    <li key={ne.id} className="cd-compact-item">
                      <div>
                        <strong>{ne.title}</strong>
                        <span>{ne.locationLabel}</span>
                      </div>
                      <button type="button" className="btn btn-soft btn-sm" onClick={() => onOpenStage(ne.id)}>
                        Open
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Wish Wall */}
          {event.participation.allowWishes && (
            <div className="cd-panel cd-wish-wall">
              <div className="cd-panel-head">
                <div>
                  <p className="eyebrow">WISH WALL</p>
                  <h3>Leave a celebration message</h3>
                </div>
                <span className="muted">{wishTotal} approved</span>
              </div>

              <form className="cd-wish-form" onSubmit={handlePostWish}>
                <div className="cd-wish-form-row">
                  <input
                    type="text"
                    value={wishAuthor}
                    onChange={e => setWishAuthor(e.target.value)}
                    placeholder="Your name"
                    maxLength={80}
                    aria-label="Your name for the wish wall"
                  />
                  <select
                    value={countryCode}
                    onChange={e => setCountryCode(e.target.value)}
                    aria-label="Your country (optional)"
                  >
                    <option value="">Country (optional)</option>
                    {REGION_OPTIONS.filter(r => r.code !== 'ALL' && r.code !== 'GLOBAL').map(r => (
                      <option key={r.code} value={r.code}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea
                  rows={3}
                  value={wishMessage}
                  onChange={e => setWishMessage(e.target.value)}
                  placeholder="Share a hope, blessing, memory, or toast for this celebration…"
                  maxLength={500}
                  aria-label="Celebration wish message"
                />
                <div className="cd-wish-form-foot">
                  <span className="muted">{wishMessage.length}/500</span>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={wishBusy}>
                    <Send size={14} /> {wishBusy ? 'Posting…' : 'Post wish'}
                  </button>
                </div>
              </form>

              {wishes.length === 0 ? (
                <div className="cd-inline-empty">
                  <p>No wishes have been posted yet. Leave the very first celebration wish above.</p>
                </div>
              ) : (
                <div className="cd-wish-list">
                  {wishes.map(w => (
                    <article key={w.id} className="cd-wish-card">
                      <div className="cd-wish-head">
                        <div>
                          <strong>{w.authorName}</strong>
                          {w.countryCode ? <span className="cd-wish-country"> · {w.countryCode}</span> : null}
                        </div>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setReportingWishId(reportingWishId === w.id ? null : w.id)}
                          aria-label="Report wish"
                          title="Report message"
                        >
                          <Flag size={13} />
                        </button>
                      </div>
                      <p className="cd-wish-body">{w.message}</p>
                      {event.participation.allowReactions && (
                        <div className="cd-wish-reactions">
                          {WISH_REACTIONS.map(emoji => {
                            const count = w.reactionCounts[emoji] || 0;
                            const active = w.reactedByMe?.includes(emoji);
                            return (
                              <button
                                key={emoji}
                                type="button"
                                className={`cd-react-btn ${active ? 'active' : ''}`}
                                onClick={() => void handleReact(w.id, emoji)}
                              >
                                <span>{emoji}</span>
                                {count > 0 ? <span>{count}</span> : null}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {reportingWishId === w.id && (
                        <div className="cd-report-inline">
                          <input
                            type="text"
                            value={reportReason}
                            onChange={e => setReportReason(e.target.value)}
                            placeholder="Reason for reporting this message…"
                            maxLength={240}
                          />
                          <button
                            type="button"
                            className="btn btn-soft btn-sm"
                            onClick={() => void handleReportWish(w.id)}
                          >
                            Submit report
                          </button>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}

              {wishTotal > 12 && (
                <div className="cd-pagination">
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    disabled={wishPage <= 1}
                    onClick={() => void loadWishList(wishPage - 1)}
                  >
                    Previous
                  </button>
                  <span>Page {wishPage}</span>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    disabled={wishPage * 12 >= wishTotal}
                    onClick={() => void loadWishList(wishPage + 1)}
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Share & Invitation Modal */}
      {shareOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Share and invite">
          <div className="modal-card cd-share-modal">
            <div className="modal-head">
              <div>
                <p className="eyebrow">SHARE & INVITE</p>
                <h3>{event.title}</h3>
              </div>
              <button type="button" className="icon-btn" onClick={() => setShareOpen(false)} aria-label="Close">
                <X size={18} />
              </button>
            </div>

            <div className="cd-share-link-box">
              <input type="text" readOnly value={shareUrl} aria-label="Shareable countdown URL" />
              <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleCopyLink()}>
                <Copy size={14} /> Copy
              </button>
            </div>

            <div className="cd-share-actions-grid">
              <button type="button" className="btn btn-soft" onClick={() => void handleNativeShare()}>
                <Share2 size={15} /> Share via device
              </button>
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-soft"
                onClick={() => void trackCountdownAnalytics(event.id, 'share')}
              >
                <MessageSquareHeart size={15} /> Share on WhatsApp
              </a>
              <button type="button" className="btn btn-soft" onClick={handleDownloadShareCard}>
                <Download size={15} /> Download PNG card
              </button>
            </div>

            {isOwner && (
              <form className="cd-invite-builder" onSubmit={handleGenerateInvite}>
                <h4>
                  <Link2 size={15} /> Generate secure invitation link
                </h4>
                <p className="muted">
                  Create a time-limited token so guests can view and join even if this countdown is Private or Unlisted.
                </p>
                <div className="cd-invite-grid">
                  <label>
                    <span>Invite label</span>
                    <input
                      type="text"
                      value={inviteLabel}
                      onChange={e => setInviteLabel(e.target.value)}
                      maxLength={80}
                    />
                  </label>
                  <label>
                    <span>Expires in (hours)</span>
                    <input
                      type="number"
                      min={1}
                      max={8760}
                      value={inviteHours}
                      onChange={e => setInviteHours(Number(e.target.value) || 168)}
                    />
                  </label>
                  <label>
                    <span>Max uses</span>
                    <input
                      type="number"
                      min={1}
                      max={5000}
                      value={inviteMaxUses}
                      onChange={e => setInviteMaxUses(Number(e.target.value) || 25)}
                    />
                  </label>
                </div>
                <button type="submit" className="btn btn-primary btn-sm" disabled={inviteBusy}>
                  {inviteBusy ? 'Generating…' : 'Generate invitation link'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
