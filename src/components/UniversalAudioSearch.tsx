import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileAudio,
  Info,
  Lock,
  Music2,
  Pause,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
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
} from '../lib/sound/universalAudioClient';
import { appendRightsAuditLog, recordAcquiredAudioInState } from '../lib/sound/audioLibraryService';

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
  notify: (message: string) => void;
};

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
  notify,
}: Props) {
  const [query, setQuery] = useState('');
  const [creatorFilter, setCreatorFilter] = useState('');
  const [category, setCategory] = useState<UniversalSearchCategory>('all');
  const [licenceFilter, setLicenceFilter] = useState('all');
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
  const [acquiring, setAcquiring] = useState(false);
  const [acquireFeedback, setAcquireFeedback] = useState<{
    type: 'success' | 'manual' | 'error';
    message: string;
    savedAsset?: AudioAsset;
    sourcePageUrl?: string;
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
    setSelectedProviders(prev => {
      if (prev.includes(providerId)) {
        return prev.length > 1 ? prev.filter(p => p !== providerId) : prev;
      }
      return [...prev, providerId];
    });
  };

  const runSearch = async (overrides?: {
    q?: string;
    cat?: UniversalSearchCategory;
    lic?: string;
    creator?: string;
  }) => {
    const effectiveQuery = (overrides?.q ?? query).trim();
    const effectiveCategory = overrides?.cat ?? category;
    const effectiveLicence = overrides?.lic ?? licenceFilter;
    const effectiveCreator = (overrides?.creator ?? creatorFilter).trim();

    setHasSearched(true);
    setSearchError('');

    const remoteProviderIds = selectedProviders.filter(p =>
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

  // Compute local buckets (A Year of Us Verified Originals + My Audio) cleanly in-memory
  const localBuckets: UniversalProviderSearchBucket[] = useMemo(() => {
    if (!hasSearched && category === 'all' && !query.trim()) {
      return [];
    }
    return buildLocalSearchBuckets({
      query,
      category,
      licence: licenceFilter,
      creator: creatorFilter,
      userAudioAssets: state.userAudioAssets,
      includeBuiltIn: selectedProviders.includes('local-catalogue'),
      includeUserAudio: selectedProviders.includes('user-audio') || category === 'user-audio',
    });
  }, [hasSearched, query, category, licenceFilter, creatorFilter, state.userAudioAssets, selectedProviders]);

  // Filter remote bucket items locally by category & licence so switching filter tabs is instant
  const displayedRemoteBuckets: UniversalProviderSearchBucket[] = useMemo(() => {
    if (!remoteResponse) return [];
    if (category === 'user-audio') return [];
    return remoteResponse.buckets.map(bucket => {
      const filtered = bucket.items.filter(item => {
        if (licenceFilter !== 'all' && item.licenceCode !== licenceFilter) return false;
        if (category === 'all') return true;
        if (category === 'public-domain') return item.licenceCode === 'CC0' || item.licenceCode === 'PD';
        if (category === 'creative-commons') return item.licenceCode.startsWith('CC-BY');
        if (category === 'music') return item.category === 'music' || item.category === 'instrumentals';
        return item.category === category;
      });
      return { ...bucket, items: filtered };
    });
  }, [remoteResponse, category, licenceFilter]);

  const allBuckets = useMemo(() => {
    // Keep external open-licence buckets first when searching online, preserving source identity
    return [...displayedRemoteBuckets, ...localBuckets];
  }, [displayedRemoteBuckets, localBuckets]);

  const isPlaying = (id: string) => playerSnap.currentItem?.id === id && playerSnap.status === 'playing';

  const handlePreviewCandidate = (item: UniversalAudioCandidate) => {
    if (playerSnap.currentItem?.id === item.id) {
      void audioPlaybackService.togglePlayPause();
      return;
    }
    if (!item.previewAvailable) {
      notify('Audio preview is unavailable for this item. Open the source page to inspect it.');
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
        },
        existingAssets: state.userAudioAssets,
      });

      if (result.status === 'acquired') {
        const nextState = recordAcquiredAudioInState(state, result.asset, result.auditRecord);
        onSoundStudioChange(nextState);
        const msg = result.duplicateOf
          ? `"${result.asset.title}" is already saved in My Audio. Ready to use in Wrapped Studio.`
          : `"${result.asset.title}" validated, saved to IndexedDB, and ready in My Audio & Wrapped Studio.`;
        setAcquireFeedback({ type: 'success', message: msg, savedAsset: result.asset });
        notify(msg);
      } else if (result.status === 'manual-download') {
        onSoundStudioChange(appendRightsAuditLog(state, result.auditRecord));
        setAcquireFeedback({
          type: 'manual',
          message: result.message,
          sourcePageUrl: result.sourcePageUrl,
        });
      } else {
        onSoundStudioChange(appendRightsAuditLog(state, result.auditRecord));
        setAcquireFeedback({ type: 'error', message: result.message });
      }
    } catch (err) {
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

      {/* Category Filter Tabs */}
      <div className="universal-category-bar" role="tablist" aria-label="Filter audio by category">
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
              } else if (query.trim()) {
                void runSearch({ cat: tabItem.id });
              }
            }}
          >
            {tabItem.label}
          </button>
        ))}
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
            const active = selectedProviders.includes(src.id) && !src.disabled;
            return (
              <button
                key={src.id}
                type="button"
                disabled={src.disabled}
                aria-pressed={active}
                title={src.disabled ? freesoundStatus?.statusNote : `Toggle ${src.label}`}
                className={`universal-source-toggle ${active ? 'active' : ''}`}
                onClick={() => toggleProvider(src.id)}
              >
                {src.disabled && <Lock size={11} aria-hidden="true" />}
                {src.label}
              </button>
            );
          })}
        </div>

        <div className="universal-secondary-filters">
          <input
            type="text"
            value={creatorFilter}
            onChange={e => setCreatorFilter(e.target.value)}
            placeholder="Filter by creator…"
            aria-label="Filter by creator"
            className="universal-creator-input"
          />
          <select
            aria-label="Filter by licence"
            value={licenceFilter}
            onChange={e => {
              setLicenceFilter(e.target.value);
              if (query.trim()) void runSearch({ lic: e.target.value });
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
        </div>
      )}

      {!searching &&
        allBuckets.map(bucket => (
          <section key={bucket.provider} className="universal-bucket" aria-label={`${bucket.providerLabel} results`}>
            <header className="universal-bucket-head">
              <div>
                <h3>{bucket.providerLabel}</h3>
                <p className="universal-bucket-meta">
                  <span>{bucket.rankingNote}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{bucket.items.length} shown</span>
                  {bucket.cached && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Cached</span>
                    </>
                  )}
                </p>
              </div>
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
                  const tone = getReviewTone(item.rightsReviewStatus);
                  const alreadyAcquired =
                    item.provider !== 'local-catalogue' &&
                    item.provider !== 'user-audio' &&
                    state.userAudioAssets.find(
                      a =>
                        a.provenance?.provider === item.provider &&
                        a.provenance?.providerItemId === item.providerItemId
                    );

                  return (
                    <article key={item.id} className="universal-result-card">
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
              <h3>YouTube Data API v3 — Discovery Previews Only</h3>
              <p className="universal-bucket-meta">
                <span>
                  Visible official IFrame playback only · Never downloaded, extracted, or attached to Wrapped exports
                </span>
              </p>
            </div>
          </header>

          {remoteResponse.youtubeDiscovery.unavailableReason && (
            <p className="sound-notice">
              <Info size={14} /> {remoteResponse.youtubeDiscovery.unavailableReason}
            </p>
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

            {/* Outcome Banner */}
            {acquireFeedback && (
              <div
                className={`universal-feedback-banner type-${acquireFeedback.type}`}
                role={acquireFeedback.type === 'error' ? 'alert' : 'status'}
              >
                <p>{acquireFeedback.message}</p>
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
