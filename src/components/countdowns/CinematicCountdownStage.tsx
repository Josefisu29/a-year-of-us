import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  Lock,
  Mail,
  Maximize2,
  MessageSquareHeart,
  Minimize2,
  Music,
  Pencil,
  Plus,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  CelebrationDelivery,
  CelebrationMode,
  CountdownEvent,
  CountdownGroup,
  CountdownInvitation,
  CountdownStage,
  CountdownWish,
} from '../../types/countdown';
import MidnightArrivalExperience from './MidnightArrivalExperience';
import {
  COMMON_TIMEZONES,
  COUNTDOWN_CATEGORIES,
  COUNTDOWN_THEMES,
  REGION_OPTIONS,
  computeCountdownSnapshot,
  computeGlobalCelebrationWave,
  formatCountdownCompact,
  getStageLabel,
  getTimeZoneOffsetSummary,
  resolveTimingModeLabel,
  useParticipantTimeZone,

} from '../../lib/countdowns/countdownEngine';

import { isSafeMediaUrl, resolveEventArtworkUrl } from '../../lib/countdowns/eventArtwork';
import { AtmosphereSynth, resolveMoodForTheme } from '../../lib/countdowns/atmosphereSynth';
import {
  CountdownApiError,
  createCountdownInvitation,
  createPrivateGroup,
  deleteWish,
  fetchCelebrationInbox,
  fetchCountdownDetail,
  fetchCountdowns,
  fetchPrivateGroups,
  fetchWishes,
  fetchWishesInMotion,
  getAuthoritativeNowMs,
  getEventPasscodeToken,
  getOrCreateParticipantId,
  joinCountdown,
  joinPrivateGroup,
  leaveCountdown,
  listCountdownInvitations,
  loadSavedEventIds,
  markCelebrationSeen,
  postWish,
  reactToWish,
  recordCelebrationShare,
  reportWish,
  revokeCountdownInvitation,
  sendLiveHeartbeat,
  sendStageReaction,
  subscribeAuthoritativeTick,
  syncServerClock,
  toggleCelebrationSaved,
  toggleSavedEventId,
  toggleWishKeepsake,
  trackCountdownAnalytics,
  unlockCountdownPasscode,
  updateEventMembership,
} from '../../lib/countdowns/countdownClient';
import {
  buildOfficialEditorialSlides,
  orderWishesQueue,
} from '../../lib/countdowns/wishesScheduler';
import type {
  MotionWishSlide,
  SendWishPayload,
  WishRelationship,
} from '../../types/wishesInMotion';
import { WishesInMotionStage } from './WishesInMotionStage';
import { SendAWishModal } from './SendAWishModal';
import { getBackendMountedHint } from '../../lib/countdowns/countdownClock';
import {
  subscribeAnimationsRealtime,
  subscribeEventRealtime,
  subscribeLocalSync,
  type CountdownRealtimeEventMessage,
} from '../../lib/countdowns/countdownRealtime';
import { subscribeFirestoreEventWishes } from '../../lib/countdowns/serverlessCountdownSource';
import { findHardcodedSoundById } from '../../lib/sound/hardcodedSoundLibrary';
import { resolvePreviewUrlForHardcodedSound } from '../SoundEffectsPickerModal';
import UniversalShareModal from '../UniversalShareModal';
import {
  buildCanonicalShareUrl,
  buildSocialShareUrls,
  copyTextSafely,
  generateShareMessage,
  loadStoredAttributions,
  readShareRefFromUrl,
  resolveIncomingShareRef,
  trackShareClientEvent,
  triggerNativeShare,
} from '../../lib/shareEngine';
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
const STAGE_REACTION_EMOJIS = ['❤️', '🎉', '🙌', '✨', '🥂'];
type ShareCardFormat = '16:9' | '1:1' | '9:16';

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
  const [passcodeLocked, setPasscodeLocked] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [passcodeBusy, setPasscodeBusy] = useState(false);
  const [passcodeError, setPasscodeError] = useState<string | null>(null);

  const [mode, setMode] = useState<CelebrationMode>('immersive');
  const [rehearsal, setRehearsal] = useState<StageRehearsal>('live');
  const [storyLocale, setStoryLocale] = useState<string>('');
  const [motionPrefs, setMotionPrefs] = useState<UserMotionPreferences>(() => loadUserMotionPreferences());
  const [publishedAnimConfig, setPublishedAnimConfig] = useState<PublishedAnimationConfig>(() =>
    loadCachedPublishedAnimationConfig()
  );
  const [selectedAnimationOverride, setSelectedAnimationOverride] = useState<AnimationId | 'auto'>('auto');
  const schedulerRef = useRef<AnimationScheduler | null>(null);
  const reducedMotion = motionPrefs.motionPreference !== 'full';
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const participantPref = useParticipantTimeZone();
  const [selectedTimeZone, setSelectedTimeZone] = useState<string>('');
  const [nowMs, setNowMs] = useState<number>(() => getAuthoritativeNowMs());
  const [liveViewers, setLiveViewers] = useState<number>(0);
  const [stageReactions, setStageReactions] = useState<Record<string, number>>({});
  const [stageReactBusy, setStageReactBusy] = useState(false);
  const [savedIds, setSavedIds] = useState<string[]>(() => loadSavedEventIds());

  // Participation & privacy form
  const [showJoinOptions, setShowJoinOptions] = useState(false);
  const [displayName, setDisplayName] = useState(defaultDisplayName || '');
  const [showDisplayName, setShowDisplayName] = useState(true);
  const [countryCode, setCountryCode] = useState('');
  const [participantTimeZone, setParticipantTimeZone] = useState<string>(() => participantPref.timeZone);

  const [joinBusy, setJoinBusy] = useState(false);
  const [eventCelebration, setEventCelebration] = useState<CelebrationDelivery | null>(null);
  const [showArrivalModal, setShowArrivalModal] = useState(false);
  const [arrivalInitialStage, setArrivalInitialStage] = useState<'complete' | 'message'>('complete');
  const arrivalAutoShownRef = useRef<string>('');

  // Private Groups & Wish Wall state
  const [groups, setGroups] = useState<CountdownGroup[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string>('');
  const [showGroupPanel, setShowGroupPanel] = useState<'none' | 'create' | 'join'>('none');
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [joinGroupCode, setJoinGroupCode] = useState('');
  const [groupBusy, setGroupBusy] = useState(false);

  const [wishes, setWishes] = useState<CountdownWish[]>([]);
  const [wishTotal, setWishTotal] = useState(0);
  const [wishPage, setWishPage] = useState(1);
  const [wishAuthor, setWishAuthor] = useState(defaultDisplayName || '');
  const [wishMessage, setWishMessage] = useState('');
  const [wishBusy, setWishBusy] = useState(false);
  const [reportingWishId, setReportingWishId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [wishesInMotionOpen, setWishesInMotionOpen] = useState(false);
  const [sendWishOpen, setSendWishOpen] = useState(false);
  const [motionSlides, setMotionSlides] = useState<MotionWishSlide[]>([]);

  const uniqueWishes = useMemo(() => {
    const seen = new Set<string>();
    return wishes.filter(w => {
      if (!w || !w.id || seen.has(w.id)) return false;
      seen.add(w.id);
      return true;
    });
  }, [wishes]);

  // Audio controls (silent by default until user interacts)
  const [audioSourceMode, setAudioSourceMode] = useState<'track' | 'synth'>('track');
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioMuted, setAudioMuted] = useState(false);
  const [audioVolume, setAudioVolume] = useState(0.45);
  const [audioLabel, setAudioLabel] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioObjectUrlRef = useRef<string | null>(null);
  const synthRef = useRef<AtmosphereSynth | null>(null);

  // Share & Invite modal + cached static share-card offscreen canvases
  const [shareOpen, setShareOpen] = useState(false);
  const [attributedShareOpen, setAttributedShareOpen] = useState(false);
  const [shareAttributionBanner, setShareAttributionBanner] = useState<string | null>(null);
  const [shareAttributionIssue, setShareAttributionIssue] = useState<string | null>(null);
  const [incomingRefToken, setIncomingRefToken] = useState<string>('');
  const resolvedRefKeyRef = useRef<string>('');
  const [shareCardFormat, setShareCardFormat] = useState<ShareCardFormat>('16:9');
  const [inviteLabel, setInviteLabel] = useState('Friends & Family');
  const [inviteHours, setInviteHours] = useState(168);
  const [inviteMaxUses, setInviteMaxUses] = useState(25);
  const [createdInvite, setCreatedInvite] = useState<CountdownInvitation | null>(null);
  const [ownerInvitations, setOwnerInvitations] = useState<CountdownInvitation[]>([]);
  const [inviteBusy, setInviteBusy] = useState(false);
  const staticCardCacheRef = useRef<Map<string, HTMLCanvasElement>>(new Map());

  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const wishPageRef = useRef(wishPage);
  wishPageRef.current = wishPage;
  const shareOpenRef = useRef(shareOpen);
  shareOpenRef.current = shareOpen;
  const isOwnerRef = useRef(isOwner);
  isOwnerRef.current = isOwner;
  const viewerTimeZone = participantPref.deviceTimeZone;

  const currentParticipantId = useMemo(() => getOrCreateParticipantId(firebaseUid), [firebaseUid]);

  const loadGroups = useCallback(
    async (targetEventId: string) => {
      try {
        const res = await fetchPrivateGroups(targetEventId, firebaseUid);
        setGroups(res.groups);
      } catch {
        setGroups([]);
      }
    },
    [firebaseUid]
  );

  const loadDetail = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setError(null);
        setPasscodeLocked(false);
        setPasscodeError(null);
      }
      try {
        await syncServerClock();
        const detail = await fetchCountdownDetail(eventId, { inviteToken, firebaseUid });
        setEvent(detail.event);
        setJoined(detail.joined);
        setIsOwner(detail.isOwner);
        setCountryBreakdown(detail.countryBreakdown);
        setRecentParticipants(detail.recentParticipants);
        setLiveViewers(detail.event.metrics.liveViewers || 0);
        setStageReactions(detail.stageReactions || {});
        if (!silent) {
          setAudioVolume(detail.event.audio.defaultVolume ?? 0.45);
        }
        if (detail.myMembership) {
          setDisplayName(detail.myMembership.displayName);
          setShowDisplayName(detail.myMembership.showDisplayName);
          setCountryCode(detail.myMembership.countryCode || '');
          if (detail.myMembership.timeZone) {
            setParticipantTimeZone(detail.myMembership.timeZone);
            if (detail.event.timingMode === 'local-time') {
              setSelectedTimeZone(detail.myMembership.timeZone);
            }
          }
        }
        setNowMs(getAuthoritativeNowMs());
        if (!silent) {
          void trackCountdownAnalytics(detail.event.id, 'stage_visit');
          fetchCelebrationInbox(firebaseUid)
            .then(inbox => {
              const matched = inbox.celebrations.find(c => c.eventId === detail.event.id);
              if (!matched) return;
              setEventCelebration(matched);
              const wantsCelebrationView =
                typeof window !== 'undefined' &&
                /(?:[?&#])view=celebration(?:&|$)/.test(`${window.location.search}${window.location.hash}`);
              if (
                (!matched.seenAt || wantsCelebrationView) &&
                arrivalAutoShownRef.current !== matched.id
              ) {
                arrivalAutoShownRef.current = matched.id;
                setArrivalInitialStage(matched.seenAt ? 'message' : 'complete');
                setShowArrivalModal(true);
              }
            })
            .catch(() => {
              // Offline fallback
            });
        }
        void loadGroups(detail.event.id);
      } catch (err) {
        if (err instanceof CountdownApiError && err.passcodeProtected) {
          setPasscodeLocked(true);
          setError(null);
        } else if (!silent) {
          setError(err instanceof Error ? err.message : 'Unable to open this countdown stage.');
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [eventId, inviteToken, firebaseUid, loadGroups]
  );

  const loadWishList = useCallback(
    async (pageNum = 1, groupIdOverride?: string) => {
      const targetId = event?.id || eventId;
      const scopedGroup = groupIdOverride !== undefined ? groupIdOverride : activeGroupId;
      try {
        const res = await fetchWishes(targetId, {
          page: pageNum,
          pageSize: 12,
          firebaseUid,
          groupId: scopedGroup || undefined,
          inviteToken,
        });
        setWishes(res.wishes);
        setWishTotal(res.total);
        setWishPage(res.page);
      } catch {
        // Non-fatal if wishes disabled or event locked
      }
    },
    [event?.id, eventId, activeGroupId, firebaseUid, inviteToken]
  );

  useEffect(() => {
    setActiveGroupId('');
    setStoryLocale('');
    void loadDetail(false);
    void fetchPublishedAnimationConfig()
      .then(cfg => setPublishedAnimConfig(cfg))
      .catch(() => {
        /* cached/default fallback stays active */
      });
    void fetchCountdowns({ sort: 'upcoming', pageSize: 4 }, firebaseUid)
      .then(res => setNextEvents(res.events.filter(e => e.id !== eventId && e.slug !== eventId).slice(0, 3)))
      .catch(() => setNextEvents([]));
  }, [loadDetail, eventId, firebaseUid]);

  useEffect(() => {
    if (!event) return;
    void loadWishList(1, activeGroupId);
  }, [event?.id, activeGroupId, loadWishList]);

  useEffect(() => {
    if (!shareOpen || !isOwner || !event) return;
    void listCountdownInvitations(event.id, { firebaseUid, asAdmin: true })
      .then(res => setOwnerInvitations(res.invitations))
      .catch(() => setOwnerInvitations([]));
  }, [shareOpen, isOwner, event?.id, firebaseUid]);

  // Shared phase-aligned authoritative UTC ticker + animation scheduler reconnect on wake
  useEffect(() => {
    const unsubTick = subscribeAuthoritativeTick(syncedNow => {
      setNowMs(syncedNow);
    });
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        schedulerRef.current?.reconnect(getAuthoritativeNowMs());
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsubTick();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Real-time bidirectional sync for this countdown stage (WebSocket + BroadcastChannel + Firestore)
  useEffect(() => {
    if (!event?.id) return;
    const targetId = event.id;
    const passcodeToken = getEventPasscodeToken(targetId) || getEventPasscodeToken(eventId);

    const mergeIncomingWish = (incoming: CountdownWish, existing?: CountdownWish): CountdownWish => ({
      ...incoming,
      // Broadcast wish:updated omits per-viewer reactedByMe; preserve ours unless incoming carries it explicitly
      reactedByMe: incoming.reactedByMe !== undefined ? incoming.reactedByMe : existing?.reactedByMe,
    });

    const handleStageMessage = (msg: CountdownRealtimeEventMessage) => {
      if (msg.eventId && msg.eventId !== targetId && msg.type !== 'animations:updated') {
        return;
      }

      if (msg.type === 'animations:updated' && msg.config) {
        setPublishedAnimConfig(msg.config);
        return;
      }

      if (msg.type === 'celebration:arrived' && msg.celebration) {
        const incoming = msg.celebration as CelebrationDelivery;
        if (incoming.eventId === targetId) {
          setEventCelebration(incoming);
          if (!incoming.seenAt && arrivalAutoShownRef.current !== incoming.id) {
            arrivalAutoShownRef.current = incoming.id;
            setArrivalInitialStage('complete');
            setShowArrivalModal(true);
          }
        }
        return;
      }

      if (msg.type === 'event:presence' && typeof msg.liveViewers === 'number') {
        const nextLive = msg.liveViewers;
        setLiveViewers(nextLive);
        setEvent(prev =>
          prev ? { ...prev, metrics: { ...prev.metrics, liveViewers: nextLive } } : prev
        );
        return;
      }

      if (msg.type === 'event:reaction' && msg.reactionCounts) {
        setStageReactions(msg.reactionCounts);
        if (msg.metrics) {
          setEvent(prev =>
            prev ? { ...prev, metrics: { ...prev.metrics, ...msg.metrics } } : prev
          );
        }
        return;
      }

      if (msg.type === 'event:updated' && msg.event) {
        const updatedEvent = msg.event;
        setEvent(updatedEvent);
        setLiveViewers(updatedEvent.metrics?.liveViewers ?? 0);
        if (Array.isArray(msg.countryBreakdown)) setCountryBreakdown(msg.countryBreakdown);
        if (Array.isArray(msg.recentParticipants)) setRecentParticipants(msg.recentParticipants);
        if (msg.stageReactions) setStageReactions(msg.stageReactions);
        if (msg.membershipChangedFor?.participantId === currentParticipantId) {
          setJoined(msg.membershipChangedFor.action === 'joined');
        }
        return;
      }

      if (msg.type === 'event:deleted') {
        setError('This countdown has been deleted.');
        setEvent(null);
        return;
      }

      if (msg.type === 'event:revoked') {
        if (msg.passcodeProtected) {
          setPasscodeLocked(true);
        } else {
          void loadDetail(true);
        }
        return;
      }

      if (msg.type === 'wish:added' && msg.wish) {
        const incomingWish = msg.wish;
        const matchesScope =
          incomingWish.groupScope === 'group'
            ? incomingWish.groupId === activeGroupId
            : !activeGroupId;
        if (msg.metrics) {
          setEvent(prev =>
            prev ? { ...prev, metrics: { ...prev.metrics, ...msg.metrics } } : prev
          );
        }
        if (matchesScope && incomingWish.moderationStatus === 'approved') {
          let incremented = false;
          setWishes(prev => {
            if (prev.some(w => w.id === incomingWish.id)) {
              return prev.map(w =>
                w.id === incomingWish.id ? mergeIncomingWish(incomingWish, w) : w
              );
            }
            incremented = true;
            if (wishPageRef.current !== 1) return prev;
            return [incomingWish, ...prev].slice(0, 12);
          });
          if (incremented) {
            setWishTotal(prev => prev + 1);
          }
        }
        return;
      }

      if (msg.type === 'wish:updated' && msg.wish) {
        const incomingWish = msg.wish;
        if (msg.metrics) {
          setEvent(prev =>
            prev ? { ...prev, metrics: { ...prev.metrics, ...msg.metrics } } : prev
          );
        }
        const matchesScope =
          incomingWish.groupScope === 'group'
            ? incomingWish.groupId === activeGroupId
            : !activeGroupId;
        if (!matchesScope) return;
        if (incomingWish.moderationStatus !== 'approved') {
          setWishes(prev => {
            if (!prev.some(w => w.id === incomingWish.id)) return prev;
            setWishTotal(t => Math.max(0, t - 1));
            return prev.filter(w => w.id !== incomingWish.id);
          });
          return;
        }
        setWishes(prev => {
          const exists = prev.some(w => w.id === incomingWish.id);
          if (exists) {
            return prev.map(w =>
              w.id === incomingWish.id ? mergeIncomingWish(incomingWish, w) : w
            );
          }
          if (wishPageRef.current === 1) {
            setWishTotal(t => t + 1);
            return [incomingWish, ...prev].slice(0, 12);
          }
          return prev;
        });
        return;
      }

      if (msg.type === 'wish:deleted' && msg.wishId) {
        const deadId = msg.wishId;
        if (msg.metrics) {
          setEvent(prev =>
            prev ? { ...prev, metrics: { ...prev.metrics, ...msg.metrics } } : prev
          );
        }
        setWishes(prev => {
          if (!prev.some(w => w.id === deadId)) return prev;
          setWishTotal(t => Math.max(0, t - 1));
          return prev.filter(w => w.id !== deadId);
        });
        return;
      }

      if (msg.type === 'group:updated') {
        void loadGroups(targetId);
        return;
      }

      if (msg.type === 'invitations:updated' && shareOpenRef.current && isOwnerRef.current) {
        void listCountdownInvitations(targetId, { firebaseUid, asAdmin: true })
          .then(res => setOwnerInvitations(res.invitations))
          .catch(() => {});
      }
    };

    const unsubEvent = subscribeEventRealtime(targetId, {
      inviteToken,
      passcodeToken: passcodeToken || undefined,
      groupId: activeGroupId || undefined,
      onMessage: handleStageMessage,
      onResync: () => {
        void loadDetail(true);
        void loadWishList(wishPageRef.current, activeGroupId);
      },
    });

    const unsubAnims = subscribeAnimationsRealtime(handleStageMessage);

    const unsubLocal = subscribeLocalSync(sig => {
      if (sig.kind === 'saved-ids') {
        setSavedIds(sig.savedIds);
      } else if (sig.kind === 'animations-updated') {
        setPublishedAnimConfig(sig.config);
      } else if (sig.kind === 'event-updated' && sig.event.id === targetId) {
        handleStageMessage({
          type: 'event:updated',
          eventId: targetId,
          event: sig.event,
          countryBreakdown: sig.countryBreakdown,
          recentParticipants: sig.recentParticipants,
          membershipChangedFor: sig.membershipChangedFor,
        });
      } else if (sig.kind === 'event-deleted' && sig.eventId === targetId) {
        handleStageMessage({ type: 'event:deleted', eventId: targetId });
      } else if (sig.kind === 'wish-added' && sig.eventId === targetId) {
        handleStageMessage({ type: 'wish:added', eventId: targetId, wish: sig.wish, metrics: sig.metrics });
      } else if (sig.kind === 'wish-updated' && sig.eventId === targetId) {
        handleStageMessage({ type: 'wish:updated', eventId: targetId, wish: sig.wish, metrics: sig.metrics });
      } else if (sig.kind === 'wish-deleted' && sig.eventId === targetId) {
        handleStageMessage({ type: 'wish:deleted', eventId: targetId, wishId: sig.wishId, metrics: sig.metrics });
      } else if (sig.kind === 'stage-reaction' && sig.eventId === targetId) {
        handleStageMessage({
          type: 'event:reaction',
          eventId: targetId,
          emoji: sig.emoji,
          reactionCounts: sig.reactionCounts,
          totalReactions: sig.totalReactions,
          metrics: sig.metrics,
        });
      }
    });

    let unsubFirestoreWishes = () => {};
    if (getBackendMountedHint()?.available !== true && !activeGroupId && event.privacy === 'public') {
      unsubFirestoreWishes = subscribeFirestoreEventWishes(targetId, fsWishes => {
        if (wishPageRef.current !== 1) return;
        setWishes(fsWishes.slice(0, 12));
        setWishTotal(fsWishes.length);
      });
    }

    return () => {
      unsubEvent();
      unsubAnims();
      unsubLocal();
      unsubFirestoreWishes();
    };
  }, [
    event?.id,
    event?.privacy,
    eventId,
    inviteToken,
    activeGroupId,
    firebaseUid,
    currentParticipantId,
    loadDetail,
    loadWishList,
    loadGroups,
  ]);

  // Live viewers HTTP keepalive fallback (WS handles instant presence + disconnect cleanup)
  useEffect(() => {
    if (!event) return;
    let active = true;
    const ping = async () => {
      const count = await sendLiveHeartbeat(event.id, firebaseUid);
      if (active && count > 0) setLiveViewers(count);
    };
    const interval = window.setInterval(() => void ping(), 45_000);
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

  // Cleanup audio & Web Audio AtmosphereSynth on unmount or event switch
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
      if (synthRef.current) {
        synthRef.current.dispose();
        synthRef.current = null;
      }
      setAudioPlaying(false);
    };
  }, [eventId]);

  const realSnapshot = useMemo(() => {
    if (!event) return null;
    const activeTz = selectedTimeZone || participantPref.timeZone;
    return computeCountdownSnapshot(event, nowMs, participantPref.timeZone, activeTz);
  }, [event, nowMs, participantPref.timeZone, selectedTimeZone]);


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

  const globalWave = useMemo(() => {
    if (!event) return null;
    if (!event.allowTimezoneSwitch && event.timingMode !== 'local-time') return null;
    return computeGlobalCelebrationWave(event, nowMs);
  }, [event, nowMs]);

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
      locale: storyLocale || undefined,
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
    storyLocale,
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

  const handleUnlockPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcodeInput.trim() || passcodeBusy) return;
    setPasscodeBusy(true);
    setPasscodeError(null);
    try {
      await unlockCountdownPasscode(eventId, passcodeInput.trim(), firebaseUid);
      setPasscodeInput('');
      setPasscodeLocked(false);
      await loadDetail();
      onToast('Private celebration unlocked.');
    } catch (err) {
      setPasscodeError(err instanceof Error ? err.message : 'Incorrect passcode.');
    } finally {
      setPasscodeBusy(false);
    }
  };

  const stopAllStageAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    if (synthRef.current) {
      synthRef.current.stop();
    }
    setAudioPlaying(false);
  };

  const handleToggleAudio = async () => {
    if (!event) return;
    if (audioPlaying) {
      stopAllStageAudio();
      return;
    }
    if (audioSourceMode === 'synth') {
      try {
        if (!synthRef.current) {
          synthRef.current = new AtmosphereSynth();
        }
        const mood = resolveMoodForTheme(event.visual.themeId);
        const ok = await synthRef.current.start(mood, audioMuted ? 0 : audioVolume);
        if (!ok) {
          onToast('Web Audio synthesizer is unavailable in this browser.');
          return;
        }
        setAudioLabel(`Synth · ${mood}`);
        setAudioPlaying(true);
      } catch {
        onToast('Tap play again to allow stage audio.');
      }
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

  const handleSwitchAudioSource = (nextMode: 'track' | 'synth') => {
    if (nextMode === audioSourceMode) return;
    stopAllStageAudio();
    setAudioSourceMode(nextMode);
    setAudioLabel('');
  };

  const handlePlayArrivalChime = async () => {
    if (!event) return;
    if (audioSourceMode === 'synth') {
      if (!synthRef.current) synthRef.current = new AtmosphereSynth();
      synthRef.current.setVolume(audioMuted ? 0 : Math.min(1, audioVolume + 0.15));
      synthRef.current.playRevealChord();
      return;
    }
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
    if (synthRef.current) {
      synthRef.current.setVolume(nextVol);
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
      const chosenTz = participantTimeZone || viewerTimeZone;
      const res = await joinCountdown(
        event.id,
        {
          displayName: displayName.trim() || defaultDisplayName || 'Community Member',
          showDisplayName,
          countryCode: countryCode || undefined,
          timeZone: chosenTz,
          isAuthenticated: Boolean(firebaseUid),
          authUid: firebaseUid || undefined,
          notificationsEnabled: true,
          inviteToken,
        },
        firebaseUid
      );
      setEvent(res.event);
      setJoined(true);
      if (event.timingMode === 'local-time') {
        setSelectedTimeZone(chosenTz);
      }
      setShowJoinOptions(false);
      const storedAttr = loadStoredAttributions().find(
        item =>
          (item.destinationType === 'countdown' || item.destinationType === 'celebration') &&
          (item.resourceId === event.id || item.resourceId === event.slug)
      );
      const attrToken = incomingRefToken || storedAttr?.refToken || '';
      if (attrToken) {
        void trackShareClientEvent({
          refToken: attrToken,
          eventType: 'registered',
          visitorId: currentParticipantId,
        });
      }
      await loadDetail(true);
      onToast(
        res.alreadyJoined
          ? `Your gathering timezone (${chosenTz}) and preferences were updated.`
          : `You joined ${event.title} for ${chosenTz}.`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to join right now.');
    } finally {
      setJoinBusy(false);
    }
  };

  const handleTimeZoneSelection = async (nextTz: string) => {
    setSelectedTimeZone(nextTz);
    const resolvedTz = nextTz || viewerTimeZone;
    setParticipantTimeZone(resolvedTz);
    if (joined && event && event.timingMode === 'local-time') {
      try {
        await updateEventMembership(event.id, { timeZone: resolvedTz }, firebaseUid);
        onToast(`Celebration timezone updated to ${resolvedTz}.`);
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Could not save timezone.');
      }
    }
  };

  const handleLeave = async () => {
    if (!event || joinBusy) return;
    setJoinBusy(true);
    try {
      const res = await leaveCountdown(event.id, firebaseUid);
      setEvent(res.event);
      setJoined(false);
      await loadDetail(true);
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
          groupId: activeGroupId || undefined,
        },
        firebaseUid
      );
      setWishMessage('');
      if (res.wish.moderationStatus === 'pending') {
        onToast('Your wish was submitted and is awaiting host moderation.');
      } else {
        onToast(activeGroupId ? 'Posted to your private group wall.' : 'Your wish is live on the Wish Wall.');
        await loadWishList(1, activeGroupId);
        await loadDetail(true);
        const storedAttr = loadStoredAttributions().find(
          item =>
            (item.destinationType === 'countdown' || item.destinationType === 'celebration') &&
            (item.resourceId === event.id || item.resourceId === event.slug)
        );
        const attrToken = incomingRefToken || storedAttr?.refToken || '';
        if (attrToken) {
          void trackShareClientEvent({
            refToken: attrToken,
            eventType: 'converted',
            visitorId: currentParticipantId,
          });
        }
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not post your wish.');
    } finally {
      setWishBusy(false);
    }
  };

  const handleDeleteWish = async (wishId: string) => {
    if (!event) return;
    try {
      await deleteWish(event.id, wishId, { firebaseUid, asAdmin: isOwner });
      setWishes(prev => prev.filter(w => w.id !== wishId));
      setWishTotal(prev => Math.max(0, prev - 1));
      onToast('Wish removed.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not remove this wish.');
    }
  };

  const handleOpenWishesInMotion = async () => {
    if (!event) return;
    try {
      const res = await fetchWishesInMotion(event.id, {
        firebaseUid,
        includeCommunity: true,
        filter: 'all',
      });
      if (res && Array.isArray(res.slides) && res.slides.length > 0) {
        setMotionSlides(res.slides);
      } else {
        const { intro, outro } = buildOfficialEditorialSlides(event.id, event.title, 2027);
        const mapped: MotionWishSlide[] = uniqueWishes.map(w => ({
          id: w.id,
          eventId: event.id,
          source: 'community',
          templateStyle: w.templateStyle || (w.isAnonymous ? 'anonymous-wish' : 'golden-wish'),
          visibility: w.visibility || 'public-community',
          authorId: w.authorId,
          authorName: w.isAnonymous ? 'A Well-Wisher' : w.authorName,
          isAnonymous: w.isAnonymous,
          recipientId: w.recipientId,
          recipientName: w.recipientName,
          relationship: w.relationship as WishRelationship | undefined,
          message: w.message,
          photoUrl: w.photoUrl,
          photoCaption: w.photoCaption,
          voiceUrl: w.voiceUrl,
          voiceDurationSec: w.voiceDurationSec,
          soundThemeId: w.soundThemeId,
          savedKeepsake: w.savedKeepsake,
          moderationStatus: w.moderationStatus,
          isOfficial: false,
          createdAt: w.createdAt,
        }));
        setMotionSlides(
          orderWishesQueue({
            wishes: mapped,
            participantId: currentParticipantId,
            officialIntro: intro,
            officialOutro: outro,
          })
        );
      }
    } catch {
      const { intro, outro } = buildOfficialEditorialSlides(event.id, event.title, 2027);
      setMotionSlides([intro, outro]);
    }
    setWishesInMotionOpen(true);
  };

  const handleSendWishSubmit = async (payload: SendWishPayload) => {
    if (!event) return;
    const res = await postWish(
      event.id,
      {
        authorName: payload.authorName,
        message: payload.message,
        templateStyle: payload.templateStyle,
        isAnonymous: payload.isAnonymous,
        visibility: payload.visibility,
        relationship: payload.relationship,
        recipientId: payload.recipientId,
        recipientName: payload.recipientName,
        photoUrl: payload.photoUrl,
        photoCaption: payload.photoCaption,
        voiceUrl: payload.voiceUrl,
        voiceDurationSec: payload.voiceDurationSec,
        soundThemeId: payload.soundThemeId,
        countryCode: countryCode || undefined,
        inviteToken,
        groupId: activeGroupId || undefined,
      },
      firebaseUid
    );
    setWishes(prev => (prev.some(w => w.id === res.wish.id) ? prev : [res.wish, ...prev]));
    setWishTotal(prev => prev + 1);
  };

  const handleSaveMotionKeepsake = async (slide: MotionWishSlide): Promise<boolean> => {
    if (!event) return false;
    try {
      if (!slide.isOfficial) {
        await toggleWishKeepsake(event.id, slide.id, !slide.savedKeepsake, firebaseUid);
      }
      if (onSaveAfterglowMemory) {
        onSaveAfterglowMemory({
          title: slide.title || `Wish from ${slide.authorName}`,
          note: slide.message,
          category: 'Keepsake Wish',
          date: slide.createdAt,
        });
      }
      return true;
    } catch {
      return false;
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event || !newGroupName.trim() || groupBusy) return;
    setGroupBusy(true);
    try {
      const res = await createPrivateGroup(
        event.id,
        {
          name: newGroupName.trim(),
          description: newGroupDesc.trim() || undefined,
          ownerDisplayName: displayName.trim() || defaultDisplayName || 'Host',
          inviteToken,
        },
        firebaseUid
      );
      setGroups(prev => [res.group, ...prev]);
      setActiveGroupId(res.group.id);
      setNewGroupName('');
      setNewGroupDesc('');
      setShowGroupPanel('none');
      onToast(`Private group created. Share join code ${res.group.joinCode}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not create private group.');
    } finally {
      setGroupBusy(false);
    }
  };

  const handleJoinGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event || !joinGroupCode.trim() || groupBusy) return;
    setGroupBusy(true);
    try {
      const res = await joinPrivateGroup(event.id, joinGroupCode.trim(), firebaseUid);
      setGroups(prev => (prev.some(g => g.id === res.group.id) ? prev : [res.group, ...prev]));
      setActiveGroupId(res.group.id);
      setJoinGroupCode('');
      setShowGroupPanel('none');
      onToast(`Joined private group "${res.group.name}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Invalid group join code.');
    } finally {
      setGroupBusy(false);
    }
  };

  const handleStageReaction = async (emoji: string) => {
    if (!event || stageReactBusy) return;
    setStageReactBusy(true);
    try {
      const res = await sendStageReaction(event.id, emoji, { inviteToken, firebaseUid });
      setStageReactions(res.reactionCounts);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Please wait a moment before reacting again.');
    } finally {
      setStageReactBusy(false);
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

  useEffect(() => {
    if (!event?.id || typeof window === 'undefined') return;
    const refToken = readShareRefFromUrl();
    if (!refToken) return;
    const key = `${event.id}:${refToken}`;
    if (resolvedRefKeyRef.current === key) return;
    resolvedRefKeyRef.current = key;
    setIncomingRefToken(refToken);
    void resolveIncomingShareRef(refToken, currentParticipantId).then(res => {
      if (res.ok) {
        setShareAttributionBanner(res.attributionLabel || 'Someone shared this with you.');
        setShareAttributionIssue(null);
      } else if (res.reason === 'expired') {
        setShareAttributionIssue('This shared link has expired, so referral attribution is no longer active.');
      } else if (res.reason === 'revoked') {
        setShareAttributionIssue('This shared link was withdrawn by the sender.');
      } else if (res.reason === 'invalid_signature' || res.reason === 'not_found') {
        setShareAttributionIssue('This share reference could not be verified.');
      }
    });
  }, [event?.id, currentParticipantId]);

  const shareDestination = useMemo(() => {
    const slugOrId = event?.slug || event?.id || eventId;
    const isNy = /new[- ]?year/i.test(`${slugOrId} ${event?.title || ''}`);
    const useCelebration = Boolean(isNy && (Boolean(eventCelebration) || effectiveStage === 'arrival' || effectiveStage === 'afterglow'));
    return {
      type: (useCelebration ? 'celebration' : 'countdown') as 'celebration' | 'countdown',
      resourceId: slugOrId,
      inviteToken: createdInvite?.token || inviteToken || undefined,
    };
  }, [event, eventId, createdInvite, inviteToken, eventCelebration, effectiveStage]);

  const shareUrl = useMemo(() => {
    if (!event) return typeof window !== 'undefined' ? window.location.href : '';
    try {
      return buildCanonicalShareUrl(shareDestination, {
        origin: typeof window !== 'undefined' ? window.location.origin : undefined,
      });
    } catch {
      return typeof window !== 'undefined' ? window.location.href : '';
    }
  }, [event, shareDestination]);

  const handleCopyLink = async () => {
    if (!event) return;
    const res = await copyTextSafely(shareUrl);
    if (res.ok) {
      void trackCountdownAnalytics(event.id, 'share');
      onToast('Shareable countdown link copied.');
    } else {
      onToast(res.error || shareUrl);
    }
  };

  const handleNativeShare = async () => {
    if (!event || !realSnapshot) return;
    const outcome = await triggerNativeShare({
      title: event.privacy === 'public' ? event.title : 'You are invited to a countdown',
      text: `${event.title} — ${formatCountdownCompact(realSnapshot)} · ${generateShareMessage(shareDestination, event.title)}`,
      url: shareUrl,
    });
    if (outcome === 'completed') {
      void trackCountdownAnalytics(event.id, 'share');
      onToast('Shared successfully.');
      return;
    }
    if (outcome === 'cancelled') {
      onToast('Share cancelled.');
      return;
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
      setOwnerInvitations(prev => [res.invitation, ...prev]);
      onToast('Secure invitation link generated.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not create invitation link.');
    } finally {
      setInviteBusy(false);
    }
  };

  const handleRevokeInvitation = async (token: string) => {
    if (!event) return;
    try {
      await revokeCountdownInvitation(event.id, token, { firebaseUid, asAdmin: true });
      setOwnerInvitations(prev => prev.map(i => (i.token === token ? { ...i, revoked: true } : i)));
      if (createdInvite?.token === token) setCreatedInvite(null);
      onToast('Invitation link revoked.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to revoke invitation.');
    }
  };

  const handleDownloadShareCard = (format: ShareCardFormat = shareCardFormat) => {
    if (!event || !realSnapshot) return;
    const dims =
      format === '1:1'
        ? { w: 1080, h: 1080 }
        : format === '9:16'
          ? { w: 1080, h: 1920 }
          : { w: 1200, h: 630 };
    const theme = COUNTDOWN_THEMES[event.visual.themeId] || COUNTDOWN_THEMES['new-year'];
    const cacheKey = `${event.id}:${event.visual.themeId}:${format}`;

    // Cache static artwork layer offscreen so we never re-paint background gradients/frames on repeated exports
    let bgCanvas = staticCardCacheRef.current.get(cacheKey);
    if (!bgCanvas) {
      bgCanvas = document.createElement('canvas');
      bgCanvas.width = dims.w;
      bgCanvas.height = dims.h;
      const bctx = bgCanvas.getContext('2d');
      if (bctx) {
        const grad = bctx.createLinearGradient(0, 0, dims.w, dims.h);
        grad.addColorStop(0, '#12221c');
        grad.addColorStop(0.55, '#21483d');
        grad.addColorStop(1, '#2b2217');
        bctx.fillStyle = grad;
        bctx.fillRect(0, 0, dims.w, dims.h);

        const pad = Math.round(dims.w * 0.032);
        bctx.strokeStyle = 'rgba(226,188,114,0.42)';
        bctx.lineWidth = 2;
        bctx.strokeRect(pad, pad, dims.w - pad * 2, dims.h - pad * 2);

        bctx.fillStyle = theme.accent;
        bctx.font = `600 ${format === '9:16' ? 28 : 22}px Georgia, serif`;
        bctx.fillText('A YEAR OF US · MOMENTS WE COUNT TOGETHER', pad + 40, pad + 72);

        bctx.fillStyle = '#cbd3de';
        bctx.font = `400 ${format === '9:16' ? 26 : 20}px system-ui, sans-serif`;
        bctx.fillText('Count down together on A Year of Us', pad + 40, dims.h - pad - 44);
      }
      staticCardCacheRef.current.set(cacheKey, bgCanvas);
    }

    const canvas = document.createElement('canvas');
    canvas.width = dims.w;
    canvas.height = dims.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(bgCanvas, 0, 0);

    const pad = Math.round(dims.w * 0.032) + 40;
    const titleY = format === '9:16' ? 420 : format === '1:1' ? 300 : 206;
    const timerY = format === '9:16' ? 920 : format === '1:1' ? 600 : 404;

    ctx.fillStyle = '#fdfbf6';
    ctx.font = `700 ${format === '9:16' ? 70 : 58}px Georgia, serif`;
    ctx.fillText(event.title.slice(0, 36), pad, titleY);

    ctx.fillStyle = '#d8dfd7';
    ctx.font = `400 ${format === '9:16' ? 32 : 26}px system-ui, sans-serif`;
    ctx.fillText((event.subtitle || event.locationLabel).slice(0, 60), pad, titleY + 60);

    ctx.fillStyle = '#fdfbf6';
    ctx.font = `700 ${format === '9:16' ? 80 : 72}px Georgia, serif`;
    const timerText = `${displayNumbers.days}d  ${pad2(displayNumbers.hours)}h  ${pad2(displayNumbers.minutes)}m  ${pad2(displayNumbers.seconds)}s`;
    ctx.fillText(timerText, pad, timerY);

    ctx.fillStyle = theme.accent;
    ctx.font = `500 ${format === '9:16' ? 30 : 24}px system-ui, sans-serif`;
    ctx.fillText(`${realSnapshot.targetDateFormatted} · ${realSnapshot.effectiveTimeZone}`, pad, timerY + 76);

    const link = document.createElement('a');
    link.download = `${event.slug || event.id}-card-${format.replace(':', 'x')}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    void trackCountdownAnalytics(event.id, 'share');
    onToast(`Downloaded ${format} celebration share card.`);
  };

  if (loading) {
    return (
      <div className="cd-empty-panel" role="status" aria-live="polite">
        <div className="loader-orbit" />
        <p>Preparing celebration stage…</p>
      </div>
    );
  }

  if (passcodeLocked) {
    return (
      <div className="cd-empty-panel" role="region" aria-label="Passcode protected celebration">
        <Lock size={28} />
        <h3>Passcode-protected celebration</h3>
        <p className="muted">
          Enter the host&apos;s passcode to unlock this private countdown stage and gathering wall.
        </p>
        <form onSubmit={handleUnlockPasscode} className="row gap-sm" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
          <input
            type="password"
            value={passcodeInput}
            onChange={e => setPasscodeInput(e.target.value)}
            placeholder="Enter event passcode"
            autoComplete="off"
            aria-label="Event passcode"
          />
          <button type="submit" className="btn btn-primary" disabled={passcodeBusy || !passcodeInput.trim()}>
            {passcodeBusy ? 'Unlocking…' : 'Unlock stage'}
          </button>
        </form>
        {passcodeError && <p className="muted" style={{ color: '#c84b31' }}>{passcodeError}</p>}
        <button type="button" className="btn btn-soft btn-sm" onClick={onBack}>
          <ArrowLeft size={15} /> Return to Explore
        </button>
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

  const socialShareUrls = buildSocialShareUrls({
    url: shareUrl,
    text: `${event.title} — ${formatCountdownCompact(realSnapshot)}! ${generateShareMessage(shareDestination, event.title)}`,
    subject: `${event.title} · A Year of Us`,
  });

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
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={() => void handleOpenWishesInMotion()}
            style={{ borderColor: 'rgba(212,175,55,0.4)', color: '#d4af37' }}
            title="Launch cinematic timed message carousel presentation"
          >
            <Sparkles size={14} /> Wishes in Motion
          </button>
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
              {catLabel} · {resolveTimingModeLabel(event.timingMode)}
              {event.timingMode === 'local-time'
                ? ` (${realSnapshot?.effectiveTimeZone || selectedTimeZone || participantTimeZone || viewerTimeZone})`
                : realSnapshot?.anchorTimeZone &&
                    realSnapshot.anchorTimeZone !== realSnapshot.effectiveTimeZone
                  ? ` · ${event.locationLabel} (${realSnapshot.anchorTimeZone} → ${realSnapshot.effectiveTimeZone})`
                  : ` · ${event.locationLabel}`}
            </span>
            <span className="cd-stage-phase-label">
              {getStageLabel(effectiveStage)}
              {directedPlan ? ` · ${directedPlan.presetName}` : ''}
            </span>
          </div>

          <h1 className="cd-stage-title">{event.title}</h1>
          {(shareAttributionBanner || shareAttributionIssue) && (
            <p
              className="cd-stage-subtitle"
              role="status"
              style={{
                marginTop: 6,
                marginBottom: 8,
                fontSize: 13,
                color: shareAttributionBanner ? theme.accent : theme.textMuted,
              }}
            >
              {shareAttributionBanner || shareAttributionIssue}
            </p>
          )}
          {mode !== 'minimal' && (
            <p className="cd-stage-subtitle" style={{ color: theme.textMuted }}>
              {event.personalMessage || event.subtitle || event.description}
            </p>
          )}

          {/* Synchronized Message of the Moment + Optional Locale Switcher */}
          {directedPlan && mode !== 'minimal' && !isArrival && !isAfterglow && (
            <div className="ca-stage-story-ribbon" role="status" aria-live="polite">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                  marginBottom: 4,
                }}
              >
                <span className="ca-story-kicker" style={{ color: theme.accent, margin: 0 }}>
                  {directedPlan.storyMessage.kicker}
                </span>
                {event.story?.translations && Object.keys(event.story.translations).length > 0 && (
                  <select
                    aria-label="Story message language"
                    value={storyLocale}
                    onChange={e => setStoryLocale(e.target.value)}
                    style={{
                      background: 'rgba(15, 24, 20, 0.75)',
                      color: '#f6f1e4',
                      border: '1px solid rgba(255, 255, 255, 0.24)',
                      borderRadius: 7,
                      fontSize: '0.72rem',
                      padding: '2px 8px',
                      cursor: 'pointer',
                    }}
                  >
                    <option value="">EN (Default)</option>
                    {Object.keys(event.story.translations).map(loc => (
                      <option key={loc} value={loc}>
                        {loc.toUpperCase()}
                      </option>
                    ))}
                  </select>
                )}
              </div>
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
                  <h2 className="cd-reveal-headline">{directedPlan?.storyMessage.headline || event.afterglow.greetingHeadline}</h2>
                </>
              )}
              <p className="cd-reveal-body">{directedPlan?.storyMessage.body || event.afterglow.celebrationMessage}</p>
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
                  <h2 className="cd-reveal-headline">{directedPlan?.storyMessage.headline || event.afterglow.greetingHeadline}</h2>
                  <p className="cd-reveal-body">{event.story?.completionStory || event.afterglow.celebrationMessage}</p>
                </>
              )}
              <p className="cd-afterglow-thanks" style={{ color: theme.textMuted }}>
                {directedPlan?.storyMessage.body || event.afterglow.thankYouMessage}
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
                  <Globe size={15} />{' '}
                  {realSnapshot.anchorTimeZone && realSnapshot.anchorTimeZone !== realSnapshot.effectiveTimeZone
                    ? `Anchor ${realSnapshot.anchorTimeZone} · Shown in ${realSnapshot.effectiveTimeZone}`
                    : realSnapshot.effectiveTimeZone}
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
              {eventCelebration && (
                <button
                  type="button"
                  className="cd-btn-stage"
                  onClick={() => {
                    setArrivalInitialStage(eventCelebration.seenAt ? 'message' : 'complete');
                    setShowArrivalModal(true);
                  }}
                >
                  <Sparkles size={15} /> {eventCelebration.seenAt ? 'Open Keepsake Message' : 'Open Arrival Welcome'}
                </button>
              )}
            </div>

            <div className="cd-stage-utility-controls">
              {/* Audio Controls (silent by default until user clicks Play; supports Licensed Track or Web Audio Synth) */}
              <div className="cd-audio-pill">
                <button type="button" className="cd-btn-ghost" onClick={() => void handleToggleAudio()}>
                  {audioPlaying && !audioMuted ? <Volume2 size={15} /> : <VolumeX size={15} />}
                  {audioPlaying ? (audioLabel || 'Pause audio') : 'Play ambience'}
                </button>
                <button
                  type="button"
                  className="cd-btn-ghost"
                  title="Switch between Licensed Sound Studio track and Web Audio Synthesizer"
                  onClick={() => handleSwitchAudioSource(audioSourceMode === 'track' ? 'synth' : 'track')}
                >
                  <Music size={13} /> {audioSourceMode === 'synth' ? 'Synth' : 'Track'}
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

              {(event.allowTimezoneSwitch || event.timingMode === 'local-time' || event.privacy === 'public') && (
                <select
                  aria-label="Preview or update celebration timezone"
                  className="cd-tz-select"
                  value={selectedTimeZone}
                  onChange={e => void handleTimeZoneSelection(e.target.value)}
                >
                  <option value="">
                    {event.timingMode === 'local-time'
                      ? `My timezone (${viewerTimeZone} · ${getTimeZoneOffsetSummary(viewerTimeZone, nowMs)})`
                      : `Event timezone (${event.timeZone} · ${getTimeZoneOffsetSummary(event.timeZone, nowMs)})`}
                  </option>
                  {!COMMON_TIMEZONES.some(tz => tz.id === viewerTimeZone) && (
                    <option value={viewerTimeZone}>
                      Detected: {viewerTimeZone} ({getTimeZoneOffsetSummary(viewerTimeZone, nowMs)})
                    </option>
                  )}
                  {participantTimeZone &&
                    participantTimeZone !== viewerTimeZone &&
                    !COMMON_TIMEZONES.some(tz => tz.id === participantTimeZone) && (
                      <option value={participantTimeZone}>
                        Participant: {participantTimeZone} ({getTimeZoneOffsetSummary(participantTimeZone, nowMs)})
                      </option>
                    )}
                  {COMMON_TIMEZONES.map(tz => (
                    <option key={tz.id} value={tz.id}>
                      {tz.label} ({getTimeZoneOffsetSummary(tz.id, nowMs)})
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
                <label>
                  <span>Your celebration timezone</span>
                  <select
                    value={participantTimeZone}
                    onChange={e => setParticipantTimeZone(e.target.value)}
                  >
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
                  <span className="cd-metric-num">{liveViewers.toLocaleString()}</span>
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

              {/* Server-Enforced Stage Live Reactions */}
              {event.participation.allowReactions && (
                <div className="cd-subblock">
                  <h4>Live stage reactions</h4>
                  <div className="cd-wish-reactions" role="group" aria-label="Send live celebration reaction">
                    {STAGE_REACTION_EMOJIS.map(emoji => {
                      const count = stageReactions[emoji] || 0;
                      return (
                        <button
                          key={emoji}
                          type="button"
                          className="cd-react-btn"
                          disabled={stageReactBusy}
                          onClick={() => void handleStageReaction(emoji)}
                        >
                          <span>{emoji}</span>
                          {count > 0 ? <span>{count}</span> : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Global Celebration Wave (IANA Timezone Tracker) */}
              {globalWave && (
                <div className="cd-subblock">
                  <h4>
                    <Globe size={13} /> {globalWave.isLocalWave ? 'Global celebration wave' : 'World cities local times'}
                  </h4>
                  <p className="muted" style={{ fontSize: '0.82rem', margin: '4px 0 8px' }}>
                    {globalWave.isLocalWave ? (
                      <>
                        {globalWave.celebratingCount} of {globalWave.totalZones} world hubs celebrating ({globalWave.progressPercent}%)
                        {globalWave.nextZone ? ` · Next: ${globalWave.nextZone.city}` : ''}
                      </>
                    ) : (
                      <>
                        Synced worldwide moment ({event.timeZone}) · Click any city to preview its local clock
                      </>
                    )}
                  </p>
                  <div style={{ height: 6, borderRadius: 4, background: 'rgba(127,140,130,0.2)', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${globalWave.progressPercent}%`,
                        height: '100%',
                        background: theme.accent,
                        transition: 'width 0.4s ease',
                      }}
                    />
                  </div>
                  <div className="cd-country-list" style={{ marginTop: 8 }}>
                    {globalWave.zones.slice(0, 12).map(z => {
                      const isLive = z.state === 'celebrating';
                      const isActiveCity = (selectedTimeZone || realSnapshot?.effectiveTimeZone) === z.id;
                      const hrsLeft = Math.max(0, Math.floor(z.remainingMs / 3_600_000));
                      const minsLeft = Math.max(0, Math.floor((z.remainingMs % 3_600_000) / 60_000));
                      const statusText = isLive
                        ? 'Live'
                        : globalWave.isLocalWave
                          ? hrsLeft > 0
                            ? `${hrsLeft}h ${minsLeft}m`
                            : `${minsLeft}m`
                          : z.localTimeFormatted || `${hrsLeft}h ${minsLeft}m`;
                      return (
                        <button
                          key={z.id}
                          type="button"
                          className={`cd-country-item cd-wave-zone-btn ${isActiveCity ? 'is-selected' : ''}`}
                          style={isLive || isActiveCity ? { borderColor: theme.accent } : undefined}
                          title={`${z.city} (${z.id}) · ${z.localTimeFormatted}`}
                          onClick={() => void handleTimeZoneSelection(z.id)}
                        >
                          {z.city} · <strong>{statusText}</strong>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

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
                      <button type="button" className="btn btn-soft btn-sm" onClick={() => onOpenStage(ne.slug || ne.id)}>
                        Open
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Wish Wall with Backend-Enforced Private Groups */}
          {event.participation.allowWishes && (
            <div className="cd-panel cd-wish-wall">
              <div className="cd-panel-head">
                <div>
                  <p className="eyebrow">{activeGroupId ? 'PRIVATE GROUP WISH WALL' : 'WISH WALL'}</p>
                  <h3>
                    {activeGroupId
                      ? groups.find(g => g.id === activeGroupId)?.name || 'Private Group'
                      : 'Leave a celebration message'}
                  </h3>
                </div>
                <div className="row gap-xs center" style={{ flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={() => void handleOpenWishesInMotion()}
                    style={{ borderColor: 'rgba(212,175,55,0.4)', color: '#d4af37' }}
                  >
                    <Sparkles size={12} /> Wishes in Motion
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setSendWishOpen(true)}
                  >
                    <Plus size={12} /> Send a Wish
                  </button>
                  <span className="muted">{wishTotal} approved</span>
                </div>
              </div>

              {/* Group Scope Switcher */}
              <div className="row gap-xs" style={{ flexWrap: 'wrap', marginBottom: 12 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${activeGroupId === '' ? 'btn-primary' : 'btn-soft'}`}
                  onClick={() => setActiveGroupId('')}
                >
                  Global Gathering
                </button>
                {groups.map(g => (
                  <button
                    key={g.id}
                    type="button"
                    className={`btn btn-sm ${activeGroupId === g.id ? 'btn-primary' : 'btn-soft'}`}
                    onClick={() => setActiveGroupId(g.id)}
                  >
                    <Lock size={12} /> {g.name}
                  </button>
                ))}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setShowGroupPanel(p => (p === 'create' ? 'none' : 'create'))}
                >
                  <Plus size={12} /> Create private group
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setShowGroupPanel(p => (p === 'join' ? 'none' : 'join'))}
                >
                  Join with code
                </button>
              </div>

              {activeGroupId && (() => {
                const activeGroup = groups.find(g => g.id === activeGroupId);
                if (!activeGroup) return null;
                return (
                  <div className="cd-subblock" style={{ marginBottom: 12, padding: '8px 12px', borderRadius: 10, background: 'rgba(127,140,130,0.08)' }}>
                    <div className="row between center gap-sm" style={{ flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.84rem' }}>
                        <Lock size={12} /> Private group · Join code: <strong>{activeGroup.joinCode}</strong> · {activeGroup.memberCount} member(s)
                      </span>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={() => {
                          void navigator.clipboard?.writeText(activeGroup.joinCode);
                          onToast(`Copied group join code ${activeGroup.joinCode}.`);
                        }}
                      >
                        <Copy size={12} /> Copy code
                      </button>
                    </div>
                  </div>
                );
              })()}

              {showGroupPanel === 'create' && (
                <form className="cd-join-drawer" style={{ marginBottom: 12 }} onSubmit={handleCreateGroup}>
                  <div className="cd-join-fields">
                    <label>
                      <span>Private group name</span>
                      <input
                        type="text"
                        value={newGroupName}
                        onChange={e => setNewGroupName(e.target.value)}
                        placeholder="e.g. Family Table or College Crew"
                        maxLength={80}
                        required
                      />
                    </label>
                    <label>
                      <span>Note (optional)</span>
                      <input
                        type="text"
                        value={newGroupDesc}
                        onChange={e => setNewGroupDesc(e.target.value)}
                        placeholder="Only members with the join code can read or post here"
                        maxLength={200}
                      />
                    </label>
                  </div>
                  <div className="row gap-sm">
                    <button type="submit" className="btn btn-primary btn-sm" disabled={groupBusy}>
                      {groupBusy ? 'Creating…' : 'Create private group'}
                    </button>
                    <button type="button" className="btn btn-soft btn-sm" onClick={() => setShowGroupPanel('none')}>
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {showGroupPanel === 'join' && (
                <form className="cd-join-drawer" style={{ marginBottom: 12 }} onSubmit={handleJoinGroup}>
                  <div className="row gap-sm center" style={{ flexWrap: 'wrap' }}>
                    <input
                      type="text"
                      value={joinGroupCode}
                      onChange={e => setJoinGroupCode(e.target.value.toUpperCase())}
                      placeholder="Enter 8-character join code"
                      maxLength={24}
                      required
                    />
                    <button type="submit" className="btn btn-primary btn-sm" disabled={groupBusy}>
                      {groupBusy ? 'Joining…' : 'Join group'}
                    </button>
                    <button type="button" className="btn btn-soft btn-sm" onClick={() => setShowGroupPanel('none')}>
                      Cancel
                    </button>
                  </div>
                </form>
              )}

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
                  placeholder={event.wishPrompt || 'Share a hope, blessing, memory, or toast for this celebration…'}
                  maxLength={500}
                  aria-label="Celebration wish message"
                />
                <div className="cd-wish-form-foot">
                  <span className="muted">{wishMessage.length}/500</span>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={wishBusy}>
                    <Send size={14} /> {wishBusy ? 'Posting…' : activeGroupId ? 'Post to private group' : 'Post wish'}
                  </button>
                </div>
              </form>

              {wishes.length === 0 ? (
                <div className="cd-inline-empty">
                  <p>
                    {activeGroupId
                      ? 'No private group wishes yet. Start the conversation for your circle above.'
                      : 'No wishes have been posted yet. Leave the very first celebration wish above.'}
                  </p>
                </div>
              ) : (
                <div className="cd-wish-list">
                  {uniqueWishes.map(w => {
                    const canDelete = isOwner || (w.authorId && w.authorId === currentParticipantId);
                    return (
                      <article key={w.id} className="cd-wish-card">
                        <div className="cd-wish-head">
                          <div>
                            <strong>{w.authorName}</strong>
                            {w.countryCode ? <span className="cd-wish-country"> · {w.countryCode}</span> : null}
                          </div>
                          <div className="row gap-xs">
                            {canDelete && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => void handleDeleteWish(w.id)}
                                aria-label="Delete wish"
                                title="Delete message"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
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
                    );
                  })}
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

      {/* Share & Invitation Modal (portaled to body for clean viewport centering) */}
      {shareOpen &&
        typeof document !== 'undefined' &&
        createPortal(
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
                href={socialShareUrls.whatsapp}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-soft"
                onClick={() => void trackCountdownAnalytics(event.id, 'share')}
              >
                <MessageSquareHeart size={15} /> WhatsApp
              </a>
              <a
                href={socialShareUrls.telegram}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-soft"
                onClick={() => void trackCountdownAnalytics(event.id, 'share')}
              >
                <Send size={15} /> Telegram
              </a>
              <a
                href={socialShareUrls.facebook}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-soft"
                onClick={() => void trackCountdownAnalytics(event.id, 'share')}
              >
                <Share2 size={15} /> Facebook
              </a>
              <a
                href={socialShareUrls.x}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-soft"
                onClick={() => void trackCountdownAnalytics(event.id, 'share')}
              >
                <Share2 size={15} /> X
              </a>
              <a
                href={socialShareUrls.email}
                className="btn btn-soft"
                onClick={() => void trackCountdownAnalytics(event.id, 'share')}
              >
                <Mail size={15} /> Email
              </a>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setShareOpen(false);
                  setAttributedShareOpen(true);
                }}
              >
                <Link2 size={14} /> Tracked referral link
              </button>
              <div className="row gap-xs" style={{ flexWrap: 'wrap' }}>
                <select
                  aria-label="Share card aspect ratio"
                  value={shareCardFormat}
                  onChange={e => setShareCardFormat(e.target.value as ShareCardFormat)}
                  className="cd-stage-top-select"
                >
                  <option value="16:9">16:9 Social</option>
                  <option value="1:1">1:1 Square</option>
                  <option value="9:16">9:16 Story</option>
                </select>
                <button type="button" className="btn btn-soft" onClick={() => handleDownloadShareCard(shareCardFormat)}>
                  <Download size={15} /> Download PNG
                </button>
              </div>
            </div>

            {isOwner && (
              <>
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

                {ownerInvitations.length > 0 && (
                  <div className="cd-subblock" style={{ marginTop: 14 }}>
                    <h4>Active invitation links</h4>
                    <ul className="cd-compact-list">
                      {ownerInvitations.map(inv => {
                        const invUrl = buildCanonicalShareUrl({
                          type: 'countdown',
                          resourceId: event.slug || event.id,
                          inviteToken: inv.token,
                        });
                        return (
                          <li key={inv.token} className="cd-compact-item">
                            <div>
                              <strong>{inv.label || 'Guest Invite'}</strong>
                              <span>
                                {inv.revoked ? 'Revoked' : `${inv.uses}/${inv.maxUses} uses`}
                              </span>
                            </div>
                            <div className="row gap-xs">
                              {!inv.revoked && (
                                <>
                                  <button
                                    type="button"
                                    className="btn btn-soft btn-sm"
                                    onClick={() => {
                                      void navigator.clipboard?.writeText(invUrl);
                                      onToast('Invitation link copied.');
                                    }}
                                  >
                                    <Copy size={12} /> Copy
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => void handleRevokeInvitation(inv.token)}
                                  >
                                    Revoke
                                  </button>
                                </>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
        </div>,
          document.body
        )}

      {showArrivalModal && eventCelebration && (
        <MidnightArrivalExperience
          celebration={eventCelebration}
          initialStage={arrivalInitialStage}
          onMarkSeen={async id => {
            try {
              const { celebration: updated } = await markCelebrationSeen(id, firebaseUid);
              setEventCelebration(updated);
            } catch {
              setEventCelebration(prev => (prev ? { ...prev, seenAt: new Date().toISOString() } : prev));
            }
          }}
          onToggleSave={async (id, saved) => {
            try {
              const { celebration: updated } = await toggleCelebrationSaved(id, saved, firebaseUid);
              setEventCelebration(updated);
              onToast(saved ? 'Saved to your Celebration Keepsakes.' : 'Removed from saved keepsakes.');
            } catch {
              onToast('Could not update saved state right now.');
            }
          }}
          onShare={async cel => {
            const sig = cel.message.branding.signature ? `\n\n— ${cel.message.branding.signature}` : '';
            const text = `${cel.message.heading}\n\n${cel.message.greetingLine}\n\n${cel.message.bodyParagraphs.join('\n\n')}${sig}`;
            const outcome = await triggerNativeShare({ title: cel.message.heading, text, url: shareUrl });
            if (outcome === 'completed') {
              await recordCelebrationShare(cel.id, firebaseUid).catch(() => {});
              onToast('Celebration shared.');
              return;
            }
            if (outcome === 'cancelled') return;
            const copied = await copyTextSafely(`${text}\n\n${shareUrl}`);
            if (copied.ok) {
              await recordCelebrationShare(cel.id, firebaseUid).catch(() => {});
              onToast('Celebration message copied to share.');
            } else {
              onToast(copied.error || 'Could not copy celebration message.');
            }
          }}
          onClose={() => setShowArrivalModal(false)}
        />
      )}

      {wishesInMotionOpen && (
        <WishesInMotionStage
          slides={motionSlides}
          eventTitle={event.title}
          year={2027}
          onClose={() => setWishesInMotionOpen(false)}
          onSaveKeepsake={handleSaveMotionKeepsake}
          onOpenSendWish={() => setSendWishOpen(true)}
          onToast={onToast}
        />
      )}

      {sendWishOpen && (
        <SendAWishModal
          eventId={event.id}
          defaultAuthorName={displayName || defaultDisplayName || ''}
          onClose={() => setSendWishOpen(false)}
          onSubmit={handleSendWishSubmit}
          onToast={onToast}
        />
      )}

      <UniversalShareModal
        open={attributedShareOpen}
        onClose={() => setAttributedShareOpen(false)}
        destination={shareDestination}
        title={event.title}
        participantId={currentParticipantId}
        defaultDisplayName={displayName || defaultDisplayName || ''}
        onToast={onToast}
      />
    </div>
  );
}
