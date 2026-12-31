import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Activity, AlertTriangle, ArrowRight, Bell, BellRing, BookHeart, BriefcaseBusiness, CalendarDays,
  CalendarHeart, Check, CheckCircle2, ChevronRight, Clock3, Cloud,
  CloudOff, Compass, Copy, Crown, Database, Download, Eye, FileDown, FileHeart, FileUp, FolderKanban, Gift, Globe,
  HardDrive, Heart, ImagePlus, Inbox, Info, LayoutDashboard, Link2, LockKeyhole, Mail,
  Menu, MessageSquare, Music2, Palette, Pause, Pencil, Play, Plus, QrCode, Search, Send, Settings, Share2, ShieldCheck,
  Smartphone, Sparkles, Sprout, Star, Trash2, Upload, UserPlus, Users, UsersRound, Volume2, X,
  type LucideIcon
} from 'lucide-react';
import {
  createEmptyWorkspace,
  type Workspace, type Person, type Experience, type Memory, type Occasion,
  type SharedSpace, type CircleContribution, type WrappedEditorMode
} from './data/seed';
import { loadWorkspace, saveWorkspace, eraseWorkspace, requestPersistentStorage, migrateWorkspace } from './lib/localStore';
import {
  buildFragmentLink, readFragmentPayload, isValidPublicExperience, isValidCircleInvite, isSafePublicAudioUrl,
  makeContributionPack, makeSpaceSnapshotPack, isValidPublicWrapped, type PublicExperiencePayload, type PublicWrappedPayload, type CircleInvitePayload
} from './lib/sharing';
import { buildCanonicalShareUrl, copyTextSafely, resolveIncomingShareRef, triggerNativeShare } from './lib/shareEngine';
import { requestLocalNotificationPermission, showLocalNotification } from './lib/localNotifications';
import {
  fetchServerVapidPublicKey,
  getExistingRemotePushSubscription,
  getRemotePushServerStatus,
  isRemotePushSupported,
  subscribeForRemotePush,
  unsubscribeFromRemotePush,
  exportRemotePushSubscription,
} from './lib/remotePush';
import { signPayload, verifySignedPayload } from './lib/cryptoIdentity';
import { decryptPackage, encryptPackage, isEncryptedPackage } from './lib/backupCrypto';
import { clearAllMedia, deleteMediaBlob, getMediaBlob, readFileAsDataUrl, restoreMediaBlob, saveMediaBlob } from './lib/mediaStore';
import {
  MAX_TOTAL_BACKUP_BYTES,
  validateAudioBackupPayloads,
  type AudioBackupPayloadEntry,
} from './audio/services/audio-backup.service';
import {
  countWorkspaceRecords, getDueReminders, getUpcomingMoments, type SearchResult
} from './lib/workspaceAnalytics';
import { auth } from './lib/firebase';
import { pullWorkspaceFromCloud, pushWorkspaceToCloud } from './lib/cloudSync';
import { ErrorBoundary } from './components/ErrorBoundary';
import BackupHealthPanel from './components/BackupHealthPanel';
import CloudSyncPanel from './components/CloudSyncPanel';
import CommandPalette from './components/CommandPalette';
import IntroSplash from './components/IntroSplash';
import PersonDetailModal from './components/PersonDetailModal';
import QrCodeModal from './components/QrCodeModal';
import SoundEffectsPickerModal, { resolvePreviewUrlForHardcodedSound } from './components/SoundEffectsPickerModal';
import ExperienceOnlineAudioModal from './components/ExperienceOnlineAudioModal';
import SoundPlayerBar from './components/SoundPlayerBar';
import { findHardcodedSoundById } from './lib/sound/hardcodedSoundLibrary';
import {
  applyExperienceBgTrack,
  applyExperienceOnlineBgTrack,
  buildExperienceBgTrackValue,
  clampAudioVolume,
  getExperienceBgTrackOptions,
  rampAudioElementVolume,
  updateExperienceBgAudioSettings,
} from './lib/sound/experienceBackgroundAudio';
import {
  blobToDataUrl,
  buildStandaloneExperienceHtml,
  type StandaloneHtmlAudioBundle,
} from './lib/sound/experienceHtmlExport';
import { OnboardingChecklistCard, SystemOnboardingModal } from './components/SystemOnboarding';
import {
  INTRO_SESSION_KEY,
  loadOnboardingState,
  saveOnboardingState,
  shouldAutoOpenOnboarding,
  shouldShowIntroSplash,
  type OnboardingState,
  type OnboardingTargetPage,
} from './lib/onboarding';
import { getLicensedTrackById } from './lib/sound/licensedAudioService';
import { ensureSoundStudioState } from './lib/sound/audioLibraryService';
import type { PendingSoundtrackApply } from './types/soundStudio';
import { trackAppVisit, trackPageView, trackUsageEvent, trackVerifiedUserSignIn } from './lib/usageTracker';

const DirectTransfer = lazy(() => import('./components/DirectTransfer'));
const MemoryLibrary = lazy(() => import('./components/MemoryLibrary'));
const CelebrationEngine = lazy(() => import('./components/CelebrationEngine'));
const CreativeStudio = lazy(() => import('./components/CreativeStudio'));
const LettersJournal = lazy(() => import('./components/LettersJournal'));
const YearReview = lazy(() => import('./components/YearReview'));
const MomentsCalendar = lazy(() => import('./components/MomentsCalendar'));
const BusinessAppreciation = lazy(() => import('./components/BusinessAppreciation'));
const LiveCirclePanel = lazy(() => import('./components/LiveCirclePanel'));
const HostedRsvpLanding = lazy(() => import('./components/HostedRsvpLanding'));
const WrappedStudio = lazy(() => import('./components/WrappedStudio'));
const SharedWrappedPage = lazy(() => import('./components/WrappedStudio').then(m => ({ default: m.SharedWrappedPage })));
const HostedExperienceViewer = lazy(() => import('./components/HostedExperienceViewer'));
const AppreciationCampaignManager = lazy(() => import('./components/AppreciationCampaignManager'));
const CloudMediaSyncPanel = lazy(() => import('./components/CloudMediaSyncPanel'));
const HostedLinksManager = lazy(() => import('./components/HostedLinksManager'));
const SoundStudio = lazy(() => import('./components/SoundStudio'));
const PublicUsageTracker = lazy(() => import('./components/PublicUsageTracker'));
const MyProjectsHub = lazy(() => import('./components/MyProjectsHub'));
import CountdownHomeSection from './components/countdowns/CountdownHomeSection';
const ExploreEventsView = lazy(() => import('./components/countdowns/ExploreEventsView'));

const CinematicCountdownStage = lazy(() => import('./components/countdowns/CinematicCountdownStage'));
const CountdownCreationStudio = lazy(() => import('./components/countdowns/CountdownCreationStudio'));
const MyCountdownsDashboard = lazy(() => import('./components/countdowns/MyCountdownsDashboard'));
const EventAdminConsole = lazy(() => import('./components/countdowns/EventAdminConsole'));
const CelebrationMotionStudio = lazy(() => import('./components/countdowns/CelebrationMotionStudio'));
import CelebrationInbox from './components/countdowns/CelebrationInbox';
import MidnightArrivalExperience from './components/countdowns/MidnightArrivalExperience';
import GlobalArrivalBanner from './components/countdowns/GlobalArrivalBanner';
import type { CelebrationDelivery, CountdownEvent, ScheduledNotificationRecord } from './types/countdown';
import { parseLocalDate } from './lib/calendar';
import { computeCountdownSnapshot, getBrowserTimeZone } from './lib/countdowns/countdownEngine';

import { evaluateDueNotifications } from './lib/countdowns/notificationEngine';
import {
  fetchCelebrationInbox,
  fetchMyCountdowns,
  fetchServerNotifications,
  getAuthoritativeNowMs,
  getOrCreateParticipantId,
  loadNotificationLog,
  loadNotificationPrefs,
  markAllServerNotificationsRead,
  markCelebrationRead,
  markCelebrationSeen,
  recordCelebrationShare,
  saveNotificationLog,
  subscribeAuthoritativeTick,
  syncServerClock,
  toggleCelebrationSaved,
} from './lib/countdowns/countdownClient';
import { subscribeLocalSync, subscribeMineRealtime } from './lib/countdowns/countdownRealtime';

const ViewFallback = () => (
  <div className="loading-state" role="status" aria-live="polite">
    <div className="loader-orbit" />
    <p>Opening view...</p>
  </div>
);

type Page =
  | 'home'
  | 'explore'
  | 'my-countdowns'
  | 'create-countdown'
  | 'countdown-stage'
  | 'countdown-admin'
  | 'motion-library'
  | 'projects'
  | 'wrapped'
  | 'sound-studio'
  | 'appreciation-campaigns'
  | 'create'
  | 'appreciation'
  | 'greetings'
  | 'design'
  | 'people'
  | 'calendar'
  | 'memories'
  | 'circles'
  | 'letters'
  | 'inbox'
  | 'business'
  | 'space'
  | 'admin'
  | 'usage'
  | 'celebrations'
  | 'yearbook';
type Modal = 'experience' | 'person' | 'memory' | 'occasion' | 'circle' | 'letter' | 'campaign' | 'preview' | null;
type FormState = {
  type: string; title: string; recipient: string; message: string; theme: string; date: string;
  group: string; role: string; name: string; email: string; note: string; category: string;
  person: string; birthday: string; circleName: string; description: string; campaignName: string;
  audience: string; color: string;
};
type PassphraseDialog = {
  title: string;
  subtitle: string;
  requireConfirm: boolean;
  confirmLabel: string;
  onSubmit: (passphrase: string) => Promise<void> | void;
};

const navGroups: { label: string; items: { id: Page; label: string; icon: LucideIcon }[] }[] = [
  {
    label: 'MOMENTS TOGETHER',
    items: [
      { id: 'home', label: 'Home & discovery', icon: LayoutDashboard },
      { id: 'explore', label: 'Explore universe', icon: Compass },
      { id: 'my-countdowns', label: 'My countdowns', icon: Clock3 },
      { id: 'create-countdown', label: 'New countdown', icon: CalendarHeart },
      { id: 'motion-library', label: 'Motion library', icon: Sparkles },
      { id: 'inbox', label: 'Inbox', icon: Inbox },
      { id: 'usage', label: 'Public usage', icon: Activity },
    ],
  },
  {
    label: 'CREATE',
    items: [
      { id: 'create', label: 'Create hub', icon: Plus },
      { id: 'wrapped', label: '2026 Wrapped Studio', icon: Sparkles },
      { id: 'sound-studio', label: 'Sound Studio', icon: Music2 },
      { id: 'appreciation', label: 'Appreciation', icon: Heart },
      { id: 'appreciation-campaigns', label: 'Appreciation campaigns', icon: Send },
      { id: 'greetings', label: 'Greetings', icon: Gift },
      { id: 'celebrations', label: 'Celebration engine', icon: CalendarHeart },
      { id: 'design', label: 'Creative studio', icon: Palette },
      { id: 'business', label: 'Business suite', icon: BriefcaseBusiness },
    ],
  },
  {
    label: 'MEMORIES',
    items: [
      { id: 'memories', label: 'Memory library', icon: BookHeart },
      { id: 'calendar', label: 'Moments calendar', icon: CalendarDays },
      { id: 'yearbook', label: 'Year in review', icon: FileHeart },
      { id: 'letters', label: 'Letters & journal', icon: Mail },
    ],
  },
  {
    label: 'MY PROJECTS',
    items: [
      { id: 'projects', label: 'All projects', icon: FolderKanban },
    ],
  },
  {
    label: 'MY CIRCLE',
    items: [
      { id: 'circles', label: 'Our Circle', icon: UsersRound },
      { id: 'people', label: 'My people', icon: Users },
      { id: 'space', label: 'My space & settings', icon: Settings },
      { id: 'countdown-admin', label: 'Event admin', icon: Crown },
      { id: 'admin', label: 'Workspace overview', icon: ShieldCheck },
    ],
  },
];

const pageTitles: Record<Page, string> = {
  home: 'Moments We Count Together',
  explore: 'Explore the Event Universe',
  'my-countdowns': 'My Countdowns',
  'create-countdown': 'Personal Countdown Studio',
  'countdown-stage': 'Celebration Stage',
  'countdown-admin': 'Event Experience Administration',
  'motion-library': 'Celebration Motion Library',
  projects: 'My projects', wrapped: '2026 Wrapped Studio', 'sound-studio': 'Sound Studio', 'appreciation-campaigns': 'My appreciation campaigns', create: 'Create something meaningful', appreciation: 'Appreciation studio',
  greetings: 'Greeting studio', design: 'Design studio', people: 'The people who matter',
  calendar: 'Moments worth remembering', memories: 'Your memory collection', circles: 'My Circle',
  letters: 'Letters to tomorrow', inbox: 'A little something for you', business: 'Business appreciation',
  space: 'Your space, your way', admin: 'Workspace overview', usage: 'Public usage tracker', celebrations: 'Plan a celebration', yearbook: 'Your year in review'
};

const themesList = [
  { id: 'evergreen', label: 'Evergreen' }, { id: 'champagne', label: 'Champagne' },
  { id: 'cranberry', label: 'Cranberry' }, { id: 'midnight', label: 'Midnight' },
  { id: 'linen', label: 'Linen' }, { id: 'terracotta', label: 'Terracotta' }
];

const PERSON_COLORS = ['#21483d', '#8a3540', '#9f6a47', '#3f5a74', '#6d5c7c', '#7c6540'];

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const initialForm = (): FormState => ({
  type: 'appreciation', title: '', recipient: '', message: '', theme: 'evergreen',
  date: todayIso(), group: 'Friends', role: 'Friend',
  name: '', email: '', note: '', category: 'Everyday', person: '', birthday: '',
  circleName: '', description: '', campaignName: '', audience: 'Customers', color: '#21483d'
});

const typeLabel = (type: string) => ({
  appreciation: 'Appreciation', christmas: 'Christmas', birthday: 'Birthday',
  'new-year': 'New Year', 'thank-you': 'Thank you', milestone: 'Milestone', business: 'Business'
}[type] || type);

const formatDate = (value: string) =>
  new Date(value + (value.length === 10 ? 'T12:00:00' : '')).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' });
const uid = (prefix: string) => prefix + '-' + Math.random().toString(36).slice(2, 9);
const coverClass = (theme: string) => 'cover cover-' + (theme || 'linen');

function readSimpleHashParam(key: string): string {
  const hash = window.location.hash.replace(/^#/, '');
  const prefix = `${key}=`;
  if (!hash.startsWith(prefix)) return '';
  return decodeURIComponent(hash.slice(prefix.length).split('&')[0] || '').trim();
}

function avatarStyle(color: string | undefined): { className: string; style?: { background: string; color: string } } {
  if (color && color.startsWith('#')) {
    return { className: 'avatar', style: { background: color, color: '#fffdf7' } };
  }
  return { className: `avatar avatar-${color || 'sage'}` };
}

function App() {
  const [hashTick, setHashTick] = useState(0);
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    trackAppVisit();
    const onNavEvent = () => setHashTick(t => t + 1);
    window.addEventListener('hashchange', onNavEvent);
    window.addEventListener('popstate', onNavEvent);
    const unsub = onAuthStateChanged(auth, current => {
      setUser(current);
      if (current?.uid && current.emailVerified) {
        trackVerifiedUserSignIn(current.uid, current.emailVerified);
      }
    });
    return () => {
      window.removeEventListener('hashchange', onNavEvent);
      window.removeEventListener('popstate', onNavEvent);
      unsub();
    };
  }, []);

  const route = useMemo(() => {
    void hashTick;
    const pathname = (typeof window !== 'undefined' ? window.location.pathname.replace(/\/+$/, '') : '') || '/';
    const searchParams = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
    const rawHash = (typeof window !== 'undefined' ? window.location.hash.replace(/^#/, '') : '');

    // 1. Fragment payloads
    const publicValue = readFragmentPayload<unknown>('share');
    if (isValidPublicWrapped(publicValue)) return { kind: 'wrapped-share' as const, wrapped: publicValue };
    if (isValidPublicExperience(publicValue)) return { kind: 'share' as const, share: publicValue };
    const inviteValue = readFragmentPayload<unknown>('invite');
    if (isValidCircleInvite(inviteValue)) return { kind: 'invite' as const, invite: inviteValue };

    // 2. Ref Token from path (/s/:refToken), query (?ref=...), or hash (#...&ref=...)
    const sMatch = pathname.match(/^\/s\/([^/?#]+)$/i);
    const refFromPath = sMatch ? decodeURIComponent(sMatch[1]).trim() : '';
    const refMatch = rawHash.match(/(?:^|&)ref=([^&]+)/);
    const refFromHash = refMatch ? decodeURIComponent(refMatch[1]).trim() : '';
    const refToken = refFromPath || (searchParams.get('ref') || '').trim() || refFromHash;

    // 3. Hosted experiences (/hosted/:id, /h/:id, #hosted=..., ?hosted=...)
    const hostedPathMatch = pathname.match(/^\/(?:hosted|h)\/([^/?#]+)$/i);
    const hostedId =
      (hostedPathMatch ? decodeURIComponent(hostedPathMatch[1]).trim() : '') ||
      readSimpleHashParam('hosted') ||
      (searchParams.get('hosted') || '').trim();
    if (hostedId && /^[a-zA-Z0-9_-]{4,128}$/.test(hostedId)) return { kind: 'hosted' as const, hostedId, refToken };

    // 4. RSVP landing (/rsvp/:id, /r/:id, #rsvp=..., ?rsvp=...)
    const rsvpPathMatch = pathname.match(/^\/(?:rsvp|r)\/([^/?#]+)$/i);
    const rsvpId =
      (rsvpPathMatch ? decodeURIComponent(rsvpPathMatch[1]).trim() : '') ||
      readSimpleHashParam('rsvp') ||
      (searchParams.get('rsvp') || '').trim();
    if (rsvpId && /^[a-zA-Z0-9_-]{3,128}$/.test(rsvpId)) return { kind: 'rsvp' as const, rsvpId, refToken };

    // 5. Live Circle (/circle/:id, /live-circle/:id, #live-circle=..., ?live-circle=...)
    const circlePathMatch = pathname.match(/^\/(?:circle|live-circle)\/([^/?#]+)$/i);
    const liveCircleId =
      (circlePathMatch ? decodeURIComponent(circlePathMatch[1]).trim() : '') ||
      readSimpleHashParam('live-circle') ||
      readSimpleHashParam('circle') ||
      (searchParams.get('live-circle') || searchParams.get('circle') || '').trim();

    // 6. Countdowns & Celebrations
    // Matches /e/:id, /c/:id, /countdown/:id, /countdowns/:id, /stage/:id, /stages/:id, /celebration/:id, /celebrations/:id, /events/:id
    const countdownPathMatch = pathname.match(/^\/(?:e|c|countdowns?|stages?|celebrations?|events)\/([^/?#]+)$/i);
    const directSlugOrId = countdownPathMatch ? decodeURIComponent(countdownPathMatch[1]).trim() : '';
    const specialSlugMatch = pathname.match(/^\/(new-year-2027|midnight-2027|countdown-2027|2027|newyear2027)$/i);
    const specialSlug = specialSlugMatch ? 'gen-new-year-2027' : '';
    const queryCountdownId = (searchParams.get('countdown') || searchParams.get('stage') || searchParams.get('event') || '').trim();
    const countdownHashId = readSimpleHashParam('countdown') || readSimpleHashParam('stage');

    const inviteMatch = rawHash.match(/(?:^|&)invite=([^&]+)/);
    const hashInvite = inviteMatch ? decodeURIComponent(inviteMatch[1]).trim() : '';
    const queryInvite = (searchParams.get('invite') || '').trim();
    const countdownInviteToken = hashInvite || queryInvite;

    const resolvedCountdownId = countdownHashId || directSlugOrId || specialSlug || queryCountdownId;

    // 7. Top-level section pages
    const cleanHashKey = rawHash.split('&')[0].trim().toLowerCase();
    const pathSegment = pathname.replace(/^\/+/, '').split('/')[0].toLowerCase();
    const candidate = pathSegment || cleanHashKey;

    let initialSectionPage: Page | '' = '';
    if (candidate === 'explore' || candidate === 'countdowns' || candidate === 'celebrations') initialSectionPage = 'explore';
    else if (candidate === 'inbox' || candidate === 'celebrations') initialSectionPage = 'inbox';
    else if (candidate === 'my-countdowns' || candidate === 'mycountdowns') initialSectionPage = 'my-countdowns';
    else if (candidate === 'create-countdown' || candidate === 'new-countdown') initialSectionPage = 'create-countdown';
    else if (candidate === 'motion-library' || candidate === 'motions') initialSectionPage = 'motion-library';
    else if (candidate === 'countdown-admin') initialSectionPage = 'countdown-admin';
    else if (candidate === 'projects') initialSectionPage = 'projects';
    else if (candidate === 'wrapped') initialSectionPage = 'wrapped';
    else if (candidate === 'sound-studio' || candidate === 'audio') initialSectionPage = 'sound-studio';
    else if (candidate === 'appreciation-campaigns' || candidate === 'campaigns' || cleanHashKey.startsWith('campaign=')) initialSectionPage = 'appreciation-campaigns';
    else if (candidate === 'create') initialSectionPage = 'create';
    else if (candidate === 'appreciation') initialSectionPage = 'appreciation';
    else if (candidate === 'greetings' || candidate === 'events' || cleanHashKey.startsWith('guestbook=')) initialSectionPage = 'greetings';
    else if (candidate === 'design') initialSectionPage = 'design';
    else if (candidate === 'people' || cleanHashKey.startsWith('profile=')) initialSectionPage = 'people';
    else if (candidate === 'calendar') initialSectionPage = 'calendar';
    else if (candidate === 'memories' || cleanHashKey.startsWith('album=')) initialSectionPage = 'memories';
    else if (candidate === 'circles') initialSectionPage = 'circles';
    else if (candidate === 'letters') initialSectionPage = 'letters';
    else if (candidate === 'business') initialSectionPage = 'business';
    else if (candidate === 'space') initialSectionPage = 'space';
    else if (candidate === 'admin') initialSectionPage = 'admin';
    else if (candidate === 'usage') initialSectionPage = 'usage';
    else if (candidate === 'yearbook') initialSectionPage = 'yearbook';

    return {
      kind: 'app' as const,
      liveCircleId,
      countdownId:
        resolvedCountdownId && /^[a-zA-Z0-9_-]{2,128}$/.test(resolvedCountdownId) ? resolvedCountdownId : '',
      countdownInviteToken,
      initialSectionPage,
      refToken,
    };
  }, [hashTick]);

  const clearHash = () => {
    window.history.replaceState(null, '', '/');
    setHashTick(t => t + 1);
  };

  if (route.kind === 'hosted') return <ErrorBoundary><Suspense fallback={<ViewFallback />}><HostedExperienceViewer shareId={route.hostedId} onExit={clearHash} /></Suspense></ErrorBoundary>;
  if (route.kind === 'wrapped-share') return <ErrorBoundary><Suspense fallback={<ViewFallback />}><SharedWrappedPage wrapped={route.wrapped as PublicWrappedPayload} /></Suspense></ErrorBoundary>;
  if (route.kind === 'share') return <PublicSharePage share={route.share} />;
  if (route.kind === 'invite') return <InviteLanding invite={route.invite} />;
  if (route.kind === 'rsvp') return <ErrorBoundary><Suspense fallback={<ViewFallback />}><HostedRsvpLanding celebrationId={route.rsvpId} user={user} onExit={clearHash} /></Suspense></ErrorBoundary>;
  return (
    <WorkspaceApp
      user={user}
      initialLiveCircleId={route.liveCircleId}
      initialCountdownId={route.countdownId}
      initialCountdownInviteToken={route.countdownInviteToken}
      initialSectionPage={route.initialSectionPage}
      initialRefToken={route.refToken}
      onClearLiveCircleHash={clearHash}
    />
  );
}

function PublicSharePage({ share }: { share: PublicExperiencePayload }) {
  const [copied, setCopied] = useState(false);
  const [bgPlaying, setBgPlaying] = useState(false);
  const [sfxPlaying, setSfxPlaying] = useState(false);
  const [bgVol, setBgVol] = useState(() => clampAudioVolume(share.backgroundTrackVolume, 0.48));
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const bgAudioRef = useRef<HTMLAudioElement | null>(null);
  const bgUrlRef = useRef<string | null>(null);
  const bgRampCancelRef = useRef<(() => void) | null>(null);
  const sfxAudioRef = useRef<HTMLAudioElement | null>(null);
  const sfxUrlRef = useRef<string | null>(null);

  const hasSharedBg = Boolean(
    (share.backgroundTrackSource === 'online' && isSafePublicAudioUrl(share.backgroundTrackUrl)) ||
    (share.backgroundTrackId && findHardcodedSoundById(share.backgroundTrackId))
  );
  const hasSharedSfx = Boolean(share.soundEffectId && findHardcodedSoundById(share.soundEffectId));
  const useFade = share.backgroundTrackFade !== false;

  const stopSharedBg = useCallback((immediate = false) => {
    if (bgRampCancelRef.current) {
      bgRampCancelRef.current();
      bgRampCancelRef.current = null;
    }
    const audio = bgAudioRef.current;
    if (!audio) {
      setBgPlaying(false);
      return;
    }
    const finalize = () => {
      audio.pause();
      audio.src = '';
      if (bgUrlRef.current) {
        try { URL.revokeObjectURL(bgUrlRef.current); } catch { /* ignore */ }
        bgUrlRef.current = null;
      }
      setBgPlaying(false);
    };
    if (!immediate && useFade && !audio.paused && audio.volume > 0.02) {
      bgRampCancelRef.current = rampAudioElementVolume(audio, audio.volume, 0, 380, finalize);
    } else {
      finalize();
    }
  }, [useFade]);

  const startSharedBg = useCallback(() => {
    if (!hasSharedBg) return;
    if (bgRampCancelRef.current) {
      bgRampCancelRef.current();
      bgRampCancelRef.current = null;
    }
    let playableUrl = '';
    let shouldRevoke = false;
    if (share.backgroundTrackSource === 'online' && isSafePublicAudioUrl(share.backgroundTrackUrl)) {
      playableUrl = share.backgroundTrackUrl!;
    } else if (share.backgroundTrackId) {
      const entry = findHardcodedSoundById(share.backgroundTrackId);
      const resolved = entry ? resolvePreviewUrlForHardcodedSound(entry) : null;
      if (resolved) {
        playableUrl = resolved.url;
        shouldRevoke = resolved.revokeAfter;
      }
    }
    if (!playableUrl) return;
    if (bgUrlRef.current) {
      try { URL.revokeObjectURL(bgUrlRef.current); } catch { /* ignore */ }
      bgUrlRef.current = null;
    }
    if (shouldRevoke) bgUrlRef.current = playableUrl;
    const audio = bgAudioRef.current || new Audio();
    bgAudioRef.current = audio;
    audio.src = playableUrl;
    audio.loop = true;
    audio.volume = useFade ? 0.02 : bgVol;
    audio.onerror = () => stopSharedBg(true);
    setAutoplayBlocked(false);
    void audio.play().then(() => {
      setBgPlaying(true);
      if (useFade) {
        bgRampCancelRef.current = rampAudioElementVolume(audio, 0.02, bgVol, 650);
      }
    }).catch(() => {
      setBgPlaying(false);
      setAutoplayBlocked(true);
    });
  }, [bgVol, hasSharedBg, share.backgroundTrackId, share.backgroundTrackSource, share.backgroundTrackUrl, stopSharedBg, useFade]);

  const toggleSharedBg = () => {
    if (bgPlaying) stopSharedBg(false);
    else startSharedBg();
  };

  const playSharedSfx = () => {
    if (!share.soundEffectId) return;
    const entry = findHardcodedSoundById(share.soundEffectId);
    const resolved = entry ? resolvePreviewUrlForHardcodedSound(entry) : null;
    if (!resolved) return;
    if (sfxUrlRef.current) {
      try { URL.revokeObjectURL(sfxUrlRef.current); } catch { /* ignore */ }
      sfxUrlRef.current = null;
    }
    if (resolved.revokeAfter) sfxUrlRef.current = resolved.url;
    const audio = sfxAudioRef.current || new Audio();
    sfxAudioRef.current = audio;
    audio.src = resolved.url;
    audio.volume = clampAudioVolume(share.soundEffectVolume, 0.72);
    audio.onended = () => setSfxPlaying(false);
    audio.onerror = () => setSfxPlaying(false);
    setSfxPlaying(true);
    void audio.play().catch(() => setSfxPlaying(false));
  };

  useEffect(() => {
    if (bgAudioRef.current && bgPlaying) {
      bgAudioRef.current.volume = bgVol;
    }
  }, [bgPlaying, bgVol]);

  useEffect(() => {
    if (share.backgroundTrackAutoplay && hasSharedBg) {
      startSharedBg();
    }
    return () => {
      stopSharedBg(true);
      if (sfxAudioRef.current) {
        sfxAudioRef.current.pause();
        sfxAudioRef.current.src = '';
      }
      if (sfxUrlRef.current) {
        try { URL.revokeObjectURL(sfxUrlRef.current); } catch { /* ignore */ }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copyCurrentLink = async () => {
    const res = await copyTextSafely(window.location.href);
    if (res.ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } else {
      setCopied(false);
    }
  };
  return (
    <main className="public-share-shell">
      <header className="public-share-brand">
        <span className="brand-mark">✳</span>
        <div>
          <strong>a year <em>of</em> us</strong>
          <small>EVERY MOMENT. EVERY PERSON.</small>
        </div>
      </header>
      <article className={`${coverClass(share.theme)} public-share-card`}>
        <span className="cover-label">A YEAR OF US · {share.experienceType.toUpperCase()}</span>
        <span className="preview-recipient">FOR {share.recipient.toUpperCase()}</span>
        <h1>{share.title}</h1>
        <p>{share.message}</p>
        <span className="cover-foot">SHARED WITH APPRECIATION</span>
      </article>
      {(hasSharedBg || hasSharedSfx) && (
        <section className="public-share-audio" aria-label="Shared keepsake audio">
          <div className="public-share-audio-row">
            {hasSharedBg && (
              <>
                <button type="button" className={bgPlaying ? 'btn btn-gold' : 'btn btn-dark'} onClick={toggleSharedBg}>
                  {bgPlaying ? <><Pause size={15} /> Pause music</> : <><Play size={15} /> Play music</>}
                </button>
                <span className="public-share-audio-title">
                  <Music2 size={14} aria-hidden="true" /> {share.backgroundTrackTitle || 'Background music'}
                </span>
                <label className="public-share-vol">
                  <span>Vol</span>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={Math.round(bgVol * 100)}
                    onChange={e => setBgVol(clampAudioVolume(Number(e.target.value) / 100, 0.48))}
                    aria-label="Keepsake music volume"
                  />
                  <span>{Math.round(bgVol * 100)}%</span>
                </label>
              </>
            )}
            {hasSharedSfx && (
              <button type="button" className="btn btn-outline" onClick={playSharedSfx}>
                <Volume2 size={15} /> {sfxPlaying ? 'Playing effect…' : (share.soundEffectTitle || 'Play sound effect')}
              </button>
            )}
          </div>
          {autoplayBlocked && (
            <p className="public-share-audio-meta">Tap “Play music” above to listen to the keepsake soundtrack.</p>
          )}
          {share.backgroundTrackAttribution && (
            <p className="public-share-audio-meta">{share.backgroundTrackAttribution}</p>
          )}
        </section>
      )}
      <p className="public-share-note">A personal keepsake shared through A Year of Us. This page contains only what is in the link; it does not expose the sender’s private workspace.</p>
      <div className="public-share-actions">
        <button className="btn btn-dark" onClick={copyCurrentLink}><Copy size={15} />{copied ? 'Link copied' : 'Copy this link'}</button>
        <a className="btn btn-outline" href="/">Explore A Year of Us <ArrowRight size={15} /></a>
      </div>
      <footer className="public-share-footer">A personal project in collaboration with <strong>The TechSpace</strong></footer>
    </main>
  );
}

function InviteLanding({ invite }: { invite: CircleInvitePayload }) {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [memberName, setMemberName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [signatureState, setSignatureState] = useState<'checking' | 'verified' | 'legacy' | 'invalid'>('checking');
  useEffect(() => {
    loadWorkspace()
      .then(saved => setWorkspace(saved || createEmptyWorkspace()))
      .catch(error => setMessage(error instanceof Error ? error.message : 'Could not open local workspace.'));
    if (invite.signature && invite.signer) {
      verifySignedPayload(invite).then(result => setSignatureState(result.valid ? 'verified' : 'invalid')).catch(() => setSignatureState('invalid'));
    } else setSignatureState('legacy');
  }, [invite]);
  const acceptInvite = async () => {
    if (!workspace || !memberName.trim()) return setMessage('Add your name to join this shared space.');
    if (workspace.sharedSpaces.some(space => space.id === invite.circleId)) {
      setMessage('This shared space is already in your workspace. Open A Year of Us to continue.');
      return;
    }
    const now = new Date().toISOString();
    const localMemberId = uid('member');
    const circle = workspace.circles.find(item => item.id === invite.circleId);
    const sharedSpace: SharedSpace = {
      id: invite.circleId, circleId: invite.circleId, name: invite.name, description: invite.description,
      theme: invite.theme, ownerName: invite.ownerName, role: invite.role, localMemberId,
      members: [
        { id: `owner-${invite.circleId}`, name: invite.ownerName, role: 'owner', joinedAt: invite.issuedAt },
        { id: localMemberId, name: memberName.trim(), role: invite.role, joinedAt: now },
      ],
      contributions: [], createdAt: now, updatedAt: now,
    };
    const next: Workspace = {
      ...workspace,
      sharedSpaces: [...workspace.sharedSpaces, sharedSpace],
      circles: circle ? workspace.circles : [{
        id: invite.circleId, name: invite.name, description: invite.description,
        members: 2, contributions: 0, status: 'Joined · offline collaboration', theme: invite.theme, demo: false,
      }, ...workspace.circles],
    };
    setBusy(true);
    try {
      await saveWorkspace(next);
      window.history.replaceState(null, '', '/');
      window.location.reload();
    } catch {
      setBusy(false);
      setMessage('Could not save this invitation on this device. Check browser storage and try again.');
    }
  };
  return (
    <main className="invite-shell">
      <div className="invite-card">
        <div className="invite-mark"><UsersRound size={25} /></div>
        <span className="eyebrow-small">YOU HAVE BEEN INVITED</span>
        <h1>Join {invite.name}</h1>
        <p>{invite.description || 'A shared space for the people and moments that matter.'}</p>
        <div className="invite-meta">
          <span><Crown size={14} /> Hosted by {invite.ownerName}</span>
          <span>{invite.role === 'viewer' ? <Eye size={14} /> : <MessageSquare size={14} />} {invite.role === 'viewer' ? 'View access' : 'Can contribute'}</span>
        </div>
        <label className="invite-name-label">Your display name<input value={memberName} onChange={event => setMemberName(event.target.value)} placeholder="Enter your name" maxLength={80} /></label>
        <button className="btn btn-dark invite-accept" disabled={!workspace || busy || signatureState === 'checking' || signatureState === 'invalid'} onClick={acceptInvite}>
          {busy ? 'Joining…' : 'Accept invitation'} <ArrowRight size={15} />
        </button>
        {message && <p className="invite-message" role="status">{message}</p>}
        {signatureState === 'verified' && <p className="signature-status verified">Signed invitation verified. Fingerprint: {invite.signer?.fingerprint}</p>}
        {signatureState === 'legacy' && <p className="signature-status">Older unsigned invitation. Confirm the sender directly before joining.</p>}
        {signatureState === 'invalid' && <p className="signature-status invalid">This invitation signature is invalid. Do not join from this link.</p>}
        <p className="invite-disclaimer"><LockKeyhole size={13} /> A valid signature detects changes and proves control of the included key; it does not verify a real-world identity.</p>
        <a href="/" className="invite-back">Open my own A Year of Us workspace</a>
      </div>
    </main>
  );
}

function WorkspaceApp({
  user,
  initialLiveCircleId,
  initialCountdownId,
  initialCountdownInviteToken,
  initialSectionPage,
  initialRefToken,
  onClearLiveCircleHash,
}: {
  user: User | null;
  initialLiveCircleId: string;
  initialCountdownId: string;
  initialCountdownInviteToken: string;
  initialSectionPage: Page | '';
  initialRefToken?: string;
  onClearLiveCircleHash: () => void;
}) {
  const [data, setData] = useState<Workspace | null>(null);
  const [storageError, setStorageError] = useState('');
  const [activePersonId, setActivePersonId] = useState('');
  const [editingExperienceId, setEditingExperienceId] = useState('');
  const [detailPersonId, setDetailPersonId] = useState('');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [page, setPage] = useState<Page>(
    initialCountdownId
      ? 'countdown-stage'
      : initialLiveCircleId
        ? 'circles'
        : initialSectionPage || 'home'
  );
  const [activeCountdownId, setActiveCountdownId] = useState<string>(initialCountdownId);
  const [activeCountdownInvite, setActiveCountdownInvite] = useState<string>(initialCountdownInviteToken);
  const [editingCountdown, setEditingCountdown] = useState<CountdownEvent | null>(null);
  const [adminCreateGeneralMode, setAdminCreateGeneralMode] = useState(false);
  const [explorePresetCategory, setExplorePresetCategory] = useState<string | undefined>(undefined);
  const [modal, setModal] = useState<Modal>(null);

  // Sync browser Back/Forward, deep-link /e/:slug, #countdown=, #live-circle=, and section hashes without reload
  useEffect(() => {
    if (initialCountdownId) {
      setActiveCountdownId(initialCountdownId);
      setActiveCountdownInvite(initialCountdownInviteToken);
      setPage('countdown-stage');
      return;
    }
    if (initialLiveCircleId) {
      setPage('circles');
      return;
    }
    if (initialSectionPage) {
      setPage(initialSectionPage);
      return;
    }
    setActiveCountdownId('');
    setActiveCountdownInvite('');
    setPage(prev => (prev === 'countdown-stage' ? 'home' : prev));
  }, [initialCountdownId, initialCountdownInviteToken, initialLiveCircleId, initialSectionPage]);
  const [active, setActive] = useState<Experience | null>(null);
  const [sfxPickerExp, setSfxPickerExp] = useState<Experience | null>(null);
  const [playingExpSfxId, setPlayingExpSfxId] = useState('');
  const expSfxAudioRef = useRef<HTMLAudioElement | null>(null);
  const expSfxTempUrlRef = useRef<string | null>(null);

  const stopExperienceSfx = useCallback(() => {
    if (expSfxAudioRef.current) {
      expSfxAudioRef.current.pause();
      expSfxAudioRef.current.src = '';
    }
    if (expSfxTempUrlRef.current) {
      try { URL.revokeObjectURL(expSfxTempUrlRef.current); } catch { /* ignore */ }
      expSfxTempUrlRef.current = null;
    }
    setPlayingExpSfxId('');
  }, []);

  const toggleExperienceSfx = useCallback((item: Experience) => {
    if (!item.soundEffectId) return;
    if (playingExpSfxId === item.id) {
      stopExperienceSfx();
      return;
    }
    stopExperienceSfx();
    const entry = findHardcodedSoundById(item.soundEffectId);
    if (!entry) return;
    try {
      const resolved = resolvePreviewUrlForHardcodedSound(entry);
      if (!resolved) return;
      if (resolved.revokeAfter) expSfxTempUrlRef.current = resolved.url;
      const audio = expSfxAudioRef.current || new Audio();
      expSfxAudioRef.current = audio;
      audio.src = resolved.url;
      audio.volume = Math.max(0.1, Math.min(1, item.soundEffectVolume ?? 0.72));
      audio.onended = () => setPlayingExpSfxId('');
      audio.onerror = () => stopExperienceSfx();
      setPlayingExpSfxId(item.id);
      void audio.play().catch(() => stopExperienceSfx());
    } catch {
      stopExperienceSfx();
    }
  }, [playingExpSfxId, stopExperienceSfx]);

  const [onlinePickerExp, setOnlinePickerExp] = useState<Experience | null>(null);
  const [playingExpBgId, setPlayingExpBgId] = useState('');
  const expBgAudioRef = useRef<HTMLAudioElement | null>(null);
  const expBgTempUrlRef = useRef<string | null>(null);
  const expBgRampCancelRef = useRef<(() => void) | null>(null);

  const stopExperienceBgTrack = useCallback((fadeOut = false) => {
    if (expBgRampCancelRef.current) {
      expBgRampCancelRef.current();
      expBgRampCancelRef.current = null;
    }
    const audio = expBgAudioRef.current;
    const finalize = () => {
      if (audio) {
        audio.pause();
        audio.src = '';
      }
      if (expBgTempUrlRef.current) {
        try { URL.revokeObjectURL(expBgTempUrlRef.current); } catch { /* ignore */ }
        expBgTempUrlRef.current = null;
      }
      setPlayingExpBgId('');
    };
    if (fadeOut && audio && !audio.paused && audio.volume > 0.02) {
      expBgRampCancelRef.current = rampAudioElementVolume(audio, audio.volume, 0, 380, finalize);
    } else {
      finalize();
    }
  }, []);

  useEffect(() => () => {
    stopExperienceSfx();
    stopExperienceBgTrack(false);
  }, [stopExperienceSfx, stopExperienceBgTrack]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [toast, setToast] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const [installPrompt, setInstallPrompt] = useState<{ prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> } | null>(null);
  const [installDismissed, setInstallDismissed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [form, setForm] = useState<FormState>(initialForm);
  const [photo, setPhoto] = useState('');
  const [activeSpaceId, setActiveSpaceId] = useState('');
  const [contributionAuthor, setContributionAuthor] = useState('');
  const [contributionTitle, setContributionTitle] = useState('');
  const [contributionMessage, setContributionMessage] = useState('');
  const [remotePushSubscribed, setRemotePushSubscribed] = useState(false);
  const [remotePushBusy, setRemotePushBusy] = useState(false);
  const [serverVapidReady, setServerVapidReady] = useState(false);
  const [celebrations, setCelebrations] = useState<CelebrationDelivery[]>([]);
  const [celebrationsOffline, setCelebrationsOffline] = useState(false);
  const [serverNotifications, setServerNotifications] = useState<ScheduledNotificationRecord[]>([]);
  const [activeArrivalCelebration, setActiveArrivalCelebration] = useState<CelebrationDelivery | null>(null);
  const [arrivalInitialStage, setArrivalInitialStage] = useState<'complete' | 'message'>('complete');
  const [dismissedBannerIds, setDismissedBannerIds] = useState<string[]>([]);
  const [cloudSyncing, setCloudSyncing] = useState(false);

  // Deep-link focus states for CommandPalette & PersonDetailModal
  const [focusMemoryId, setFocusMemoryId] = useState('');
  const [focusCelebrationId, setFocusCelebrationId] = useState('');
  const [focusDesignId, setFocusDesignId] = useState('');
  const [focusOccasionId, setFocusOccasionId] = useState('');
  const [focusCampaignId, setFocusCampaignId] = useState('');
  const [focusWrappedProject, setFocusWrappedProject] = useState<{ id: string; mode?: WrappedEditorMode } | null>(null);
  const [lettersInitialTab, setLettersInitialTab] = useState<'letters' | 'journal'>('letters');
  const [prefillMemoryPerson, setPrefillMemoryPerson] = useState('');
  const [prefillLetterRecipient, setPrefillLetterRecipient] = useState('');

  // Experience quick QR modal state
  const [experienceQr, setExperienceQr] = useState<{ title: string; recipient: string; url: string } | null>(null);

  // In-app masked passphrase dialog (replaces window.prompt)
  const [passphraseDialog, setPassphraseDialog] = useState<PassphraseDialog | null>(null);
  const [passInput, setPassInput] = useState('');
  const [passConfirm, setPassConfirm] = useState('');
  const [passError, setPassError] = useState('');
  const [passBusy, setPassBusy] = useState(false);
  const [pendingSoundtrack, setPendingSoundtrack] = useState<PendingSoundtrackApply | null>(null);
  const [onboardingState, setOnboardingState] = useState<OnboardingState>(() => loadOnboardingState());
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(() => {
    if (initialCountdownId) return false;
    const initial = loadOnboardingState();
    return shouldAutoOpenOnboarding(initial, typeof window !== 'undefined' ? window.location.search : '');
  });
  const [introOpen, setIntroOpen] = useState<boolean>(() => {
    if (initialCountdownId) return false;
    if (typeof window === 'undefined') return false;
    let seen = false;
    try {
      seen = window.sessionStorage.getItem(INTRO_SESSION_KEY) === '1';
    } catch {
      seen = false;
    }
    return shouldShowIntroSplash(window.location.search, seen);
  });
  const [introReplayKey, setIntroReplayKey] = useState(0);

  const dataRef = useRef<Workspace | null>(null);
  dataRef.current = data;
  const photoRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const contributionImportRef = useRef<HTMLInputElement>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const skipBroadcastRef = useRef(false);

  const notify = useCallback((message: string) => setToast(message), []);

  useEffect(() => {
    if (initialLiveCircleId) setPage('circles');
  }, [initialLiveCircleId]);

  useEffect(() => {
    if (initialCountdownId) {
      setActiveCountdownId(initialCountdownId);
      setActiveCountdownInvite(initialCountdownInviteToken);
      setPage('countdown-stage');
    }
  }, [initialCountdownId, initialCountdownInviteToken]);

  // Background Countdown Moments Milestone Notification Evaluator (synchronized & event-reactive)
  useEffect(() => {
    let active = true;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let tickCount = 0;

    const evaluate = async () => {
      try {
        const prefs = loadNotificationPrefs();
        if (!prefs.enabled) return;
        await syncServerClock();
        const mine = await fetchMyCountdowns(user?.uid || null);
        if (!active) return;
        const tracked = [...mine.created, ...mine.joined];
        if (tracked.length === 0) return;
        const now = getAuthoritativeNowMs();
        const tz = getBrowserTimeZone();
        const existingLog = loadNotificationLog();
        const existingKeys = new Set(existingLog.map(n => n.deliveryKey));
        const newlyDue = tracked.flatMap(ev => {
          const snap = computeCountdownSnapshot(ev, now, tz);
          return evaluateDueNotifications({
            event: ev,
            snapshot: snap,
            prefs,
            existingDeliveryKeys: existingKeys,
            nowMs: now,
          });
        });
        if (newlyDue.length > 0) {
          saveNotificationLog([...newlyDue, ...existingLog]);
          for (const rec of newlyDue) {
            if (rec.status === 'delivered') {
              if (prefs.channels.browserPush) {
                void showLocalNotification(rec.headline, rec.body, rec.deliveryKey);
              }
              notify(`${rec.headline} — ${rec.body}`);
            }
          }
        }
      } catch {
        // Non-blocking background evaluator
      }
    };

    const scheduleEvaluate = (delayMs = 250) => {
      if (debounceTimer !== null) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        if (active) void evaluate();
      }, delayMs);
    };

    void evaluate();

    const unsubTick = subscribeAuthoritativeTick(() => {
      tickCount += 1;
      if (tickCount >= 60) {
        tickCount = 0;
        void evaluate();
      }
    });

    const participantId = getOrCreateParticipantId(user?.uid || null);
    const refreshCelebrationInbox = async () => {
      try {
        const [inbox, notifs] = await Promise.all([
          fetchCelebrationInbox(user?.uid || null),
          fetchServerNotifications(user?.uid || null),
        ]);
        if (!active) return;
        setCelebrations(inbox.celebrations || []);
        setCelebrationsOffline(Boolean(inbox.offlineFallback));
        setServerNotifications(notifs.notifications || []);
      } catch {
        // ignore offline errors
      }
    };
    void refreshCelebrationInbox();

    const unsubMine = subscribeMineRealtime(
      participantId,
      msg => {
        if (
          msg.type === 'event:updated' ||
          msg.type === 'event:deleted' ||
          msg.type === 'catalog:synced'
        ) {
          scheduleEvaluate(250);
        }
        if (msg.type === 'celebration:arrived' && msg.celebration) {
          const cel = msg.celebration as CelebrationDelivery;
          setCelebrations(prev => {
            const exists = prev.some(c => c.id === cel.id);
            return exists ? prev.map(c => (c.id === cel.id ? cel : c)) : [cel, ...prev];
          });
          notify(`${cel.message.heading} — Saved in your Celebration Inbox.`);
        }
        if (msg.type === 'celebration:updated' && msg.celebration) {
          const cel = msg.celebration as CelebrationDelivery;
          setCelebrations(prev => prev.map(c => (c.id === cel.id ? cel : c)));
        }
        if (msg.type === 'notification:received') {
          void refreshCelebrationInbox();
        }
      },
      () => {
        scheduleEvaluate(250);
        void refreshCelebrationInbox();
      }
    );

    const onSwMessage = (ev: MessageEvent) => {
      const msgData = ev.data as { type?: string } | null;
      if (msgData?.type === 'AYOU_PUSH_RECEIVED' || msgData?.type === 'AYOU_NOTIFICATION_CLICK') {
        void refreshCelebrationInbox();
      }
    };
    navigator.serviceWorker?.addEventListener('message', onSwMessage);

    const unsubLocal = subscribeLocalSync(sig => {
      if (
        sig.kind === 'notif-prefs' ||
        sig.kind === 'mine-dirty' ||
        sig.kind === 'event-updated' ||
        sig.kind === 'event-deleted'
      ) {
        scheduleEvaluate(250);
      }
    });

    return () => {
      active = false;
      unsubTick();
      unsubMine();
      unsubLocal();
      navigator.serviceWorker?.removeEventListener('message', onSwMessage);
      if (debounceTimer !== null) clearTimeout(debounceTimer);
    };
  }, [user?.uid, notify]);

  const openCountdownStage = useCallback((eventId: string, invite = '') => {
    setActiveCountdownId(eventId);
    setActiveCountdownInvite(invite);
    setPage('countdown-stage');
    setMenuOpen(false);
    const nextUrl = `/#countdown=${encodeURIComponent(eventId)}${invite ? `&invite=${encodeURIComponent(invite)}` : ''}`;
    window.history.pushState(null, '', nextUrl);
  }, []);

  const handleSaveAfterglowMemory = useCallback(
    (payload: { title: string; note: string; category: string; date: string }) => {
      setData(prev => {
        if (!prev) return prev;
        const newMem: Memory = {
          id: uid('mem'),
          title: payload.title,
          date: payload.date,
          category: payload.category,
          caption: payload.note,
          people: [prev.ownerDisplayName || 'Community'],
          theme: 'evergreen',
          demo: false,
        };
        return { ...prev, memories: [newMem, ...prev.memories] };
      });
      notify('Saved celebration keepsake to your Memory Library.');
    },
    [notify]
  );

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as unknown as { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> });
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      notify('A Year of Us was installed on this device.');
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  useEffect(() => {
    if (!modal && !menuOpen) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (modal) setModal(null);
      else if (menuOpen) setMenuOpen(false);
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [modal, menuOpen]);

  useEffect(() => {
    trackPageView(page);
  }, [page]);

  useEffect(() => {
    let mounted = true;
    const pid = getOrCreateParticipantId(user?.uid || null);
    getExistingRemotePushSubscription().then(subscription => {
      if (mounted) setRemotePushSubscribed(Boolean(subscription));
    });
    fetchServerVapidPublicKey()
      .then(info => {
        if (mounted) setServerVapidReady(Boolean(info.configured && info.publicKey));
      })
      .catch(() => {
        // leave false if backend unavailable
      });
    getRemotePushServerStatus(pid)
      .then(st => {
        if (mounted) {
          setServerVapidReady(Boolean(st.vapidConfigured));
          setRemotePushSubscribed(Boolean(st.subscribed));
        }
      })
      .catch(() => {});
    loadWorkspace()
      .then(saved => { if (mounted) setData(saved || createEmptyWorkspace()); })
      .catch(error => { if (mounted) setStorageError(error instanceof Error ? error.message : 'The local workspace could not be opened.'); });

    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    // Multi-tab BroadcastChannel sync
    if ('BroadcastChannel' in window) {
      const bc = new BroadcastChannel('ayou-workspace-sync');
      channelRef.current = bc;
      bc.onmessage = () => {
        loadWorkspace().then(saved => {
          if (mounted && saved) {
            skipBroadcastRef.current = true;
            setData(saved);
          }
        }).catch(() => {});
      };
    }

    return () => {
      mounted = false;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      channelRef.current?.close();
    };
  }, []);

  // Global Cmd+K / Ctrl+K shortcut for unified search
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen(open => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Persist workspace locally + notify other open tabs
  useEffect(() => {
    if (!data || storageError) return;
    const timer = window.setTimeout(() => {
      saveWorkspace(data)
        .then(() => {
          if (skipBroadcastRef.current) {
            skipBroadcastRef.current = false;
          } else {
            channelRef.current?.postMessage({ type: 'updated' });
          }
        })
        .catch(error =>
          setToast(error instanceof Error ? `Could not save locally: ${error.message}` : 'Could not save locally. Export a backup and check device storage.')
        );
    }, 500);
    return () => window.clearTimeout(timer);
  }, [data, storageError]);

  // Debounced optional cloud auto-sync when signed in & enabled
  const lastAutoSyncSignature = useRef('');
  const autoSyncSignature = useMemo(() => {
    if (!data || !data.cloudSyncEnabled) return '';
    return `${countWorkspaceRecords(data)}:${data.workspaceName}:${data.ownerDisplayName || ''}:${data.letters.length}:${data.memories.length}:${data.celebrations.length}:${data.designs.length}:${data.wrappedProjects?.length || 0}`;
  }, [data]);
  useEffect(() => {
    if (!user || !dataRef.current || !autoSyncSignature || !online) return;
    if (autoSyncSignature === lastAutoSyncSignature.current) return;
    const timer = window.setTimeout(() => {
      const current = dataRef.current;
      if (!current || !current.cloudSyncEnabled) return;
      lastAutoSyncSignature.current = autoSyncSignature;
      pushWorkspaceToCloud(user.uid, current)
        .then(syncedAt => {
          setData(prev => (prev ? { ...prev, lastCloudSyncAt: syncedAt } : prev));
        })
        .catch(() => {
          // Keep local workspace uninterrupted if offline or rules reject
        });
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [user, autoSyncSignature, online]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Lead-time local reminder engine (supports 7d, 1d, 0d before birthdays, occasions, celebrations & letters)
  const remindersEnabled = Boolean(data?.notificationSettings?.enabled);
  const reminderTime = data?.notificationSettings?.time || '09:00';
  useEffect(() => {
    if (!remindersEnabled || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const checkLocalReminders = () => {
      const current = dataRef.current;
      if (!current?.notificationSettings?.enabled) return;
      const now = new Date();
      const [hours, minutes] = reminderTime.split(':').map(Number);
      if (now.getHours() < (hours || 0) || (now.getHours() === (hours || 0) && now.getMinutes() < (minutes || 0))) return;
      const due = getDueReminders(current, now);
      if (!due.length) return;
      const todayKey = todayIso();
      due.forEach(({ moment, leadDay, key }) => {
        const whenLabel = leadDay === 0 ? 'is today' : leadDay === 1 ? 'is tomorrow' : `is in ${leadDay} days`;
        void showLocalNotification(
          moment.kind === 'letter' ? 'A letter moment is coming up' : 'A moment worth remembering',
          `${moment.title} ${whenLabel}${moment.person ? ` · ${moment.person}` : ''}.`,
          key
        );
      });
      setData(prev =>
        prev
          ? {
              ...prev,
              notificationSettings: {
                ...prev.notificationSettings,
                lastDelivered: {
                  ...prev.notificationSettings.lastDelivered,
                  ...Object.fromEntries(due.map(d => [d.key, todayKey])),
                },
              },
            }
          : prev
      );
    };
    checkLocalReminders();
    const timer = window.setInterval(checkLocalReminders, 60_000);
    return () => window.clearInterval(timer);
  }, [remindersEnabled, reminderTime]);

  const counts = useMemo(() => {
    if (!data) return { total: 0, people: 0, memories: 0, experiences: 0, unread: 0 };
    return {
      total: countWorkspaceRecords(data),
      people: data.people.length,
      memories: data.memories.length,
      experiences: data.experiences.length,
      unread: data.inbox.filter(x => x.unread).length,
    };
  }, [data]);

  const upcomingMoments = useMemo(() => (data ? getUpcomingMoments(data, new Date(), 90) : []), [data]);

  const updateData = useCallback((patch: Partial<Workspace>) => {
    setData(current => (current ? { ...current, ...patch } : current));
  }, []);

  const toggleExperienceBgTrack = useCallback(async (item: Experience) => {
    if (!item.backgroundTrackId) return;
    const useFade = item.backgroundTrackFade !== false;
    if (playingExpBgId === item.id) {
      stopExperienceBgTrack(useFade);
      return;
    }
    stopExperienceBgTrack(false);
    try {
      let playableUrl = '';
      let shouldRevoke = false;
      if (item.backgroundTrackSource === 'online') {
        if (!isSafePublicAudioUrl(item.backgroundTrackUrl)) {
          notify('This online track URL is unavailable. Pick another track.');
          return;
        }
        playableUrl = item.backgroundTrackUrl!;
      } else if (item.backgroundTrackSource === 'user-audio') {
        const userAsset = data?.soundStudio?.userAudioAssets.find(a => a.id === item.backgroundTrackId);
        if (!userAsset) {
          notify('This local audio track is not stored on this device. Pick another track or restore a backup.');
          return;
        }
        const blob = await getMediaBlob(userAsset.mediaBlobId);
        if (!blob) {
          notify('Audio file missing from device storage. Re-import it in Sound Studio → My Audio.');
          return;
        }
        playableUrl = URL.createObjectURL(blob);
        shouldRevoke = true;
      } else {
        const entry = findHardcodedSoundById(item.backgroundTrackId);
        if (!entry) return;
        const resolved = resolvePreviewUrlForHardcodedSound(entry);
        if (!resolved) return;
        playableUrl = resolved.url;
        shouldRevoke = resolved.revokeAfter;
      }
      if (shouldRevoke) expBgTempUrlRef.current = playableUrl;
      const targetVol = clampAudioVolume(item.backgroundTrackVolume, 0.48);
      const audio = expBgAudioRef.current || new Audio();
      expBgAudioRef.current = audio;
      audio.src = playableUrl;
      audio.loop = true;
      audio.volume = useFade ? 0.02 : targetVol;
      audio.onerror = () => stopExperienceBgTrack(false);
      setPlayingExpBgId(item.id);
      void audio.play().then(() => {
        if (useFade) {
          expBgRampCancelRef.current = rampAudioElementVolume(audio, 0.02, targetVol, 650);
        }
      }).catch(() => stopExperienceBgTrack(false));
    } catch {
      stopExperienceBgTrack(false);
    }
  }, [data, notify, playingExpBgId, stopExperienceBgTrack]);

  const handleSelectExperienceBgTrack = useCallback((item: Experience, rawValue: string) => {
    if (!data) return;
    if (playingExpBgId === item.id) {
      stopExperienceBgTrack(false);
    }
    const updated = applyExperienceBgTrack(
      item,
      rawValue,
      data.soundStudio?.userAudioAssets || []
    );
    updateData({
      experiences: data.experiences.map(e => (e.id === updated.id ? updated : e)),
    });
    if (active?.id === updated.id) setActive(updated);
    notify(
      updated.backgroundTrackTitle
        ? `Background track set to “${updated.backgroundTrackTitle}” for “${updated.title}”.`
        : `Cleared background track for “${updated.title}”.`
    );
  }, [active, data, notify, playingExpBgId, stopExperienceBgTrack, updateData]);

  const handleUpdateExperienceBgSettings = useCallback((
    item: Experience,
    patch: { volume?: number; fade?: boolean; autoplay?: boolean }
  ) => {
    if (!data) return;
    const updated = updateExperienceBgAudioSettings(item, patch);
    updateData({
      experiences: data.experiences.map(e => (e.id === updated.id ? updated : e)),
    });
    if (active?.id === updated.id) setActive(updated);
    if (patch.volume !== undefined && playingExpBgId === item.id && expBgAudioRef.current) {
      if (expBgRampCancelRef.current) {
        expBgRampCancelRef.current();
        expBgRampCancelRef.current = null;
      }
      expBgAudioRef.current.volume = clampAudioVolume(patch.volume, 0.48);
    }
  }, [active, data, playingExpBgId, updateData]);

  // Play background music automatically when opening an experience preview if autoplay is enabled
  const previewAutoplayedIdRef = useRef<string>('');
  useEffect(() => {
    if (modal === 'preview' && active?.backgroundTrackId && active.backgroundTrackAutoplay) {
      if (previewAutoplayedIdRef.current !== active.id) {
        previewAutoplayedIdRef.current = active.id;
        if (playingExpBgId !== active.id) {
          void toggleExperienceBgTrack(active);
        }
      }
    } else if (modal !== 'preview' && previewAutoplayedIdRef.current) {
      if (playingExpBgId === previewAutoplayedIdRef.current) {
        stopExperienceBgTrack(true);
      }
      previewAutoplayedIdRef.current = '';
    }
  }, [active, modal, playingExpBgId, stopExperienceBgTrack, toggleExperienceBgTrack]);

  const openCreate = (kind: Modal = 'experience', type = 'appreciation', preset: Partial<FormState> = {}) => {
    setActivePersonId('');
    setEditingExperienceId('');
    setForm({ ...initialForm(), type, ...preset });
    setPhoto('');
    setModal(kind);
  };

  const persistOnboarding = useCallback((next: OnboardingState) => {
    setOnboardingState(saveOnboardingState(next));
  }, []);

  const handleOnboardingClose = useCallback((mode: 'completed' | 'skipped') => {
    setOnboardingState(prev =>
      saveOnboardingState({
        ...prev,
        completed: mode === 'completed' ? true : prev.completed,
        skipped: mode === 'skipped' ? true : prev.skipped,
        reviewedPrivacy: true,
      })
    );
    setOnboardingOpen(false);
    if (mode === 'completed') {
      notify('Welcome in — your workspace is ready.');
    }
  }, [notify]);

  const handleReplayOnboarding = useCallback(() => {
    setOnboardingState(prev => saveOnboardingState({ ...prev, currentStep: 0 }));
    setOnboardingOpen(true);
  }, []);

  const handleReplayIntro = useCallback(() => {
    setIntroReplayKey(prev => prev + 1);
    setIntroOpen(true);
  }, []);

  const handleDismissChecklist = useCallback(() => {
    setOnboardingState(prev => saveOnboardingState({ ...prev, checklistDismissed: true }));
  }, []);

  const handleShowChecklist = useCallback(() => {
    setOnboardingState(prev => saveOnboardingState({ ...prev, checklistDismissed: false }));
    notify('Getting started checklist restored on Overview.');
  }, [notify]);

  const setNav = useCallback((id: Page) => {
    setPage(id);
    setSearch('');
    setFilter('All');
    setMenuOpen(false);

    if (id !== 'countdown-stage') {
      const nextHash = id === 'home' ? '' : `#${id}`;
      const nextUrl = id === 'home' ? '/' : `/${nextHash}`;
      const currentHash = window.location.hash.replace(/^#/, '').split('&')[0];
      if ((id === 'home' && currentHash) || (id !== 'home' && currentHash !== id)) {
        window.history.pushState(null, '', nextUrl);
      }
    }

    if (
      id !== 'circles' &&
      (window.location.hash.startsWith('#live-circle=') || new URLSearchParams(window.location.search).has('live-circle'))
    ) {
      onClearLiveCircleHash();
    }
    if (id === 'sound-studio') {
      setOnboardingState(prev =>
        prev.exploredSoundStudio ? prev : saveOnboardingState({ ...prev, exploredSoundStudio: true })
      );
    }
  }, [onClearLiveCircleHash]);

  useEffect(() => {
    if (!initialRefToken) return;
    const participantId = getOrCreateParticipantId(user?.uid || null);
    void resolveIncomingShareRef(initialRefToken, participantId).then(res => {
      if (res.ok) {
        if (res.attributionLabel) {
          notify(res.attributionLabel);
        }
        if (window.location.pathname.startsWith('/s/') && res.destination) {
          if (res.destination.type === 'countdown' || res.destination.type === 'celebration') {
            openCountdownStage(res.destination.resourceId || 'gen-new-year-2027', res.destination.inviteToken);
          } else if (res.destination.type === 'explore') {
            setNav('explore');
          } else if (res.destination.type === 'inbox') {
            setNav('inbox');
          } else if (res.destination.type === 'memories' || res.destination.type === 'album') {
            setNav('memories');
          } else if (res.destination.type === 'campaign') {
            setNav('appreciation-campaigns');
          } else if (res.destination.type === 'guestbook' || res.destination.type === 'events') {
            setNav('greetings');
          } else if (res.destination.type === 'profile') {
            setNav('people');
          } else if (res.destination.type === 'wrapped') {
            setNav('wrapped');
          }
        }
      } else {
        // Fallback for direct short link navigation when offline or standalone
        if (window.location.pathname.startsWith('/s/')) {
          openCountdownStage('gen-new-year-2027');
        }
      }
    });
  }, [initialRefToken, user?.uid, notify, openCountdownStage, setNav]);

  const openPassphrasePrompt = (config: PassphraseDialog) => {
    setPassInput('');
    setPassConfirm('');
    setPassError('');
    setPassphraseDialog(config);
  };

  const submitPassphrase = async () => {
    if (!passphraseDialog) return;
    if (passInput.length < 12) {
      setPassError('Use a passphrase of at least 12 characters.');
      return;
    }
    if (passphraseDialog.requireConfirm && passInput !== passConfirm) {
      setPassError('The passphrases do not match.');
      return;
    }
    setPassBusy(true);
    setPassError('');
    try {
      await passphraseDialog.onSubmit(passInput);
      setPassphraseDialog(null);
      setPassInput('');
      setPassConfirm('');
    } catch (error) {
      setPassError(error instanceof Error ? error.message : 'Operation failed.');
    } finally {
      setPassBusy(false);
    }
  };

  // Handle CommandPalette selection with deep-link jump
  const handlePaletteSelect = (result: SearchResult) => {
    setNav(result.page);
    if (result.category === 'person') {
      setDetailPersonId(result.id);
    } else if (result.category === 'memory') {
      setFocusMemoryId(result.id);
    } else if (result.category === 'experience') {
      const exp = data?.experiences.find(e => e.id === result.id);
      if (exp) openPreview(exp);
    } else if (result.category === 'celebration') {
      setFocusCelebrationId(result.id);
    } else if (result.category === 'letter') {
      setLettersInitialTab('letters');
    } else if (result.category === 'journal') {
      setLettersInitialTab('journal');
    } else if (result.category === 'occasion') {
      setFocusOccasionId(result.id);
    } else if (result.category === 'design') {
      setFocusDesignId(result.id);
    } else if (result.category === 'campaign') {
      setFocusCampaignId(result.id);
    }
  };

  // Cloud Sync Actions
  const handleCloudPush = async () => {
    if (!user || !data) return;
    setCloudSyncing(true);
    try {
      const syncedAt = await pushWorkspaceToCloud(user.uid, data);
      updateData({ lastCloudSyncAt: syncedAt });
      notify('Workspace synced securely to your private cloud backup.');
    } catch {
      notify('Could not sync to cloud. Check your internet connection and sign-in status.');
    } finally {
      setCloudSyncing(false);
    }
  };

  const handleCloudPull = async () => {
    if (!user || !data) return;
    setCloudSyncing(true);
    try {
      const result = await pullWorkspaceFromCloud(user.uid, data);
      if (!result) {
        notify('No cloud workspace snapshot exists yet. Use “Sync to cloud now” first.');
        return;
      }
      setData(result.workspace);
      notify(`Pulled latest cloud workspace from ${new Date(result.updatedAt).toLocaleString()}.`);
    } catch {
      notify('Could not pull cloud workspace. Your local data was not changed.');
    } finally {
      setCloudSyncing(false);
    }
  };

  const handleResetWorkspace = async () => {
    await eraseWorkspace();
    await clearAllMedia();
    setData(createEmptyWorkspace());
    setActiveSpaceId('');
    setDetailPersonId('');
    notify('Local workspace and media cleared. Starting fresh.');
  };

  const saveExperience = () => {
    if (!data || !form.title.trim() || !form.message.trim()) return notify('Add a title and message before saving.');
    const existing = data.experiences.find(e => e.id === editingExperienceId);
    const item: Experience = {
      id: existing?.id || uid('experience'),
      type: form.type,
      title: form.title.trim(),
      recipient: form.recipient.trim() || 'Someone special',
      message: form.message.trim(),
      date: form.date,
      status: existing?.status || 'Draft',
      theme: form.theme,
      favorite: existing?.favorite || false,
      demo: false,
      photo: photo || existing?.photo,
      signature: existing?.signature || 'With appreciation',
      soundEffectId: existing?.soundEffectId,
      soundEffectTitle: existing?.soundEffectTitle,
      soundEffectVolume: existing?.soundEffectVolume,
      backgroundTrackId: existing?.backgroundTrackId,
      backgroundTrackSource: existing?.backgroundTrackSource,
      backgroundTrackTitle: existing?.backgroundTrackTitle,
      backgroundTrackVolume: existing?.backgroundTrackVolume,
      backgroundTrackFade: existing?.backgroundTrackFade,
      backgroundTrackAutoplay: existing?.backgroundTrackAutoplay,
      backgroundTrackUrl: existing?.backgroundTrackUrl,
      backgroundTrackProvider: existing?.backgroundTrackProvider,
      backgroundTrackAttribution: existing?.backgroundTrackAttribution,
      backgroundTrackLicenceName: existing?.backgroundTrackLicenceName,
    };
    const nextList = existing
      ? data.experiences.map(e => (e.id === existing.id ? item : e))
      : [item, ...data.experiences];
    updateData({ experiences: nextList });
    if (!existing) {
      trackUsageEvent(item.type === 'appreciation' || item.type === 'thank-you' || item.type === 'business' ? 'appreciationsCreated' : 'greetingsCreated');
    }
    setEditingExperienceId('');
    setModal(null);
    notify(existing ? 'Experience updated.' : 'Your experience has been saved on this device.');
  };

  const deleteExperience = (item: Experience) => {
    if (!data) return;
    updateData({ experiences: data.experiences.filter(e => e.id !== item.id) });
    setModal(null);
    setActive(null);
    notify(`Deleted “${item.title}”.`);
  };

  const editExperience = (item: Experience) => {
    setEditingExperienceId(item.id);
    setForm({
      ...initialForm(),
      type: item.type,
      title: item.title,
      recipient: item.recipient,
      message: item.message,
      theme: item.theme,
      date: item.date,
    });
    setPhoto(item.photo || '');
    setModal('experience');
  };

  const savePerson = () => {
    if (!data || !form.name.trim()) return notify('Please add a name.');
    const existing = data.people.find(item => item.id === activePersonId);
    const person: Person = {
      id: existing?.id || uid('person'),
      name: form.name.trim(),
      group: form.group,
      role: form.role,
      email: form.email.trim(),
      birthday: form.birthday,
      note: form.note.trim(),
      initials: form.name.trim().split(/\s+/).map(s => s[0]).join('').slice(0, 2).toUpperCase(),
      color: form.color || existing?.color || '#21483d',
      demo: false,
    };
    updateData({ people: [person, ...data.people.filter(item => item.id !== person.id)] });
    setActivePersonId('');
    setModal(null);
    notify(existing ? 'Person details updated.' : 'Person added to My People.');
  };

  const saveMemory = () => {
    if (!data || !form.title.trim()) return notify('Give this memory a title.');
    const item: Memory = {
      id: uid('memory'),
      title: form.title.trim(),
      date: form.date,
      category: form.category,
      caption: form.message.trim() || 'A moment worth keeping.',
      theme: form.theme,
      people: form.person ? form.person.split(',').map(x => x.trim()).filter(Boolean) : [],
      photo,
      demo: false,
    };
    updateData({ memories: [item, ...data.memories] });
    trackUsageEvent('memoriesSaved');
    setModal(null);
    notify('Memory saved to your collection.');
  };

  const saveOccasion = () => {
    if (!data || !form.title.trim()) return notify('Add an occasion name.');
    const parsedDate = parseLocalDate(form.date);
    const targetMs = parsedDate ? parsedDate.getTime() : Date.parse(form.date);
    const daysAway = Math.max(0, Math.ceil((targetMs - Date.now()) / 86400000));

    const item: Occasion = {
      id: uid('occasion'),
      title: form.title.trim(),
      date: form.date,
      person: form.person || 'Personal',
      type: form.category,
      daysAway,
      reminderEnabled: true,
      demo: false,
    };
    updateData({ occasions: [item, ...data.occasions] });
    trackUsageEvent('occasionsCreated');
    setModal(null);
    notify('Occasion added to your calendar.');
  };

  const saveCircle = () => {
    if (!data || !form.circleName.trim()) return notify('Give your Circle a name.');
    const now = new Date().toISOString();
    const id = uid('circle');
    const localMemberId = uid('member');
    const ownerLabel = data.ownerDisplayName || data.workspaceName || 'Circle owner';
    const circle = {
      id, name: form.circleName.trim(), description: form.description.trim() || 'A private space for shared moments.',
      members: 1, contributions: 0, status: 'Offline collaboration ready', theme: form.theme, demo: false,
    };
    const sharedSpace: SharedSpace = {
      id, circleId: id, name: circle.name, description: circle.description, theme: circle.theme,
      ownerName: ownerLabel, role: 'owner', localMemberId,
      members: [{ id: localMemberId, name: ownerLabel, role: 'owner', joinedAt: now }],
      contributions: [], createdAt: now, updatedAt: now,
    };
    updateData({ circles: [circle, ...data.circles], sharedSpaces: [sharedSpace, ...data.sharedSpaces] });
    trackUsageEvent('circlesCreated');
    setActiveSpaceId(id);
    setModal(null);
    setPage('circles');
    notify('Circle created with offline invitations and contribution-pack collaboration.');
  };

  const deleteOfflineCircle = (circleId: string) => {
    if (!data) return;
    const found = data.circles.find(c => c.id === circleId);
    updateData({
      circles: data.circles.filter(c => c.id !== circleId),
      sharedSpaces: data.sharedSpaces.filter(s => s.circleId !== circleId),
    });
    if (activeSpaceId === circleId) setActiveSpaceId('');
    if (found) notify(`Removed offline Circle “${found.name}”.`);
  };

  const saveLetter = () => {
    if (!data || !form.title.trim() || !form.message.trim()) return notify('Add a title and write your letter.');
    updateData({
      letters: [
        {
          id: uid('letter'),
          title: form.title.trim(),
          recipient: form.recipient || 'My future self',
          scheduled: form.date,
          status: 'Scheduled · Local reminder',
          excerpt: form.message.trim().slice(0, 180),
          content: form.message.trim(),
          demo: false,
        },
        ...data.letters,
      ],
    });
    trackUsageEvent('lettersWritten');
    setModal(null);
    notify('Letter saved privately on this device.');
  };

  const saveCampaign = () => {
    if (!data || !form.campaignName.trim()) return notify('Add a campaign name.');
    updateData({
      campaigns: [
        {
          id: uid('campaign'),
          name: form.campaignName.trim(),
          audience: form.audience,
          recipients: 0,
          status: 'Draft',
          date: todayIso(),
          theme: form.theme,
          demo: false,
          recipientsList: [],
        },
        ...data.campaigns,
      ],
    });
    setModal(null);
    notify('Campaign draft created.');
  };

  const uploadPhoto = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) return notify('Choose an image file.');
    if (file.size > 12 * 1024 * 1024) return notify('Choose an image under 12 MB.');
    const reader = new FileReader();
    reader.onload = () => {
      const img = new window.Image();
      img.onload = () => {
        const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return notify('Image processing is unavailable.');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        setPhoto(canvas.toDataURL('image/jpeg', 0.78));
        notify('Image added to this draft.');
      };
      img.onerror = () => notify('This image could not be read.');
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const downloadFile = (name: string, content: string, mime = 'text/plain') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const shareJsonOrDownload = (name: string, content: string, title: string, text: string) => {
    openPassphrasePrompt({
      title: 'Encrypt Circle package',
      subtitle: 'Create a passphrase (at least 12 characters) and share it separately with the intended recipient.',
      requireConfirm: true,
      confirmLabel: 'Encrypt & export',
      onSubmit: async passphrase => {
        const encrypted = await encryptPackage(content, passphrase);
        const encryptedContent = JSON.stringify(encrypted);
        const secureName = name.replace(/\.json$/i, '.ayou');
        const file = new File([encryptedContent], secureName, { type: 'application/json' });
        try {
          if (navigator.share && navigator.canShare?.({ files: [file] })) {
            await navigator.share({ files: [file], title, text: `${text} Share its passphrase separately.` });
            notify('Encrypted Circle package shared.');
            return;
          }
        } catch (error) {
          if (error instanceof Error && error.name === 'AbortError') return;
        }
        downloadFile(secureName, encryptedContent, 'application/json');
        notify('Encrypted Circle package downloaded. Share the passphrase separately.');
      },
    });
  };

  const shareExperience = async (item: Experience) => {
    const text = item.title + '\nFor ' + item.recipient + '\n\n' + item.message + '\n\n— A Year of Us';
    try {
      if (navigator.share) await navigator.share({ title: item.title, text });
      else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        notify('Message copied. You can share it anywhere.');
      } else notify('Use Download HTML to create a shareable keepsake file.');
    } catch { /* Dismissed */ }
  };

  const buildPublicExperiencePayload = (
    item: Pick<
      Experience,
      | 'title'
      | 'recipient'
      | 'message'
      | 'theme'
      | 'backgroundTrackId'
      | 'backgroundTrackSource'
      | 'backgroundTrackTitle'
      | 'backgroundTrackUrl'
      | 'backgroundTrackProvider'
      | 'backgroundTrackAttribution'
      | 'backgroundTrackVolume'
      | 'backgroundTrackFade'
      | 'backgroundTrackAutoplay'
      | 'soundEffectId'
      | 'soundEffectTitle'
      | 'soundEffectVolume'
    > & { type?: string },
    maxMessageLen = 6000
  ): { payload: PublicExperiencePayload; omittedPrivateLocalAudio: boolean } => {
    const payload: PublicExperiencePayload = {
      kind: 'public-experience',
      version: 1,
      title: item.title.slice(0, 140),
      recipient: item.recipient.slice(0, 100),
      message: item.message.slice(0, maxMessageLen),
      experienceType: typeLabel(item.type || 'appreciation'),
      theme: themesList.some(theme => theme.id === item.theme) ? item.theme : 'linen',
      publishedAt: new Date().toISOString(),
    };
    let omittedPrivateLocalAudio = false;
    if (item.backgroundTrackId) {
      if (item.backgroundTrackSource === 'online' && isSafePublicAudioUrl(item.backgroundTrackUrl)) {
        payload.backgroundTrackId = item.backgroundTrackId.slice(0, 140);
        payload.backgroundTrackSource = 'online';
        payload.backgroundTrackTitle = item.backgroundTrackTitle?.slice(0, 140);
        payload.backgroundTrackUrl = item.backgroundTrackUrl;
        payload.backgroundTrackProvider = item.backgroundTrackProvider;
        payload.backgroundTrackAttribution = item.backgroundTrackAttribution?.slice(0, 280);
        payload.backgroundTrackVolume = clampAudioVolume(item.backgroundTrackVolume, 0.48);
        payload.backgroundTrackFade = item.backgroundTrackFade !== false;
        payload.backgroundTrackAutoplay = Boolean(item.backgroundTrackAutoplay);
      } else if (item.backgroundTrackSource === 'user-audio') {
        omittedPrivateLocalAudio = true;
      } else if (findHardcodedSoundById(item.backgroundTrackId)) {
        payload.backgroundTrackId = item.backgroundTrackId;
        payload.backgroundTrackSource = 'hardcoded';
        payload.backgroundTrackTitle = item.backgroundTrackTitle?.slice(0, 140);
        payload.backgroundTrackVolume = clampAudioVolume(item.backgroundTrackVolume, 0.48);
        payload.backgroundTrackFade = item.backgroundTrackFade !== false;
        payload.backgroundTrackAutoplay = Boolean(item.backgroundTrackAutoplay);
      }
    }
    if (item.soundEffectId && findHardcodedSoundById(item.soundEffectId)) {
      payload.soundEffectId = item.soundEffectId;
      payload.soundEffectTitle = item.soundEffectTitle?.slice(0, 120);
      payload.soundEffectVolume = clampAudioVolume(item.soundEffectVolume, 0.72);
    }
    return { payload, omittedPrivateLocalAudio };
  };

  const sharePublicExperience = async (
    item: Pick<
      Experience,
      | 'title'
      | 'recipient'
      | 'message'
      | 'theme'
      | 'backgroundTrackId'
      | 'backgroundTrackSource'
      | 'backgroundTrackTitle'
      | 'backgroundTrackUrl'
      | 'backgroundTrackProvider'
      | 'backgroundTrackAttribution'
      | 'backgroundTrackVolume'
      | 'backgroundTrackFade'
      | 'backgroundTrackAutoplay'
      | 'soundEffectId'
      | 'soundEffectTitle'
      | 'soundEffectVolume'
    > & { type?: string }
  ) => {
    try {
      const { payload, omittedPrivateLocalAudio } = buildPublicExperiencePayload(item, 6000);
      const link = buildFragmentLink('share', payload as unknown as Record<string, unknown>);
      const localNote = omittedPrivateLocalAudio
        ? ' (Private device audio stayed local—use Download HTML to bundle it.)'
        : payload.backgroundTrackId || payload.soundEffectId
          ? ' Included audio will play for the recipient.'
          : '';
      const outcome = await triggerNativeShare({ title: item.title, text: 'A keepsake from A Year of Us', url: link });
      if (outcome === 'completed') {
        notify('Public keepsake link shared.' + localNote);
        return;
      }
      if (outcome === 'cancelled') return;
      const copied = await copyTextSafely(link);
      if (copied.ok) {
        notify('Public keepsake link copied.' + localNote);
      } else {
        downloadFile('a-year-of-us-public-link.txt', link, 'text/plain');
        notify('Public keepsake link saved as a text file.' + localNote);
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not create the public link.');
    }
  };

  const openExperienceQr = (
    item: Pick<
      Experience,
      | 'title'
      | 'recipient'
      | 'message'
      | 'theme'
      | 'backgroundTrackId'
      | 'backgroundTrackSource'
      | 'backgroundTrackTitle'
      | 'backgroundTrackUrl'
      | 'backgroundTrackProvider'
      | 'backgroundTrackAttribution'
      | 'backgroundTrackVolume'
      | 'backgroundTrackFade'
      | 'backgroundTrackAutoplay'
      | 'soundEffectId'
      | 'soundEffectTitle'
      | 'soundEffectVolume'
    > & { type?: Experience['type'] }
  ) => {
    try {
      const { payload } = buildPublicExperiencePayload(item, 1800);
      const link = buildFragmentLink('share', payload as unknown as Record<string, unknown>);
      setExperienceQr({ title: item.title, recipient: item.recipient, url: link });
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not create a QR link for this keepsake.');
    }
  };

  const downloadExperience = async (item: Experience) => {
    const MAX_EMBED_AUDIO_BYTES = 12 * 1024 * 1024;
    const bundle: StandaloneHtmlAudioBundle = {
      bgAudioTitle: item.backgroundTrackTitle,
      bgAudioAttribution: item.backgroundTrackAttribution,
      bgAudioVolume: clampAudioVolume(item.backgroundTrackVolume, 0.48),
      bgAudioFade: item.backgroundTrackFade !== false,
      bgAudioAutoplay: Boolean(item.backgroundTrackAutoplay),
      sfxAudioTitle: item.soundEffectTitle,
      sfxAudioVolume: clampAudioVolume(item.soundEffectVolume, 0.72),
    };
    let embeddedAudioCount = 0;

    try {
      if (item.backgroundTrackId) {
        if (item.backgroundTrackSource === 'online' && isSafePublicAudioUrl(item.backgroundTrackUrl)) {
          bundle.bgAudioSrc = item.backgroundTrackUrl;
          embeddedAudioCount += 1;
        } else if (item.backgroundTrackSource === 'user-audio') {
          const userAsset = data?.soundStudio?.userAudioAssets.find(a => a.id === item.backgroundTrackId);
          if (userAsset) {
            const blob = await getMediaBlob(userAsset.mediaBlobId);
            if (blob && blob.size <= MAX_EMBED_AUDIO_BYTES) {
              bundle.bgAudioSrc = await blobToDataUrl(blob);
              embeddedAudioCount += 1;
            }
          }
        } else {
          const entry = findHardcodedSoundById(item.backgroundTrackId);
          const resolved = entry ? resolvePreviewUrlForHardcodedSound(entry) : null;
          if (resolved) {
            try {
              const resp = await fetch(resolved.url);
              const blob = await resp.blob();
              bundle.bgAudioSrc = await blobToDataUrl(blob);
              embeddedAudioCount += 1;
            } finally {
              if (resolved.revokeAfter) {
                try { URL.revokeObjectURL(resolved.url); } catch { /* ignore */ }
              }
            }
          }
        }
      }

      if (item.soundEffectId) {
        const sfxEntry = findHardcodedSoundById(item.soundEffectId);
        const resolved = sfxEntry ? resolvePreviewUrlForHardcodedSound(sfxEntry) : null;
        if (resolved) {
          try {
            const resp = await fetch(resolved.url);
            const blob = await resp.blob();
            bundle.sfxAudioSrc = await blobToDataUrl(blob);
            embeddedAudioCount += 1;
          } finally {
            if (resolved.revokeAfter) {
              try { URL.revokeObjectURL(resolved.url); } catch { /* ignore */ }
            }
          }
        }
      }
    } catch {
      // Export still succeeds gracefully if an optional audio asset cannot be serialized
    }

    const html = buildStandaloneExperienceHtml(item, typeLabel(item.type), bundle);
    downloadFile('a-year-of-us-' + item.id + '.html', html, 'text/html');
    notify(
      embeddedAudioCount > 0
        ? 'Standalone keepsake HTML downloaded with interactive audio bundled.'
        : 'A standalone keepsake page has been downloaded.'
    );
  };

  const downloadExperienceImage = async (item: Experience) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 1500;
    const ctx = canvas.getContext('2d');
    if (!ctx) return notify('Image export is unavailable in this browser.');
    const palettes: Record<string, { bg: string; ink: string; accent: string }> = {
      evergreen: { bg: '#e3ece2', ink: '#355646', accent: '#8da18c' },
      champagne: { bg: '#f1e6ce', ink: '#78613a', accent: '#bd9e65' },
      cranberry: { bg: '#f0e1de', ink: '#85575a', accent: '#b27e7b' },
      midnight: { bg: '#dfe6eb', ink: '#435a6c', accent: '#8098a7' },
      linen: { bg: '#ece8df', ink: '#6b675d', accent: '#a69b86' },
      terracotta: { bg: '#f0e1d5', ink: '#895d43', accent: '#b48463' },
    };
    const palette = palettes[item.theme] || palettes.linen;
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const glow = ctx.createRadialGradient(950, 160, 20, 950, 160, 620);
    glow.addColorStop(0, '#ffffff75');
    glow.addColorStop(1, '#ffffff00');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = palette.accent + '88';
    ctx.lineWidth = 2;
    ctx.strokeRect(52, 52, 1096, 1396);
    ctx.strokeRect(72, 72, 1056, 1356);
    ctx.textAlign = 'center';
    ctx.fillStyle = palette.accent;
    ctx.font = '700 24px Arial';
    ctx.fillText('A YEAR OF US', 600, 195);
    ctx.font = '18px Arial';
    ctx.fillText(typeLabel(item.type).toUpperCase(), 600, 240);
    ctx.fillStyle = palette.ink;
    ctx.font = 'italic 30px Georgia';
    ctx.fillText('For ' + item.recipient, 600, 325);

    let y = 430;
    if (item.photo) {
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new window.Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Photo unavailable'));
          el.src = item.photo!;
        });
        const maxW = 740;
        const maxH = 340;
        const ratio = img.naturalWidth / Math.max(img.naturalHeight, 1);
        let drawW = maxW;
        let drawH = drawW / ratio;
        if (drawH > maxH) { drawH = maxH; drawW = drawH * ratio; }
        ctx.drawImage(img, (1200 - drawW) / 2, 360, drawW, drawH);
        y = 360 + drawH + 85;
      } catch {
        y = 500;
      }
    }

    const titleWords = item.title.split(/\s+/);
    const titleLines: string[] = [];
    let titleLine = '';
    ctx.font = '600 60px Georgia';
    titleWords.forEach(word => {
      const next = titleLine ? titleLine + ' ' + word : word;
      if (ctx.measureText(next).width > 900 && titleLine) { titleLines.push(titleLine); titleLine = word; }
      else titleLine = next;
    });
    if (titleLine) titleLines.push(titleLine);
    titleLines.slice(0, 3).forEach(line => { ctx.fillText(line, 600, y); y += 74; });
    y += 38;
    ctx.font = '28px Arial';
    ctx.fillStyle = palette.ink;
    const lines: string[] = [];
    let line = '';
    item.message.split(/\s+/).forEach(word => {
      const next = line ? line + ' ' + word : word;
      if (ctx.measureText(next).width > 850 && line) { lines.push(line); line = word; }
      else line = next;
    });
    if (line) lines.push(line);
    lines.slice(0, 8).forEach(text => { ctx.fillText(text, 600, y); y += 46; });
    ctx.fillStyle = palette.accent;
    ctx.font = '700 17px Arial';
    ctx.fillText('EVERY MOMENT  ·  EVERY PERSON  ·  EVERY REASON TO BE GRATEFUL', 600, 1340);
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = 'a-year-of-us-' + item.id + '.png';
    link.click();
    notify('A shareable PNG card has been created.');
  };

  const buildWorkspaceBackup = async () => {
    if (!data) throw new Error('The workspace is not ready.');
    const mediaPayloads: Array<{ id: string; dataUrl: string }> = [];
    const audioPayloads: AudioBackupPayloadEntry[] = [];
    let totalBytes = 0;
    for (const asset of data.mediaAssets) {
      const blob = await getMediaBlob(asset.id);
      if (!blob) continue;
      totalBytes += blob.size;
      if (totalBytes > MAX_TOTAL_BACKUP_BYTES) {
        throw new Error('This workspace contains more than 350 MB of media and audio. Export selected collections separately before creating a full backup.');
      }
      mediaPayloads.push({ id: asset.id, dataUrl: await readFileAsDataUrl(blob) });
    }
    // Include ONLY user-local audio blobs stored in IndexedDB (never remote provider URLs)
    for (const audioAsset of data.soundStudio?.userAudioAssets || []) {
      if (!audioAsset.mediaBlobId) continue;
      const blob = await getMediaBlob(audioAsset.mediaBlobId);
      if (!blob) continue;
      totalBytes += blob.size;
      if (totalBytes > MAX_TOTAL_BACKUP_BYTES) {
        throw new Error('This workspace contains more than 350 MB of media and audio. Export selected collections separately before creating a full backup.');
      }
      audioPayloads.push({
        assetId: audioAsset.id,
        mediaBlobId: audioAsset.mediaBlobId,
        fileName: audioAsset.fileName,
        mimeType: audioAsset.mimeType,
        dataUrl: await readFileAsDataUrl(blob),
      });
    }
    return {
      format: 'a-year-of-us-backup',
      version: 4,
      exportedAt: new Date().toISOString(),
      workspace: data,
      mediaPayloads,
      audioPayloads,
    };
  };

  const recordBackupSuccess = () => {
    if (!data) return;
    updateData({ lastBackupAt: new Date().toISOString(), lastBackupRecordCount: countWorkspaceRecords(data) });
  };

  const exportWorkspace = () => {
    if (!data) return;
    openPassphrasePrompt({
      title: 'Export encrypted backup',
      subtitle: 'Create a strong passphrase (at least 12 characters). Keep it safe separately from the .ayou file.',
      requireConfirm: true,
      confirmLabel: 'Encrypt & download backup',
      onSubmit: async passphrase => {
        const backup = await buildWorkspaceBackup();
        const encrypted = await encryptPackage(JSON.stringify(backup), passphrase);
        downloadFile(`a-year-of-us-encrypted-backup-${todayIso()}.ayou`, JSON.stringify(encrypted), 'application/json');
        recordBackupSuccess();
        notify(`Encrypted backup exported with ${backup.mediaPayloads.length} media and ${backup.audioPayloads.length} audio file(s).`);
      },
    });
  };

  const exportWorkspacePlain = async () => {
    if (!data) return;
    try {
      const backup = await buildWorkspaceBackup();
      downloadFile(`a-year-of-us-backup-${todayIso()}.json`, JSON.stringify(backup), 'application/json');
      recordBackupSuccess();
      notify(`Unencrypted JSON backup exported with ${backup.mediaPayloads.length} media and ${backup.audioPayloads.length} audio file(s). Keep the file private.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not export the workspace backup.');
    }
  };

  const processImportedPayload = async (parsed: any) => {
    if (parsed?.format === 'a-year-of-us-contribution-pack' && parsed.version === 1) {
      if (parsed.signature) {
        const signature = await verifySignedPayload(parsed);
        if (!signature.valid) throw new Error(signature.reason || 'Contribution signature failed.');
      }
      if (!data || typeof parsed.spaceId !== 'string' || !Array.isArray(parsed.contributions) || !parsed.member?.id || !parsed.member?.name || !['contributor', 'viewer'].includes(parsed.member.role)) {
        throw new Error('This is not a valid Circle contribution pack.');
      }
      const space = data.sharedSpaces.find(item => item.id === parsed.spaceId);
      if (!space) throw new Error('No matching shared space exists in this workspace. Import the invitation first.');
      if (space.role !== 'owner') throw new Error('Only the local space owner can import contribution packs.');
      if (parsed.member.role === 'viewer' && parsed.contributions.length > 0) throw new Error('A view-only member cannot submit contributions.');
      const accepted = parsed.contributions
        .slice(0, 500)
        .filter((item: unknown) => {
          if (!item || typeof item !== 'object') return false;
          const value = item as Record<string, unknown>;
          return typeof value.id === 'string' && typeof value.title === 'string' && typeof value.message === 'string' && typeof value.createdAt === 'string';
        })
        .map((item: CircleContribution) => ({
          id: String(item.id).slice(0, 120),
          memberId: String(parsed.member.id).slice(0, 120),
          author: String(parsed.member.name).slice(0, 80),
          title: item.title.slice(0, 160),
          message: item.message.slice(0, 5000),
          createdAt: item.createdAt,
        }));
      const known = new Set(space.contributions.map(item => item.id));
      const incoming = accepted.filter((item: CircleContribution) => !known.has(item.id));
      const memberExists = space.members.some(member => member.id === parsed.member.id);
      const nextSpace: SharedSpace = {
        ...space,
        members: memberExists
          ? space.members
          : [...space.members, { id: String(parsed.member.id), name: String(parsed.member.name).slice(0, 80), role: parsed.member.role, joinedAt: String(parsed.exportedAt || new Date().toISOString()) }],
        contributions: [...space.contributions, ...incoming],
        updatedAt: new Date().toISOString(),
      };
      const next: Workspace = {
        ...data,
        sharedSpaces: data.sharedSpaces.map(item => (item.id === space.id ? nextSpace : item)),
        circles: data.circles.map(circle => (circle.id === space.circleId ? { ...circle, contributions: circle.contributions + incoming.length, members: Math.max(circle.members, nextSpace.members.length) } : circle)),
        inbox: incoming.length
          ? [{ id: uid('inbox'), sender: String(parsed.member.name).slice(0, 80), title: `${incoming.length} new Circle contribution${incoming.length === 1 ? '' : 's'}`, message: `New contributions were added to ${space.name}.`, date: todayIso(), kind: 'Circle update', unread: true, demo: false }, ...data.inbox]
          : data.inbox,
      };
      setData(next);
      notify(incoming.length ? `${incoming.length} new contribution(s) imported.` : 'No new contributions were found in this pack.');
      return;
    }

    if (parsed?.format === 'a-year-of-us-space-snapshot' && parsed.version === 1) {
      if (parsed.signature) {
        const signature = await verifySignedPayload(parsed);
        if (!signature.valid) throw new Error(signature.reason || 'Shared-space signature failed.');
      }
      if (!data || !parsed.space || typeof parsed.space.id !== 'string' || !Array.isArray(parsed.space.members) || !Array.isArray(parsed.space.contributions)) {
        throw new Error('This is not a valid shared-space update.');
      }
      const current = data.sharedSpaces.find(item => item.id === parsed.space.id);
      if (!current) throw new Error('Join this Circle with its invitation link before importing shared updates.');
      const incomingContributions = parsed.space.contributions
        .slice(0, 1000)
        .filter((item: unknown) => {
          if (!item || typeof item !== 'object') return false;
          const value = item as Record<string, unknown>;
          return typeof value.id === 'string' && typeof value.memberId === 'string' && typeof value.author === 'string' && typeof value.title === 'string' && typeof value.message === 'string' && typeof value.createdAt === 'string';
        })
        .map((item: CircleContribution) => ({ id: item.id.slice(0, 120), memberId: item.memberId.slice(0, 120), author: item.author.slice(0, 80), title: item.title.slice(0, 160), message: item.message.slice(0, 5000), createdAt: item.createdAt }));
      const knownContributions = new Set(current.contributions.map(item => item.id));
      const mergedContributions = [...current.contributions, ...incomingContributions.filter((item: CircleContribution) => !knownContributions.has(item.id))];
      const knownMembers = new Set(current.members.map(member => member.id));
      const safeMembers = parsed.space.members.slice(0, 100).filter((item: unknown) => {
        if (!item || typeof item !== 'object') return false;
        const value = item as Record<string, unknown>;
        return typeof value.id === 'string' && typeof value.name === 'string' && ['owner', 'contributor', 'viewer'].includes(String(value.role)) && typeof value.joinedAt === 'string';
      });
      const mergedMembers = [...current.members, ...safeMembers.filter((member: { id: string }) => !knownMembers.has(member.id)).map((member: { id: string; name: string; role: 'owner' | 'contributor' | 'viewer'; joinedAt: string }) => ({ id: member.id.slice(0, 120), name: member.name.slice(0, 80), role: member.role, joinedAt: member.joinedAt }))];
      const mergedSpace: SharedSpace = { ...current, name: String(parsed.space.name || current.name).slice(0, 120), description: String(parsed.space.description || current.description).slice(0, 500), members: mergedMembers, contributions: mergedContributions, updatedAt: new Date().toISOString() };
      setData({
        ...data,
        sharedSpaces: data.sharedSpaces.map(item => (item.id === current.id ? mergedSpace : item)),
        circles: data.circles.map(circle => (circle.id === current.circleId ? { ...circle, members: Math.max(circle.members, mergedMembers.length), contributions: Math.max(circle.contributions, mergedContributions.length) } : circle)),
      });
      notify('Shared-space update imported.');
      return;
    }

    const incoming = parsed.workspace || parsed;
    const migrated = migrateWorkspace(incoming);
    if (!migrated) throw new Error('The file is not a valid A Year of Us backup. Your current workspace was not changed.');
    const mediaPayloads = Array.isArray(parsed.mediaPayloads) ? parsed.mediaPayloads : [];
    if (mediaPayloads.length > 5000) throw new Error('This backup contains too many media records.');
    const knownAssetIds = new Set(migrated.mediaAssets.map(asset => asset.id));
    const restoreIds: string[] = [];
    const previousMedia = new Map<string, Blob | null>();
    let restoredBytes = 0;
    let restoredAudioCount = 0;
    try {
      for (const item of mediaPayloads) {
        if (!item || typeof item.id !== 'string' || !knownAssetIds.has(item.id) || typeof item.dataUrl !== 'string') continue;
        const dataMatch = /^data:(image\/(?:jpeg|png|webp|gif|avif)|video\/(?:mp4|webm|quicktime)|application\/pdf|text\/(?:plain|markdown));base64,([A-Za-z0-9+/]+=*)$/.exec(item.dataUrl);
        if (!dataMatch || item.dataUrl.length > 140 * 1024 * 1024) throw new Error('A media record in this backup has an unsupported format.');
        restoredBytes += Math.floor(dataMatch[2].length * 0.75);
        if (restoredBytes > MAX_TOTAL_BACKUP_BYTES) throw new Error('The restored media exceeds the 350 MB safety limit.');
        if (previousMedia.has(item.id)) throw new Error('This backup contains duplicate media identifiers.');
        previousMedia.set(item.id, await getMediaBlob(item.id));
        await restoreMediaBlob(item.id, item.dataUrl);
        restoreIds.push(item.id);
      }

      // Restore v4 user-local audio payloads (backward compatible with v1–v3 backups without audioPayloads)
      const validatedAudio = await validateAudioBackupPayloads(
        parsed.audioPayloads,
        migrated.soundStudio?.userAudioAssets || [],
        restoredBytes
      );
      for (const entry of validatedAudio.entries) {
        previousMedia.set(entry.mediaBlobId, await getMediaBlob(entry.mediaBlobId));
        await saveMediaBlob(entry.mediaBlobId, entry.blob);
        restoreIds.push(entry.mediaBlobId);
        restoredAudioCount += 1;
      }
    } catch (restoreError) {
      await Promise.allSettled(
        restoreIds.map(async id => {
          const previous = previousMedia.get(id);
          if (previous) await saveMediaBlob(id, previous);
          else await deleteMediaBlob(id);
        })
      );
      throw restoreError;
    }
    setData(migrated);
    const restoredMediaCount = restoreIds.length - restoredAudioCount;
    notify(`Backup restored. ${restoredMediaCount} media and ${restoredAudioCount} audio file(s) recovered.`);
  };

  const importWorkspace = (file?: File) => {
    if (!file) return;
    if (file.size > 400 * 1024 * 1024) {
      notify('The selected package exceeds the 400 MB import limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed: any = JSON.parse(String(reader.result));
        if (isEncryptedPackage(parsed)) {
          openPassphrasePrompt({
            title: 'Decrypt A Year of Us package',
            subtitle: 'Enter the passphrase used when this encrypted backup or Circle pack was created.',
            requireConfirm: false,
            confirmLabel: 'Decrypt & import',
            onSubmit: async passphrase => {
              const decrypted = JSON.parse(await decryptPackage(parsed, passphrase));
              await processImportedPayload(decrypted);
            },
          });
          return;
        }
        await processImportedPayload(parsed);
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Could not import this file.');
      }
    };
    reader.readAsText(file);
  };

  const clearDemo = () => {
    setData(createEmptyWorkspace());
    notify('Sample content removed. Your personal workspace is ready.');
  };

  const openPreview = (item: Experience) => {
    setActive(item);
    setModal('preview');
  };

  const filteredExperiences = useMemo(
    () =>
      data?.experiences.filter(
        x =>
          (filter === 'All' || typeLabel(x.type) === filter) &&
          (x.title + ' ' + x.recipient + ' ' + x.message).toLowerCase().includes(search.toLowerCase())
      ) || [],
    [data, filter, search]
  );

  const filteredPeople = useMemo(
    () => data?.people.filter(p => (p.name + ' ' + p.group + ' ' + p.role + ' ' + p.email).toLowerCase().includes(search.toLowerCase())) || [],
    [data, search]
  );

  const detailPerson = useMemo(
    () => data?.people.find(p => p.id === detailPersonId) || null,
    [data, detailPersonId]
  );

  const navButton = (item: { id: Page; label: string; icon: LucideIcon }) => {
    const Icon = item.icon;
    return (
      <button
        key={item.id}
        className={'nav-item ' + (page === item.id ? 'active' : '')}
        aria-current={page === item.id ? 'page' : undefined}
        onClick={() => setNav(item.id)}
      >
        <Icon size={17} />
        <span>{item.label}</span>
        {item.id === 'inbox' && counts.unread > 0 ? <em>{counts.unread}</em> : null}
      </button>
    );
  };

  const experienceCard = (item: Experience) => (
    <article className="experience-card card-fade-mount" key={item.id}>
      <button className={coverClass(item.theme) + ' mini-cover'} onClick={() => openPreview(item)} aria-label={'Preview ' + item.title}>
        <span className="cover-ornament">✳</span>
        <span className="cover-label">A YEAR OF US</span>
        <span className="cover-title">{item.title}</span>
        <span className="cover-foot">{item.recipient}</span>
      </button>
      <div className="experience-info">
        <div className="row-between">
          <span className="eyebrow-small">{typeLabel(item.type)}</span>
          <button
            className="icon-button tiny"
            onClick={() => updateData({ experiences: data!.experiences.map(e => (e.id === item.id ? { ...e, favorite: !e.favorite } : e)) })}
            aria-label="Toggle favourite"
          >
            <Star size={15} fill={item.favorite ? 'currentColor' : 'none'} className={item.favorite ? 'gold-icon' : ''} />
          </button>
        </div>
        <h3>{item.title}</h3>
        <p>For {item.recipient}</p>
        {(() => {
          const bgOptions = getExperienceBgTrackOptions(data?.soundStudio?.userAudioAssets || []);
          const currentBgValue = buildExperienceBgTrackValue(item.backgroundTrackSource, item.backgroundTrackId);
          const bgPlaying = playingExpBgId === item.id;
          const volPct = Math.round(clampAudioVolume(item.backgroundTrackVolume, 0.48) * 100);
          const fadeEnabled = item.backgroundTrackFade !== false;
          const autoplayEnabled = Boolean(item.backgroundTrackAutoplay);
          return (
            <div className={`experience-bg-audio-wrap ${item.backgroundTrackId ? 'is-assigned' : ''}`}>
              <div className={`experience-bg-audio-bar ${item.backgroundTrackId ? 'is-assigned' : ''}`}>
                <Music2 size={13} className="experience-bg-audio-icon" aria-hidden="true" />
                <select
                  className="experience-bg-audio-select"
                  value={currentBgValue}
                  onChange={e => handleSelectExperienceBgTrack(item, e.target.value)}
                  aria-label={`Background audio track for ${item.title}`}
                  title={item.backgroundTrackTitle ? `Background track: ${item.backgroundTrackTitle}` : 'Choose background audio track'}
                >
                  <option value="">Background audio: None</option>
                  {item.backgroundTrackSource === 'online' && item.backgroundTrackId && (
                    <optgroup label="Online Discovery (Selected)">
                      <option value={currentBgValue}>
                        {item.backgroundTrackTitle || 'Online track'} ({item.backgroundTrackProvider === 'wikimedia' ? 'Wikimedia' : 'Openverse'})
                      </option>
                    </optgroup>
                  )}
                  <optgroup label="TechSpace Studio Music">
                    {bgOptions.music.map(opt => (
                      <option key={opt.value} value={opt.value}>{opt.title}</option>
                    ))}
                  </optgroup>
                  <optgroup label="Ambient Soundscapes">
                    {bgOptions.ambient.map(opt => (
                      <option key={opt.value} value={opt.value}>{opt.title}</option>
                    ))}
                  </optgroup>
                  {bgOptions.user.length > 0 && (
                    <optgroup label="My Audio (This Device)">
                      {bgOptions.user.map(opt => (
                        <option key={opt.value} value={opt.value}>{opt.title}</option>
                      ))}
                    </optgroup>
                  )}
                </select>
                <button
                  type="button"
                  className="experience-bg-audio-online"
                  onClick={() => setOnlinePickerExp(item)}
                  aria-label={`Browse online audio for ${item.title}`}
                  title="Search Openverse & Wikimedia Commons directly"
                >
                  <Globe size={12} />
                </button>
                <button
                  type="button"
                  className={`experience-bg-audio-play ${bgPlaying ? 'is-playing' : ''}`}
                  disabled={!item.backgroundTrackId}
                  onClick={() => void toggleExperienceBgTrack(item)}
                  aria-label={bgPlaying ? `Pause background track for ${item.title}` : `Preview background track for ${item.title}`}
                  title={item.backgroundTrackTitle ? (bgPlaying ? 'Pause background track' : `Play ${item.backgroundTrackTitle}`) : 'Select a background track first'}
                >
                  {bgPlaying ? <Pause size={12} /> : <Play size={12} />}
                </button>
              </div>
              {item.backgroundTrackId && (
                <div className="experience-bg-controls-row" aria-label={`Audio playback settings for ${item.title}`}>
                  <label className="experience-bg-vol-control">
                    <span>Vol</span>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      value={volPct}
                      onChange={e => handleUpdateExperienceBgSettings(item, { volume: Number(e.target.value) / 100 })}
                      aria-label={`Background volume for ${item.title}`}
                    />
                    <span className="experience-bg-vol-num">{volPct}%</span>
                  </label>
                  <div className="experience-bg-toggles">
                    <button
                      type="button"
                      className={`experience-bg-toggle-btn ${fadeEnabled ? 'active' : ''}`}
                      aria-pressed={fadeEnabled}
                      onClick={() => handleUpdateExperienceBgSettings(item, { fade: !fadeEnabled })}
                      title="Smoothly fade music in and out"
                    >
                      Fade
                    </button>
                    <button
                      type="button"
                      className={`experience-bg-toggle-btn ${autoplayEnabled ? 'active' : ''}`}
                      aria-pressed={autoplayEnabled}
                      onClick={() => handleUpdateExperienceBgSettings(item, { autoplay: !autoplayEnabled })}
                      title="Play background music automatically when opening this experience"
                    >
                      Auto-open
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })()}
        <div className="row-between experience-card-footer">
          <span className="muted tiny-text">{formatDate(item.date)}</span>
          <div className="experience-card-actions">
            <button
              type="button"
              className="experience-quick-share"
              onClick={() => void sharePublicExperience(item)}
              aria-label={`Quick share ${item.title}`}
              title="Copy public keepsake link"
            >
              <Share2 size={13} />
              <span>Share</span>
            </button>
            <button
              type="button"
              className="icon-button tiny experience-quick-export"
              onClick={() => openExperienceQr(item)}
              aria-label={`Generate QR code for ${item.title}`}
              title="Generate scannable QR code"
            >
              <QrCode size={13} />
            </button>
            <button
              type="button"
              className="icon-button tiny experience-quick-export"
              onClick={() => void downloadExperienceImage(item)}
              aria-label={`Export ${item.title} as PNG`}
              title="Download shareable PNG card"
            >
              <Download size={13} />
            </button>
            <button
              type="button"
              className={`icon-button tiny experience-quick-export ${item.soundEffectId ? 'has-sfx' : ''}`}
              onClick={() => setSfxPickerExp(item)}
              aria-label={item.soundEffectId ? `Change sound effect for ${item.title}` : `Include audio sound effects in ${item.title}`}
              title={item.soundEffectTitle ? `Sound effect: ${item.soundEffectTitle}` : 'Include audio sound effects'}
            >
              <Volume2 size={13} />
            </button>
            <button type="button" className="text-button" onClick={() => openPreview(item)}>
              Open <ArrowRight size={13} />
            </button>
          </div>
        </div>
      </div>
    </article>
  );

  const personCard = (person: Person) => {
    const av = avatarStyle(person.color);
    return (
      <article className="person-card person-card-clickable" key={person.id}>
        <button
          type="button"
          className="person-card-main"
          onClick={() => setDetailPersonId(person.id)}
          aria-label={`Open relationship timeline for ${person.name}`}
        >
          <div className={av.className} style={av.style}>{person.initials}</div>
          <div className="person-meta">
            <strong>{person.name}</strong>
            <span>{person.role} · {person.group}{person.birthday ? ` · Birthday ${formatDate(person.birthday)}` : ''}</span>
            <small>{person.note || 'Click to view relationship timeline & linked memories'}</small>
          </div>
        </button>
        <button
          className="icon-button"
          onClick={() => openCreate('experience', 'appreciation', { recipient: person.name })}
          aria-label={'Create appreciation for ' + person.name}
          title="Write appreciation"
        >
          <Heart size={16} />
        </button>
      </article>
    );
  };

  const statCard = (label: string, value: number, Icon: LucideIcon, tone: string, note: string) => (
    <div className="stat-card">
      <div className={'stat-icon ' + tone}><Icon size={18} /></div>
      <div>
        <span>{label}</span>
        <strong>{value.toLocaleString()}</strong>
        <small>{note}</small>
      </div>
    </div>
  );

  const startCollaboration = (circle: Workspace['circles'][number]) => {
    if (!data) return;
    const existing = data.sharedSpaces.find(space => space.circleId === circle.id);
    if (existing) { setActiveSpaceId(existing.id); return; }
    const now = new Date().toISOString();
    const localMemberId = uid('member');
    const ownerLabel = data.ownerDisplayName || data.workspaceName || 'Circle owner';
    const space: SharedSpace = {
      id: circle.id, circleId: circle.id, name: circle.name, description: circle.description,
      theme: circle.theme, ownerName: ownerLabel, role: 'owner', localMemberId,
      members: [{ id: localMemberId, name: ownerLabel, role: 'owner', joinedAt: now }],
      contributions: [], createdAt: now, updatedAt: now,
    };
    updateData({
      sharedSpaces: [space, ...data.sharedSpaces],
      circles: data.circles.map(item => (item.id === circle.id ? { ...item, status: 'Offline collaboration ready' } : item)),
    });
    setActiveSpaceId(space.id);
    notify('Offline collaboration is ready.');
  };

  const inviteToSpace = async (space: SharedSpace, role: 'contributor' | 'viewer') => {
    try {
      const payload: CircleInvitePayload = {
        kind: 'circle-invite', version: 1, circleId: space.circleId, name: space.name,
        description: space.description, theme: space.theme, ownerName: space.ownerName,
        role, issuedAt: new Date().toISOString(),
      };
      const signedInvite = await signPayload(payload as unknown as Record<string, unknown>);
      const link = buildFragmentLink('invite', signedInvite as unknown as Record<string, unknown>);
      const label = role === 'viewer' ? 'view-only' : 'contributor';
      const outcome = await triggerNativeShare({
        title: `Join ${space.name}`,
        text: `You are invited as a ${label} to this A Year of Us Circle.`,
        url: link,
      });
      if (outcome === 'completed') {
        notify('Circle invitation shared.');
        return;
      }
      if (outcome === 'cancelled') return;
      const copied = await copyTextSafely(link);
      if (copied.ok) {
        notify(`${label[0].toUpperCase()}${label.slice(1)} invitation link copied.`);
      } else {
        downloadFile(`a-year-of-us-${space.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-invite.txt`, link, 'text/plain');
        notify('Invitation link saved as a text file.');
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not create this invitation.');
    }
  };

  const addSpaceContribution = (space: SharedSpace) => {
    if (!data || space.role === 'viewer') return notify('This invitation is view-only.');
    if (!contributionTitle.trim() || !contributionMessage.trim()) return notify('Add a title and a message for your contribution.');
    const item: CircleContribution = {
      id: uid('contribution'),
      memberId: space.localMemberId,
      author: contributionAuthor.trim() || data.ownerDisplayName || data.workspaceName || 'Circle member',
      title: contributionTitle.trim().slice(0, 160),
      message: contributionMessage.trim().slice(0, 5000),
      createdAt: new Date().toISOString(),
    };
    updateData({
      sharedSpaces: data.sharedSpaces.map(current => (current.id === space.id ? { ...current, contributions: [item, ...current.contributions], updatedAt: item.createdAt } : current)),
      circles: data.circles.map(circle => (circle.id === space.circleId ? { ...circle, contributions: circle.contributions + 1 } : circle)),
    });
    setContributionTitle('');
    setContributionMessage('');
    notify('Contribution saved on this device.');
  };

  const exportSpaceContributions = async (space: SharedSpace) => {
    try {
      const member = space.members.find(item => item.id === space.localMemberId);
      const pack = makeContributionPack(space, contributionAuthor.trim() || member?.name || data?.workspaceName || 'Circle member');
      const signed = await signPayload(pack as unknown as Record<string, unknown>);
      const filename = `a-year-of-us-${space.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-contributions.ayou`;
      shareJsonOrDownload(filename, JSON.stringify(signed), `Updates for ${space.name}`, 'Encrypted, signed Circle contribution package.');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not export the Circle contribution package.');
    }
  };

  const exportSharedSpaceUpdate = async (space: SharedSpace) => {
    try {
      const pack = makeSpaceSnapshotPack(space);
      const signed = await signPayload(pack as unknown as Record<string, unknown>);
      const filename = `a-year-of-us-${space.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-shared-update.ayou`;
      shareJsonOrDownload(filename, JSON.stringify(signed), `Shared update: ${space.name}`, 'Encrypted, signed Circle update.');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not export the shared update.');
    }
  };

  const enableLocalReminders = async () => {
    if (!data) return;
    const permission = await requestLocalNotificationPermission();
    if (permission === 'unsupported') return notify('This browser does not support notifications.');
    if (permission !== 'granted') return notify('Notification permission was not granted.');
    updateData({ notificationSettings: { ...data.notificationSettings, enabled: true } });
    await showLocalNotification('A Year of Us is ready', 'Advance reminders are enabled on this device.', 'a-year-of-us-test');
    notify('Local reminders enabled on this device.');
  };

  const disableLocalReminders = () => {
    if (!data) return;
    updateData({ notificationSettings: { ...data.notificationSettings, enabled: false } });
    notify('Local reminders paused on this device.');
  };

  const updateReminderTime = (time: string) => {
    if (!data) return;
    updateData({ notificationSettings: { ...data.notificationSettings, time } });
  };

  const toggleLeadDay = (day: number) => {
    if (!data) return;
    const current = data.notificationSettings.leadDays || [7, 1, 0];
    const next = current.includes(day) ? current.filter(d => d !== day) : [...current, day];
    updateData({
      notificationSettings: {
        ...data.notificationSettings,
        leadDays: next.length ? next.sort((a, b) => b - a) : [0],
      },
    });
  };

  const enableRemotePush = async () => {
    setRemotePushBusy(true);
    try {
      const pid = getOrCreateParticipantId(user?.uid || null);
      const result = await subscribeForRemotePush(pid);
      setRemotePushSubscribed(true);
      if (result.registeredWithSender) notify('This device is subscribed for server-scheduled Web Push reminders and arrivals.');
      else {
        const exported = await exportRemotePushSubscription();
        if (exported) downloadFile('a-year-of-us-push-subscription.json', exported, 'application/json');
        notify('Device subscription created and exported.');
      }
    } catch (error) {
      const existing = await getExistingRemotePushSubscription();
      setRemotePushSubscribed(Boolean(existing));
      notify(error instanceof Error ? error.message : 'Could not enable remote push on this device.');
    } finally {
      setRemotePushBusy(false);
    }
  };

  const exportPushSubscription = async () => {
    const exported = await exportRemotePushSubscription();
    if (!exported) return notify('There is no active Web Push subscription on this device.');
    downloadFile('a-year-of-us-push-subscription.json', exported, 'application/json');
    notify('Push subscription exported.');
  };

  const disableRemotePush = async () => {
    setRemotePushBusy(true);
    try {
      const pid = getOrCreateParticipantId(user?.uid || null);
      await unsubscribeFromRemotePush(pid);
      setRemotePushSubscribed(false);
      notify('This browser has been unsubscribed from Web Push.');
    } catch {
      notify('Could not remove this device subscription.');
    } finally {
      setRemotePushBusy(false);
    }
  };

  const daysSinceBackup = data?.lastBackupAt
    ? Math.floor((Date.now() - new Date(data.lastBackupAt).getTime()) / 86_400_000)
    : null;
  const showOverviewBackupNudge = Boolean(data && counts.total >= 3 && (daysSinceBackup === null || daysSinceBackup >= 14));

  const renderHome = () => (
    <>
      <Suspense fallback={<ViewFallback />}>
        <CountdownHomeSection
          firebaseUid={user?.uid || null}
          defaultDisplayName={data?.ownerDisplayName || user?.displayName || ''}
          onOpenStage={id => openCountdownStage(id)}
          onOpenExplore={cat => {
            setExplorePresetCategory(cat);
            setNav('explore');
          }}
          onOpenCreate={() => {
            setEditingCountdown(null);
            setAdminCreateGeneralMode(false);
            setNav('create-countdown');
          }}
          onOpenMyCountdowns={() => setNav('my-countdowns')}
          onToast={notify}
        />
      </Suspense>

      <section className="hero-panel">
        <div className="hero-copy">
          <span className="hero-kicker"><Sparkles size={13} /> A SPACE FOR WHAT MATTERS</span>
          <h1>Make room for<br /><em>the meaningful.</em></h1>
          <p>Keep the people close, the memories alive and the little moments beautifully remembered.</p>
          <div className="hero-actions">
            <button className="btn btn-gold" onClick={() => openCreate('experience', 'appreciation')}>
              <Heart size={16} /> Create an appreciation
            </button>
            <button className="btn btn-glass" onClick={() => setNav('memories')}>
              Explore memories <ArrowRight size={15} />
            </button>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="sun-orb" />
          <div className="art-ring ring-one" />
          <div className="art-ring ring-two" />
          <div className="art-card card-back"><span>THE LITTLE THINGS</span><i>stay with us.</i></div>
          <div className="art-card card-front"><span>WITH GRATITUDE</span><strong>Thank you<br />for being here.</strong><small>EVERY MOMENT · EVERY PERSON</small></div>
          <div className="art-spark spark-one">✳</div>
          <div className="art-spark spark-two">✧</div>
        </div>
        <div className="hero-number">NO. 01 <span>—</span> A LIVING COLLECTION</div>
      </section>

      <section className="home-wrapped-campaign">
        <div className="home-wrapped-copy">
          <span><Sparkles size={13}/> THE TECHSPACE PRESENTS · 2026 EDITION</span>
          <h2>Your year. Your people.<br/><em>Your story.</em></h2>
          <p>Bring your photos, videos and favourite moments together. Create a 2026 Wrapped and thank the people who made it matter.</p>
          <button className="home-wrapped-cta" onClick={() => setNav('wrapped')}>Create your 2026 Wrapped <ArrowRight size={15}/></button>
          <small>Guest friendly · Local-first · Photos and video</small>
        </div>
        <div className="home-wrapped-art" aria-hidden="true"><span>2026</span><strong>Wrapped</strong><i>Thank you.</i><b>ONE YEAR · COUNTLESS STORIES</b></div>
      </section>
      {data?.demoMode && (
        <div className="demo-strip">
          <Info size={15} />
          <span><strong>Sample workspace</strong> — this collection contains illustrative demo records.</span>
          <button onClick={clearDemo}>Start with my own data <ArrowRight size={13} /></button>
        </div>
      )}

      {showOverviewBackupNudge && (
        <div className="overview-backup-nudge">
          <AlertTriangle size={16} />
          <span>
            <strong>Protect your collection:</strong>{' '}
            {daysSinceBackup === null
              ? `You have ${counts.total} saved records with no backup exported yet.`
              : `Your last backup was ${daysSinceBackup} days ago.`}
          </span>
          <button className="btn btn-outline" onClick={exportWorkspace}>
            <Download size={14} /> Export backup
          </button>
        </div>
      )}

      {data && (
        <OnboardingChecklistCard
          workspace={data}
          state={onboardingState}
          onNavigate={(target: OnboardingTargetPage) => setNav(target)}
          onReplayTour={handleReplayOnboarding}
          onDismiss={handleDismissChecklist}
        />
      )}

      <section className="stats-grid">
        {statCard('People in your space', counts.people, Users, 'sage-bg', 'Relationships and contacts')}
        {statCard('Memories kept', counts.memories, BookHeart, 'rose-bg', 'Moments worth returning to')}
        {statCard('Created experiences', counts.experiences, FileHeart, 'gold-bg', 'Cards, notes and greetings')}
        {statCard('Upcoming in 90 days', upcomingMoments.length, CalendarDays, 'blue-bg', 'Birthdays, dates & letters')}
      </section>

      <div className="usage-home-strip">
        <div className="usage-home-strip-icon"><Activity size={17} /></div>
        <div className="usage-home-strip-copy">
          <strong>Public usage tracker</strong>
          <span>View live anonymous community totals for users, Wrapped stories, exports, shares, and Sound Studio.</span>
        </div>
        <button className="btn btn-outline" onClick={() => setNav('usage')}>
          View live pulse <ArrowRight size={14} />
        </button>
      </div>

      <section className="section-block">
        <div className="section-heading">
          <div>
            <span className="eyebrow-small">A GOOD PLACE TO BEGIN</span>
            <h2>Make something meaningful</h2>
            <p>Small gestures can hold a lot of meaning.</p>
          </div>
          <button className="text-button" onClick={() => setNav('create')}>Explore all <ArrowRight size={14} /></button>
        </div>
        <div className="quick-grid">
          <button className="quick-card quick-appreciation" onClick={() => openCreate('experience', 'appreciation')}>
            <span className="quick-icon"><Heart size={19} /></span>
            <strong>Say thank you</strong>
            <small>Create a personal appreciation</small>
            <ArrowRight size={16} />
          </button>
          <button className="quick-card quick-greeting" onClick={() => openCreate('experience', 'christmas')}>
            <span className="quick-icon"><Gift size={19} /></span>
            <strong>Send a greeting</strong>
            <small>Celebrate a special occasion</small>
            <ArrowRight size={16} />
          </button>
          <button className="quick-card quick-memory" onClick={() => openCreate('memory')}>
            <span className="quick-icon"><BookHeart size={19} /></span>
            <strong>Keep a memory</strong>
            <small>Save a moment worth keeping</small>
            <ArrowRight size={16} />
          </button>
          <button className="quick-card quick-letter" onClick={() => openCreate('letter')}>
            <span className="quick-icon"><Mail size={19} /></span>
            <strong>Write a letter</strong>
            <small>Leave something for tomorrow</small>
            <ArrowRight size={16} />
          </button>
        </div>
      </section>

      <div className="two-column">
        <section className="section-block panel">
          <div className="section-heading compact">
            <div>
              <span className="eyebrow-small">FROM YOUR COLLECTION</span>
              <h2>Recently created</h2>
            </div>
            <button className="icon-button" onClick={() => setNav('appreciation')} aria-label="View all appreciations">
              <ArrowRight size={17} />
            </button>
          </div>
          <div className="recent-list">
            {data?.experiences.length ? (
              data.experiences.slice(0, 4).map(item => (
                <div className="recent-row" key={item.id}>
                  <div className={'recent-mark mark-' + item.theme}><Heart size={16} /></div>
                  <div className="recent-copy">
                    <strong>{item.title}</strong>
                    <span>For {item.recipient} · {typeLabel(item.type)}</span>
                  </div>
                  <button className="icon-button" onClick={() => openPreview(item)} aria-label={`Open ${item.title}`}>
                    <ChevronRight size={17} />
                  </button>
                </div>
              ))
            ) : (
              <div className="compact-empty">
                <p>No appreciations or greetings yet.</p>
                <button className="text-button" onClick={() => openCreate('experience', 'appreciation')}>
                  Create your first note <ArrowRight size={13} />
                </button>
              </div>
            )}
          </div>
        </section>

        <section className="section-block panel upcoming-panel">
          <div className="section-heading compact">
            <div>
              <span className="eyebrow-small">SMART UPCOMING FEED</span>
              <h2>Moments ahead</h2>
            </div>
            <button className="icon-button" onClick={() => setNav('calendar')} aria-label="Open moments calendar">
              <ArrowRight size={17} />
            </button>
          </div>
          <div className="occasion-list">
            {upcomingMoments.length ? (
              upcomingMoments.slice(0, 5).map(moment => (
                <div className="occasion-row upcoming-feed-row" key={moment.id}>
                  <div className="date-tile">
                    <strong>{new Date(moment.date + 'T12:00:00').getDate()}</strong>
                    <span>{new Date(moment.date + 'T12:00:00').toLocaleDateString('en', { month: 'short' }).toUpperCase()}</span>
                  </div>
                  <div className="upcoming-feed-copy">
                    <strong>{moment.title}</strong>
                    <span>
                      {moment.daysAway === 0 ? 'Today' : moment.daysAway === 1 ? 'Tomorrow' : `In ${moment.daysAway} days`}
                      {' · '}
                      {moment.subtitle}
                    </span>
                  </div>
                  {moment.person && (
                    <button
                      className="text-button"
                      onClick={() => openCreate('experience', moment.kind === 'birthday' ? 'birthday' : 'appreciation', { recipient: moment.person || '' })}
                    >
                      Wish
                    </button>
                  )}
                </div>
              ))
            ) : (
              <div className="compact-empty">
                <p>Record birthdays, occasions, celebrations, or scheduled letters to see live countdowns here.</p>
                <button className="text-button" onClick={() => openCreate('occasion')}>
                  Add an occasion <ArrowRight size={13} />
                </button>
              </div>
            )}
          </div>
        </section>
      </div>

      <section className="section-block circle-banner">
        <div className="circle-banner-icon"><UsersRound size={22} /></div>
        <div>
          <span className="eyebrow-small">GOOD THINGS ARE BETTER TOGETHER</span>
          <h2>Make a little room for everyone.</h2>
          <p>Bring people together to build a shared collection of appreciation and memories—offline or live in real time.</p>
        </div>
        <button className="btn btn-dark" onClick={() => setNav('circles')}>Open Circles <ArrowRight size={15} /></button>
      </section>
    </>
  );

  const renderExperiences = (mode: 'appreciation' | 'greetings') => {
    const items = mode === 'appreciation'
      ? filteredExperiences.filter(x => ['appreciation', 'thank-you'].includes(x.type))
      : filteredExperiences.filter(x => !['appreciation', 'thank-you'].includes(x.type));
    return (
      <>
        <div className="page-intro">
          <div>
            <span className="eyebrow-small">YOUR CREATIONS</span>
            <h1>{pageTitles[page]}</h1>
            <p>Thoughtful words, beautifully kept. Edit, download as PNG/HTML, or create a public keepsake link.</p>
          </div>
          <button className="btn btn-dark" onClick={() => openCreate('experience', mode === 'greetings' ? 'christmas' : 'appreciation')}>
            <Plus size={16} /> Create new
          </button>
        </div>
        <div className="filter-row">
          {['All', 'Appreciation', 'Christmas', 'Birthday', 'New Year', 'Thank you', 'Milestone'].map(f => (
            <button className={'filter-chip ' + (filter === f ? 'selected' : '')} key={f} onClick={() => setFilter(f)}>
              {f}
            </button>
          ))}
        </div>
        {items.length ? (
          <div className="experience-grid">{items.map(experienceCard)}</div>
        ) : (
          <EmptyState title="Nothing here yet" text="Create your first experience or change your filters." action="Create an experience" onClick={() => openCreate('experience', mode === 'greetings' ? 'christmas' : 'appreciation')} />
        )}
      </>
    );
  };

  const renderPeople = () => (
    <>
      <div className="page-intro">
        <div>
          <span className="eyebrow-small">RELATIONSHIPS, NOT JUST CONTACTS</span>
          <h1>{pageTitles.people}</h1>
          <p>Click anyone to open their full relationship timeline—every linked memory, appreciation, upcoming date, and note.</p>
        </div>
        <button className="btn btn-dark" onClick={() => openCreate('person')}>
          <Plus size={16} /> Add a person
        </button>
      </div>
      <div className="people-summary">
        <div><strong>{data?.people.length || 0}</strong><span>People saved</span></div>
        <div><strong>{new Set(data?.people.map(p => p.group)).size || 0}</strong><span>Relationship groups</span></div>
        <div><strong>{data?.people.filter(p => p.birthday).length || 0}</strong><span>Birthdays recorded</span></div>
      </div>
      <div className="people-grid">{filteredPeople.map(personCard)}</div>
      {filteredPeople.length === 0 && (
        <EmptyState title="No people found" text="Try another search or add someone important." action="Add a person" onClick={() => openCreate('person')} />
      )}
    </>
  );

  const renderMemories = () => (
    <MemoryLibrary
      memories={data!.memories}
      albums={data!.albums}
      folders={data!.folders}
      mediaAssets={data!.mediaAssets}
      people={data!.people}
      designs={data!.designs}
      letters={data!.letters}
      journalEntries={data!.journalEntries}
      celebrations={data!.celebrations}
      wrappedProjects={data!.wrappedProjects || []}
      appreciationCampaigns={data!.appreciationCampaigns || []}
      onChange={patch => updateData(patch)}
      notify={notify}
      focusMemoryId={focusMemoryId}
      prefillPersonName={prefillMemoryPerson}
      onClearPrefill={() => setPrefillMemoryPerson('')}
    />
  );

  const renderCalendar = () => (
    <MomentsCalendar
      occasions={data!.occasions}
      people={data!.people}
      celebrations={data!.celebrations}
      onOccasionsChange={items => updateData({ occasions: items })}
      notify={notify}
      focusOccasionId={focusOccasionId}
    />
  );

  const renderCreate = () => (
    <>
      <div className="page-intro">
        <div>
          <span className="eyebrow-small">A THOUGHTFUL PLACE TO START</span>
          <h1>Create something meaningful.</h1>
          <p>Choose an experience. Make it yours. Keep it close or share it with someone.</p>
        </div>
      </div>
      <div className="create-grid">
        {[
          { title: 'Appreciation', text: 'Tell someone what their presence means to you.', icon: Heart, theme: 'quick-appreciation', type: 'appreciation' },
          { title: 'Christmas greeting', text: 'Send a warm note for the season.', icon: Gift, theme: 'quick-greeting', type: 'christmas' },
          { title: 'New Year greeting', text: 'Welcome the next chapter with intention.', icon: Sparkles, theme: 'quick-memory', type: 'new-year' },
          { title: 'Birthday or milestone', text: 'Celebrate a person and their moment.', icon: CalendarHeart, theme: 'quick-letter', type: 'birthday' },
        ].map(x => {
          const I = x.icon;
          return (
            <button key={x.title} className={'create-tile ' + x.theme} onClick={() => openCreate('experience', x.type)}>
              <span className="quick-icon"><I size={21} /></span>
              <h3>{x.title}</h3>
              <p>{x.text}</p>
              <span className="tile-link">Start creating <ArrowRight size={14} /></span>
            </button>
          );
        })}
        <button className="create-tile" onClick={() => openCreate('memory')}>
          <span className="quick-icon"><BookHeart size={21} /></span>
          <h3>Save a memory</h3>
          <p>Preserve a story, a photograph or a little detail.</p>
          <span className="tile-link">Keep a moment <ArrowRight size={14} /></span>
        </button>
        <button className="create-tile" onClick={() => openCreate('letter')}>
          <span className="quick-icon"><Mail size={21} /></span>
          <h3>Write a future letter</h3>
          <p>Leave a note for yourself or someone you love.</p>
          <span className="tile-link">Write a letter <ArrowRight size={14} /></span>
        </button>
        <button className="create-tile" onClick={() => openCreate('circle')}>
          <span className="quick-icon"><UsersRound size={21} /></span>
          <h3>Start a Circle</h3>
          <p>Create a shared collection for a group moment.</p>
          <span className="tile-link">Bring people together <ArrowRight size={14} /></span>
        </button>
      </div>
    </>
  );

  const renderCircles = () => {
    const selectedSpace = data?.sharedSpaces.find(space => space.id === activeSpaceId) || null;
    return (
      <>
        <div className="page-intro">
          <div>
            <span className="eyebrow-small">SHARED EXPERIENCES</span>
            <h1>{pageTitles.circles}</h1>
            <p>Collaborate live in real time via optional Cloud Circles, or exchange encrypted offline Circle packs with zero server required.</p>
          </div>
          <button className="btn btn-dark" onClick={() => openCreate('circle')}>
            <Plus size={16} /> Create offline Circle
          </button>
        </div>

        <LiveCirclePanel
          user={user}
          savedCircleIds={data?.liveCircleIds || []}
          ownerDisplayName={data?.ownerDisplayName || data?.workspaceName || ''}
          initialJoinCircleId={initialLiveCircleId}
          onSaveCircleId={id => {
            if (!data) return;
            const set = new Set([...(data.liveCircleIds || []), id]);
            updateData({ liveCircleIds: Array.from(set) });
          }}
          onRemoveCircleId={id => {
            if (!data) return;
            updateData({ liveCircleIds: (data.liveCircleIds || []).filter(cid => cid !== id) });
          }}
          onClearInitialJoin={onClearLiveCircleHash}
          notify={notify}
        />

        <div className="collab-status-panel">
          <div className="collab-status-icon"><UsersRound size={20} /></div>
          <div>
            <strong>Offline portable Circles</strong>
            <span>Signed invite links and encrypted contribution packs work completely offline with no account required.</span>
          </div>
          <div className="collab-status-tag">LOCAL + PORTABLE</div>
        </div>

        <div className="circle-grid">
          {data?.circles.map(circle => {
            const space = data.sharedSpaces.find(item => item.circleId === circle.id);
            return (
              <article className="circle-card" key={circle.id}>
                <div className={'circle-cover cover-' + circle.theme}>
                  <UsersRound size={28} />
                  <span>{space?.members.length || circle.members} PEOPLE</span>
                </div>
                <div className="circle-card-body">
                  <div className="row-between">
                    <span className="eyebrow-small">{space ? `${space.role.toUpperCase()} · OFFLINE` : circle.status}</span>
                    <button className="icon-button tiny" aria-label={`Delete ${circle.name}`} onClick={() => deleteOfflineCircle(circle.id)}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <h3>{circle.name}</h3>
                  <p>{circle.description}</p>
                  <div className="row-between">
                    <span>{space?.contributions.length ?? circle.contributions} contributions</span>
                    <button className="text-button" onClick={() => (space ? setActiveSpaceId(space.id) : startCollaboration(circle))}>
                      {space ? 'Open shared space' : 'Enable collaboration'} <ArrowRight size={13} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {selectedSpace && (
          <section className="shared-space-panel">
            <div className="shared-space-heading">
              <div>
                <span className="eyebrow-small">OFFLINE SHARED SPACE · {selectedSpace.role.toUpperCase()}</span>
                <h2>{selectedSpace.name}</h2>
                <p>{selectedSpace.description}</p>
              </div>
              <button className="icon-button" onClick={() => setActiveSpaceId('')} aria-label="Close shared space">
                <X size={18} />
              </button>
            </div>
            <div className="shared-space-stats">
              <div><strong>{selectedSpace.members.length}</strong><span>Members on this copy</span></div>
              <div><strong>{selectedSpace.contributions.length}</strong><span>Contributions on this copy</span></div>
              <div><strong>{selectedSpace.role === 'owner' ? 'Full' : selectedSpace.role === 'contributor' ? 'Write' : 'Read'}</strong><span>Local permission</span></div>
            </div>
            <div className="collab-invite-actions">
              {selectedSpace.role === 'owner' && (
                <>
                  <button className="btn btn-dark" onClick={() => inviteToSpace(selectedSpace, 'contributor')}><UserPlus size={15} /> Invite contributor</button>
                  <button className="btn btn-outline" onClick={() => inviteToSpace(selectedSpace, 'viewer')}><Eye size={15} /> Invite viewer</button>
                </>
              )}
              <button className="btn btn-outline" onClick={() => exportSharedSpaceUpdate(selectedSpace)}><FileDown size={15} /> Export shared update</button>
              <button className="btn btn-outline" onClick={() => contributionImportRef.current?.click()}><FileUp size={15} /> Import update pack</button>
              <input ref={contributionImportRef} type="file" accept="application/json,.json,.ayou" hidden onChange={event => { importWorkspace(event.target.files?.[0]); event.currentTarget.value = ''; }} />
            </div>
            {selectedSpace.role !== 'viewer' && (
              <div className="contribution-composer">
                <div><span className="eyebrow-small">ADD TO THE COLLECTION</span><h3>Leave something meaningful</h3></div>
                <label>Your name<input value={contributionAuthor || selectedSpace.members.find(member => member.id === selectedSpace.localMemberId)?.name || ''} onChange={event => setContributionAuthor(event.target.value)} placeholder="Your display name" maxLength={80} /></label>
                <label>Contribution title<input value={contributionTitle} onChange={event => setContributionTitle(event.target.value)} placeholder="A moment, message or memory" maxLength={160} /></label>
                <label>Your message<textarea rows={3} value={contributionMessage} onChange={event => setContributionMessage(event.target.value)} placeholder="Write a note for everyone in this Circle..." maxLength={5000} /></label>
                <button className="btn btn-dark" onClick={() => addSpaceContribution(selectedSpace)}><MessageSquare size={15} /> Save contribution</button>
              </div>
            )}
            <div className="shared-members">
              <div className="section-heading compact"><div><span className="eyebrow-small">PEOPLE IN THIS COPY</span><h3>Members</h3></div><span className="pill-soft">{selectedSpace.members.length} listed</span></div>
              <div className="member-chip-list">
                {selectedSpace.members.map(member => (
                  <span className="member-chip" key={member.id}>
                    <span>{member.name.split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase()}</span>
                    <strong>{member.name}</strong>
                    <small>{member.role}</small>
                  </span>
                ))}
              </div>
            </div>
            <div className="shared-contributions">
              <div className="section-heading compact">
                <div><span className="eyebrow-small">COLLECTION ACTIVITY</span><h3>Contributions</h3></div>
                <button className="btn btn-outline" onClick={() => exportSpaceContributions(selectedSpace)}><FileDown size={14} /> Export my updates</button>
              </div>
              {selectedSpace.contributions.length ? (
                <div className="contribution-list">
                  {selectedSpace.contributions.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(item => (
                    <article className="contribution-card" key={item.id}>
                      <div className="row-between"><strong>{item.title}</strong><span>{formatDate(item.createdAt.slice(0, 10))}</span></div>
                      <p>{item.message}</p>
                      <small>By {item.author}</small>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="helper-line">No contributions have arrived in this copy yet.</p>
              )}
            </div>
          </section>
        )}
      </>
    );
  };

  const renderLetters = () => (
    <LettersJournal
      letters={data!.letters}
      journalEntries={data!.journalEntries}
      mediaAssets={data!.mediaAssets}
      onLettersChange={items => updateData({ letters: items })}
      onJournalChange={items => updateData({ journalEntries: items })}
      onMediaChange={items => updateData({ mediaAssets: items })}
      notify={notify}
      initialTab={lettersInitialTab}
      prefillRecipient={prefillLetterRecipient}
      onClearPrefill={() => setPrefillLetterRecipient('')}
    />
  );

  const handleShareCelebration = async (cel: CelebrationDelivery) => {
    const sig = cel.message.branding.signature ? `\n\n— ${cel.message.branding.signature}` : '';
    const text = `${cel.message.heading}\n\n${cel.message.greetingLine}\n\n${cel.message.bodyParagraphs.join('\n\n')}${sig}`;
    const url = buildCanonicalShareUrl({
      type: 'celebration',
      resourceId: cel.eventId,
    });
    const outcome = await triggerNativeShare({ title: cel.message.heading, text, url });
    if (outcome === 'completed') {
      const { celebration: updated } = await recordCelebrationShare(cel.id, user?.uid || null);
      setCelebrations(prev => prev.map(c => (c.id === updated.id ? updated : c)));
      notify('Celebration shared.');
      return;
    }
    if (outcome === 'cancelled') return;
    const copied = await copyTextSafely(`${text}\n\n${url}`);
    if (copied.ok) {
      const { celebration: updated } = await recordCelebrationShare(cel.id, user?.uid || null);
      setCelebrations(prev => prev.map(c => (c.id === updated.id ? updated : c)));
      notify('Celebration message copied to share.');
    } else {
      notify(copied.error || 'Could not copy celebration message.');
    }
  };

  const renderInbox = () => {
    const activeLeads = data?.notificationSettings.leadDays || [7, 1, 0];
    return (
      <>
        <div className="page-intro">
          <div>
            <span className="eyebrow-small">CELEBRATIONS, KEEPSAKES & REMINDERS</span>
            <h1>{pageTitles.inbox}</h1>
            <p>Your permanent celebration messages, Circle updates, and configurable advance reminders.</p>
          </div>
          <button
            className="btn btn-outline"
            onClick={() => {
              updateData({ inbox: data!.inbox.map(x => ({ ...x, unread: false })) });
              void markAllServerNotificationsRead(user?.uid || null)
                .then(() => {
                  setServerNotifications(prev => prev.map(n => (n.read ? n : { ...n, read: true })));
                })
                .catch(() => {});
            }}
          >
            <Check size={15} /> Mark all read
          </button>
        </div>

        <section className="mb-8">
          <CelebrationInbox
            celebrations={celebrations}
            notifications={serverNotifications}
            offlineFallback={celebrationsOffline}
            onMarkSeen={async id => {
              const { celebration: updated } = await markCelebrationSeen(id, user?.uid || null);
              setCelebrations(prev => prev.map(c => (c.id === updated.id ? updated : c)));
            }}
            onMarkRead={async (id, read) => {
              const { celebration: updated } = await markCelebrationRead(id, read, user?.uid || null);
              setCelebrations(prev => prev.map(c => (c.id === updated.id ? updated : c)));
            }}
            onToggleSave={async (id, saved) => {
              const { celebration: updated } = await toggleCelebrationSaved(id, saved, user?.uid || null);
              setCelebrations(prev => prev.map(c => (c.id === updated.id ? updated : c)));
              notify(saved ? 'Celebration saved to keepsakes.' : 'Removed from saved keepsakes.');
            }}
            onShare={handleShareCelebration}
            onReplayArrival={cel => {
              setArrivalInitialStage('complete');
              setActiveArrivalCelebration(cel);
            }}
            onMarkAllNotificationsRead={async () => {
              await markAllServerNotificationsRead(user?.uid || null);
              setServerNotifications(prev => prev.map(n => (n.read ? n : { ...n, read: true })));
            }}
            onOpenStage={evId => openCountdownStage(evId)}
          />
        </section>

        <section className="notification-settings-card">
          <div className="notification-settings-icon"><BellRing size={21} /></div>
          <div className="notification-settings-copy">
            <span className="eyebrow-small">SMART ADVANCE REMINDERS</span>
            <h3>Remember the moments before they arrive.</h3>
            <p>Choose when on-device reminders fire for birthdays, occasions, celebrations, and scheduled letters.</p>
            <div className="lead-time-row">
              <span className="field-label">Remind me:</span>
              {[
                { day: 7, label: '7 days before' },
                { day: 3, label: '3 days before' },
                { day: 1, label: '1 day before' },
                { day: 0, label: 'On the day' },
              ].map(opt => (
                <button
                  key={opt.day}
                  type="button"
                  className={`filter-chip ${activeLeads.includes(opt.day) ? 'selected' : ''}`}
                  onClick={() => toggleLeadDay(opt.day)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="notification-controls">
              <label>
                <Clock3 size={14} /> Reminder time
                <input type="time" value={data?.notificationSettings.time || '09:00'} onChange={event => updateReminderTime(event.target.value)} />
              </label>
              {data?.notificationSettings.enabled ? (
                <button className="btn btn-outline" onClick={disableLocalReminders}>Pause reminders</button>
              ) : (
                <button className="btn btn-dark" onClick={enableLocalReminders}><Bell size={15} /> Enable on this device</button>
              )}
            </div>
            <small className="notification-status">
              {data?.notificationSettings.enabled ? 'Enabled on this device' : 'Paused'} · Browser permission: {typeof Notification === 'undefined' ? 'unsupported' : Notification.permission}
            </small>
          </div>
        </section>

        <section className="remote-push-panel">
          <div className="remote-push-heading">
            <div className="notification-settings-icon"><Send size={19} /></div>
            <div>
              <span className="eyebrow-small">CROSS-DEVICE DELIVERY · WEB PUSH</span>
              <h3>Remote notifications</h3>
              <p>Subscribe this browser to receive scheduled countdown reminders and arrival messages even when the app is closed.</p>
            </div>
          </div>
          <div className="remote-push-actions">
            {remotePushSubscribed ? (
              <>
                <span className="push-state"><CheckCircle2 size={15} /> Browser subscription active</span>
                <button className="btn btn-outline" onClick={exportPushSubscription}>Export subscription</button>
                <button className="btn btn-outline" disabled={remotePushBusy} onClick={disableRemotePush}>Unsubscribe</button>
              </>
            ) : (
              <button className="btn btn-dark" disabled={remotePushBusy || !serverVapidReady || !isRemotePushSupported()} onClick={enableRemotePush}>
                {remotePushBusy ? 'Connecting…' : 'Enable remote push'}
              </button>
            )}
          </div>
          <small className="notification-status">
            {!isRemotePushSupported()
              ? 'This browser context does not support Web Push.'
              : !serverVapidReady
                ? 'Connect to the backend server with Web Push VAPID keys active to enable background delivery.'
                : 'Server Web Push (VAPID) ready for countdown confirmations, reminders, and arrivals.'}
          </small>
        </section>

        <div className="inbox-list">
          {data?.inbox.length ? (
            data.inbox.map(item => (
              <article className={'inbox-item ' + (item.unread ? 'unread' : '')} key={item.id}>
                <div className="avatar avatar-sage">{item.sender.split(' ').map(x => x[0]).join('').slice(0, 2)}</div>
                <div className="inbox-copy">
                  <div className="row-between">
                    <strong>{item.title}</strong>
                    <span>{formatDate(item.date)}</span>
                  </div>
                  <p>{item.message}</p>
                  <div className="row-between">
                    <small>From {item.sender} · {item.kind}</small>
                    <div className="button-row">
                      {item.unread && (
                        <button className="text-button" onClick={() => updateData({ inbox: data.inbox.map(x => (x.id === item.id ? { ...x, unread: false } : x)) })}>
                          Mark read
                        </button>
                      )}
                      <button
                        className="icon-button tiny"
                        aria-label={`Delete ${item.title}`}
                        onClick={() => updateData({ inbox: data.inbox.filter(x => x.id !== item.id) })}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))
          ) : (
            <EmptyState title="Your inbox is calm" text="Circle updates and imported notifications will appear here." action="Explore Circles" onClick={() => setNav('circles')} />
          )}
        </div>
      </>
    );
  };

  const renderBusiness = () => (
    <BusinessAppreciation
      campaigns={data!.campaigns}
      onChange={items => updateData({ campaigns: items })}
      notify={notify}
      focusCampaignId={focusCampaignId}
    />
  );

  const renderDesign = () => (
    <CreativeStudio
      designs={data!.designs}
      templates={data!.templates}
      mediaAssets={data!.mediaAssets}
      onChange={items => updateData({ designs: items })}
      onMediaChange={items => updateData({ mediaAssets: items })}
      onSendToExperiences={payload => {
        const exp: Experience = {
          id: uid('experience'),
          type: 'appreciation',
          title: payload.title,
          recipient: payload.recipient,
          message: payload.message,
          date: todayIso(),
          status: 'Created in Studio',
          theme: payload.theme,
          favorite: false,
          demo: false,
          photo: payload.photo,
          signature: 'With appreciation',
        };
        updateData({ experiences: [exp, ...data!.experiences] });
        notify('Saved to Appreciation studio! Opening preview.');
        openPreview(exp);
      }}
      onCopyPublicLink={payload => {
        void sharePublicExperience({ ...payload, type: 'appreciation' });
      }}
      notify={notify}
      focusDesignId={focusDesignId}
    />
  );

  const renderCelebrations = () => (
    <CelebrationEngine
      celebrations={data!.celebrations}
      people={data!.people}
      mediaAssets={data!.mediaAssets}
      user={user}
      onChange={items => updateData({ celebrations: items })}
      onMediaChange={items => updateData({ mediaAssets: items })}
      notify={notify}
      workspaceName={data!.ownerDisplayName || data!.workspaceName}
      focusCelebrationId={focusCelebrationId}
    />
  );

  const renderWrapped = () => (
    <WrappedStudio
      projects={data!.wrappedProjects || []}
      mediaAssets={data!.mediaAssets}
      people={data!.people}
      ownerName={data!.ownerDisplayName || user?.displayName || data!.workspaceName}
      isRegistered={Boolean(user)}
      ownerId={user?.uid}
      cloudSyncEnabled={Boolean(user && data!.cloudSyncEnabled)}
      cloudMediaSecret={data!.cloudMediaSecret}
      hostedLinks={data!.hostedLinks || []}
      syncConflicts={data!.syncConflicts || []}
      onProjectsChange={items => updateData({ wrappedProjects: items })}
      onMediaChange={items => updateData({ mediaAssets: items })}
      onHostedLinksChange={links => updateData({ hostedLinks: links })}
      soundStudio={data!.soundStudio}
      customWrappedTemplates={data!.customWrappedTemplates || []}
      onCustomTemplatesChange={next => updateData({ customWrappedTemplates: next })}
      onVoiceOverSaved={asset => {
        const current = ensureSoundStudioState(data!.soundStudio);
        updateData({
          soundStudio: {
            ...current,
            userAudioAssets: [asset, ...current.userAudioAssets.filter(a => a.id !== asset.id)],
          },
        });
      }}
      pendingSoundtrack={pendingSoundtrack}
      onConsumePendingSoundtrack={() => setPendingSoundtrack(null)}
      onOpenSoundStudio={() => setNav('sound-studio')}
      onConflictsChange={conflicts => updateData({ syncConflicts: conflicts })}
      onEnsureCloudSecret={secret => updateData({ cloudMediaSecret: secret })}
      initialProjectId={focusWrappedProject?.id}
      initialEditorMode={focusWrappedProject?.mode}
      onConsumeInitialProject={() => setFocusWrappedProject(null)}
      notify={notify}
    />
  );

  const renderProjects = () => (
    <MyProjectsHub
      wrappedProjects={data!.wrappedProjects || []}
      designs={data!.designs || []}
      appreciationCampaigns={data!.appreciationCampaigns || []}
      onOpenWrappedProject={(projectId, mode) => {
        setFocusWrappedProject({ id: projectId, mode });
        setNav('wrapped');
      }}
      onCreateNewWrapped={() => {
        setFocusWrappedProject(null);
        setNav('wrapped');
      }}
      onUpdateWrappedProjects={items => updateData({ wrappedProjects: items })}
      onOpenDesign={designId => {
        setFocusDesignId(designId);
        setNav('design');
      }}
      onOpenCampaign={campaignId => {
        setFocusCampaignId(campaignId);
        setNav('appreciation-campaigns');
      }}
      onOpenCreateHub={() => setNav('create')}
      notify={notify}
    />
  );

  const renderSoundStudio = () => (
    <SoundStudio
      soundStudio={data!.soundStudio}
      wrappedProjects={data!.wrappedProjects || []}
      onSoundStudioChange={next => updateData({ soundStudio: next })}
      onApplySoundtrackToWrapped={item => {
        setPendingSoundtrack(item);
        setNav('wrapped');
      }}
      notify={notify}
    />
  );

  const renderAppreciationCampaigns = () => (
    <AppreciationCampaignManager
      campaigns={data!.appreciationCampaigns || []}
      people={data!.people}
      mediaAssets={data!.mediaAssets}
      ownerName={data!.ownerDisplayName || user?.displayName || data!.workspaceName}
      isRegistered={Boolean(user)}
      ownerId={user?.uid}
      hostedLinks={data!.hostedLinks || []}
      onCampaignsChange={items => updateData({ appreciationCampaigns: items })}
      onHostedLinkCreated={link => updateData({ hostedLinks: [link, ...(data!.hostedLinks || []).filter(l => l.shareId !== link.shareId)] })}
      notify={notify}
    />
  );

  const renderYearbook = () => (
    <YearReview
      memories={data!.memories}
      experiences={data!.experiences}
      occasions={data!.occasions}
      celebrations={data!.celebrations}
      journalEntries={data!.journalEntries}
      letters={data!.letters}
      people={data!.people}
      mediaAssets={data!.mediaAssets}
      notify={notify}
    />
  );

  const renderAdmin = () => (
    <>
      <div className="page-intro">
        <div>
          <span className="eyebrow-small">YOUR LOCAL WORKSPACE</span>
          <h1>Workspace overview</h1>
          <p>See what is stored on this device, check backup freshness, and manage optional cloud sync.</p>
        </div>
        <button className="btn btn-dark" onClick={exportWorkspace}>
          <Download size={16} /> Export encrypted backup
        </button>
      </div>
      <div className="stats-grid">
        {statCard('Total saved records', counts.total, Database, 'sage-bg', 'Across all collections')}
        {statCard('People', counts.people, Users, 'rose-bg', 'Relationship profiles')}
        {statCard('Memories & media', data!.memories.length + data!.mediaAssets.length, BookHeart, 'gold-bg', `${data!.mediaAssets.length} media files`)}
        {statCard('Upcoming moments', upcomingMoments.length, CalendarDays, 'blue-bg', 'Next 90 days')}
      </div>
      <div className="settings-card">
        <div className="settings-row">
          <div className="settings-icon"><HardDrive size={18} /></div>
          <div><strong>Local database</strong><span>IndexedDB on this browser with automatic local saves.</span></div>
          <span className="pill-good">Active</span>
        </div>
        <div className="settings-row">
          <div className="settings-icon">{user ? <Cloud size={18} /> : <CloudOff size={18} />}</div>
          <div>
            <strong>Optional Cloud Sync</strong>
            <span>
              {user
                ? `Connected as ${user.email}${data?.lastCloudSyncAt ? ` · Last synced ${new Date(data.lastCloudSyncAt).toLocaleString()}` : ''}`
                : 'Not signed in. Your workspace runs 100% locally.'}
            </span>
          </div>
          <span className={user ? 'pill-good' : 'pill-soft'}>{user ? 'Connected' : 'Local-only'}</span>
        </div>
        <div className="settings-row">
          <div className="settings-icon"><ShieldCheck size={18} /></div>
          <div>
            <strong>Last exported backup</strong>
            <span>{data?.lastBackupAt ? new Date(data.lastBackupAt).toLocaleString() : 'No backup exported yet'}</span>
          </div>
          <span className={data?.lastBackupAt ? 'pill-good' : 'pill-soft'}>{data?.lastBackupAt ? 'Recorded' : 'Pending'}</span>
        </div>
        <div className="settings-row">
          <div className="settings-icon"><Activity size={18} /></div>
          <div>
            <strong>Public community usage tracker</strong>
            <span>Inspect anonymous aggregate counts of users, Wraps, exports, shares, and Sound Studio activity.</span>
          </div>
          <button className="btn btn-outline" onClick={() => setNav('usage')}>
            Open tracker <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </>
  );

  const renderSpace = () => (
    <>
      <div className="page-intro">
        <div>
          <span className="eyebrow-small">YOUR ACCOUNT, YOUR CHOICES</span>
          <h1>{pageTitles.space}</h1>
          <p>Manage your workspace identity, backup health, storage integrity, optional cloud sync, and device transfers.</p>
        </div>
      </div>

      <div className="space-profile">
        <div className="avatar avatar-sage profile-avatar">
          {(data?.ownerDisplayName || data?.workspaceName || 'YO').slice(0, 2).toUpperCase()}
        </div>
        <div>
          <span className="eyebrow-small">{user ? 'LOCAL + CLOUD SYNC READY' : 'LOCAL-FIRST PROFILE'}</span>
          <h2>{data?.workspaceName || 'My Year of Us'}</h2>
          <p>{data?.ownerDisplayName ? `${data.ownerDisplayName} · ` : ''}{user ? user.email : 'Local workspace · No account required'}</p>
        </div>
        <span className="pill-good">{user ? 'Cloud connected' : 'Local mode'}</span>
      </div>

      <CloudSyncPanel
        user={user}
        workspace={data!}
        syncing={cloudSyncing}
        onPushNow={handleCloudPush}
        onPullNow={handleCloudPull}
        onToggleAutoSync={enabled => updateData({ cloudSyncEnabled: enabled })}
        notify={notify}
      />

      <CloudMediaSyncPanel
        isRegistered={Boolean(user)}
        ownerId={user?.uid || ''}
        cloudMediaSecret={data!.cloudMediaSecret}
        projects={data!.wrappedProjects || []}
        mediaAssets={data!.mediaAssets}
        conflicts={data!.syncConflicts || []}
        onEnsureSecret={secret => updateData({ cloudMediaSecret: secret })}
        onProjectsChange={items => updateData({ wrappedProjects: items })}
        onMediaChange={items => updateData({ mediaAssets: items })}
        onConflictsChange={conflicts => updateData({ syncConflicts: conflicts })}
        notify={notify}
      />

      <HostedLinksManager
        links={data!.hostedLinks || []}
        onLinksChange={links => updateData({ hostedLinks: links })}
        notify={notify}
      />

      <BackupHealthPanel
        workspace={data!}
        onUpdateProfile={patch => updateData(patch)}
        onExportBackup={encrypted => (encrypted ? exportWorkspace() : void exportWorkspacePlain())}
        onResetWorkspace={handleResetWorkspace}
        notify={notify}
      />

      <div className="settings-card">
        <h3>Your data belongs to you</h3>
        <p>Export a portable backup (encrypted or plain JSON) or restore a previous archive at any time.</p>
        <div className="button-row">
          <button className="btn btn-dark" onClick={exportWorkspace}><LockKeyhole size={15} /> Export encrypted backup</button>
          <button className="btn btn-outline" onClick={() => void exportWorkspacePlain()}><Download size={15} /> Export JSON backup</button>
          <button className="btn btn-outline" onClick={() => importRef.current?.click()}><Upload size={15} /> Import / restore</button>
          <button
            className="btn btn-outline"
            onClick={async () => {
              const result = await requestPersistentStorage();
              notify(result ? 'Browser granted persistent storage.' : 'Persistent storage was not granted. Export periodic backups.');
            }}
          >
            <Smartphone size={15} /> Request persistent storage
          </button>
          <input
            ref={importRef}
            type="file"
            accept="application/json,.json,.ayou"
            hidden
            onChange={e => {
              importWorkspace(e.target.files?.[0]);
              e.currentTarget.value = '';
            }}
          />
        </div>
      </div>

      <DirectTransfer />

      <div className="settings-card">
        <h3>System setup guide</h3>
        <p>Revisit the step-by-step tour of A Year of Us, adjust your starting goal, or restore the getting-started checklist on Overview.</p>
        <div className="button-row">
          <button type="button" className="btn btn-dark" onClick={handleReplayOnboarding}>
            <Compass size={15} /> Replay onboarding guide
          </button>
          <button type="button" className="btn btn-outline" onClick={handleReplayIntro}>
            <Sparkles size={15} /> Replay intro animation
          </button>
          {onboardingState.checklistDismissed && (
            <button type="button" className="btn btn-outline" onClick={handleShowChecklist}>
              Show checklist on Overview
            </button>
          )}
        </div>
      </div>

      <div className="settings-card">
        <h3>About this project</h3>
        <p><strong>A Year of Us</strong> is a personal project in collaboration with <strong>The TechSpace</strong>.</p>
        <p className="muted">Every Moment. Every Person. Every Reason to Be Grateful.</p>
      </div>
    </>
  );

  const content = () => {
    if (storageError) {
      return (
        <section className="storage-error-panel">
          <ShieldCheck size={32} />
          <h1>Your saved space needs attention</h1>
          <p>{storageError}</p>
          <p>Your existing browser data has not been replaced. Retry the read or restore from a backup.</p>
          <button
            className="btn btn-dark"
            onClick={() => {
              setStorageError('');
              loadWorkspace()
                .then(saved => setData(saved || createEmptyWorkspace()))
                .catch(error => setStorageError(error instanceof Error ? error.message : 'The local workspace could not be opened.'));
            }}
          >
            Retry local storage
          </button>
        </section>
      );
    }
    if (!data) return <div className="loading-state"><div className="loader-orbit" /><p>Preparing your space...</p></div>;
    switch (page) {
      case 'home': return renderHome();
      case 'explore':
        return (
          <Suspense fallback={<ViewFallback />}>
            <ExploreEventsView
              firebaseUid={user?.uid || null}
              defaultDisplayName={data.ownerDisplayName || user?.displayName || ''}
              initialCategory={explorePresetCategory}
              onOpenStage={id => openCountdownStage(id)}
              onOpenCreate={() => {
                setEditingCountdown(null);
                setAdminCreateGeneralMode(false);
                setNav('create-countdown');
              }}
              onToast={notify}
            />
          </Suspense>
        );
      case 'countdown-stage':
        return (
          <Suspense fallback={<ViewFallback />}>
            <CinematicCountdownStage
              eventId={activeCountdownId}
              inviteToken={activeCountdownInvite || undefined}
              firebaseUid={user?.uid || null}
              defaultDisplayName={data.ownerDisplayName || user?.displayName || ''}
              onBack={() => {
                onClearLiveCircleHash();
                setNav('explore');
              }}
              onOpenStage={id => openCountdownStage(id)}
              onEditEvent={ev => {
                setEditingCountdown(ev);
                setAdminCreateGeneralMode(ev.kind === 'general');
                setNav('create-countdown');
              }}
              onSaveAfterglowMemory={handleSaveAfterglowMemory}
              onOpenMotionLibrary={() => setNav('motion-library')}
              onToast={notify}
            />
          </Suspense>
        );
      case 'create-countdown':
        return (
          <Suspense fallback={<ViewFallback />}>
            <CountdownCreationStudio
              firebaseUid={user?.uid || null}
              defaultDisplayName={data.ownerDisplayName || user?.displayName || ''}
              editingEvent={editingCountdown}
              adminGeneralMode={adminCreateGeneralMode}
              onCancel={() => {
                setEditingCountdown(null);
                setAdminCreateGeneralMode(false);
                setNav('my-countdowns');
              }}
              onSaved={saved => {
                setEditingCountdown(null);
                setAdminCreateGeneralMode(false);
                openCountdownStage(saved.id);
              }}
              onToast={notify}
            />
          </Suspense>
        );
      case 'my-countdowns':
        return (
          <Suspense fallback={<ViewFallback />}>
            <MyCountdownsDashboard
              firebaseUid={user?.uid || null}
              onOpenStage={id => openCountdownStage(id)}
              onOpenCreate={() => {
                setEditingCountdown(null);
                setAdminCreateGeneralMode(false);
                setNav('create-countdown');
              }}
              onEditEvent={ev => {
                setEditingCountdown(ev);
                setAdminCreateGeneralMode(ev.kind === 'general');
                setNav('create-countdown');
              }}
              onOpenExplore={() => setNav('explore')}
              onToast={notify}
            />
          </Suspense>
        );
      case 'countdown-admin':
        return (
          <Suspense fallback={<ViewFallback />}>
            <EventAdminConsole
              onCreateGeneralEvent={() => {
                setEditingCountdown(null);
                setAdminCreateGeneralMode(true);
                setNav('create-countdown');
              }}
              onEditEvent={ev => {
                setEditingCountdown(ev);
                setAdminCreateGeneralMode(true);
                setNav('create-countdown');
              }}
              onOpenStage={id => openCountdownStage(id)}
              onToast={notify}
            />
          </Suspense>
        );
      case 'motion-library':
        return (
          <Suspense fallback={<ViewFallback />}>
            <CelebrationMotionStudio
              isAdminMode={false}
              onOpenStage={id => openCountdownStage(id)}
              onToast={notify}
            />
          </Suspense>
        );
      case 'projects': return renderProjects();
      case 'wrapped': return renderWrapped();
      case 'sound-studio': return renderSoundStudio();
      case 'appreciation-campaigns': return renderAppreciationCampaigns();
      case 'create': return renderCreate();
      case 'appreciation': return renderExperiences('appreciation');
      case 'greetings': return renderExperiences('greetings');
      case 'people': return renderPeople();
      case 'memories': return renderMemories();
      case 'calendar': return renderCalendar();
      case 'circles': return renderCircles();
      case 'letters': return renderLetters();
      case 'inbox': return renderInbox();
      case 'business': return renderBusiness();
      case 'design': return renderDesign();
      case 'space': return renderSpace();
      case 'admin': return renderAdmin();
      case 'usage': return <PublicUsageTracker notify={notify} />;
      case 'celebrations': return renderCelebrations();
      case 'yearbook': return renderYearbook();
      default: return renderHome();
    }
  };

  if (!data) {
    return (
      <>
        <div className="app-loading">
          <div className="brand-loading">a year <i>of</i> us</div>
          <div className="loader-orbit" />
          <p>Making space for what matters.</p>
        </div>
        <IntroSplash
          open={introOpen}
          ready={Boolean(storageError)}
          replayKey={introReplayKey}
          onDone={() => setIntroOpen(false)}
        />
      </>
    );
  }

  const userInitials = (data.ownerDisplayName || user?.displayName || data.workspaceName || 'YO').slice(0, 2).toUpperCase();

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-to-content">Skip to main content</a>
      <aside className={'sidebar ' + (menuOpen ? 'sidebar-open' : '')}>
        <button className="brand-lockup" onClick={() => setNav('home')}>
          <span>a year <i>of</i> us</span>
          <small>EVERY MOMENT, EVERY PERSON</small>
        </button>
        <div className="side-mode">
          <span className={'status-dot ' + (!online ? 'offline' : '')} />
          <span>{user ? 'LOCAL + CLOUD SYNC' : 'PERSONAL WORKSPACE'}</span>
        </div>
        <nav>
          {navGroups.map(group => (
            <div className="nav-group" key={group.label}>
              <span className="nav-label">{group.label}</span>
              {group.items.map(navButton)}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <Sprout size={17} />
            <p>Make room for the moments that make life feel full.</p>
          </div>
          <div className="sidebar-user">
            <div className="avatar avatar-sage">{userInitials}</div>
            <div>
              <strong>{data.workspaceName || 'My workspace'}</strong>
              <span>{user ? 'Cloud sync ready' : 'Local collection'}</span>
            </div>
            <button className="icon-button" onClick={() => setNav('space')} aria-label="Open workspace settings">
              <Settings size={16} />
            </button>
          </div>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="topbar-mobile">
            <button className="icon-button" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle navigation"><Menu size={20} /></button>
            <span className="brand-mini">a year <i>of</i> us</span>
          </div>
          <div className="breadcrumb">
            <span>YOUR WORKSPACE</span>
            <ChevronRight size={13} />
            <strong>{pageTitles[page]}</strong>
          </div>
          <div className="top-actions">
            <button
              type="button"
              className="search-box search-trigger-btn"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open global search (Command K)"
            >
              <Search size={16} />
              <span>Search everything...</span>
              <kbd>⌘ K</kbd>
            </button>
            <div className="connection-pill">
              <span className={'status-dot ' + (!online ? 'offline' : '')} />
              {!online ? 'Offline' : user ? 'Cloud ready' : 'Local ready'}
            </div>
            <button className="icon-button notification-button" onClick={() => setNav('inbox')} aria-label="Open inbox">
              <Bell size={18} />
              {counts.unread > 0 && <b />}
            </button>
            <button className="avatar avatar-sage user-avatar" onClick={() => setNav('space')} aria-label="Open settings">
              {userInitials}
            </button>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="page-content">
          {!online && (
            <div className="pwa-status-banner offline" role="status">
              <CloudOff size={15} />
              <span>You are offline. Changes stay safely saved on this device and will sync when you reconnect.</span>
            </div>
          )}
          {online && installPrompt && !installDismissed && (
            <div className="pwa-status-banner install" role="region" aria-label="Install app">
              <Download size={15} />
              <span>Install <strong>A Year of Us</strong> for faster launch and offline access on this device.</span>
              <div className="pwa-status-actions">
                <button
                  type="button"
                  className="btn btn-dark btn-xs"
                  onClick={() => {
                    void installPrompt.prompt().then(() => installPrompt.userChoice).finally(() => setInstallPrompt(null));
                  }}
                >
                  Install
                </button>
                <button type="button" className="icon-button" onClick={() => setInstallDismissed(true)} aria-label="Dismiss install banner">
                  <X size={14} />
                </button>
              </div>
            </div>
          )}
          <div className="page-motion" key={page}>
            <ErrorBoundary key={page}>
              <Suspense fallback={<ViewFallback />}>
                {content()}
              </Suspense>
            </ErrorBoundary>
          </div>
          <footer className="app-footer">
            <span>© {new Date().getFullYear()} A Year of Us</span>
            <span>Made with care · In collaboration with The TechSpace</span>
            <button onClick={() => setNav('space')}>Privacy & data <ArrowRight size={12} /></button>
          </footer>
        </main>
      </div>

      <nav className="mobile-nav" aria-label="Primary destinations">
        {[
          { id: 'home' as Page, icon: LayoutDashboard, label: 'Home' },
          { id: 'wrapped' as Page, icon: Sparkles, label: 'Create' },
          { id: 'memories' as Page, icon: BookHeart, label: 'Memories' },
          { id: 'projects' as Page, icon: FolderKanban, label: 'Projects' },
          { id: 'circles' as Page, icon: UsersRound, label: 'Circle' },
        ].map(x => {
          const I = x.icon;
          const isActive =
            page === x.id ||
            (x.id === 'wrapped' && ['create', 'sound-studio', 'design', 'appreciation', 'appreciation-campaigns', 'greetings', 'celebrations'].includes(page)) ||
            (x.id === 'circles' && ['people', 'space', 'admin'].includes(page));
          return (
            <button key={x.id} className={isActive ? 'active' : ''} onClick={() => setNav(x.id)}>
              <I size={19} />
              <span>{x.label}</span>
            </button>
          );
        })}
      </nav>

      <SoundPlayerBar
        onApplyToWrapped={itemId => {
          const isLic = Boolean(getLicensedTrackById(itemId));
          const localAsset = !isLic ? data.soundStudio?.userAudioAssets.find(a => a.id === itemId) : undefined;
          setPendingSoundtrack({
            source: isLic ? 'licensed-catalogue' : (localAsset?.source || 'user-local'),
            id: itemId,
          });
          setNav('wrapped');
        }}
      />

      {menuOpen && <button className="mobile-scrim" onClick={() => setMenuOpen(false)} aria-label="Close menu" />}

      <CommandPalette
        open={paletteOpen}
        workspace={data}
        onClose={() => setPaletteOpen(false)}
        onSelect={handlePaletteSelect}
        onNavigatePage={target => setNav(target as Page)}
        onOpenOnboarding={() => setOnboardingOpen(true)}
        onReplayIntro={handleReplayIntro}
      />

      <SystemOnboardingModal
        open={onboardingOpen && !introOpen}
        state={onboardingState}
        workspace={data}
        onStateChange={persistOnboarding}
        onUpdateWorkspace={updateData}
        onNavigate={(target: OnboardingTargetPage) => setNav(target)}
        onClose={handleOnboardingClose}
      />

      <IntroSplash
        open={introOpen}
        ready
        replayKey={introReplayKey}
        onDone={() => setIntroOpen(false)}
      />

      <PersonDetailModal
        person={detailPerson}
        workspace={data}
        onClose={() => setDetailPersonId('')}
        onSavePerson={updated => {
          updateData({ people: data.people.map(p => (p.id === updated.id ? updated : p)) });
          notify(`Updated ${updated.name}.`);
        }}
        onDeletePerson={id => {
          const found = data.people.find(p => p.id === id);
          updateData({ people: data.people.filter(p => p.id !== id) });
          if (found) notify(`Removed ${found.name} from My People.`);
        }}
        onQuickCreate={(action, person) => {
          if (action === 'appreciation') openCreate('experience', 'appreciation', { recipient: person.name });
          else if (action === 'greeting') openCreate('experience', 'birthday', { recipient: person.name });
          else if (action === 'occasion') openCreate('occasion', 'occasion', { person: person.name });
          else if (action === 'memory') {
            setPrefillMemoryPerson(person.name);
            setNav('memories');
          } else if (action === 'letter') {
            setPrefillLetterRecipient(person.name);
            setLettersInitialTab('letters');
            setNav('letters');
          }
        }}
        onJumpTo={(targetPage, id) => {
          setNav(targetPage);
          if (targetPage === 'memories' && id) setFocusMemoryId(id);
          if (targetPage === 'calendar' && id) setFocusOccasionId(id);
          if (targetPage === 'celebrations' && id) setFocusCelebrationId(id);
          if ((targetPage === 'appreciation' || targetPage === 'greetings') && id) {
            const exp = data.experiences.find(e => e.id === id);
            if (exp) openPreview(exp);
          }
        }}
      />

      {modal && (
        <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setModal(null); }}>
          <section
            className={'modal-card ' + (modal === 'preview' ? 'preview-modal' : '')}
            role="dialog"
            aria-modal="true"
            aria-labelledby="global-modal-title"
          >
            <div className="modal-top">
              <div>
                <span className="eyebrow-small">{modal === 'preview' ? 'A PERSONAL EXPERIENCE' : 'MAKE IT YOURS'}</span>
                <h2 id="global-modal-title">
                  {modal === 'preview'
                    ? 'A closer look'
                    : ({
                        experience: editingExperienceId ? 'Edit experience' : 'Create an experience',
                        person: activePersonId ? 'Edit person' : 'Add someone important',
                        memory: 'Save a memory',
                        occasion: 'Add an occasion',
                        circle: 'Create an offline Circle',
                        letter: 'Write a letter',
                        campaign: 'New appreciation campaign',
                      }[modal] || 'Create')}
                </h2>
              </div>
              <button className="icon-button" onClick={() => setModal(null)} aria-label="Close dialog"><X size={19} /></button>
            </div>

            {modal === 'preview' && active ? (
              <>
                <div className={coverClass(active.theme) + ' preview-cover'}>
                  <span className="cover-label">A YEAR OF US · {typeLabel(active.type).toUpperCase()}</span>
                  <span className="preview-recipient">FOR {active.recipient.toUpperCase()}</span>
                  <h1>{active.title}</h1>
                  {active.photo && <img className="preview-photo" src={active.photo} alt="User added keepsake" />}
                  <p>{active.message}</p>
                  <span className="cover-foot">WITH APPRECIATION</span>
                </div>
                <div className="preview-actions">
                  <button type="button" className={active.soundEffectId ? 'btn btn-gold' : 'btn btn-outline'} onClick={() => setSfxPickerExp(active)}>
                    <Volume2 size={15} /> {active.soundEffectId ? `SFX: ${active.soundEffectTitle || 'Included'}` : 'Include sound effects'}
                  </button>
                  {active.soundEffectId && (
                    <button type="button" className="btn btn-outline" onClick={() => toggleExperienceSfx(active)}>
                      {playingExpSfxId === active.id ? <><Pause size={15} /> Stop sound</> : <><Play size={15} /> Play sound</>}
                    </button>
                  )}
                  {active.backgroundTrackId && (
                    <button type="button" className={playingExpBgId === active.id ? 'btn btn-gold' : 'btn btn-outline'} onClick={() => void toggleExperienceBgTrack(active)}>
                      {playingExpBgId === active.id ? <><Pause size={15} /> Pause music</> : <><Music2 size={15} /> Play: {active.backgroundTrackTitle || 'Background music'}</>}
                    </button>
                  )}
                  <button type="button" className="btn btn-outline" onClick={() => setOnlinePickerExp(active)}>
                    <Globe size={15} /> {active.backgroundTrackSource === 'online' ? 'Change online track' : 'Browse online music'}
                  </button>
                  <button className="btn btn-dark" onClick={() => void downloadExperienceImage(active)}><Download size={15} /> Download PNG</button>
                  <button className="btn btn-outline" onClick={() => void downloadExperience(active)}><FileHeart size={15} /> Download HTML</button>
                  <button className="btn btn-outline" onClick={() => shareExperience(active)}><Share2 size={15} /> Share message</button>
                  <button className="btn btn-gold" onClick={() => void sharePublicExperience(active)}><Link2 size={15} /> Copy public link</button>
                  <button className="btn btn-outline" onClick={() => editExperience(active)}><Pencil size={15} /> Edit</button>
                  <button className="btn btn-danger" onClick={() => deleteExperience(active)}><Trash2 size={15} /> Delete</button>
                </div>
                {active.backgroundTrackId && (
                  <div className="preview-audio-settings" aria-label="Experience background audio settings">
                    <label className="experience-bg-vol-control">
                      <span>Music volume</span>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        value={Math.round(clampAudioVolume(active.backgroundTrackVolume, 0.48) * 100)}
                        onChange={e => handleUpdateExperienceBgSettings(active, { volume: Number(e.target.value) / 100 })}
                        aria-label="Preview music volume"
                      />
                      <span className="experience-bg-vol-num">{Math.round(clampAudioVolume(active.backgroundTrackVolume, 0.48) * 100)}%</span>
                    </label>
                    <label className="preview-audio-check">
                      <input
                        type="checkbox"
                        checked={active.backgroundTrackFade !== false}
                        onChange={e => handleUpdateExperienceBgSettings(active, { fade: e.target.checked })}
                      />
                      <span>Fade in / out</span>
                    </label>
                    <label className="preview-audio-check">
                      <input
                        type="checkbox"
                        checked={Boolean(active.backgroundTrackAutoplay)}
                        onChange={e => handleUpdateExperienceBgSettings(active, { autoplay: e.target.checked })}
                      />
                      <span>Play music on open</span>
                    </label>
                  </div>
                )}
                {active.backgroundTrackAttribution && (
                  <p className="helper-line">
                    <Music2 size={14} /> {active.backgroundTrackAttribution}
                  </p>
                )}
                <p className="helper-line">
                  <Info size={14} /> Public links include built-in &amp; open-licence audio settings; downloaded HTML files bundle audio directly for offline playback.
                </p>
              </>
            ) : (
              <form
                className="modal-form"
                onSubmit={e => {
                  e.preventDefault();
                  if (modal === 'experience') saveExperience();
                  if (modal === 'person') savePerson();
                  if (modal === 'memory') saveMemory();
                  if (modal === 'occasion') saveOccasion();
                  if (modal === 'circle') saveCircle();
                  if (modal === 'letter') saveLetter();
                  if (modal === 'campaign') saveCampaign();
                }}
              >
                {modal === 'experience' && (
                  <>
                    <label>
                      Experience type
                      <select value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}>
                        <option value="appreciation">Appreciation</option>
                        <option value="christmas">Christmas greeting</option>
                        <option value="new-year">New Year greeting</option>
                        <option value="birthday">Birthday</option>
                        <option value="thank-you">Thank you</option>
                        <option value="milestone">Milestone</option>
                        <option value="business">Business appreciation</option>
                      </select>
                    </label>
                    <label>
                      Title
                      <input required value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="A note of gratitude" />
                    </label>
                    <label>
                      For someone
                      <input list="people-datalist" value={form.recipient} onChange={e => setForm({ ...form, recipient: e.target.value })} placeholder="Name or group" />
                      <datalist id="people-datalist">
                        {data.people.map(p => <option key={p.id} value={p.name} />)}
                      </datalist>
                    </label>
                    <label>
                      Your message
                      <textarea required rows={5} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} placeholder="Write in your own words..." />
                    </label>
                    <div className="assist-strip">
                      <Sparkles size={15} />
                      <span>Need a starting point?</span>
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            message: form.message
                              ? form.message + '\n\nI appreciate the little things you do and the way you make space for others. Thank you for being part of my story.'
                              : 'I appreciate the little things you do and the way you make space for others. Thank you for being part of my story.',
                          })
                        }
                      >
                        Add a thoughtful prompt
                      </button>
                    </div>
                    <div className="form-grid">
                      <label>
                        Design mood
                        <select value={form.theme} onChange={e => setForm({ ...form, theme: e.target.value })}>
                          {themesList.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
                        </select>
                      </label>
                      <label>
                        Occasion date
                        <input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} />
                      </label>
                    </div>
                    <div className="upload-choice">
                      <input ref={photoRef} type="file" accept="image/*" hidden onChange={e => uploadPhoto(e.target.files?.[0])} />
                      <button type="button" className="btn btn-outline" onClick={() => photoRef.current?.click()}><ImagePlus size={15} /> Add a photograph</button>
                      {photo && <span className="pill-good"><Check size={12} /> Image ready</span>}
                    </div>
                  </>
                )}
                {modal === 'person' && (
                  <>
                    <label>
                      Full name
                      <input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Enter their name" />
                    </label>
                    <div className="form-grid">
                      <label>
                        Relationship group
                        <select value={form.group} onChange={e => setForm({ ...form, group: e.target.value })}>
                          {['Family', 'Friends', 'Work', 'Mentors', 'Business', 'Community', 'Other'].map(x => <option key={x}>{x}</option>)}
                        </select>
                      </label>
                      <label>
                        Relationship
                        <input value={form.role} onChange={e => setForm({ ...form, role: e.target.value })} placeholder="Friend, aunt, mentor..." />
                      </label>
                      <label>
                        Email (optional)
                        <input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="name@example.com" />
                      </label>
                      <label>
                        Birthday (optional)
                        <input type="date" value={form.birthday} onChange={e => setForm({ ...form, birthday: e.target.value })} />
                      </label>
                    </div>
                    <div className="color-picker-field">
                      <span className="field-label">Avatar colour</span>
                      <div className="color-dot-row">
                        {PERSON_COLORS.map(c => (
                          <button
                            key={c}
                            type="button"
                            className={`color-swatch-btn ${form.color === c ? 'selected' : ''}`}
                            style={{ background: c }}
                            aria-label={`Choose colour ${c}`}
                            onClick={() => setForm({ ...form, color: c })}
                          />
                        ))}
                      </div>
                    </div>
                    <label>
                      Personal note
                      <textarea rows={3} value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} placeholder="What would you like to remember about them?" />
                    </label>
                  </>
                )}
                {modal === 'memory' && (
                  <>
                    <label>Memory title<input required value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="A moment worth keeping" /></label>
                    <div className="form-grid">
                      <label>Date<input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></label>
                      <label>Collection<select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{['Everyday', 'Family', 'Friendship', 'Milestone', 'Work', 'Travel', 'Reflection'].map(x => <option key={x}>{x}</option>)}</select></label>
                    </div>
                    <label>Story or caption<textarea rows={4} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} placeholder="What made this moment worth keeping?" /></label>
                    <label>People in this memory<input value={form.person} onChange={e => setForm({ ...form, person: e.target.value })} placeholder="Names, separated by commas" /></label>
                    <div className="upload-choice">
                      <input ref={photoRef} type="file" accept="image/*" hidden onChange={e => uploadPhoto(e.target.files?.[0])} />
                      <button type="button" className="btn btn-outline" onClick={() => photoRef.current?.click()}><ImagePlus size={15} /> Add a photograph</button>
                      {photo && <span className="pill-good"><Check size={12} /> Image ready</span>}
                    </div>
                  </>
                )}
                {modal === 'occasion' && (
                  <>
                    <label>Occasion<input required value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="Birthday, anniversary, milestone..." /></label>
                    <div className="form-grid">
                      <label>Date<input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></label>
                      <label>Type<select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{['Birthday', 'Anniversary', 'Milestone', 'Celebration', 'Reminder', 'Other'].map(x => <option key={x}>{x}</option>)}</select></label>
                    </div>
                    <label>Person or group<input value={form.person} onChange={e => setForm({ ...form, person: e.target.value })} placeholder="Who is this moment for?" /></label>
                  </>
                )}
                {modal === 'circle' && (
                  <>
                    <label>Circle name<input required value={form.circleName} onChange={e => setForm({ ...form, circleName: e.target.value })} placeholder="Our family, the Sunday table..." /></label>
                    <label>What is this Circle for?<textarea rows={3} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="A shared place for..." /></label>
                    <p className="helper-line"><Info size={14} /> Creates an offline portable Circle. For live real-time Circles, use the Live Collaborative Circles panel on the Circles page.</p>
                  </>
                )}
                {modal === 'letter' && (
                  <>
                    <label>Letter title<input required value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="Dear future me..." /></label>
                    <label>For<input value={form.recipient} onChange={e => setForm({ ...form, recipient: e.target.value })} placeholder="My future self or a person's name" /></label>
                    <label>Letter<textarea required rows={6} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} placeholder="Write something you want to preserve..." /></label>
                    <label>Intended date<input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></label>
                  </>
                )}
                {modal === 'campaign' && (
                  <>
                    <label>Campaign name<input required value={form.campaignName} onChange={e => setForm({ ...form, campaignName: e.target.value })} placeholder="Year-end customer appreciation" /></label>
                    <label>Audience<select value={form.audience} onChange={e => setForm({ ...form, audience: e.target.value })}>{['Customers', 'Employees', 'Partners', 'Suppliers', 'Community'].map(x => <option key={x}>{x}</option>)}</select></label>
                    <label>Design mood<select value={form.theme} onChange={e => setForm({ ...form, theme: e.target.value })}>{themesList.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
                  </>
                )}
                <div className="modal-footer">
                  <button type="button" className="btn btn-outline" onClick={() => setModal(null)}>Cancel</button>
                  <button type="submit" className="btn btn-dark"><Check size={15} /> Save to my space</button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}

      {passphraseDialog && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label={passphraseDialog.title} onClick={() => !passBusy && setPassphraseDialog(null)}>
          <div className="modal-card passphrase-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-top">
              <div>
                <span className="eyebrow-small">AES-256-GCM ENCRYPTION</span>
                <h2>{passphraseDialog.title}</h2>
              </div>
              <button className="icon-button" disabled={passBusy} onClick={() => setPassphraseDialog(null)} aria-label="Close"><X size={18} /></button>
            </div>
            <p className="field-hint">{passphraseDialog.subtitle}</p>
            <form
              className="modal-form"
              onSubmit={e => {
                e.preventDefault();
                void submitPassphrase();
              }}
            >
              <label>
                Passphrase (min. 12 characters)
                <input
                  type="password"
                  autoFocus
                  autoComplete="new-password"
                  value={passInput}
                  onChange={e => setPassInput(e.target.value)}
                  placeholder="Enter a strong passphrase"
                />
              </label>
              {passphraseDialog.requireConfirm && (
                <label>
                  Confirm passphrase
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={passConfirm}
                    onChange={e => setPassConfirm(e.target.value)}
                    placeholder="Re-enter passphrase"
                  />
                </label>
              )}
              {passError && <p className="passphrase-error" role="alert">{passError}</p>}
              <div className="modal-footer">
                <button type="button" className="btn btn-outline" disabled={passBusy} onClick={() => setPassphraseDialog(null)}>Cancel</button>
                <button type="submit" className="btn btn-dark" disabled={passBusy}>
                  <LockKeyhole size={14} /> {passBusy ? 'Working…' : passphraseDialog.confirmLabel}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <QrCodeModal
        open={Boolean(experienceQr)}
        title={experienceQr?.title || 'A Year of Us Keepsake'}
        subtitle="Public keepsake QR code"
        recipient={experienceQr?.recipient}
        url={experienceQr?.url || ''}
        onClose={() => setExperienceQr(null)}
        notify={notify}
      />

      <SoundEffectsPickerModal
        open={Boolean(sfxPickerExp)}
        experienceTitle={sfxPickerExp?.title || 'this experience'}
        experienceType={sfxPickerExp?.type}
        selectedSoundEffectId={sfxPickerExp?.soundEffectId}
        selectedVolume={sfxPickerExp?.soundEffectVolume ?? 0.72}
        onSelect={(entry, volume) => {
          if (!sfxPickerExp || !data) return;
          stopExperienceSfx();
          const updated: Experience = {
            ...sfxPickerExp,
            soundEffectId: entry?.id,
            soundEffectTitle: entry?.title,
            soundEffectVolume: entry ? volume : undefined,
          };
          updateData({
            experiences: data.experiences.map(e => (e.id === updated.id ? updated : e)),
          });
          if (active?.id === updated.id) setActive(updated);
          notify(entry ? `Included “${entry.title}” in “${updated.title}”.` : `Removed sound effect from “${updated.title}”.`);
        }}
        onClose={() => setSfxPickerExp(null)}
      />

      <ExperienceOnlineAudioModal
        open={Boolean(onlinePickerExp)}
        experienceTitle={onlinePickerExp?.title || 'this experience'}
        selectedOnlineUrl={onlinePickerExp?.backgroundTrackUrl}
        onSelect={result => {
          if (!onlinePickerExp || !data) return;
          if (playingExpBgId === onlinePickerExp.id) stopExperienceBgTrack(false);
          try {
            const updated = applyExperienceOnlineBgTrack(onlinePickerExp, result);
            updateData({
              experiences: data.experiences.map(e => (e.id === updated.id ? updated : e)),
            });
            if (active?.id === updated.id) setActive(updated);
            notify(`Attached “${result.title}” (${result.providerLabel}) to “${updated.title}”.`);
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Could not attach that online track.');
          }
        }}
        onClose={() => setOnlinePickerExp(null)}
      />

      {(() => {
        const unseenBanner = celebrations.find(
          c =>
            !c.seenAt &&
            !dismissedBannerIds.includes(c.id) &&
            activeArrivalCelebration?.id !== c.id
        );
        if (!unseenBanner || page === 'countdown-stage') return null;
        return (
          <GlobalArrivalBanner
            celebration={unseenBanner}
            onOpenWelcome={cel => {
              setArrivalInitialStage('complete');
              setActiveArrivalCelebration(cel);
            }}
            onDismiss={() => setDismissedBannerIds(prev => [...prev, unseenBanner.id])}
          />
        );
      })()}

      {activeArrivalCelebration && (
        <MidnightArrivalExperience
          celebration={activeArrivalCelebration}
          initialStage={arrivalInitialStage}
          onMarkSeen={async id => {
            try {
              const { celebration: updated } = await markCelebrationSeen(id, user?.uid || null);
              setCelebrations(prev => prev.map(c => (c.id === updated.id ? updated : c)));
              setActiveArrivalCelebration(updated);
            } catch {
              const fallbackIso = new Date().toISOString();
              setCelebrations(prev => prev.map(c => (c.id === id ? { ...c, seenAt: fallbackIso } : c)));
            }
          }}
          onToggleSave={async (id, saved) => {
            try {
              const { celebration: updated } = await toggleCelebrationSaved(id, saved, user?.uid || null);
              setCelebrations(prev => prev.map(c => (c.id === updated.id ? updated : c)));
              setActiveArrivalCelebration(updated);
              notify(saved ? 'Celebration saved to keepsakes.' : 'Removed from saved keepsakes.');
            } catch {
              notify('Could not update saved state right now.');
            }
          }}
          onShare={handleShareCelebration}
          onClose={() => setActiveArrivalCelebration(null)}
        />
      )}

      {toast && <div className="toast-message" role="status"><CheckCircle2 size={17} />{toast}</div>}
    </div>
  );
}

function EmptyState({ title, text, action, onClick }: { title: string; text: string; action: string; onClick: () => void }) {
  return (
    <div className="empty-state">
      <div><Sprout size={24} /></div>
      <h3>{title}</h3>
      <p>{text}</p>
      <button className="btn btn-outline" onClick={onClick}>{action} <ArrowRight size={14} /></button>
    </div>
  );
}

export default App;
