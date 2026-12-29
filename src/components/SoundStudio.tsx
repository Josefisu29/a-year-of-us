import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle, CheckCircle2, Compass, Disc3, ExternalLink, Film, FolderHeart, FolderPlus,
  Globe, Heart, Info, ListMusic, Music2, Pause, Play, RefreshCw, Scissors, Search, ShieldCheck,
  Sliders, Sparkles, Trash2, Upload, Volume2, Wand2, Youtube
} from 'lucide-react';
import type { WrappedProject } from '../data/seed';
import type {
  AudioAsset,
  DiscoveryProviderStatus,
  MusicChart,
  MusicTrack,
  PendingSoundtrackApply,
  ProviderAvailabilityState,
  SoundEffect,
  SoundEffectCategory,
  SoundStudioState,
  StoryMood,
  SupportedMusicRegion,
} from '../types/soundStudio';
import {
  createCustomCollection,
  deleteCustomCollection,
  ensureSoundStudioState,
  importUserAudioFile,
  removeUserAudioAsset,
  saveExtractedVideoAudio,
  toggleFavouriteItem,
  toggleItemInCollection,
  updateUserAudioMetadata,
  updateUserAudioRights,
} from '../lib/sound/audioLibraryService';
import { trackSoundPlayback, trackUsageEvent } from '../lib/usageTracker';
import { formatDurationTime, MAX_USER_AUDIO_BYTES } from '../lib/sound/audioMetadataService';
import {
  audioPlaybackService,
  sfxToPlayable,
  trackToPlayable,
  userAudioToPlayable,
  type AudioPlayerSnapshot,
} from '../lib/sound/audioPlaybackService';
import { checkAudioRights, formatRightsSummaryLine, resolveLicenceLifecycleState } from '../lib/sound/audioRightsService';
import {
  LICENSED_MUSIC_CATALOGUE,
  STORY_MOODS,
  filterLicensedTracks,
  getLicensedCollections,
  getLicensedGenres,
  getLicensedTrackById,
} from '../lib/sound/licensedAudioService';
import {
  buildYouTubeExternalLinks,
  fetchMusicCharts,
  fetchMusicDiscoveryStatus,
  searchYouTubeMusic,
} from '../lib/sound/musicDiscoveryService';
import {
  ORIGINAL_SOUND_EFFECTS,
  SOUND_EFFECT_CATEGORIES,
  filterSoundEffects,
  getSoundEffectById,
} from '../lib/sound/originalSoundService';
import {
  extractAudioFromLocalVideo,
  fetchExtractionCapabilities,
  type ExtractionStatusInfo,
  type LocalExtractFormat,
} from '../lib/sound/localVideoAudioExtractor';
import YouTubePreviewPlayer from './YouTubePreviewPlayer';
import AiMusicImportPanel from './AiMusicImportPanel';
import AudioStudioPanel from './AudioStudioPanel';
import HardcodedSoundBrowser from './HardcodedSoundBrowser';
import UniversalAudioSearch from './UniversalAudioSearch';
import { getHardcodedSoundSummary } from '../lib/sound/hardcodedSoundLibrary';
import { SoundStudioOnboardingBanner, SoundStudioOnboardingModal } from './SoundStudioOnboarding';
import { sanitizeSoundStudioOnboarding } from '../lib/sound/soundStudioOnboarding';
import { transformLocalAudioForWrap } from '../lib/sound/universalAudioClient';
import { getMediaBlob, saveMediaBlob } from '../lib/mediaStore';
import type { SoundStudioOnboardingState } from '../types/soundStudio';
import type { YouTubeDiscoveryEntry } from '../types/universalAudio';
import type { AudioCategory, AudioSearchResult } from '../audio/contracts/audio.types';
import { mapUserAssetToSearchResult } from '../audio/providers/local-library.provider';
import AudioStorageManager from './sound-studio/AudioStorageManager';
import AudioDetailsPanel from './sound-studio/AudioDetailsPanel';

type SoundTab = 'discover' | 'ai-music' | 'sound-library' | 'my-audio' | 'audio-studio';
type LibrarySubTab = 'catalogue' | 'licensed' | 'original' | 'collections';

type Props = {
  soundStudio?: SoundStudioState;
  wrappedProjects: WrappedProject[];
  onSoundStudioChange: (next: SoundStudioState) => void;
  onApplySoundtrackToWrapped: (item: PendingSoundtrackApply) => void;
  notify: (message: string) => void;
};

const FALLBACK_REGIONS: SupportedMusicRegion[] = [
  { code: 'NG', name: 'Nigeria', appleStorefront: 'ng', group: 'Africa' },
  { code: 'GH', name: 'Ghana', appleStorefront: 'gh', group: 'Africa' },
  { code: 'ZA', name: 'South Africa', appleStorefront: 'za', group: 'Africa' },
  { code: 'KE', name: 'Kenya', appleStorefront: 'ke', group: 'Africa' },
  { code: 'GB', name: 'United Kingdom', appleStorefront: 'gb', group: 'Europe' },
  { code: 'US', name: 'United States', appleStorefront: 'us', group: 'Americas' },
  { code: 'CA', name: 'Canada', appleStorefront: 'ca', group: 'Americas' },
];

function formatProviderAvailabilityLabel(state?: ProviderAvailabilityState): string {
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
      return 'Unavailable';
  }
}

export default function SoundStudio({
  soundStudio,
  wrappedProjects,
  onSoundStudioChange,
  onApplySoundtrackToWrapped,
  notify,
}: Props) {
  const state = useMemo(() => ensureSoundStudioState(soundStudio), [soundStudio]);
  const [tab, setTab] = useState<SoundTab>('discover');
  const [librarySubTab, setLibrarySubTab] = useState<LibrarySubTab>('catalogue');
  const hardcodedSummary = useMemo(() => getHardcodedSoundSummary(), []);
  const [audioStudioTargetId, setAudioStudioTargetId] = useState<string | undefined>(undefined);
  const [playerSnap, setPlayerSnap] = useState<AudioPlayerSnapshot>(() => audioPlaybackService.getSnapshot());

  // Discover state
  const [regions, setRegions] = useState<SupportedMusicRegion[]>(FALLBACK_REGIONS);
  const [regionCode, setRegionCode] = useState<string>(state.preferredRegion || 'NG');
  const [providers, setProviders] = useState<DiscoveryProviderStatus[]>([]);
  const [charts, setCharts] = useState<MusicChart[]>([]);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [discoverError, setDiscoverError] = useState('');
  const [discoverSearch, setDiscoverSearch] = useState('');
  const [searchResults, setSearchResults] = useState<MusicTrack[] | null>(null);
  const [searchNotice, setSearchNotice] = useState('');
  const [searchDirectUrl, setSearchDirectUrl] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);

  // YouTube visible preview state (lives inside Discover)
  const [previewTrack, setPreviewTrack] = useState<MusicTrack | null>(null);
  const [showYouTubePlayer, setShowYouTubePlayer] = useState(false);
  const youtubePlayerRef = useRef<HTMLDivElement>(null);

  // Licensed catalogue filters
  const [licQuery, setLicQuery] = useState('');
  const [licMood, setLicMood] = useState<StoryMood | 'all'>('all');
  const [licGenre, setLicGenre] = useState('all');
  const [licCollection, setLicCollection] = useState('all');
  const [inspectLicenceTrack, setInspectLicenceTrack] = useState<MusicTrack | null>(null);
  const [collectionPickerItemId, setCollectionPickerItemId] = useState<string | null>(null);

  // Original sound effects filters
  const [sfxCategory, setSfxCategory] = useState<SoundEffectCategory | 'all'>('all');
  const [sfxQuery, setSfxQuery] = useState('');

  // My Audio import & management state
  const [importTitle, setImportTitle] = useState('');
  const [importArtist, setImportArtist] = useState('');
  const [importCategory, setImportCategory] = useState<AudioCategory>('my-audio');
  const [importTags, setImportTags] = useState('');
  const [importRightsChecked, setImportRightsChecked] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState('');
  const [myAudioQuery, setMyAudioQuery] = useState('');
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editArtist, setEditArtist] = useState('');
  const [editCategory, setEditCategory] = useState<string>('my-audio');
  const [editTags, setEditTags] = useState('');
  const [detailsItem, setDetailsItem] = useState<AudioSearchResult | null>(null);
  const audioFileInput = useRef<HTMLInputElement>(null);

  // Local Video-to-Audio Extractor state
  const [extractCaps, setExtractCaps] = useState<ExtractionStatusInfo | null>(null);
  const [extractFormat, setExtractFormat] = useState<LocalExtractFormat>('mp3');
  const [extractRightsChecked, setExtractRightsChecked] = useState(false);
  const [extractBusy, setExtractBusy] = useState(false);
  const [extractStage, setExtractStage] = useState('');
  const [extractError, setExtractError] = useState('');
  const videoFileInput = useRef<HTMLInputElement>(null);

  // Collections state
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>(state.collections[0]?.id || 'col-favourites');
  const [newCollectionName, setNewCollectionName] = useState('');
  const [newCollectionDesc, setNewCollectionDesc] = useState('');

  // Onboarding & local audio conversion state
  const onboarding = useMemo(() => sanitizeSoundStudioOnboarding(state.onboarding), [state.onboarding]);
  const [onboardingModalOpen, setOnboardingModalOpen] = useState(false);
  const [convertingAssetId, setConvertingAssetId] = useState<string | null>(null);

  const updateOnboarding = (patch: Partial<SoundStudioOnboardingState>) => {
    const nextOnboarding = sanitizeSoundStudioOnboarding({ ...onboarding, ...patch });
    onSoundStudioChange({ ...state, onboarding: nextOnboarding });
  };

  const handleApplyWithOnboarding = (item: PendingSoundtrackApply) => {
    if (!onboarding.hasAttachedToWrapped) {
      updateOnboarding({ hasAttachedToWrapped: true });
    }
    onApplySoundtrackToWrapped(item);
  };

  const handleOnboardingEvent = (event: 'searched' | 'previewed' | 'acquired') => {
    if (event === 'searched' && !onboarding.hasSearched) {
      updateOnboarding({ hasSearched: true });
    } else if (event === 'previewed' && !onboarding.hasPreviewed) {
      updateOnboarding({ hasPreviewed: true });
    }
  };

  const handleConvertAssetForWrapped = async (asset: AudioAsset) => {
    setConvertingAssetId(asset.id);
    try {
      const existingBlob = await getMediaBlob(asset.mediaBlobId);
      if (!existingBlob) {
        notify(`Could not load audio bytes for "${asset.title}" from local storage.`);
        return;
      }
      const transformed = await transformLocalAudioForWrap(existingBlob, asset.fileName, {
        targetFormat: 'mp3',
        normalizeLoudness: true,
      });
      const newId = `wrap-${crypto.randomUUID().slice(0, 10)}`;
      const newBlobId = `soundblob-${newId}`;
      await saveMediaBlob(newBlobId, transformed.blob);

      const newAsset: AudioAsset = {
        ...asset,
        id: newId,
        mediaBlobId: newBlobId,
        title: asset.title.includes('(Wrapped)') ? asset.title : `${asset.title} (Wrapped)`.slice(0, 120),
        fileName: transformed.fileName,
        mimeType: transformed.mimeType,
        sizeBytes: transformed.blob.size,
        durationSec: transformed.durationSec || asset.durationSec,
        sampleRate: transformed.sampleRate,
        channels: transformed.channels,
        createdAt: new Date().toISOString(),
        originLabel: `Wrapped-Ready · ${transformed.outputFormat}`,
        notes: `Converted for Wrapped: ${transformed.transformNote}`,
      };
      onSoundStudioChange({
        ...state,
        userAudioAssets: [newAsset, ...state.userAudioAssets],
      });
      notify(`Converted "${asset.title}" for Wrapped (${transformed.transformNote}).`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not convert this audio file for Wrapped.');
    } finally {
      setConvertingAssetId(null);
    }
  };

  useEffect(() => audioPlaybackService.subscribe(setPlayerSnap), []);

  useEffect(() => {
    fetchExtractionCapabilities()
      .then(caps => {
        setExtractCaps(caps);
        if (!caps.ffmpegServerAvailable) {
          setExtractFormat('wav');
        }
      })
      .catch(() => {});
  }, []);

  const loadDiscovery = async (targetRegion: string) => {
    setDiscoverLoading(true);
    setDiscoverError('');
    try {
      const [statusRes, chartsRes] = await Promise.all([
        fetchMusicDiscoveryStatus().catch(() => null),
        fetchMusicCharts(targetRegion, 'all', 15),
      ]);
      if (statusRes?.regions?.length) setRegions(statusRes.regions);
      setProviders(chartsRes.providers || statusRes?.providers || []);
      setCharts(chartsRes.charts || []);
    } catch (err) {
      setDiscoverError(err instanceof Error ? err.message : 'Unable to reach the music discovery gateway.');
    } finally {
      setDiscoverLoading(false);
    }
  };

  useEffect(() => {
    void loadDiscovery(regionCode);
  }, [regionCode]);

  const handleRegionChange = (nextRegion: string) => {
    setRegionCode(nextRegion);
    setSearchResults(null);
    setSearchNotice('');
    onSoundStudioChange({ ...state, preferredRegion: nextRegion });
  };

  const handleDiscoverSearch = async (queryOverride?: string) => {
    const q = (queryOverride ?? discoverSearch).trim();
    if (!q) {
      setSearchResults(null);
      setSearchNotice('');
      return;
    }
    setSearchLoading(true);
    setSearchNotice('');
    setSearchDirectUrl(buildYouTubeExternalLinks(undefined, q).youtubeUrl);
    try {
      const res = await searchYouTubeMusic(q, regionCode, 12);
      setSearchResults(res.tracks);
      if (res.directSearchUrl) setSearchDirectUrl(res.directSearchUrl);
      if (!res.available) {
        setSearchNotice(
          res.availabilityState === 'not_configured'
            ? 'Direct YouTube API search is optional and not configured on this server. Openverse, Wikimedia Commons, and your local catalogue remain ready above, or search directly on YouTube and paste a link into the official visible player.'
            : res.unavailableReason || 'YouTube Data API search is currently unavailable. Try searching directly on YouTube below.'
        );
      } else if (res.tracks.length === 0) {
        setSearchNotice(`No embeddable YouTube music videos matched "${q}" in ${regionCode}.`);
      }
    } catch (err) {
      setSearchNotice(err instanceof Error ? err.message : 'Search could not be completed.');
      setSearchResults([]);
    } finally {
      setSearchLoading(false);
    }
  };

  const openYouTubePreview = (track: MusicTrack) => {
    audioPlaybackService.pause();
    setPreviewTrack(track);
    setShowYouTubePlayer(true);
    if (track.youtubeVideoId) {
      const recent = [track.youtubeVideoId, ...state.recentPreviewVideoIds.filter(id => id !== track.youtubeVideoId)].slice(0, 12);
      onSoundStudioChange({ ...state, recentPreviewVideoIds: recent });
    }
    setTab('discover');
    window.setTimeout(() => {
      youtubePlayerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const openYouTubeDiscoveryEntry = (entry: YouTubeDiscoveryEntry) => {
    const previewOnlyTrack: MusicTrack = {
      id: entry.id,
      title: entry.title,
      artist: entry.channelTitle,
      genre: 'Music Video',
      moods: ['happy'],
      durationSec: entry.durationSec,
      format: 'YouTube Official Embed',
      source: 'youtube-discovery',
      artworkUrl: entry.artworkUrl,
      externalUrl: entry.watchUrl,
      youtubeMusicUrl: entry.youtubeMusicUrl,
      youtubeVideoId: entry.youtubeVideoId,
      embeddable: entry.embeddable,
      publishedAt: entry.publishedAt,
      viewCount: entry.viewCount,
      licence: {
        licenceId: `discovery-yt-${entry.youtubeVideoId}`,
        provider: 'YouTube Data API v3',
        reference: `YT-${entry.youtubeVideoId}`,
        permittedTerritories: ['DISCOVERY_PREVIEW_ONLY'],
        summary: entry.attributionNotice,
        rights: {
          websitePlayback: false,
          audiovisualSync: false,
          download: false,
          socialSharing: false,
          userGeneratedExport: false,
          attributionRequired: true,
          attributionText: entry.attributionNotice,
          commercialRestrictions: 'Visible official YouTube IFrame Player preview only.',
          explicitContent: false,
          verificationStatus: 'unlicensed-discovery',
        },
      },
    };
    openYouTubePreview(previewOnlyTrack);
  };

  const filteredLicensed = useMemo(() => filterLicensedTracks({
    query: licQuery,
    mood: licMood,
    genre: licGenre,
    collection: licCollection,
  }), [licQuery, licMood, licGenre, licCollection]);

  const filteredSfx = useMemo(() => filterSoundEffects({
    category: sfxCategory,
    query: sfxQuery,
  }), [sfxCategory, sfxQuery]);

  const aiImportedAssets = useMemo(
    () => state.userAudioAssets.filter(a => a.source === 'ai-imported'),
    [state.userAudioAssets]
  );

  const licensedQueue = useMemo(() => filteredLicensed.map(trackToPlayable), [filteredLicensed]);
  const sfxQueue = useMemo(() => filteredSfx.map(sfxToPlayable), [filteredSfx]);
  const userAudioQueue = useMemo(() => state.userAudioAssets.map(userAudioToPlayable), [state.userAudioAssets]);

  const isTrackPlaying = (id: string) => playerSnap.currentItem?.id === id && playerSnap.status === 'playing';

  const handlePlayLicensed = (track: MusicTrack) => {
    if (playerSnap.currentItem?.id === track.id) {
      void audioPlaybackService.togglePlayPause();
      return;
    }
    const check = checkAudioRights(track, 'websitePlayback', { regionCode });
    if (!check.allowed) {
      notify(check.reason || 'Playback is restricted for this track.');
      return;
    }
    void audioPlaybackService.playItem(trackToPlayable(track), licensedQueue);
    trackSoundPlayback(`lic:${track.id}`);
    handleOnboardingEvent('previewed');
  };

  const handlePlaySfx = (sfx: SoundEffect) => {
    if (playerSnap.currentItem?.id === sfx.id) {
      void audioPlaybackService.togglePlayPause();
      return;
    }
    void audioPlaybackService.playItem(sfxToPlayable(sfx), sfxQueue);
    trackSoundPlayback(`sfx:${sfx.id}`);
    handleOnboardingEvent('previewed');
  };

  const handlePlayUserAudio = (asset: AudioAsset) => {
    if (playerSnap.currentItem?.id === asset.id) {
      void audioPlaybackService.togglePlayPause();
      return;
    }
    void audioPlaybackService.playItem(userAudioToPlayable(asset), userAudioQueue);
    trackSoundPlayback(`user:${asset.id}`);
    handleOnboardingEvent('previewed');
  };

  const handleFavourite = (itemId: string) => {
    const next = toggleFavouriteItem(state, itemId);
    onSoundStudioChange(next);
  };

  const handleToggleInCollection = (collectionId: string, itemId: string) => {
    onSoundStudioChange(toggleItemInCollection(state, collectionId, itemId));
  };

  const handleAddAssetToState = (asset: AudioAsset) => {
    onSoundStudioChange({
      ...state,
      userAudioAssets: [asset, ...state.userAudioAssets],
    });
  };

  const handleImportAudioFile = async (file: File | undefined) => {
    if (!file) return;
    setImportError('');
    setImportBusy(true);
    try {
      const asset = await importUserAudioFile({
        file,
        title: importTitle.trim() || undefined,
        artist: importArtist.trim() || undefined,
        category: importCategory,
        tags: importTags,
        userRightsConfirmed: importRightsChecked,
        existingAssets: state.userAudioAssets,
      });
      handleAddAssetToState(asset);
      trackUsageEvent('localAudioImported');
      setImportTitle('');
      setImportArtist('');
      setImportTags('');
      setImportRightsChecked(false);
      if (audioFileInput.current) audioFileInput.current.value = '';
      notify(`Imported "${asset.title}" privately to this browser (${formatDurationTime(asset.durationSec)}).`);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Audio import failed.');
    } finally {
      setImportBusy(false);
    }
  };

  const handleExtractVideoAudio = async (file: File | undefined) => {
    if (!file) return;
    setExtractError('');
    if (!extractRightsChecked) {
      setExtractError('Please confirm that you own or hold permission to extract audio from this local video file.');
      if (videoFileInput.current) videoFileInput.current.value = '';
      return;
    }
    setExtractBusy(true);
    setExtractStage('Validating local video file…');
    try {
      const extracted = await extractAudioFromLocalVideo({
        file,
        outputFormat: extractFormat,
        rightsConfirmed: extractRightsChecked,
        onProgress: setExtractStage,
      });
      setExtractStage('Saving extracted audio privately to IndexedDB…');
      const asset = await saveExtractedVideoAudio({
        blob: extracted.blob,
        sourceVideoName: file.name,
        outputFileName: extracted.fileName,
        mimeType: extracted.mimeType,
        durationSec: extracted.durationSec,
        sampleRate: extracted.sampleRate,
        channels: extracted.channels,
        engineUsed: extracted.engineUsed,
        userRightsConfirmed: true,
      });
      handleAddAssetToState(asset);
      trackUsageEvent('videoAudioExtracted');
      setExtractRightsChecked(false);
      if (videoFileInput.current) videoFileInput.current.value = '';
      notify(
        `Extracted ${extractFormat.toUpperCase()} audio "${asset.title}" (${formatDurationTime(asset.durationSec)}) via ${
          extracted.engineUsed === 'browser-web-audio-worker' ? 'browser Web Worker' : 'open-source FFmpeg'
        }.`
      );
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'Could not extract audio from this video file.');
    } finally {
      setExtractBusy(false);
      setExtractStage('');
    }
  };

  const handleDeleteUserAudio = async (asset: AudioAsset) => {
    if (playerSnap.currentItem?.id === asset.id) {
      audioPlaybackService.stop();
    }
    const res = await removeUserAudioAsset(state, asset.id, wrappedProjects);
    if (res.blockedBy?.length) {
      notify(`Cannot delete "${asset.title}" while it is attached to Wrapped project: ${res.blockedBy.join(', ')}.`);
      return;
    }
    onSoundStudioChange(res.nextState);
    notify(`Removed "${asset.title}" from local storage.`);
  };

  const handleCreateCollection = () => {
    if (!newCollectionName.trim()) return;
    const next = createCustomCollection(state, newCollectionName, newCollectionDesc);
    onSoundStudioChange(next);
    setSelectedCollectionId(next.collections[0]?.id || selectedCollectionId);
    setNewCollectionName('');
    setNewCollectionDesc('');
    notify('Collection created.');
  };

  const openInAudioStudio = (assetId: string) => {
    setAudioStudioTargetId(assetId);
    setTab('audio-studio');
  };

  const resolveCollectionItem = (itemId: string): {
    id: string;
    title: string;
    artist: string;
    kindLabel: string;
    durationSec: number;
    playable: () => void;
    canApply: boolean;
    applySource?: PendingSoundtrackApply['source'];
  } | null => {
    const lic = getLicensedTrackById(itemId);
    if (lic) {
      return {
        id: lic.id,
        title: lic.title,
        artist: lic.artist,
        kindLabel: `Licensed Music · ${lic.genre}`,
        durationSec: lic.durationSec,
        playable: () => handlePlayLicensed(lic),
        canApply: true,
        applySource: 'licensed-catalogue',
      };
    }
    const sfx = getSoundEffectById(itemId);
    if (sfx) {
      return {
        id: sfx.id,
        title: sfx.title,
        artist: 'Original Sound Effect',
        kindLabel: `Original Sound · ${sfx.categoryLabel}`,
        durationSec: sfx.durationSec,
        playable: () => handlePlaySfx(sfx),
        canApply: false,
      };
    }
    const userAsset = state.userAudioAssets.find(a => a.id === itemId);
    if (userAsset) {
      return {
        id: userAsset.id,
        title: userAsset.title,
        artist: userAsset.artist,
        kindLabel: `${userAsset.originLabel || 'My Audio'} · ${userAsset.userRightsConfirmed || userAsset.source === 'original-sound' ? 'Rights Confirmed' : 'Local Only'}`,
        durationSec: userAsset.durationSec,
        playable: () => handlePlayUserAudio(userAsset),
        canApply: userAsset.userRightsConfirmed || userAsset.source === 'original-sound',
        applySource: userAsset.source,
      };
    }
    return null;
  };

  const activeCollection = state.collections.find(c => c.id === selectedCollectionId) || state.collections[0];
  const activeCollectionItemIds = activeCollection?.id === 'col-favourites'
    ? Array.from(new Set([...state.favouriteIds, ...(activeCollection.itemIds || [])]))
    : activeCollection?.itemIds || [];

  const genres = useMemo(() => getLicensedGenres(), []);
  const studioCollections = useMemo(() => getLicensedCollections(), []);

  return (
    <section className="sound-studio-page">
      <div className="page-intro sound-studio-intro">
        <div>
          <span className="eyebrow-small">FREE-FIRST SOUND STUDIO · AN EXPERIENCE BY THE TECHSPACE</span>
          <h1>Music, Soundtracks &amp; Audio Production</h1>
          <p>
            Discover trending music across Nigeria and global territories with visible YouTube previews, import free ACE-Step 1.5
            AI soundtracks, browse licensed studio themes, extract audio from your own local videos, and trim or synthesize effects right in your browser.
          </p>
        </div>
        <div className="sound-intro-metrics">
          <div>
            <strong>{LICENSED_MUSIC_CATALOGUE.length}</strong>
            <span>Licensed themes</span>
          </div>
          <div>
            <strong>{ORIGINAL_SOUND_EFFECTS.length}</strong>
            <span>Original sounds</span>
          </div>
          <div>
            <strong>{state.userAudioAssets.length}</strong>
            <span>My local audio</span>
          </div>
          <button
            type="button"
            className="btn btn-outline compact sound-guide-btn"
            onClick={() => setOnboardingModalOpen(true)}
          >
            <Compass size={14} /> Guide
          </button>
        </div>
      </div>

      <SoundStudioOnboardingBanner
        state={state}
        wrappedProjects={wrappedProjects}
        onOpenTour={() => setOnboardingModalOpen(true)}
        onDismiss={() => updateOnboarding({ bannerDismissed: true })}
        onNavigateTab={target => setTab(target)}
      />

      <SoundStudioOnboardingModal
        open={onboardingModalOpen}
        onboarding={onboarding}
        soundStudioState={state}
        wrappedProjects={wrappedProjects}
        onChange={next => onSoundStudioChange({ ...state, onboarding: next })}
        onNavigateTab={target => setTab(target)}
        onClose={mode => {
          updateOnboarding({
            completed: mode === 'completed' || onboarding.completed,
            skipped: mode === 'skipped' && !onboarding.completed,
            completedAt: mode === 'completed' ? new Date().toISOString() : onboarding.completedAt,
          });
          setOnboardingModalOpen(false);
        }}
      />

      {/* 5 PRIMARY SOUND STUDIO SECTIONS (Section 6) */}
      <nav className="sound-tabs" role="tablist" aria-label="Sound Studio primary sections">
        <button type="button" role="tab" aria-selected={tab === 'discover'} className={tab === 'discover' ? 'active' : ''} onClick={() => setTab('discover')}>
          <Compass size={15} /> Discover
        </button>
        <button type="button" role="tab" aria-selected={tab === 'ai-music'} className={tab === 'ai-music' ? 'active' : ''} onClick={() => setTab('ai-music')}>
          <Wand2 size={15} /> AI Music Import
        </button>
        <button type="button" role="tab" aria-selected={tab === 'sound-library'} className={tab === 'sound-library' ? 'active' : ''} onClick={() => setTab('sound-library')}>
          <Music2 size={15} /> Sound Library
        </button>
        <button type="button" role="tab" aria-selected={tab === 'my-audio'} className={tab === 'my-audio' ? 'active' : ''} onClick={() => setTab('my-audio')}>
          <Upload size={15} /> My Audio
        </button>
        <button type="button" role="tab" aria-selected={tab === 'audio-studio'} className={tab === 'audio-studio' ? 'active' : ''} onClick={() => setTab('audio-studio')}>
          <Scissors size={15} /> Audio Studio
        </button>
      </nav>

      {/* 1. DISCOVER (Universal Audio Search & Acquisition + Regional Charts + Visible Official YouTube IFrame Preview) */}
      {tab === 'discover' && (
        <div className="sound-section">
          <UniversalAudioSearch
            state={state}
            regionCode={regionCode}
            playerSnap={playerSnap}
            onSoundStudioChange={onSoundStudioChange}
            onApplySoundtrackToWrapped={handleApplyWithOnboarding}
            onPreviewYouTubeEntry={openYouTubeDiscoveryEntry}
            onNavigateMyAudio={() => setTab('my-audio')}
            onOnboardingEvent={handleOnboardingEvent}
            notify={notify}
          />

          <div className="sound-discover-toolbar">
            <div className="sound-region-picker">
              <label htmlFor="sound-region-select"><Globe size={14} /> Territory</label>
              <select
                id="sound-region-select"
                value={regionCode}
                onChange={e => handleRegionChange(e.target.value)}
              >
                {regions.map(r => (
                  <option key={r.code} value={r.code}>{r.name} ({r.code})</option>
                ))}
              </select>
            </div>

            <form
              className="sound-search-form"
              onSubmit={e => {
                e.preventDefault();
                void handleDiscoverSearch();
              }}
            >
              <Search size={15} />
              <input
                type="search"
                value={discoverSearch}
                onChange={e => setDiscoverSearch(e.target.value)}
                placeholder="Search embeddable YouTube music videos (e.g. Afrobeats, Burna Boy, acoustic)…"
                aria-label="Search music discovery"
              />
              <button type="submit" className="btn btn-dark" disabled={searchLoading}>
                {searchLoading ? 'Searching…' : 'Search'}
              </button>
            </form>

            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setShowYouTubePlayer(prev => !prev)}
            >
              <Youtube size={14} /> {showYouTubePlayer ? 'Hide YouTube Player' : 'Open YouTube Preview'}
            </button>

            <button
              type="button"
              className="btn btn-outline"
              onClick={() => void loadDiscovery(regionCode)}
              disabled={discoverLoading}
            >
              <RefreshCw size={14} /> Refresh
            </button>
          </div>

          <div className="sound-quick-queries">
            <span className="sound-meta-label">Quick discovery:</span>
            {['Afrobeats 2026', 'Lagos acoustic', 'Gratitude instrumental', 'Celebration classics', 'New Year anthems'].map(term => (
              <button
                key={term}
                type="button"
                className="sound-filter-btn"
                onClick={() => {
                  setDiscoverSearch(term);
                  void handleDiscoverSearch(term);
                }}
              >
                {term}
              </button>
            ))}
          </div>

          {/* Visible Official YouTube IFrame Player Panel */}
          {(showYouTubePlayer || previewTrack) && (
            <div ref={youtubePlayerRef}>
              <YouTubePreviewPlayer
                activeTrack={previewTrack}
                recentVideoIds={state.recentPreviewVideoIds}
                onSelectVideoId={(videoId, track) => {
                  if (track) setPreviewTrack(track);
                  const recent = [videoId, ...state.recentPreviewVideoIds.filter(id => id !== videoId)].slice(0, 12);
                  onSoundStudioChange({ ...state, recentPreviewVideoIds: recent });
                }}
                onClear={() => {
                  setPreviewTrack(null);
                  setShowYouTubePlayer(false);
                }}
                notify={notify}
              />
            </div>
          )}

          <div className="sound-provider-bar">
            {providers.map(p => {
              const stateLabel = formatProviderAvailabilityLabel(p.availabilityState);
              return (
                <div key={p.id} className="sound-provider-row">
                  <strong>{p.name}</strong>
                  <span className="sound-meta-line">
                    {p.attributionLabel} · {stateLabel}
                  </span>
                </div>
              );
            })}
            <p className="sound-rights-banner">
              <Info size={14} /> Discovered chart tracks and YouTube previews are for <strong>discovery and inspiration only</strong>.
              YouTube audio is never extracted, hidden, downloaded, or inserted into exported videos.
            </p>
          </div>

          {discoverError && (
            <p className="sound-notice sound-notice-warn"><AlertCircle size={15} /> {discoverError}</p>
          )}

          {searchResults !== null && (
            <div className="sound-card-block">
              <div className="sound-block-head">
                <div>
                  <span className="eyebrow-small">YOUTUBE DATA API V3 SEARCH</span>
                  <h2>Results for &ldquo;{discoverSearch}&rdquo;</h2>
                </div>
                <button type="button" className="text-button" onClick={() => { setSearchResults(null); setSearchNotice(''); }}>
                  Clear search
                </button>
              </div>
              {searchNotice && (
                <div className="universal-yt-fallback-box">
                  <p className="sound-notice">{searchNotice}</p>
                  <div className="universal-yt-fallback-actions">
                    <a
                      className="btn btn-dark compact"
                      href={searchDirectUrl || buildYouTubeExternalLinks(undefined, discoverSearch || 'music').youtubeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Youtube size={14} /> Search directly on YouTube <ExternalLink size={12} />
                    </a>
                    <button
                      type="button"
                      className="btn btn-outline compact"
                      onClick={() => {
                        setShowYouTubePlayer(true);
                        window.setTimeout(() => {
                          youtubePlayerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                        }, 60);
                      }}
                    >
                      Paste YouTube URL to preview
                    </button>
                  </div>
                </div>
              )}
              {searchResults.length > 0 && (
                <div className="sound-track-list">
                  {searchResults.map(track => (
                    <article key={track.id} className="sound-track-row">
                      {track.artworkUrl ? (
                        <img src={track.artworkUrl} alt="" className="sound-track-art" loading="lazy" />
                      ) : (
                        <div className="sound-track-art sound-art-fallback"><Youtube size={18} /></div>
                      )}
                      <div className="sound-track-info">
                        <strong>{track.title}</strong>
                        <p className="sound-meta-line">
                          {track.artist} · {track.chartLabel || 'YouTube Data API v3'} · Discovery Preview Only (Not Licensed for Export)
                        </p>
                      </div>
                      <div className="sound-track-actions">
                        {track.youtubeVideoId && (
                          <button type="button" className="btn btn-dark" onClick={() => openYouTubePreview(track)}>
                            <Play size={14} /> Preview Video
                          </button>
                        )}
                        {track.youtubeMusicUrl && (
                          <a className="btn btn-outline" href={track.youtubeMusicUrl} target="_blank" rel="noopener noreferrer">
                            YouTube Music <ExternalLink size={13} />
                          </a>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {discoverLoading ? (
            <div className="sound-loading-box">Loading live regional music charts for {regionCode}…</div>
          ) : (
            <div className="sound-charts-grid">
              {charts.map(chart => (
                <div key={chart.id} className="sound-card-block">
                  <div className="sound-block-head">
                    <div>
                      <span className="eyebrow-small">{chart.attributionLabel.toUpperCase()}</span>
                      <h2>{chart.title}</h2>
                      <p className="sound-meta-line">
                        Source: {chart.providerName} · Region: {chart.regionName} ({chart.regionCode})
                        {chart.cached ? ' · Cached' : ' · Live'}
                      </p>
                    </div>
                  </div>

                  {!chart.available ? (
                    <div className="sound-unavailable-box">
                      <AlertCircle size={18} />
                      <div>
                        <strong>{chart.providerId === 'youtube-data-v3' ? 'YouTube live chart optional' : 'Live feed unavailable'}</strong>
                        <p>
                          {chart.providerId === 'youtube-data-v3' && chart.unavailableReason?.includes('YOUTUBE_DATA_API_KEY')
                            ? 'YouTube Data API v3 is not configured on this server. No fabricated chart rankings are shown. You can search directly on YouTube or paste any YouTube video URL to preview visibly.'
                            : chart.unavailableReason || 'This chart source is currently unavailable. No fabricated chart rankings are shown.'}
                        </p>
                        {chart.providerId === 'youtube-data-v3' && (
                          <div className="universal-yt-fallback-actions">
                            <a
                              className="btn btn-outline compact"
                              href={buildYouTubeExternalLinks(undefined, `${chart.regionName} trending music`).youtubeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <Youtube size={13} /> Search directly on YouTube <ExternalLink size={12} />
                            </a>
                            <button
                              type="button"
                              className="btn btn-outline compact"
                              onClick={() => {
                                setShowYouTubePlayer(true);
                                window.setTimeout(() => {
                                  youtubePlayerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                                }, 60);
                              }}
                            >
                              Paste YouTube URL
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : chart.tracks.length === 0 ? (
                    <p className="sound-notice">No embeddable music items were returned for {chart.regionName}.</p>
                  ) : (
                    <div className="sound-track-list">
                      {chart.tracks.map(track => (
                        <article key={track.id} className="sound-track-row">
                          <span className="sound-rank-num">{String(track.rank || '').padStart(2, '0')}</span>
                          {track.artworkUrl ? (
                            <img src={track.artworkUrl} alt="" className="sound-track-art" loading="lazy" />
                          ) : (
                            <div className="sound-track-art sound-art-fallback"><Disc3 size={18} /></div>
                          )}
                          <div className="sound-track-info">
                            <strong>{track.title}</strong>
                            <p className="sound-meta-line">
                              {track.artist} · {track.genre}
                              {track.durationSec > 0 ? ` · ${formatDurationTime(track.durationSec)}` : ''}
                              {' · '}Discovery Preview Only
                            </p>
                          </div>
                          <div className="sound-track-actions">
                            {track.youtubeVideoId ? (
                              <button type="button" className="btn btn-dark" onClick={() => openYouTubePreview(track)}>
                                <Play size={14} /> Preview
                              </button>
                            ) : (
                              <a className="btn btn-outline" href={track.youtubeMusicUrl || track.externalUrl} target="_blank" rel="noopener noreferrer">
                                Listen on YouTube Music <ExternalLink size={13} />
                              </a>
                            )}
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Editorial Bridge to Free AI Import & Licensed Library */}
          <div className="sound-bridge-callout">
            <div>
              <span className="eyebrow-small">READY FOR STORY SOUNDTRACKS &amp; VIDEO EXPORT</span>
              <h3>Need music cleared for your 2026 Wrapped video?</h3>
              <p>
                Choose from {LICENSED_MUSIC_CATALOGUE.length} verified studio compositions in Sound Library, or compose a free custom
                track externally with ACE-Step 1.5 and import it privately in AI Music Import.
              </p>
            </div>
            <div className="sound-bridge-actions">
              <button type="button" className="btn btn-outline" onClick={() => setTab('ai-music')}>
                <Wand2 size={14} /> Free AI Music Import
              </button>
              <button type="button" className="btn btn-dark" onClick={() => setTab('sound-library')}>
                Browse Sound Library
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. AI MUSIC IMPORT (ACE-Step 1.5 Free Workflow + 10 Prompt Templates + Self-Hosted Slot) */}
      {tab === 'ai-music' && (
        <AiMusicImportPanel
          aiAssets={aiImportedAssets}
          playingId={playerSnap.currentItem?.id || null}
          isPlaying={playerSnap.status === 'playing'}
          onAssetImported={handleAddAssetToState}
          onPlayAsset={handlePlayUserAudio}
          onDeleteAsset={asset => void handleDeleteUserAudio(asset)}
          onApplyToWrapped={asset => onApplySoundtrackToWrapped({ source: asset.source, id: asset.id })}
          onEditInAudioStudio={openInAudioStudio}
          notify={notify}
        />
      )}

      {/* 3. SOUND LIBRARY (Licensed Music + Original Sounds + Favourites & Collections) */}
      {tab === 'sound-library' && (
        <div className="sound-section">
          <div className="sound-subtabs" role="tablist" aria-label="Sound Library views">
            <button
              type="button"
              role="tab"
              aria-selected={librarySubTab === 'catalogue'}
              className={`sound-filter-btn ${librarySubTab === 'catalogue' ? 'active' : ''}`}
              onClick={() => setLibrarySubTab('catalogue')}
            >
              <Sparkles size={14} /> All Built-In ({hardcodedSummary.total})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={librarySubTab === 'licensed'}
              className={`sound-filter-btn ${librarySubTab === 'licensed' ? 'active' : ''}`}
              onClick={() => setLibrarySubTab('licensed')}
            >
              <Music2 size={14} /> Licensed Music ({LICENSED_MUSIC_CATALOGUE.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={librarySubTab === 'original'}
              className={`sound-filter-btn ${librarySubTab === 'original' ? 'active' : ''}`}
              onClick={() => setLibrarySubTab('original')}
            >
              <Volume2 size={14} /> Original Sound Effects ({ORIGINAL_SOUND_EFFECTS.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={librarySubTab === 'collections'}
              className={`sound-filter-btn ${librarySubTab === 'collections' ? 'active' : ''}`}
              onClick={() => setLibrarySubTab('collections')}
            >
              <FolderHeart size={14} /> Favourites &amp; Collections ({state.collections.length})
            </button>
          </div>

          {librarySubTab === 'catalogue' && (
            <HardcodedSoundBrowser
              favouriteIds={state.favouriteIds}
              onToggleFavourite={handleFavourite}
              onUseMusicInWrapped={trackId => onApplySoundtrackToWrapped({ source: 'licensed-catalogue', id: trackId })}
              onOpenGenerator={() => setTab('audio-studio')}
              notify={notify}
            />
          )}

          {librarySubTab === 'licensed' && (
            <>
              <div className="sound-filter-toolbar">
                <div className="sound-search-inline">
                  <Search size={15} />
                  <input
                    type="search"
                    value={licQuery}
                    onChange={e => setLicQuery(e.target.value)}
                    placeholder="Filter by title, mood, genre, or collection…"
                    aria-label="Filter licensed music"
                  />
                </div>

                <select value={licMood} onChange={e => setLicMood(e.target.value as StoryMood | 'all')} aria-label="Filter by story mood">
                  <option value="all">All 12 story moods</option>
                  {STORY_MOODS.map(m => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                </select>

                <select value={licGenre} onChange={e => setLicGenre(e.target.value)} aria-label="Filter by genre">
                  <option value="all">All genres</option>
                  {genres.map(g => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>

                <select value={licCollection} onChange={e => setLicCollection(e.target.value)} aria-label="Filter by collection">
                  <option value="all">All collections</option>
                  {studioCollections.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div className="sound-mood-strip">
                <button type="button" className={`sound-filter-btn ${licMood === 'all' ? 'active' : ''}`} onClick={() => setLicMood('all')}>
                  All moods
                </button>
                {STORY_MOODS.map(m => (
                  <button
                    key={m.id}
                    type="button"
                    className={`sound-filter-btn ${licMood === m.id ? 'active' : ''}`}
                    onClick={() => setLicMood(m.id)}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {filteredLicensed.length === 0 ? (
                <div className="sound-unavailable-box">
                  <Music2 size={18} />
                  <div>
                    <strong>No licensed tracks match your filters</strong>
                    <p>Reset your mood, genre, or search filter to browse all {LICENSED_MUSIC_CATALOGUE.length} cleared compositions.</p>
                  </div>
                </div>
              ) : (
                <div className="sound-track-list">
                  {filteredLicensed.map(track => {
                    const playing = isTrackPlaying(track.id);
                    const isFav = state.favouriteIds.includes(track.id);
                    return (
                      <article key={track.id} className={`sound-track-row ${playing ? 'is-playing' : ''}`}>
                        <button
                          type="button"
                          className="sound-play-circle"
                          onClick={() => handlePlayLicensed(track)}
                          aria-label={playing ? `Pause ${track.title}` : `Play ${track.title}`}
                        >
                          {playing ? <Pause size={16} /> : <Play size={16} />}
                        </button>

                        <div className="sound-track-info">
                          <strong>{track.title}</strong>
                          <p className="sound-meta-line">
                            {track.artist} · {track.genre} · {track.collection} · <span className="sound-time-num">{formatDurationTime(track.durationSec)}</span>
                            {track.bpm ? ` · ${track.bpm} BPM` : ''}
                          </p>
                          {track.description && <p className="sound-track-desc">{track.description}</p>}
                          <p className="sound-rights-line">
                            <ShieldCheck size={13} /> {formatRightsSummaryLine(track)}
                          </p>
                        </div>

                        <div className="sound-track-actions">
                          <button
                            type="button"
                            className={`sound-icon-btn ${isFav ? 'active' : ''}`}
                            onClick={() => handleFavourite(track.id)}
                            aria-label={isFav ? `Remove ${track.title} from favourites` : `Add ${track.title} to favourites`}
                            title="Favourite"
                          >
                            <Heart size={15} fill={isFav ? 'currentColor' : 'none'} />
                          </button>
                          <button
                            type="button"
                            className="sound-icon-btn"
                            onClick={() => setCollectionPickerItemId(collectionPickerItemId === track.id ? null : track.id)}
                            aria-label={`Add ${track.title} to collection`}
                            title="Add to collection"
                          >
                            <ListMusic size={15} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline"
                            onClick={() => openInAudioStudio(track.id)}
                          >
                            <Sliders size={14} /> Trim
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline"
                            onClick={() => setInspectLicenceTrack(track)}
                          >
                            Licence
                          </button>
                          <button
                            type="button"
                            className="btn btn-dark"
                            onClick={() => onApplySoundtrackToWrapped({ source: 'licensed-catalogue', id: track.id })}
                          >
                            <Sparkles size={14} /> Use in Wrapped
                          </button>
                        </div>

                        {collectionPickerItemId === track.id && (
                          <div className="sound-collection-popover">
                            <span className="eyebrow-small">ADD TO COLLECTION</span>
                            <div className="sound-collection-checks">
                              {state.collections.filter(c => c.id !== 'col-favourites').map(col => {
                                const checked = col.itemIds.includes(track.id);
                                return (
                                  <label key={col.id}>
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => handleToggleInCollection(col.id, track.id)}
                                    />
                                    <span>{col.name}</span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}

              {inspectLicenceTrack && (
                <div className="modal-backdrop" onClick={() => setInspectLicenceTrack(null)}>
                  <div className="modal-card sound-licence-modal" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Audio licence details">
                    <div className="modal-head">
                      <div>
                        <span className="eyebrow-small">VERIFIED AUDIO RIGHTS &amp; LICENCE RECORD</span>
                        <h2>{inspectLicenceTrack.title}</h2>
                      </div>
                      <button type="button" className="icon-button" onClick={() => setInspectLicenceTrack(null)} aria-label="Close licence details">✕</button>
                    </div>
                    <div className="sound-licence-details">
                      <p>{inspectLicenceTrack.licence.summary}</p>
                      <dl className="sound-licence-dl">
                        <dt>Lifecycle Status</dt><dd className="sound-lifecycle-value">{resolveLicenceLifecycleState(inspectLicenceTrack).toUpperCase()}</dd>
                        <dt>Licence Provider</dt><dd>{inspectLicenceTrack.licence.provider}</dd>
                        <dt>Licence Name</dt><dd>{inspectLicenceTrack.licence.licenceName || 'First-Party Studio Original'}</dd>
                        <dt>Reference ID</dt><dd className="sound-time-num">{inspectLicenceTrack.licence.reference}</dd>
                        <dt>Territories</dt><dd>{inspectLicenceTrack.licence.permittedTerritories.join(', ')}</dd>
                        <dt>In-App Playback</dt><dd>{inspectLicenceTrack.licence.rights.websitePlayback ? 'Permitted' : 'Not permitted'}</dd>
                        <dt>Audiovisual Sync</dt><dd>{inspectLicenceTrack.licence.rights.audiovisualSync ? 'Permitted' : 'Not permitted'}</dd>
                        <dt>User Video Export</dt><dd>{inspectLicenceTrack.licence.rights.userGeneratedExport ? 'Permitted' : 'Not permitted'}</dd>
                        <dt>Commercial Use</dt><dd>{inspectLicenceTrack.licence.rights.commercialUse ? 'Permitted' : 'Personal / non-commercial'}</dd>
                        <dt>Modification / Trim</dt><dd>{inspectLicenceTrack.licence.rights.modificationPermitted !== false ? 'Permitted' : 'Not permitted'}</dd>
                        <dt>Offline Use</dt><dd>{inspectLicenceTrack.licence.rights.offlineUse !== false ? 'Permitted' : 'Not permitted'}</dd>
                        <dt>Attribution</dt><dd>{inspectLicenceTrack.licence.rights.attributionText || 'Not required'}</dd>
                        <dt>Restrictions</dt><dd>{inspectLicenceTrack.licence.rights.commercialRestrictions}</dd>
                      </dl>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {librarySubTab === 'original' && (
            <>
              <div className="sound-filter-toolbar">
                <div className="sound-search-inline">
                  <Search size={15} />
                  <input
                    type="search"
                    value={sfxQuery}
                    onChange={e => setSfxQuery(e.target.value)}
                    placeholder="Search original sound effects, transitions, and stingers…"
                    aria-label="Search original sound effects"
                  />
                </div>
                <select
                  value={sfxCategory}
                  onChange={e => setSfxCategory(e.target.value as SoundEffectCategory | 'all')}
                  aria-label="Filter sound effects by category"
                >
                  <option value="all">All 13 categories ({ORIGINAL_SOUND_EFFECTS.length})</option>
                  {SOUND_EFFECT_CATEGORIES.map(cat => (
                    <option key={cat.id} value={cat.id}>{cat.label}</option>
                  ))}
                </select>
                <button type="button" className="btn btn-dark" onClick={() => setTab('audio-studio')}>
                  <Scissors size={14} /> Procedural SFX Generator
                </button>
              </div>

              <div className="sound-mood-strip">
                <button type="button" className={`sound-filter-btn ${sfxCategory === 'all' ? 'active' : ''}`} onClick={() => setSfxCategory('all')}>
                  All categories
                </button>
                {SOUND_EFFECT_CATEGORIES.map(cat => (
                  <button
                    key={cat.id}
                    type="button"
                    className={`sound-filter-btn ${sfxCategory === cat.id ? 'active' : ''}`}
                    onClick={() => setSfxCategory(cat.id)}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="hardcoded-shelves-stack">
                {SOUND_EFFECT_CATEGORIES
                  .map(cat => ({
                    cat,
                    items: filteredSfx.filter(sfx => sfx.category === cat.id),
                  }))
                  .filter(group => group.items.length > 0)
                  .map(({ cat, items }) => (
                    <section key={cat.id} className="hardcoded-category-block">
                      <div className="hardcoded-category-head">
                        <strong>{cat.label}</strong>
                        <span>{items.length} {items.length === 1 ? 'effect' : 'effects'}</span>
                      </div>
                      <div className="sound-sfx-grid">
                        {items.map(sfx => {
                          const playing = isTrackPlaying(sfx.id);
                          const isFav = state.favouriteIds.includes(sfx.id);
                          return (
                            <article key={sfx.id} className={`sound-sfx-card card-fade-mount ${playing ? 'is-playing' : ''}`}>
                              <div className="sound-sfx-top">
                                <button
                                  type="button"
                                  className="sound-play-circle"
                                  onClick={() => handlePlaySfx(sfx)}
                                  aria-label={playing ? `Pause ${sfx.title}` : `Preview ${sfx.title}`}
                                >
                                  {playing ? <Pause size={15} /> : <Play size={15} />}
                                </button>
                                <div className="sound-sfx-head-copy">
                                  <strong>{sfx.title}</strong>
                                  <p className="sound-meta-line">
                                    {sfx.categoryLabel} · <span className="sound-time-num">{sfx.durationSec.toFixed(1)}s</span>
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  className={`sound-icon-btn ${isFav ? 'active' : ''}`}
                                  onClick={() => handleFavourite(sfx.id)}
                                  aria-label={isFav ? `Remove ${sfx.title} from favourites` : `Favourite ${sfx.title}`}
                                >
                                  <Heart size={15} fill={isFav ? 'currentColor' : 'none'} />
                                </button>
                              </div>
                              <p className="sound-track-desc">{sfx.description}</p>
                              <p className="sound-rights-line">
                                <ShieldCheck size={13} /> Cleared for Wrapped scene cues &amp; video export · Best for: {sfx.sceneCompatibility.join(', ')}
                              </p>
                            </article>
                          );
                        })}
                      </div>
                    </section>
                  ))}
              </div>
            </>
          )}

          {librarySubTab === 'collections' && (
            <div className="sound-collections-layout">
              <aside className="sound-collections-sidebar">
                <span className="eyebrow-small">AUDIO COLLECTIONS</span>
                <div className="sound-collections-nav">
                  {state.collections.map(col => {
                    const count = col.id === 'col-favourites'
                      ? new Set([...state.favouriteIds, ...col.itemIds]).size
                      : col.itemIds.length;
                    return (
                      <button
                        key={col.id}
                        type="button"
                        className={`sound-col-item ${activeCollection?.id === col.id ? 'active' : ''}`}
                        onClick={() => setSelectedCollectionId(col.id)}
                      >
                        <strong>{col.name}</strong>
                        <span className="sound-time-num">{count}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="sound-new-col-box">
                  <span className="eyebrow-small">CREATE COLLECTION</span>
                  <input
                    type="text"
                    maxLength={80}
                    value={newCollectionName}
                    onChange={e => setNewCollectionName(e.target.value)}
                    placeholder="e.g. Mum's 60th Birthday"
                  />
                  <input
                    type="text"
                    maxLength={180}
                    value={newCollectionDesc}
                    onChange={e => setNewCollectionDesc(e.target.value)}
                    placeholder="Short description (optional)"
                  />
                  <button type="button" className="btn btn-dark" onClick={handleCreateCollection} disabled={!newCollectionName.trim()}>
                    <FolderPlus size={14} /> Create collection
                  </button>
                </div>
              </aside>

              <div className="sound-collections-main">
                {activeCollection && (
                  <>
                    <div className="sound-block-head">
                      <div>
                        <span className="eyebrow-small">{activeCollection.isDefault ? 'CURATED COLLECTION' : 'CUSTOM COLLECTION'}</span>
                        <h2>{activeCollection.name}</h2>
                        <p className="sound-meta-line">{activeCollection.description}</p>
                      </div>
                      {!activeCollection.isDefault && (
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => {
                            const next = deleteCustomCollection(state, activeCollection.id);
                            onSoundStudioChange(next);
                            setSelectedCollectionId(next.collections[0]?.id || 'col-favourites');
                            notify(`Deleted collection "${activeCollection.name}".`);
                          }}
                        >
                          <Trash2 size={14} /> Delete
                        </button>
                      )}
                    </div>

                    {activeCollectionItemIds.length === 0 ? (
                      <div className="sound-unavailable-box">
                        <FolderHeart size={18} />
                        <div>
                          <strong>No sounds in this collection yet</strong>
                          <p>Star tracks in Licensed Music or Original Sounds, or use the collection menu on any track to organize sounds here.</p>
                        </div>
                      </div>
                    ) : (
                      <div className="sound-track-list">
                        {activeCollectionItemIds.map(id => {
                          const item = resolveCollectionItem(id);
                          if (!item) return null;
                          const playing = isTrackPlaying(item.id);
                          return (
                            <article key={item.id} className={`sound-track-row ${playing ? 'is-playing' : ''}`}>
                              <button type="button" className="sound-play-circle" onClick={item.playable} aria-label={playing ? `Pause ${item.title}` : `Play ${item.title}`}>
                                {playing ? <Pause size={16} /> : <Play size={16} />}
                              </button>
                              <div className="sound-track-info">
                                <strong>{item.title}</strong>
                                <p className="sound-meta-line">
                                  {item.artist} · {item.kindLabel} · <span className="sound-time-num">{formatDurationTime(item.durationSec)}</span>
                                </p>
                              </div>
                              <div className="sound-track-actions">
                                {item.canApply && item.applySource && (
                                  <button
                                    type="button"
                                    className="btn btn-dark"
                                    onClick={() => onApplySoundtrackToWrapped({ source: item.applySource!, id: item.id })}
                                  >
                                    <Sparkles size={14} /> Use in Wrapped
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="sound-icon-btn"
                                  onClick={() => {
                                    if (activeCollection.id === 'col-favourites') {
                                      handleFavourite(item.id);
                                    } else {
                                      handleToggleInCollection(activeCollection.id, item.id);
                                    }
                                  }}
                                  aria-label={`Remove ${item.title}`}
                                  title="Remove from collection"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. MY AUDIO (Private Local Audio Import + Local Video-to-Audio Extraction + Library) */}
      {tab === 'my-audio' && (
        <div className="sound-section">
          <div className="sound-my-audio-grid">
            {/* Import Personal Audio */}
            <div className="sound-import-card">
              <div>
                <span className="eyebrow-small">PRIVATE LOCAL STORAGE · INDEXEDDB</span>
                <h2>Import Personal Audio</h2>
                <p>
                  Import voice notes, personal recordings, or licensed audio files (MP3, WAV, M4A, AAC, OGG, OPUS, FLAC, WebM up to {Math.round(MAX_USER_AUDIO_BYTES / (1024 * 1024))} MB).
                  Files remain private on this device and are never uploaded automatically.
                </p>
              </div>

              <div className="sound-import-grid">
                <label>
                  Track title (optional)
                  <input
                    type="text"
                    maxLength={120}
                    value={importTitle}
                    onChange={e => setImportTitle(e.target.value)}
                    placeholder="Defaults to filename"
                  />
                </label>
                <label>
                  Creator / Voice (optional)
                  <input
                    type="text"
                    maxLength={100}
                    value={importArtist}
                    onChange={e => setImportArtist(e.target.value)}
                    placeholder="e.g. My Voice Note"
                  />
                </label>
                <label>
                  Category
                  <select
                    value={importCategory}
                    onChange={e => setImportCategory(e.target.value as AudioCategory)}
                  >
                    <option value="my-audio">Personal Audio</option>
                    <option value="music">Music</option>
                    <option value="instrumental">Instrumental</option>
                    <option value="narration">Voice / Narration</option>
                    <option value="sound-effect">Sound Effect</option>
                    <option value="ambient">Ambient</option>
                    <option value="celebration">Celebration</option>
                    <option value="family">Family</option>
                  </select>
                </label>
                <label>
                  Tags (comma-separated)
                  <input
                    type="text"
                    maxLength={120}
                    value={importTags}
                    onChange={e => setImportTags(e.target.value)}
                    placeholder="e.g. voiceover, birthday, lagos"
                  />
                </label>
              </div>

              <label className="sound-rights-checkbox">
                <input
                  type="checkbox"
                  checked={importRightsChecked}
                  onChange={e => setImportRightsChecked(e.target.checked)}
                />
                <span>
                  I confirm that I own this audio or have permission to use it in my personal A Year of Us stories.
                  <small>
                    Confirming here enables Wrapped soundtrack syncing locally, but does not legally prove third-party copyright clearance.
                  </small>
                </span>
              </label>

              {importError && (
                <p className="sound-notice sound-notice-warn"><AlertCircle size={15} /> {importError}</p>
              )}

              <div className="sound-import-actions">
                <button
                  type="button"
                  className="btn btn-dark"
                  disabled={importBusy}
                  onClick={() => audioFileInput.current?.click()}
                >
                  <Upload size={15} /> {importBusy ? 'Verifying audio header…' : 'Choose audio file'}
                </button>
                <input
                  ref={audioFileInput}
                  type="file"
                  accept="audio/mpeg,audio/wav,audio/ogg,audio/opus,audio/mp4,audio/x-m4a,audio/webm,audio/flac,audio/aac,.mp3,.wav,.m4a,.ogg,.opus,.webm,.flac,.aac"
                  hidden
                  onChange={e => void handleImportAudioFile(e.target.files?.[0])}
                />
                <span className="sound-meta-line">Magic-byte signature &amp; SHA-256 duplicate check locally</span>
              </div>
            </div>

            {/* Extract Audio from My Video (Section 7 — Local User Video Only, Zero YouTube) */}
            <div className="sound-import-card sound-extract-card">
              <div>
                <span className="eyebrow-small">LOCAL VIDEO-TO-AUDIO · OPEN-SOURCE FFMPEG / WEB WORKER</span>
                <h2><Film size={17} /> Extract Audio from My Video</h2>
                <p>
                  Extract the audio track from a video file stored on your device (MP4, MOV, WebM, M4V, MKV up to {extractCaps?.maxVideoMb ?? 60} MB).
                  Only local files you select are accepted — YouTube or external URLs are never supported.
                </p>
              </div>

              <div className="sound-import-grid">
                <label>
                  Output audio format
                  <select
                    value={extractFormat}
                    onChange={e => setExtractFormat(e.target.value as LocalExtractFormat)}
                    disabled={extractBusy}
                  >
                    <option value="wav">WAV (Browser Web Worker / FFmpeg — lossless)</option>
                    <option value="mp3" disabled={extractCaps ? !extractCaps.ffmpegServerAvailable : false}>
                      MP3 (Open-source FFmpeg · 192 kbps)
                    </option>
                    <option value="m4a" disabled={extractCaps ? !extractCaps.ffmpegServerAvailable : false}>
                      M4A / AAC (Open-source FFmpeg · 192 kbps)
                    </option>
                  </select>
                </label>
                <div className="sound-extract-engine-box">
                  <span className="eyebrow-small">EXTRACTION ENGINE</span>
                  <strong>
                    {extractCaps?.ffmpegServerAvailable
                      ? 'Browser Web Worker + Local Open-Source FFmpeg'
                      : 'Browser-Native Web Audio + Web Worker (WAV)'}
                  </strong>
                  <small>Processed locally with zero paid APIs; temporary files are erased immediately.</small>
                </div>
              </div>

              <label className="sound-rights-checkbox">
                <input
                  type="checkbox"
                  checked={extractRightsChecked}
                  onChange={e => setExtractRightsChecked(e.target.checked)}
                />
                <span>
                  I confirm I own or hold permission to extract audio from this local video file for my personal stories.
                  <small>
                    Tip: For very large videos (&gt;{extractCaps?.maxVideoMb ?? 60} MB) on mobile devices, extract audio on a desktop first and import the MP3/WAV.
                  </small>
                </span>
              </label>

              {extractStage && (
                <p className="sound-notice" role="status" aria-live="polite">{extractStage}</p>
              )}
              {extractError && (
                <p className="sound-notice sound-notice-warn"><AlertCircle size={15} /> {extractError}</p>
              )}

              <div className="sound-import-actions">
                <button
                  type="button"
                  className="btn btn-dark"
                  disabled={extractBusy || !extractRightsChecked}
                  onClick={() => videoFileInput.current?.click()}
                >
                  <Film size={15} /> {extractBusy ? 'Extracting audio…' : 'Select My Local Video'}
                </button>
                <input
                  ref={videoFileInput}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,video/x-m4v,video/x-matroska,.mp4,.webm,.mov,.m4v,.mkv"
                  hidden
                  onChange={e => void handleExtractVideoAudio(e.target.files?.[0])}
                />
                <span className="sound-meta-line">Saved privately to IndexedDB</span>
              </div>
            </div>
          </div>

          <AudioStorageManager userAudioAssets={state.userAudioAssets} />

          <div className="sound-card-block">
            <div className="sound-block-head">
              <div>
                <span className="eyebrow-small">YOUR LOCAL AUDIO FILES (PERSONAL, AI IMPORTS, EXTRACTIONS &amp; PROCEDURAL)</span>
                <h2>My Audio Library ({state.userAudioAssets.length})</h2>
              </div>
              {state.userAudioAssets.length > 0 && (
                <input
                  type="search"
                  value={myAudioQuery}
                  onChange={e => setMyAudioQuery(e.target.value)}
                  placeholder="Search My Audio by title, artist, or tag…"
                  aria-label="Search My Audio library"
                  className="universal-creator-input ss-my-audio-search"
                />
              )}
            </div>

            {state.userAudioAssets.length === 0 ? (
              <div className="sound-unavailable-box">
                <Upload size={18} />
                <div>
                  <strong>No local audio saved yet</strong>
                  <p>Import a personal recording, extract audio from your own video above, import an ACE-Step AI track, or generate a procedural sound effect in Audio Studio.</p>
                </div>
              </div>
            ) : (
              <div className="sound-track-list">
                {state.userAudioAssets
                  .filter(asset => {
                    const q = myAudioQuery.trim().toLowerCase();
                    if (!q) return true;
                    const hay = `${asset.title} ${asset.artist} ${asset.fileName} ${asset.category || ''} ${(asset.tags || []).join(' ')}`.toLowerCase();
                    return hay.includes(q);
                  })
                  .map(asset => {
                    const playing = isTrackPlaying(asset.id);
                    const isProcedural = asset.source === 'original-sound';
                    const canApply = asset.userRightsConfirmed || isProcedural;
                    const isEditing = editingAssetId === asset.id;
                    return (
                      <article key={asset.id} className={`sound-track-row ${playing ? 'is-playing' : ''}`}>
                        <button
                          type="button"
                          className="sound-play-circle"
                          onClick={() => handlePlayUserAudio(asset)}
                          aria-label={playing ? `Pause ${asset.title}` : `Play ${asset.title}`}
                        >
                          {playing ? <Pause size={16} /> : <Play size={16} />}
                        </button>

                        <div className="sound-track-info">
                          {isEditing ? (
                            <div className="ss-meta-editor">
                              <div className="ss-meta-editor-grid">
                                <input
                                  type="text"
                                  value={editTitle}
                                  onChange={e => setEditTitle(e.target.value)}
                                  placeholder="Track title"
                                  aria-label="Edit track title"
                                />
                                <input
                                  type="text"
                                  value={editArtist}
                                  onChange={e => setEditArtist(e.target.value)}
                                  placeholder="Creator / artist"
                                  aria-label="Edit creator"
                                />
                                <select
                                  value={editCategory}
                                  onChange={e => setEditCategory(e.target.value)}
                                  aria-label="Edit category"
                                >
                                  <option value="my-audio">Personal Audio</option>
                                  <option value="music">Music</option>
                                  <option value="instrumental">Instrumental</option>
                                  <option value="narration">Voice / Narration</option>
                                  <option value="sound-effect">Sound Effect</option>
                                  <option value="ambient">Ambient</option>
                                </select>
                                <input
                                  type="text"
                                  value={editTags}
                                  onChange={e => setEditTags(e.target.value)}
                                  placeholder="Tags (comma-separated)"
                                  aria-label="Edit tags"
                                />
                              </div>
                              <div className="ss-meta-editor-actions">
                                <button
                                  type="button"
                                  className="btn btn-dark text-xs"
                                  onClick={() => {
                                    onSoundStudioChange(
                                      updateUserAudioMetadata(state, asset.id, {
                                        title: editTitle,
                                        artist: editArtist,
                                        category: editCategory,
                                        tags: editTags,
                                      })
                                    );
                                    setEditingAssetId(null);
                                    notify(`Updated metadata for "${editTitle.trim() || asset.title}".`);
                                  }}
                                >
                                  Save details
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-outline text-xs"
                                  onClick={() => setEditingAssetId(null)}
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <strong>{asset.title}</strong>
                              <p className="sound-meta-line">
                                {asset.originLabel || 'My Audio'} · {asset.fileName} · <span className="sound-time-num">{formatDurationTime(asset.durationSec)}</span> · {(asset.sizeBytes / 1024 / 1024).toFixed(2)} MB · Private Local
                                {asset.tags && asset.tags.length > 0 ? ` · ${asset.tags.slice(0, 4).join(', ')}` : ''}
                              </p>
                            </>
                          )}
                          {isProcedural ? (
                            <p className="sound-rights-line">
                              <ShieldCheck size={13} /> First-party procedural effect — verified for Wrapped scenes &amp; export
                            </p>
                          ) : (
                            <label className="sound-inline-confirm">
                              <input
                                type="checkbox"
                                checked={asset.userRightsConfirmed}
                                onChange={e => {
                                  onSoundStudioChange(updateUserAudioRights(state, asset.id, e.target.checked));
                                  notify(e.target.checked
                                    ? `Rights confirmed for "${asset.title}". Ready for Wrapped stories.`
                                    : `Rights confirmation removed for "${asset.title}".`);
                                }}
                              />
                              <span>
                                {asset.userRightsConfirmed
                                  ? 'User rights confirmed — eligible for Wrapped soundtrack & narration'
                                  : 'Confirm rights before attaching to Wrapped stories or video exports'}
                              </span>
                            </label>
                          )}
                        </div>

                        <div className="sound-track-actions">
                          <button
                            type="button"
                            className="btn btn-outline"
                            onClick={() => {
                              setEditingAssetId(asset.id);
                              setEditTitle(asset.title);
                              setEditArtist(asset.artist || '');
                              setEditCategory(asset.category || 'my-audio');
                              setEditTags((asset.tags || []).join(', '));
                            }}
                          >
                            Rename / Tag
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline"
                            onClick={() => setDetailsItem(mapUserAssetToSearchResult(asset))}
                            aria-label={`Inspect rights and details for ${asset.title}`}
                          >
                            <Info size={14} /> Details
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline"
                            disabled={convertingAssetId === asset.id}
                            onClick={() => void handleConvertAssetForWrapped(asset)}
                            title="Convert to stereo 44.1 kHz MP3 and normalize loudness (-16 LUFS)"
                          >
                            <Wand2 size={14} /> {convertingAssetId === asset.id ? 'Converting…' : 'Convert for Wrapped'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline"
                            onClick={() => openInAudioStudio(asset.id)}
                          >
                            <Sliders size={14} /> Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-dark"
                            disabled={!canApply}
                            onClick={() => handleApplyWithOnboarding({ source: asset.source, id: asset.id })}
                          >
                            <Sparkles size={14} /> Use in Wrapped
                          </button>
                          <button
                            type="button"
                            className="sound-icon-btn"
                            onClick={() => void handleDeleteUserAudio(asset)}
                            aria-label={`Delete ${asset.title}`}
                            title="Delete local audio"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </article>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. AUDIO STUDIO (Trim / Fade / Offset / Web Worker WAV Export + Procedural SFX Generator) */}
      {tab === 'audio-studio' && (
        <AudioStudioPanel
          userAudioAssets={state.userAudioAssets}
          initialSelectedId={audioStudioTargetId}
          onAssetCreated={handleAddAssetToState}
          onDeleteAsset={asset => void handleDeleteUserAudio(asset)}
          onApplyEditedToWrapped={params => onApplySoundtrackToWrapped(params)}
          notify={notify}
        />
      )}

      {detailsItem && (
        <AudioDetailsPanel
          item={detailsItem}
          isPlaying={isTrackPlaying(detailsItem.id)}
          onPlayToggle={() => {
            const match = state.userAudioAssets.find(a => a.id === detailsItem.id);
            if (match) handlePlayUserAudio(match);
          }}
          onUseInWrapped={
            detailsItem.exportEligible
              ? () => {
                  const match = state.userAudioAssets.find(a => a.id === detailsItem.id);
                  if (match) {
                    handleApplyWithOnboarding({ source: match.source, id: match.id });
                    setDetailsItem(null);
                  }
                }
              : undefined
          }
          onClose={() => setDetailsItem(null)}
        />
      )}

      {/* Subtle footer assurance */}
      <div className="sound-footer-assurance">
        <CheckCircle2 size={14} />
        <span>
          Free-first architecture: zero paid music APIs required. YouTube previews play only via the visible official player and are never mixed into exported videos.
        </span>
      </div>
    </section>
  );
}
