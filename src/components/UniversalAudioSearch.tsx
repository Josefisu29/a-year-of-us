import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileAudio,
  Film,
  Info,
  Lock,
  Music2,
  Pause,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  X,
  Youtube,
} from 'lucide-react';
import type { AudioAsset, PendingSoundtrackApply, SoundStudioState } from '../types/soundStudio';
import type {
  AcquisitionConfirmationPayload,
  RightsAuditRecord,
  UniversalAudioCandidate,
  UniversalProviderSearchBucket,
  UniversalProviderStatus,
  UniversalSearchCategory,
  UniversalSearchResponse,
  YouTubeDiscoveryEntry,
} from '../types/universalAudio';
import { formatDurationTime } from '../lib/sound/audioMetadataService';
import { audioPlaybackService, type AudioPlayerSnapshot, type PlayableAudioItem } from '../lib/sound/audioPlaybackService';
import {
  evaluateLicencePolicy,
  formatReviewStatusLabel,
  formatRightLevelLabel,
} from '../lib/sound/licencePolicyEngine';
import { suggestEligibleExportAlternatives } from '../lib/sound/audioExportAdapter';
import {
  acquireUniversalAudioAsset,
  buildLocalSearchBuckets,
  fetchUniversalItemMetadata,
  fetchUniversalProviderStatus,
  searchUniversalAudio,
  type AcquireStage,
  type AudioTransformMeta,
} from '../lib/sound/universalAudioClient';
import { appendRightsAuditLog, recordAcquiredAudioInState } from '../lib/sound/audioLibraryService';
import {
  MOOD_CINEMATIC_TAGS,
  buildMoodEnhancedSearchQuery,
  generateMiniWaveformBars,
  matchesMoodCinematicTags,
} from '../lib/sound/universalAudioEnhancements';
import {
  buildYouTubeExternalLinks,
  extractYouTubeVideoId,
} from '../lib/sound/musicDiscoveryService';
import type { ProviderAvailabilityState } from '../types/universalAudio';

function formatAvailabilityLabel(state?: ProviderAvailabilityState): string {
  switch (state) {
    case 'available':
      return 'Available';
    case 'not_configured':
      return 'Not configured';
    case 'rate_limited':
      return 'Rate limited';
    case 'temporarily_unavailable':
      return 'Temporarily unavailable';
    case 'disabled':
      return 'Disabled';
    case 'requires_authorization':
      return 'Needs authorization';
    default:
      return '';
  }
}

const CATEGORY_TABS: Array<{ id: UniversalSearchCategory; label: string }> = [
  { id: 'all', label: 'All audio' },
  { id: 'music', label: 'Music' },
  { id: 'instrumentals', label: 'Instrumentals' },
  { id: 'sound-effects', label: 'Sound effects' },
  { id: 'ambient', label: 'Ambient' },
  { id: 'voice-narration', label: 'Voice & narration' },
  { id: 'user-audio', label: 'User audio' },
  { id: 'public-domain', label: 'Public domain' },
  { id: 'creative-commons', label: 'Creative Commons' },
];

const QUICK_SEARCH_TERMS = [
  'Nigerian acoustic',
  'Warm piano',
  'Celebration chime',
  'Camera shutter',
  'Ambient rain',
  'Cinematic strings',
  'Gratitude instrumental',
];

const LICENCE_OPTIONS = [
  { value: 'all', label: 'All licences' },
  { value: 'CC0', label: 'CC0 (Public Domain Dedication)' },
  { value: 'PD', label: 'Public Domain Mark' },
  { value: 'CC-BY', label: 'CC BY (Attribution)' },
  { value: 'CC-BY-SA', label: 'CC BY-SA (ShareAlike · Manual review)' },
  { value: 'CC-BY-NC', label: 'CC BY-NC (Non-commercial only)' },
  { value: 'CC-BY-ND', label: 'CC BY-ND (NoDerivatives · Blocked for edit)' },
];

type Props = {
  state: SoundStudioState;
  regionCode: string;
  playerSnap: AudioPlayerSnapshot;
  onSoundStudioChange: (next: SoundStudioState) => void;
  onApplySoundtrackToWrapped: (item: PendingSoundtrackApply) => void;
  onPreviewYouTubeEntry: (entry: YouTubeDiscoveryEntry) => void;
  onNavigateMyAudio: () => void;
  onOnboardingEvent?: (event: 'searched' | 'previewed' | 'acquired') => void;
  notify: (message: string) => void;
};

type DurationFilter = 'all' | 'short' | 'medium' | 'long';
type SortMode = 'relevance' | 'shortest' | 'longest';

function matchesDurationFilter(durationSec: number, filter: DurationFilter): boolean {
  if (filter === 'all') return true;
  if (durationSec <= 0) return false;
  if (filter === 'short') return durationSec <= 15;
  if (filter === 'medium') return durationSec > 15 && durationSec <= 60;
  return durationSec > 60;
}

function isWrappedReadyCandidate(item: UniversalAudioCandidate): boolean {
  if (!item.directDownloadPermitted) return false;
  if (item.rightsReviewStatus === 'unverified-blocked' || item.rightsReviewStatus === 'no-derivatives-blocked') {
    return false;
  }
  return true;
}

function sortBucketItems(items: UniversalAudioCandidate[], mode: SortMode): UniversalAudioCandidate[] {
  if (mode === 'relevance') return items;
  return [...items].sort((a, b) => {
    const da = a.durationSec > 0 ? a.durationSec : Number.MAX_SAFE_INTEGER;
    const db = b.durationSec > 0 ? b.durationSec : Number.MAX_SAFE_INTEGER;
    return mode === 'shortest' ? da - db : db - da;
  });
}

const ACQUIRE_STAGES: Array<{ id: AcquireStage | 'done'; label: string }> = [
  { id: 'verifying', label: 'Verifying licence' },
  { id: 'downloading', label: 'Downloading' },
  { id: 'transforming', label: 'Transforming for Wrapped' },
  { id: 'saving', label: 'Saving to My Audio' },
];

function candidateToPlayable(item: UniversalAudioCandidate): PlayableAudioItem {
  return {
    id: item.id,
    title: item.title,
    artist: item.creator,
    source:
      item.provider === 'local-catalogue'
        ? 'licensed-catalogue'
        : item.provider === 'user-audio'
          ? 'user-local'
          : 'acquired-open-licence',
    durationSec: item.durationSec,
    subtitle: `${item.providerLabel} · ${item.licenceCode}`,
    synthPresetId: item.localSynthPresetId,
    mediaBlobId: item.localMediaBlobId,
    previewUrl: item.previewUrl,
    canUseInWrapped: item.provider === 'local-catalogue' || item.provider === 'user-audio',
  };
}

function getReviewTone(status: UniversalAudioCandidate['rightsReviewStatus']): 'ok' | 'warn' | 'blocked' {
  if (status === 'verified-eligible' || status === 'attribution-required') return 'ok';
  if (status === 'manual-review-required' || status === 'non-commercial-only') return 'warn';
  return 'blocked';
}

export default function UniversalAudioSearch({
  state,
  regionCode,
  playerSnap,
  onSoundStudioChange,
  onApplySoundtrackToWrapped,
  onPreviewYouTubeEntry,
  onNavigateMyAudio,
  onOnboardingEvent,
  notify,
}: Props) {
  const [query, setQuery] = useState('');
  const [creatorFilter, setCreatorFilter] = useState('');
  const [category, setCategory] = useState<UniversalSearchCategory>('all');
  const [selectedMoodTags, setSelectedMoodTags] = useState<string[]>([]);
  const [licenceFilter, setLicenceFilter] = useState('all');
  const [durationFilter, setDurationFilter] = useState<DurationFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('relevance');
  const [wrappedReadyOnly, setWrappedReadyOnly] = useState(false);
  const [providerStatuses, setProviderStatuses] = useState<UniversalProviderStatus[]>([]);
  const [selectedProviders, setSelectedProviders] = useState<string[]>([
    'openverse',
    'wikimedia',
    'local-catalogue',
    'user-audio',
    'youtube-discovery',
  ]);

  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [remoteResponse, setRemoteResponse] = useState<UniversalSearchResponse | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [openversePage, setOpenversePage] = useState(1);
  const [ytPasteInput, setYtPasteInput] = useState('');
  const [ytPasteError, setYtPasteError] = useState('');

  // Rights Confirmation & Acquisition Modal state
  const [modalCandidate, setModalCandidate] = useState<UniversalAudioCandidate | null>(null);
  const [modalLoadingMeta, setModalLoadingMeta] = useState(false);
  const [modalMetaNote, setModalMetaNote] = useState('');
  const [intendedUse, setIntendedUse] = useState<AcquisitionConfirmationPayload['intendedUse']>('personal-wrapped');
  const [confirmedSource, setConfirmedSource] = useState(false);
  const [confirmedPdBoth, setConfirmedPdBoth] = useState(false);
  const [confirmedAttribution, setConfirmedAttribution] = useState(false);
  const [confirmedShareAlike, setConfirmedShareAlike] = useState(false);
  const [confirmedNonCommercial, setConfirmedNonCommercial] = useState(false);
  // Automatic Wrapped audio transform controls
  const [transformForWrap, setTransformForWrap] = useState(true);
  const [targetFormat, setTargetFormat] = useState<'mp3' | 'wav' | 'm4a'>('mp3');
  const [normalizeLoudness, setNormalizeLoudness] = useState(true);
  const [trimDurationSec, setTrimDurationSec] = useState<number>(0);
  const [acquiring, setAcquiring] = useState(false);
  const [acquireStage, setAcquireStage] = useState<AcquireStage | 'done' | null>(null);
  const [acquireFeedback, setAcquireFeedback] = useState<{
    type: 'success' | 'manual' | 'error';
    message: string;
    savedAsset?: AudioAsset;
    sourcePageUrl?: string;
    transformMeta?: AudioTransformMeta;
  } | null>(null);

  useEffect(() => {
    fetchUniversalProviderStatus()
      .then(list => setProviderStatuses(list))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!modalCandidate) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !acquiring) {
        setModalCandidate(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalCandidate, acquiring]);

  const toggleProvider = (providerId: string) => {
    const next = selectedProviders.includes(providerId)
      ? selectedProviders.length > 1
        ? selectedProviders.filter(p => p !== providerId)
        : selectedProviders
      : [...selectedProviders, providerId];
    setSelectedProviders(next);
    const isRemote = ['openverse', 'wikimedia', 'freesound', 'youtube-discovery'].includes(providerId);
    if (isRemote && hasSearched && (query.trim() || selectedMoodTags.length > 0)) {
      void runSearch({ providersOverride: next });
    }
  };

  const runSearch = async (overrides?: {
    q?: string;
    cat?: UniversalSearchCategory;
    lic?: string;
    creator?: string;
    moodTags?: string[];
    page?: number;
    providersOverride?: string[];
  }) => {
    const effectiveMoodTags = overrides?.moodTags ?? selectedMoodTags;
    const rawQuery = overrides?.q !== undefined ? overrides.q : query;
    const effectiveQuery = buildMoodEnhancedSearchQuery(rawQuery, effectiveMoodTags);
    const effectiveCategory = overrides?.cat ?? category;
    const effectiveLicence = overrides?.lic ?? licenceFilter;
    const effectiveCreator = (overrides?.creator ?? creatorFilter).trim();
    const effectivePage = overrides?.page ?? 1;
    const effectiveProviders = overrides?.providersOverride ?? selectedProviders;

    setOpenversePage(effectivePage);
    setHasSearched(true);
    setSearchError('');
    onOnboardingEvent?.('searched');

    const remoteProviderIds = effectiveProviders.filter(p =>
      ['openverse', 'wikimedia', 'freesound', 'youtube-discovery'].includes(p)
    );

    if (!effectiveQuery || effectiveCategory === 'user-audio' || remoteProviderIds.length === 0) {
      setRemoteResponse(null);
      return;
    }

    setSearching(true);
    try {
      const res = await searchUniversalAudio({
        query: effectiveQuery,
        providers: remoteProviderIds,
        category: effectiveCategory,
        licence: effectiveLicence,
        creator: effectiveCreator,
        region: regionCode,
        limit: 10,
        page: effectivePage,
      });
      setRemoteResponse(res);
      if (res.providers?.length) setProviderStatuses(res.providers);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Universal audio search failed.');
      setRemoteResponse(null);
    } finally {
      setSearching(false);
    }
  };

  const handleYtPasteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setYtPasteError('');
    const videoId = extractYouTubeVideoId(ytPasteInput);
    if (!videoId) {
      setYtPasteError('Enter a valid YouTube or YouTube Music URL, or an 11-character video ID.');
      return;
    }
    const links = buildYouTubeExternalLinks(videoId);
    const entry: YouTubeDiscoveryEntry = {
      entryKind: 'youtube-discovery-only',
      id: `yt:${videoId}`,
      youtubeVideoId: videoId,
      title: `YouTube Video (${videoId})`,
      channelTitle: 'Official YouTube Embed',
      durationSec: 0,
      watchUrl: links.youtubeUrl,
      youtubeMusicUrl: links.youtubeMusicUrl,
      embeddable: true,
      providerLabel: 'YouTube Data API v3',
      providerRank: 1,
      rightsReviewStatus: 'discovery-only',
      attributionNotice: 'Discovery preview only via the official visible YouTube IFrame Player. Never extracted, downloaded, or attached to Wrapped exports.',
    };
    setYtPasteInput('');
    onPreviewYouTubeEntry(entry);
    notify('Opened visible official YouTube preview player.');
  };

  const handleToggleMoodTag = (tagId: string) => {
    const nextTags = selectedMoodTags.includes(tagId)
      ? selectedMoodTags.filter(id => id !== tagId)
      : [...selectedMoodTags, tagId];
    setSelectedMoodTags(nextTags);

    if (!query.trim()) {
      if (nextTags.length > 0) {
        void runSearch({ q: '', moodTags: nextTags });
      } else {
        setRemoteResponse(null);
        setHasSearched(false);
      }
    } else if (!hasSearched) {
      void runSearch({ moodTags: nextTags });
    }
  };

  const handleClearMoodTags = () => {
    setSelectedMoodTags([]);
    if (!query.trim()) {
      setRemoteResponse(null);
      setHasSearched(false);
    }
  };

  const hasActiveFilters =
    Boolean(creatorFilter.trim()) ||
    category !== 'all' ||
    selectedMoodTags.length > 0 ||
    licenceFilter !== 'all' ||
    durationFilter !== 'all' ||
    sortMode !== 'relevance' ||
    wrappedReadyOnly;

  const handleClearAllFilters = () => {
    setCreatorFilter('');
    setCategory('all');
    setSelectedMoodTags([]);
    setLicenceFilter('all');
    setDurationFilter('all');
    setSortMode('relevance');
    setWrappedReadyOnly(false);
    if (query.trim()) {
      void runSearch({ cat: 'all', lic: 'all', creator: '', moodTags: [], page: 1 });
    } else {
      setRemoteResponse(null);
      setHasSearched(false);
    }
  };

  // Compute local buckets (A Year of Us Verified Originals + My Audio) cleanly in-memory
  const localBuckets: UniversalProviderSearchBucket[] = useMemo(() => {
    if (!hasSearched && category === 'all' && !query.trim() && selectedMoodTags.length === 0 && !wrappedReadyOnly && durationFilter === 'all') {
      return [];
    }
    const baseBuckets = buildLocalSearchBuckets({
      query,
      category,
      licence: licenceFilter,
      creator: creatorFilter,
      userAudioAssets: state.userAudioAssets,
      includeBuiltIn: selectedProviders.includes('local-catalogue'),
      includeUserAudio: selectedProviders.includes('user-audio') || category === 'user-audio',
    });
    return baseBuckets
      .map(bucket => {
        const filtered = bucket.items.filter(item => {
          if (selectedMoodTags.length > 0 && !matchesMoodCinematicTags(item, selectedMoodTags)) return false;
          if (!matchesDurationFilter(item.durationSec, durationFilter)) return false;
          if (wrappedReadyOnly && !isWrappedReadyCandidate(item)) return false;
          return true;
        });
        return { ...bucket, items: sortBucketItems(filtered, sortMode) };
      })
      .filter(bucket => bucket.items.length > 0);
  }, [hasSearched, query, category, selectedMoodTags, licenceFilter, creatorFilter, durationFilter, sortMode, wrappedReadyOnly, state.userAudioAssets, selectedProviders]);

  // Filter remote bucket items locally by creator, category, licence, duration, wrapped-ready & mood/cinematic tags
  const displayedRemoteBuckets: UniversalProviderSearchBucket[] = useMemo(() => {
    if (!remoteResponse) return [];
    if (category === 'user-audio') return [];
    const usingTagOnlySearch = !query.trim() && selectedMoodTags.length > 0;
    const creatorNeedle = creatorFilter.trim().toLowerCase();
    return remoteResponse.buckets.map(bucket => {
      const filtered = bucket.items.filter(item => {
        if (creatorNeedle && !item.creator.toLowerCase().includes(creatorNeedle)) return false;
        if (licenceFilter !== 'all' && item.licenceCode !== licenceFilter) return false;
        if (!matchesDurationFilter(item.durationSec, durationFilter)) return false;
        if (wrappedReadyOnly && !isWrappedReadyCandidate(item)) return false;
        if (category !== 'all') {
          if (category === 'public-domain' && !(item.licenceCode === 'CC0' || item.licenceCode === 'PD')) return false;
          if (category === 'creative-commons' && !item.licenceCode.startsWith('CC-BY')) return false;
          if (category === 'music' && !(item.category === 'music' || item.category === 'instrumentals')) return false;
          if (
            category !== 'public-domain' &&
            category !== 'creative-commons' &&
            category !== 'music' &&
            item.category !== category
          ) {
            return false;
          }
        }
        // When user typed a query and toggled mood tags, filter strictly by matching mood/cinematic tags.
        // When searching purely via mood tags, keep provider results already returned for those tag terms.
        if (selectedMoodTags.length > 0 && !usingTagOnlySearch) {
          return matchesMoodCinematicTags(item, selectedMoodTags);
        }
        return true;
      });
      return { ...bucket, items: sortBucketItems(filtered, sortMode) };
    });
  }, [remoteResponse, category, licenceFilter, creatorFilter, durationFilter, sortMode, wrappedReadyOnly, selectedMoodTags, query]);

  const allBuckets = useMemo(() => {
    // Keep external open-licence buckets first when searching online, preserving source identity
    return [...displayedRemoteBuckets, ...localBuckets];
  }, [displayedRemoteBuckets, localBuckets]);

  const isPlaying = (id: string) => playerSnap.currentItem?.id === id && playerSnap.status === 'playing';
  const isCurrentTrack = (id: string) => playerSnap.currentItem?.id === id;

  const handlePreviewCandidate = (item: UniversalAudioCandidate) => {
    if (playerSnap.currentItem?.id === item.id) {
      void audioPlaybackService.togglePlayPause();
      return;
    }
    if (!item.previewAvailable) {
      notify('Audio preview is unavailable for this item. Open the source page to inspect it.');
      return;
    }
    onOnboardingEvent?.('previewed');
    void audioPlaybackService.playItem(candidateToPlayable(item));
  };

  const handleWaveformClick = (
    e: React.MouseEvent<HTMLDivElement>,
    item: UniversalAudioCandidate
  ) => {
    if (!item.previewAvailable) {
      notify('Audio preview is unavailable for this item. Open the source page to inspect it.');
      return;
    }
    const isActive = playerSnap.currentItem?.id === item.id;
    const totalDuration = isActive
      ? playerSnap.duration || item.durationSec
      : item.durationSec;

    if (isActive && totalDuration > 0) {
      const rect = e.currentTarget.getBoundingClientRect();
      const ratio = rect.width > 0 ? Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) : 0;
      audioPlaybackService.seek(ratio * totalDuration);
      if (playerSnap.status !== 'playing') {
        void audioPlaybackService.togglePlayPause();
      }
      return;
    }

    void audioPlaybackService.playItem(candidateToPlayable(item));
  };

  const openAcquisitionModal = async (candidate: UniversalAudioCandidate) => {
    setModalCandidate(candidate);
    setIntendedUse('personal-wrapped');
    setConfirmedSource(false);
    setConfirmedPdBoth(false);
    setConfirmedAttribution(false);
    setConfirmedShareAlike(false);
    setConfirmedNonCommercial(false);
    setAcquireFeedback(null);
    setAcquireStage(null);
    setModalMetaNote('');

    if (candidate.provider === 'openverse' || candidate.provider === 'wikimedia' || candidate.provider === 'freesound') {
      setModalLoadingMeta(true);
      try {
        const fresh = await fetchUniversalItemMetadata(candidate.provider, candidate.providerItemId);
        setModalCandidate(fresh);
        setModalMetaNote('Fresh metadata retrieved directly from provider API.');
      } catch {
        setModalMetaNote('Using search-result metadata (provider detail endpoint did not respond).');
      } finally {
        setModalLoadingMeta(false);
      }
    }
  };

  const modalDecision = useMemo(() => {
    if (!modalCandidate) return null;
    return evaluateLicencePolicy({
      rawLicence: modalCandidate.licenceCode,
      licenceUrl: modalCandidate.licenceUrl,
      title: modalCandidate.title,
      creator: modalCandidate.creator,
      sourcePageUrl: modalCandidate.sourcePageUrl,
      providerLabel: modalCandidate.providerLabel,
      commercialIntent: intendedUse === 'commercial-project',
      confirmations: {
        sourceVerified: confirmedSource,
        compositionAndRecordingConfirmed: confirmedPdBoth,
        attributionPreserved: confirmedAttribution,
        shareAlikeReviewed: confirmedShareAlike,
        nonCommercialOnlyConfirmed: confirmedNonCommercial,
      },
    });
  }, [
    modalCandidate,
    intendedUse,
    confirmedSource,
    confirmedPdBoth,
    confirmedAttribution,
    confirmedShareAlike,
    confirmedNonCommercial,
  ]);

  const canSubmitAcquire = useMemo(() => {
    if (!modalCandidate || !modalDecision || acquiring || modalLoadingMeta) return false;
    if (!modalCandidate.directDownloadPermitted) return false;
    if (!confirmedSource) return false;
    if (modalDecision.licenceCode === 'UNKNOWN' || modalDecision.licenceCode === 'CC-BY-ND') return false;
    if (modalDecision.licenceCode === 'CC-BY-NC' && intendedUse === 'commercial-project') return false;
    if (modalDecision.licenceCode === 'CC-BY-NC' && !confirmedNonCommercial) return false;
    if (modalDecision.licenceCode === 'PD' && !confirmedPdBoth) return false;
    if (modalDecision.licenceCode === 'CC-BY' && !confirmedAttribution) return false;
    if (modalDecision.licenceCode === 'CC-BY-SA' && !confirmedShareAlike) return false;
    return true;
  }, [
    modalCandidate,
    modalDecision,
    acquiring,
    modalLoadingMeta,
    confirmedSource,
    intendedUse,
    confirmedNonCommercial,
    confirmedPdBoth,
    confirmedAttribution,
    confirmedShareAlike,
  ]);

  const handleConfirmAcquire = async () => {
    if (!modalCandidate || !modalDecision) return;
    if (
      modalCandidate.provider !== 'openverse' &&
      modalCandidate.provider !== 'wikimedia' &&
      modalCandidate.provider !== 'freesound'
    ) {
      return;
    }

    setAcquiring(true);
    setAcquireFeedback(null);
    setAcquireStage('verifying');
    try {
      const result = await acquireUniversalAudioAsset({
        candidate: modalCandidate,
        confirmation: {
          provider: modalCandidate.provider,
          providerItemId: modalCandidate.providerItemId,
          intendedUse,
          commercialIntent: intendedUse === 'commercial-project',
          confirmedByUser: true,
          confirmedSourceVerified: confirmedSource,
          confirmedCompositionAndRecording: confirmedPdBoth,
          confirmedAttributionPreserved: confirmedAttribution,
          confirmedShareAlikeReviewed: confirmedShareAlike,
          confirmedNonCommercialOnly: confirmedNonCommercial,
          transformForWrap,
          targetFormat,
          normalizeLoudness,
          trimDurationSec: trimDurationSec > 0 ? trimDurationSec : undefined,
        },
        existingAssets: state.userAudioAssets,
        onStage: stage => setAcquireStage(stage),
      });

      if (result.status === 'acquired') {
        const nextState = recordAcquiredAudioInState(state, result.asset, result.auditRecord);
        onSoundStudioChange(nextState);
        onOnboardingEvent?.('acquired');
        setAcquireStage('done');
        const msg = result.duplicateOf
          ? `"${result.asset.title}" is already saved in My Audio. Ready to use in Wrapped Studio.`
          : result.transformMeta?.transformed
            ? `"${result.asset.title}" converted & normalized for Wrapped Studio (${result.transformMeta.transformNote}).`
            : `"${result.asset.title}" validated, saved to IndexedDB, and ready in My Audio & Wrapped Studio.`;
        setAcquireFeedback({
          type: 'success',
          message: msg,
          savedAsset: result.asset,
          transformMeta: result.transformMeta,
        });
        notify(msg);
      } else if (result.status === 'manual-download') {
        setAcquireStage(null);
        onSoundStudioChange(appendRightsAuditLog(state, result.auditRecord));
        setAcquireFeedback({
          type: 'manual',
          message: result.message,
          sourcePageUrl: result.sourcePageUrl,
        });
      } else {
        setAcquireStage(null);
        onSoundStudioChange(appendRightsAuditLog(state, result.auditRecord));
        setAcquireFeedback({ type: 'error', message: result.message });
      }
    } catch (err) {
      setAcquireStage(null);
      const msg = err instanceof Error ? err.message : 'Acquisition could not be completed.';
      const audit: RightsAuditRecord = {
        id: `audit-${crypto.randomUUID().slice(0, 10)}`,
        timestamp: new Date().toISOString(),
        action: 'blocked',
        provider: modalCandidate.provider,
        providerItemId: modalCandidate.providerItemId,
        title: modalCandidate.title,
        licenceCode: modalCandidate.licenceCode,
        licenceUrl: modalCandidate.licenceUrl,
        sourcePageUrl: modalCandidate.sourcePageUrl,
        commercialIntent: intendedUse === 'commercial-project',
        confirmedByUser: true,
        outcome: 'blocked',
        reason: msg,
      };
      onSoundStudioChange(appendRightsAuditLog(state, audit));
      setAcquireFeedback({ type: 'error', message: msg });
    } finally {
      setAcquiring(false);
    }
  };

  const eligibleAlternatives = useMemo(() => suggestEligibleExportAlternatives(undefined, 3), []);

  const freesoundStatus = providerStatuses.find(p => p.id === 'freesound');

  return (
    <div className="universal-audio-shell">
      <div className="universal-search-header">
        <div>
          <span className="eyebrow-small">UNIVERSAL AUDIO SEARCH &amp; RIGHTS ENGINE</span>
          <h2>Search, verify licence, and acquire audio in one flow</h2>
          <p>
            Search Openverse, Wikimedia Commons, A Year of Us originals, your local My Audio library, and YouTube
            discovery together. Every open-licence result is independently evaluated before saving to your device.
          </p>
        </div>
      </div>

      {/* Main Single Universal Search Bar */}
      <form
        className="universal-search-form"
        onSubmit={e => {
          e.preventDefault();
          void runSearch();
        }}
      >
        <div className="universal-search-input-wrap">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search songs, artists, instrumentals, sound effects, ambient, Nigerian vibes…"
            aria-label="Universal audio search"
          />
          {query && (
            <button
              type="button"
              className="universal-clear-btn"
              onClick={() => {
                setQuery('');
                setRemoteResponse(null);
                setHasSearched(false);
                setSearchError('');
              }}
              aria-label="Clear search query"
            >
              <X size={14} />
            </button>
          )}
        </div>
        <button type="submit" className="btn btn-dark" disabled={searching}>
          {searching ? 'Searching…' : 'Search audio'}
        </button>
      </form>

      {/* Quick Starter Terms */}
      <div className="sound-quick-queries">
        <span className="sound-meta-label">Try searching:</span>
        {QUICK_SEARCH_TERMS.map(term => (
          <button
            key={term}
            type="button"
            className="sound-filter-btn"
            onClick={() => {
              setQuery(term);
              void runSearch({ q: term });
            }}
          >
            {term}
          </button>
        ))}
      </div>

      {/* Category Filter Tabs + Mood & Cinematic Quick-Filter Toggles */}
      <div className="universal-category-bar">
        <div className="universal-category-tabs" role="tablist" aria-label="Filter audio by category">
          {CATEGORY_TABS.map(tabItem => (
            <button
              key={tabItem.id}
              type="button"
              role="tab"
              aria-selected={category === tabItem.id}
              className={`universal-cat-btn ${category === tabItem.id ? 'active' : ''}`}
              onClick={() => {
                setCategory(tabItem.id);
                if (tabItem.id === 'user-audio') {
                  setHasSearched(true);
                } else if (query.trim() || selectedMoodTags.length > 0) {
                  void runSearch({ cat: tabItem.id });
                }
              }}
            >
              {tabItem.label}
            </button>
          ))}
        </div>

        <div className="universal-mood-tag-row" role="group" aria-label="Quick-filter by mood and cinematic audio tags">
          <span className="universal-mood-row-label">
            <Film size={12} aria-hidden="true" />
            Mood &amp; Cinematic
          </span>
          <div className="universal-mood-toggles">
            {MOOD_CINEMATIC_TAGS.map(tag => {
              const active = selectedMoodTags.includes(tag.id);
              return (
                <button
                  key={tag.id}
                  type="button"
                  aria-pressed={active}
                  data-mood-tag={tag.id}
                  className={`universal-mood-toggle group-${tag.group} ${active ? 'active' : ''}`}
                  onClick={() => handleToggleMoodTag(tag.id)}
                >
                  {tag.group === 'cinematic' && <Sparkles size={11} aria-hidden="true" />}
                  <span>{tag.label}</span>
                </button>
              );
            })}
            {selectedMoodTags.length > 0 && (
              <button
                type="button"
                className="universal-mood-clear"
                onClick={handleClearMoodTags}
              >
                <X size={11} aria-hidden="true" />
                Clear ({selectedMoodTags.length})
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Provider Selector + Creator & Licence Filters */}
      <div className="universal-filter-row">
        <div className="universal-provider-toggles" role="group" aria-label="Audio search providers">
          <span className="sound-meta-label">Sources:</span>
          {[
            { id: 'openverse', label: 'Openverse', disabled: false },
            { id: 'wikimedia', label: 'Wikimedia Commons', disabled: false },
            { id: 'local-catalogue', label: 'Originals', disabled: false },
            { id: 'user-audio', label: 'My Audio', disabled: false },
            { id: 'youtube-discovery', label: 'YouTube Preview', disabled: false },
            {
              id: 'freesound',
              label: freesoundStatus?.enabled ? 'Freesound' : 'Freesound (Disabled)',
              disabled: !freesoundStatus?.enabled,
            },
          ].map(src => {
            const statusObj = providerStatuses.find(p => p.id === src.id);
            const stateText = statusObj?.availabilityState ? formatAvailabilityLabel(statusObj.availabilityState) : '';
            const active = selectedProviders.includes(src.id) && !src.disabled;
            const showInlineState =
              stateText &&
              statusObj?.availabilityState !== 'available' &&
              src.id !== 'freesound';
            return (
              <button
                key={src.id}
                type="button"
                disabled={src.disabled}
                aria-pressed={active}
                title={
                  statusObj?.statusNote
                    ? `${src.label} — ${stateText || 'Status'}: ${statusObj.statusNote}`
                    : `Toggle ${src.label}`
                }
                className={`universal-source-toggle ${active ? 'active' : ''}`}
                onClick={() => toggleProvider(src.id)}
              >
                {src.disabled && <Lock size={11} aria-hidden="true" />}
                <span>{src.label}</span>
                {showInlineState && (
                  <span className="universal-state-note">({stateText})</span>
                )}
              </button>
            );
          })}
        </div>

        <div className="universal-secondary-filters">
          <input
            type="text"
            value={creatorFilter}
            onChange={e => setCreatorFilter(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (query.trim() || selectedMoodTags.length > 0) {
                  void runSearch({ creator: e.currentTarget.value });
                }
              }
            }}
            placeholder="Filter by creator…"
            aria-label="Filter by creator"
            className="universal-creator-input"
          />
          <select
            aria-label="Filter by licence"
            value={licenceFilter}
            onChange={e => {
              setLicenceFilter(e.target.value);
              if (query.trim() || selectedMoodTags.length > 0) void runSearch({ lic: e.target.value });
            }}
          >
            {LICENCE_OPTIONS.map(opt => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <p className="text-xs opacity-75 px-1" role="note" aria-label="Openverse attribution notice">
        Audio discovery powered in part by Openverse. A Year of Us is not endorsed or certified by Openverse.
      </p>

      {/* Duration, Sort & Wrapped-Ready Controls */}
      <div className="universal-extra-filters">
        <select
          aria-label="Filter by duration"
          value={durationFilter}
          onChange={e => setDurationFilter(e.target.value as DurationFilter)}
        >
          <option value="all">Any duration</option>
          <option value="short">Short (≤ 15s)</option>
          <option value="medium">Medium (15s – 60s)</option>
          <option value="long">Long (&gt; 60s)</option>
        </select>

        <select
          aria-label="Sort results"
          value={sortMode}
          onChange={e => setSortMode(e.target.value as SortMode)}
        >
          <option value="relevance">Sort: Source order</option>
          <option value="shortest">Sort: Shortest first</option>
          <option value="longest">Sort: Longest first</option>
        </select>

        <label className="universal-wrapped-toggle">
          <input
            type="checkbox"
            checked={wrappedReadyOnly}
            onChange={e => setWrappedReadyOnly(e.target.checked)}
          />
          <span>Wrapped-Ready Only</span>
        </label>

        {hasActiveFilters && (
          <button
            type="button"
            className="text-button universal-clear-all-btn"
            onClick={handleClearAllFilters}
          >
            <X size={13} /> Clear all filters
          </button>
        )}
      </div>

      {/* Compliance & Policy Note */}
      <p className="universal-policy-note">
        <ShieldCheck size={14} aria-hidden="true" />
        <span>
          Authorised open-licence sources only. Openverse &amp; Wikimedia Commons results pass our independent licence
          policy check before download. YouTube results remain visible discovery previews only. Freesound stays disabled
          in commercial mode until commercial API permission is configured.
        </span>
      </p>

      {searchError && (
        <div className="sound-notice sound-notice-warn" role="alert">
          <AlertCircle size={15} />
          <span>{searchError}</span>
        </div>
      )}

      {searching && (
        <div className="universal-loading-state" aria-live="polite">
          <RefreshCw size={16} className="spin" />
          <span>Searching authorised providers and evaluating licence metadata…</span>
        </div>
      )}

      {/* Source-Preserved Result Buckets */}
      {!searching && hasSearched && allBuckets.length === 0 && (!remoteResponse?.youtubeDiscovery.entries.length) && (
        <div className="universal-empty-state">
          <Music2 size={24} />
          <strong>No matching audio found for this query and filter combination.</strong>
          <p>Try a broader keyword, switch to "All audio" or "All licences", or enable more sources above.</p>
          {hasActiveFilters && (
            <button type="button" className="btn btn-outline compact" onClick={handleClearAllFilters}>
              Clear all filters
            </button>
          )}
        </div>
      )}

      {!searching &&
        allBuckets.map(bucket => (
          <section key={bucket.provider} className="universal-bucket" aria-label={`${bucket.providerLabel} results`}>
            <header className="universal-bucket-head">
              <div>
                <h3>
                  {bucket.providerLabel}
                  {bucket.availabilityState && bucket.availabilityState !== 'available' && (
                    <span className="universal-state-heading"> · {formatAvailabilityLabel(bucket.availabilityState)}</span>
                  )}
                </h3>
                <p className="universal-bucket-meta">
                  <span>{bucket.rankingNote}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{bucket.items.length} shown</span>
                  {bucket.provider === 'openverse' && bucket.page && (bucket.pageCount || 1) > 1 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        Page {bucket.page} of {bucket.pageCount}
                      </span>
                    </>
                  )}
                  {bucket.cached && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Cached</span>
                    </>
                  )}
                </p>
              </div>
              {bucket.provider === 'openverse' && ((bucket.page ?? openversePage) > 1 || bucket.hasNextPage) && (
                <div className="universal-pagination" role="navigation" aria-label="Openverse results pagination">
                  <button
                    type="button"
                    className="btn btn-outline compact"
                    disabled={searching || (bucket.page ?? openversePage) <= 1}
                    onClick={() => void runSearch({ page: Math.max(1, (bucket.page ?? openversePage) - 1) })}
                  >
                    Previous page
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline compact"
                    disabled={searching || !bucket.hasNextPage}
                    onClick={() => void runSearch({ page: (bucket.page ?? openversePage) + 1 })}
                  >
                    Next page
                  </button>
                </div>
              )}
            </header>

            {bucket.error && (
              <p className="sound-notice sound-notice-warn">
                <AlertCircle size={14} /> {bucket.error}
              </p>
            )}

            {bucket.items.length > 0 && (
              <div className="universal-card-grid">
                {bucket.items.map(item => {
                  const playing = isPlaying(item.id);
                  const activeTrack = isCurrentTrack(item.id);
                  const tone = getReviewTone(item.rightsReviewStatus);
                  const waveformBars = generateMiniWaveformBars(item.id, 28);
                  const activeDuration = activeTrack
                    ? playerSnap.duration || item.durationSec
                    : item.durationSec;
                  const progressRatio =
                    activeTrack && activeDuration > 0
                      ? Math.max(0, Math.min(1, playerSnap.currentTime / activeDuration))
                      : 0;
                  const activeBarIndex = Math.floor(progressRatio * waveformBars.length);
                  const alreadyAcquired =
                    item.provider !== 'local-catalogue' &&
                    item.provider !== 'user-audio' &&
                    state.userAudioAssets.find(
                      a =>
                        a.provenance?.provider === item.provider &&
                        a.provenance?.providerItemId === item.providerItemId
                    );

                  return (
                    <article key={item.id} className={`universal-result-card ${playing ? 'is-playing' : ''}`}>
                      <div className="universal-card-top">
                        <div className="universal-artwork">
                          {item.artworkUrl ? (
                            <img
                              src={item.artworkUrl}
                              alt={`${item.title} artwork`}
                              referrerPolicy="no-referrer"
                              onError={e => {
                                e.currentTarget.style.display = 'none';
                              }}
                            />
                          ) : null}
                          <FileAudio size={20} aria-hidden="true" />
                        </div>

                        <div className="universal-card-head">
                          <div className="universal-card-kicker">
                            <span>{item.providerLabel}</span>
                            <span aria-hidden="true">·</span>
                            <span>#{item.providerRank}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {item.durationSec > 0 ? formatDurationTime(item.durationSec) : 'Variable'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{item.format}</span>
                          </div>
                          <h4>{item.title}</h4>
                          <p className="universal-creator-line">
                            by {item.creator}
                            <span aria-hidden="true"> · </span>
                            {item.previewAvailable ? 'Audio preview ready' : 'No inline preview'}
                          </p>
                        </div>
                      </div>

                      {/* Mini Animated Audio Waveform Preview */}
                      <div
                        className={`universal-waveform-preview ${
                          playing ? 'is-playing' : activeTrack ? 'is-paused' : ''
                        } ${!item.previewAvailable ? 'is-unavailable' : ''}`}
                      >
                        <button
                          type="button"
                          className="universal-waveform-playbtn"
                          disabled={!item.previewAvailable}
                          aria-label={
                            !item.previewAvailable
                              ? `Preview unavailable for ${item.title}`
                              : playing
                                ? `Pause ${item.title} waveform preview`
                                : `Play ${item.title} waveform preview`
                          }
                          onClick={() => handlePreviewCandidate(item)}
                        >
                          {playing ? <Pause size={11} /> : <Play size={11} />}
                        </button>

                        <div
                          className="universal-waveform-bars"
                          role="button"
                          tabIndex={item.previewAvailable ? 0 : -1}
                          aria-label={
                            item.previewAvailable
                              ? activeTrack
                                ? `Seek ${item.title} audio preview`
                                : `Play ${item.title} audio waveform preview`
                              : `Audio preview unavailable for ${item.title}`
                          }
                          onClick={e => handleWaveformClick(e, item)}
                          onKeyDown={e => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handlePreviewCandidate(item);
                            }
                          }}
                        >
                          {waveformBars.map((height, idx) => {
                            const filled = activeTrack && idx <= activeBarIndex && progressRatio > 0;
                            const isHead = playing && idx === activeBarIndex;
                            return (
                              <span
                                key={idx}
                                className={`universal-waveform-bar ${filled ? 'is-filled' : ''} ${
                                  isHead ? 'is-head' : ''
                                }`}
                                style={
                                  {
                                    '--bar-h': `${Math.round(height * 100)}%`,
                                    '--bar-delay': `${((idx % 7) * 0.09).toFixed(2)}s`,
                                    '--bar-dur': `${(0.58 + (idx % 4) * 0.14).toFixed(2)}s`,
                                  } as React.CSSProperties
                                }
                              />
                            );
                          })}
                        </div>

                        <span className="universal-waveform-time tabular-nums">
                          {activeTrack
                            ? formatDurationTime(playerSnap.currentTime)
                            : item.durationSec > 0
                              ? formatDurationTime(item.durationSec)
                              : '—'}
                        </span>
                      </div>

                      {/* Clean unboxed rights & licence metadata */}
                      <dl className="universal-rights-meta">
                        <div>
                          <dt>Licence</dt>
                          <dd>
                            <strong>{item.licenceCode}</strong> — {item.licenceName}
                          </dd>
                        </div>
                        <div>
                          <dt>Review status</dt>
                          <dd className={`universal-status-text tone-${tone}`}>
                            {tone === 'ok' ? (
                              <CheckCircle2 size={13} aria-hidden="true" />
                            ) : tone === 'warn' ? (
                              <Info size={13} aria-hidden="true" />
                            ) : (
                              <ShieldAlert size={13} aria-hidden="true" />
                            )}
                            <span>{formatReviewStatusLabel(item.rightsReviewStatus)}</span>
                          </dd>
                        </div>
                        <div>
                          <dt>Permissions</dt>
                          <dd>
                            Commercial: {formatRightLevelLabel(item.commercialUse)} · Editing:{' '}
                            {formatRightLevelLabel(item.modificationPermitted)} · Sync:{' '}
                            {formatRightLevelLabel(item.syncPermitted)}
                          </dd>
                        </div>
                        <div>
                          <dt>Attribution</dt>
                          <dd>
                            {item.attributionRequired
                              ? item.attributionText || 'Required (preserve creator & licence credit)'
                              : 'Optional (recommended)'}
                          </dd>
                        </div>
                      </dl>

                      {/* Card Actions */}
                      <div className="universal-card-actions">
                        <button
                          type="button"
                          className="btn btn-outline compact"
                          disabled={!item.previewAvailable}
                          onClick={() => handlePreviewCandidate(item)}
                        >
                          {playing ? <Pause size={13} /> : <Play size={13} />}
                          {playing ? 'Pause' : 'Preview'}
                        </button>

                        {item.sourcePageUrl.startsWith('https://') && (
                          <a
                            className="btn btn-outline compact"
                            href={item.sourcePageUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <ExternalLink size={13} /> Open source
                          </a>
                        )}

                        {item.licenceUrl && item.licenceUrl.startsWith('https://') && (
                          <a
                            className="btn btn-outline compact"
                            href={item.licenceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            View licence
                          </a>
                        )}

                        {item.provider === 'local-catalogue' && item.category !== 'sound-effects' && (
                          <button
                            type="button"
                            className="btn btn-dark compact"
                            onClick={() =>
                              onApplySoundtrackToWrapped({ source: 'licensed-catalogue', id: item.providerItemId })
                            }
                          >
                            <Sparkles size={13} /> Use in Wrapped
                          </button>
                        )}

                        {item.provider === 'user-audio' && item.localAssetId && (
                          <button
                            type="button"
                            className="btn btn-dark compact"
                            onClick={() => {
                              const found = state.userAudioAssets.find(a => a.id === item.localAssetId);
                              if (!found) return;
                              if (!found.userRightsConfirmed && found.source !== 'original-sound') {
                                notify('Confirm usage rights in My Audio before attaching to Wrapped.');
                                onNavigateMyAudio();
                                return;
                              }
                              onApplySoundtrackToWrapped({ source: found.source, id: found.id });
                            }}
                          >
                            <Sparkles size={13} /> Use in Wrapped
                          </button>
                        )}

                        {(item.provider === 'openverse' ||
                          item.provider === 'wikimedia' ||
                          item.provider === 'freesound') &&
                          (alreadyAcquired ? (
                            <button
                              type="button"
                              className="btn btn-dark compact"
                              onClick={() =>
                                onApplySoundtrackToWrapped({
                                  source: alreadyAcquired.source,
                                  id: alreadyAcquired.id,
                                })
                              }
                            >
                              <Sparkles size={13} /> Saved · Use in Wrapped
                            </button>
                          ) : (
                            <button
                              type="button"
                              className={
                                item.directDownloadPermitted && tone !== 'blocked'
                                  ? 'btn btn-dark compact'
                                  : 'btn btn-outline compact'
                              }
                              onClick={() => void openAcquisitionModal(item)}
                            >
                              <Download size={13} />
                              {item.directDownloadPermitted && tone !== 'blocked'
                                ? 'Review & Acquire'
                                : 'Inspect rights'}
                            </button>
                          ))}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        ))}

      {/* Separate YouTube Discovery Section (Strictly Preview-Only Type) */}
      {!searching && remoteResponse && selectedProviders.includes('youtube-discovery') && category !== 'user-audio' && (
        <section className="universal-bucket universal-youtube-bucket" aria-label="YouTube Discovery previews">
          <header className="universal-bucket-head">
            <div>
              <h3>
                YouTube Data API v3 — Discovery Previews Only
                {remoteResponse.youtubeDiscovery.availabilityState !== 'available' && (
                  <span className="universal-state-heading">
                    {' '}· {formatAvailabilityLabel(remoteResponse.youtubeDiscovery.availabilityState)}
                  </span>
                )}
              </h3>
              <p className="universal-bucket-meta">
                <span>
                  Visible official IFrame playback only · Never downloaded, extracted, or attached to Wrapped exports
                </span>
              </p>
            </div>
          </header>

          {!remoteResponse.youtubeDiscovery.available && (
            <div className="universal-yt-fallback-box">
              <p className="sound-notice">
                <Info size={14} />{' '}
                <span>
                  {remoteResponse.youtubeDiscovery.availabilityState === 'not_configured'
                    ? 'YouTube Data API v3 is optional and not configured on this server. Openverse, Wikimedia Commons, and your local library work without any API key.'
                    : remoteResponse.youtubeDiscovery.unavailableReason || 'YouTube Data API search is currently unavailable.'}
                </span>
              </p>

              <div className="universal-yt-fallback-actions">
                <a
                  className="btn btn-dark compact"
                  href={
                    remoteResponse.youtubeDiscovery.directSearchUrl ||
                    buildYouTubeExternalLinks(undefined, query || 'music').youtubeUrl
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Youtube size={14} /> Search directly on YouTube <ExternalLink size={12} />
                </a>
              </div>

              <form className="universal-yt-paste-form" onSubmit={handleYtPasteSubmit}>
                <input
                  type="text"
                  value={ytPasteInput}
                  onChange={e => {
                    setYtPasteInput(e.target.value);
                    if (ytPasteError) setYtPasteError('');
                  }}
                  placeholder="Paste a YouTube video URL (or 11-character ID) to preview visibly…"
                  aria-label="Paste YouTube video URL to preview"
                />
                <button type="submit" className="btn btn-outline compact">
                  <Play size={13} /> Preview link
                </button>
              </form>
              {ytPasteError && (
                <p className="universal-yt-paste-error" role="alert">
                  <AlertCircle size={13} /> {ytPasteError}
                </p>
              )}
            </div>
          )}

          {remoteResponse.youtubeDiscovery.entries.length > 0 && (
            <div className="universal-card-grid">
              {remoteResponse.youtubeDiscovery.entries.map(entry => (
                <article key={entry.id} className="universal-result-card">
                  <div className="universal-card-top">
                    <div className="universal-artwork">
                      {entry.artworkUrl ? (
                        <img
                          src={entry.artworkUrl}
                          alt={`${entry.title} YouTube thumbnail`}
                          referrerPolicy="no-referrer"
                          onError={e => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      ) : null}
                      <Youtube size={20} aria-hidden="true" />
                    </div>
                    <div className="universal-card-head">
                      <div className="universal-card-kicker">
                        <span>{entry.providerLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>#{entry.providerRank}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {entry.durationSec > 0 ? formatDurationTime(entry.durationSec) : 'Video'}
                        </span>
                      </div>
                      <h4>{entry.title}</h4>
                      <p className="universal-creator-line">by {entry.channelTitle}</p>
                    </div>
                  </div>
                  <p className="universal-yt-restriction">
                    <Lock size={13} aria-hidden="true" /> {entry.attributionNotice}
                  </p>
                  <div className="universal-card-actions">
                    <button
                      type="button"
                      className="btn btn-outline compact"
                      onClick={() => onPreviewYouTubeEntry(entry)}
                    >
                      <Youtube size={13} /> Preview in YouTube Player
                    </button>
                    <a
                      className="btn btn-outline compact"
                      href={entry.watchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink size={13} /> Open on YouTube
                    </a>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Rights Confirmation & Authorised Acquisition Modal (portaled to body so viewport centering is never trapped by ancestor transforms) */}
      {modalCandidate &&
        modalDecision &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="universal-rights-modal-backdrop"
            role="presentation"
            onClick={e => {
              if (e.target === e.currentTarget && !acquiring) setModalCandidate(null);
            }}
          >
            <div
              className="universal-rights-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="universal-rights-modal-title"
          >
            <header className="universal-modal-head">
              <div>
                <span className="eyebrow-small">RIGHTS VERIFICATION &amp; AUTHORISED ACQUISITION</span>
                <h3 id="universal-rights-modal-title">{modalCandidate.title}</h3>
                <p className="universal-bucket-meta">
                  <span>{modalCandidate.creator}</span>
                  <span aria-hidden="true">·</span>
                  <span>{modalCandidate.providerLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{modalCandidate.format}</span>
                  {modalCandidate.durationSec > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatDurationTime(modalCandidate.durationSec)}</span>
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-outline compact"
                disabled={acquiring}
                onClick={() => setModalCandidate(null)}
                aria-label="Close rights verification dialog"
              >
                <X size={15} />
              </button>
            </header>

            {modalLoadingMeta && (
              <p className="universal-modal-note">
                <RefreshCw size={13} className="spin" /> Fetching fresh authoritative metadata from{' '}
                {modalCandidate.providerLabel}…
              </p>
            )}
            {modalMetaNote && !modalLoadingMeta && (
              <p className="universal-modal-note">
                <Info size={13} /> {modalMetaNote}
              </p>
            )}

            {/* Intended Use Selector */}
            <div className="universal-intended-use">
              <span className="sound-meta-label">Intended use:</span>
              <div className="universal-segmented" role="radiogroup" aria-label="Intended use">
                <button
                  type="button"
                  role="radio"
                  aria-checked={intendedUse === 'personal-wrapped'}
                  className={intendedUse === 'personal-wrapped' ? 'active' : ''}
                  onClick={() => setIntendedUse('personal-wrapped')}
                >
                  Personal / Family Wrapped
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={intendedUse === 'commercial-project'}
                  className={intendedUse === 'commercial-project' ? 'active' : ''}
                  onClick={() => setIntendedUse('commercial-project')}
                >
                  Commercial / Business
                </button>
              </div>
            </div>

            {/* Detailed Rights Matrix */}
            <div className="universal-rights-table">
              <div>
                <span>Licence</span>
                <strong>
                  {modalDecision.licenceCode} · {modalDecision.licenceName}
                </strong>
              </div>
              <div>
                <span>Composition rights</span>
                <strong>{formatRightLevelLabel(modalDecision.detailedRights.compositionRights)}</strong>
              </div>
              <div>
                <span>Master recording rights</span>
                <strong>{formatRightLevelLabel(modalDecision.detailedRights.masterRecordingRights)}</strong>
              </div>
              <div>
                <span>Editing &amp; modification</span>
                <strong>{formatRightLevelLabel(modalDecision.detailedRights.editingAndModification)}</strong>
              </div>
              <div>
                <span>Audiovisual sync &amp; export</span>
                <strong>{formatRightLevelLabel(modalDecision.detailedRights.userGeneratedExports)}</strong>
              </div>
              <div>
                <span>Commercial use</span>
                <strong>{formatRightLevelLabel(modalDecision.detailedRights.commercialUse)}</strong>
              </div>
              <div>
                <span>Territories</span>
                <strong>{modalDecision.detailedRights.territories.join(', ')}</strong>
              </div>
              <div>
                <span>Attribution credit</span>
                <strong>{modalDecision.detailedRights.attributionText || 'Recommended'}</strong>
              </div>
            </div>

            <p className="universal-modal-guidance">{modalDecision.guidance}</p>

            {/* Source & Licence links */}
            <div className="universal-modal-links">
              <a
                className="btn btn-outline compact"
                href={modalCandidate.sourcePageUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={13} /> Inspect original source page
              </a>
              {modalDecision.licenceUrl && (
                <a
                  className="btn btn-outline compact"
                  href={modalDecision.licenceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink size={13} /> Read official licence deed
                </a>
              )}
              {modalCandidate.previewAvailable && (
                <button
                  type="button"
                  className="btn btn-outline compact"
                  onClick={() => handlePreviewCandidate(modalCandidate)}
                >
                  <Volume2 size={13} /> {isPlaying(modalCandidate.id) ? 'Pause preview' : 'Preview audio'}
                </button>
              )}
            </div>

            {/* Blocked state + Verified Alternatives */}
            {(modalDecision.licenceCode === 'UNKNOWN' ||
              modalDecision.licenceCode === 'CC-BY-ND' ||
              (modalDecision.licenceCode === 'CC-BY-NC' && intendedUse === 'commercial-project')) && (
              <div className="universal-blocked-box" role="alert">
                <div className="universal-blocked-title">
                  <ShieldAlert size={16} />
                  <strong>Acquisition blocked for this intended use</strong>
                </div>
                <p>{modalDecision.blockingReason}</p>
                <div className="universal-alt-block">
                  <span>Eligible verified alternatives ready for instant Wrapped use:</span>
                  <div className="universal-alt-row">
                    {eligibleAlternatives.map(alt => (
                      <button
                        key={alt.id}
                        type="button"
                        className="btn btn-outline compact"
                        onClick={() => {
                          setModalCandidate(null);
                          onApplySoundtrackToWrapped({ source: 'licensed-catalogue', id: alt.id });
                        }}
                      >
                        <Sparkles size={12} /> {alt.title} ({alt.genre})
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Manual download notice if host is outside allowlist */}
            {!modalCandidate.directDownloadPermitted &&
              modalDecision.licenceCode !== 'UNKNOWN' &&
              modalDecision.licenceCode !== 'CC-BY-ND' && (
                <div className="universal-manual-box">
                  <Info size={15} />
                  <div>
                    <strong>Manual source download required</strong>
                    <p>
                      {modalCandidate.manualDownloadReason ||
                        'This source host does not expose an authorised direct download endpoint. Open the original source page to download manually, then import it in My Audio.'}
                    </p>
                  </div>
                </div>
              )}

            {/* Explicit User Confirmation Checkboxes */}
            {modalCandidate.directDownloadPermitted &&
              modalDecision.licenceCode !== 'UNKNOWN' &&
              modalDecision.licenceCode !== 'CC-BY-ND' &&
              !(modalDecision.licenceCode === 'CC-BY-NC' && intendedUse === 'commercial-project') && (
                <div className="universal-confirm-list">
                  <label className="universal-check-row">
                    <input
                      type="checkbox"
                      checked={confirmedSource}
                      onChange={e => setConfirmedSource(e.target.checked)}
                    />
                    <span>
                      I checked the original source page and confirm this licence metadata matches the work.
                    </span>
                  </label>

                  {modalDecision.licenceCode === 'PD' && (
                    <label className="universal-check-row">
                      <input
                        type="checkbox"
                        checked={confirmedPdBoth}
                        onChange={e => setConfirmedPdBoth(e.target.checked)}
                      />
                      <span>
                        I verified that <strong>both</strong> the musical composition and this specific recording are in
                        the Public Domain.
                      </span>
                    </label>
                  )}

                  {modalDecision.licenceCode === 'CC-BY' && (
                    <label className="universal-check-row">
                      <input
                        type="checkbox"
                        checked={confirmedAttribution}
                        onChange={e => setConfirmedAttribution(e.target.checked)}
                      />
                      <span>
                        I confirm that creator attribution ({modalCandidate.creator}) and licence credits will be
                        preserved.
                      </span>
                    </label>
                  )}

                  {modalDecision.licenceCode === 'CC-BY-SA' && (
                    <label className="universal-check-row">
                      <input
                        type="checkbox"
                        checked={confirmedShareAlike}
                        onChange={e => setConfirmedShareAlike(e.target.checked)}
                      />
                      <span>
                        I manually reviewed the CC BY-SA ShareAlike requirements for derivative Wrapped works.
                      </span>
                    </label>
                  )}

                  {modalDecision.licenceCode === 'CC-BY-NC' && (
                    <label className="universal-check-row">
                      <input
                        type="checkbox"
                        checked={confirmedNonCommercial}
                        onChange={e => setConfirmedNonCommercial(e.target.checked)}
                      />
                      <span>
                        I confirm this CC BY-NC track will be used strictly for personal, non-commercial storytelling
                        with attribution.
                      </span>
                    </label>
                  )}
                </div>
              )}

            {/* Automatic Wrapped Audio Preparation Controls */}
            {modalCandidate.directDownloadPermitted &&
              modalDecision.licenceCode !== 'UNKNOWN' &&
              modalDecision.licenceCode !== 'CC-BY-ND' &&
              !(modalDecision.licenceCode === 'CC-BY-NC' && intendedUse === 'commercial-project') && (
                <div className="universal-transform-panel">
                  <div className="universal-transform-head">
                    <label className="universal-check-row">
                      <input
                        type="checkbox"
                        checked={transformForWrap}
                        onChange={e => setTransformForWrap(e.target.checked)}
                        disabled={acquiring}
                      />
                      <span>
                        <strong>Prepare automatically for Wrapped Studio</strong>
                        <small>Converts to stereo 44.1 kHz audio ready for smooth story sync &amp; export.</small>
                      </span>
                    </label>
                    <SlidersHorizontal size={15} aria-hidden="true" className="universal-transform-icon" />
                  </div>

                  {transformForWrap && (
                    <div className="universal-transform-grid">
                      <label>
                        Output format
                        <select
                          aria-label="Output audio format"
                          value={targetFormat}
                          disabled={acquiring}
                          onChange={e => setTargetFormat(e.target.value as 'mp3' | 'wav' | 'm4a')}
                        >
                          <option value="mp3">MP3 · 192 kbps (Best balance)</option>
                          <option value="m4a">M4A / AAC · 192 kbps (Compact)</option>
                          <option value="wav">WAV · Stereo PCM (Lossless)</option>
                        </select>
                      </label>

                      <label>
                        Optional length trim
                        <select
                          aria-label="Optional length trim"
                          value={trimDurationSec}
                          disabled={acquiring}
                          onChange={e => setTrimDurationSec(Number(e.target.value))}
                        >
                          <option value={0}>Full track length</option>
                          <option value={30}>First 30s (smooth fade-out)</option>
                          <option value={60}>First 60s (smooth fade-out)</option>
                          <option value={90}>First 90s (smooth fade-out)</option>
                        </select>
                      </label>

                      <label className="universal-check-row universal-norm-check">
                        <input
                          type="checkbox"
                          checked={normalizeLoudness}
                          disabled={acquiring}
                          onChange={e => setNormalizeLoudness(e.target.checked)}
                        />
                        <span>Normalize loudness (-16 LUFS)</span>
                      </label>
                    </div>
                  )}
                </div>
              )}

            {/* Live Acquisition & Transformation Stepper */}
            {acquireStage && (
              <ol className="universal-acquire-steps" aria-live="polite" aria-label="Audio acquisition progress">
                {ACQUIRE_STAGES.map((stepItem, idx) => {
                  const stageOrder = ['verifying', 'downloading', 'transforming', 'saving', 'done'];
                  const currentIdx = stageOrder.indexOf(acquireStage);
                  const isDone = acquireStage === 'done' || idx < currentIdx;
                  const isActive = acquireStage === stepItem.id;
                  return (
                    <li
                      key={stepItem.id}
                      className={`universal-acquire-step ${isDone ? 'is-done' : ''} ${isActive ? 'is-active' : ''}`}
                    >
                      <span className="universal-acquire-dot" aria-hidden="true">
                        {isDone ? <CheckCircle2 size={13} /> : isActive ? <RefreshCw size={12} className="spin" /> : idx + 1}
                      </span>
                      <span>{stepItem.label}</span>
                    </li>
                  );
                })}
              </ol>
            )}

            {/* Outcome Banner */}
            {acquireFeedback && (
              <div
                className={`universal-feedback-banner type-${acquireFeedback.type}`}
                role={acquireFeedback.type === 'error' ? 'alert' : 'status'}
              >
                <p>{acquireFeedback.message}</p>
                {acquireFeedback.transformMeta?.transformNote && (
                  <span className="universal-transform-summary">
                    {acquireFeedback.transformMeta.transformNote}
                  </span>
                )}
                {acquireFeedback.savedAsset && (
                  <div className="universal-feedback-actions">
                    <button
                      type="button"
                      className="btn btn-dark compact"
                      onClick={() => {
                        const saved = acquireFeedback.savedAsset!;
                        setModalCandidate(null);
                        onApplySoundtrackToWrapped({ source: saved.source, id: saved.id });
                      }}
                    >
                      <Sparkles size={13} /> Use in Wrapped Studio
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline compact"
                      onClick={() => {
                        setModalCandidate(null);
                        onNavigateMyAudio();
                      }}
                    >
                      Open My Audio
                    </button>
                  </div>
                )}
                {acquireFeedback.type === 'manual' && acquireFeedback.sourcePageUrl && (
                  <a
                    className="btn btn-outline compact"
                    href={acquireFeedback.sourcePageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink size={13} /> Open source page to download manually
                  </a>
                )}
              </div>
            )}

            <footer className="universal-modal-foot">
              <button
                type="button"
                className="btn btn-outline"
                disabled={acquiring}
                onClick={() => setModalCandidate(null)}
              >
                Close
              </button>
              {modalCandidate.directDownloadPermitted &&
                modalDecision.licenceCode !== 'UNKNOWN' &&
                modalDecision.licenceCode !== 'CC-BY-ND' &&
                !(modalDecision.licenceCode === 'CC-BY-NC' && intendedUse === 'commercial-project') && (
                  <button
                    type="button"
                    className="btn btn-dark"
                    disabled={!canSubmitAcquire}
                    onClick={() => void handleConfirmAcquire()}
                  >
                    <Download size={14} />
                    {acquiring ? 'Acquiring & validating…' : 'Confirm & Acquire to My Audio'}
                  </button>
                )}
            </footer>
          </div>
        </div>,
          document.body
        )}
    </div>
  );
}
