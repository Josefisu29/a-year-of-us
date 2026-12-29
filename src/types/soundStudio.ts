export type StoryMood =
  | 'emotional'
  | 'nostalgic'
  | 'happy'
  | 'romantic'
  | 'inspirational'
  | 'cinematic'
  | 'peaceful'
  | 'celebration'
  | 'friendship'
  | 'family'
  | 'gratitude'
  | 'new-year';

export type SoundEffectCategory =
  | 'celebration'
  | 'birthday'
  | 'new-year'
  | 'cinematic-transitions'
  | 'emotional-transitions'
  | 'memory-reveal'
  | 'camera-shutter'
  | 'page-turn'
  | 'notifications'
  | 'ambient-backgrounds'
  | 'intro-outro'
  | 'gratitude-appreciation'
  | 'short-themes';

export type AudioSourceKind =
  | 'youtube-discovery'
  | 'public-chart-discovery'
  | 'licensed-catalogue'
  | 'original-sound'
  | 'acquired-open-licence'
  | 'user-local'
  | 'ai-imported'
  | 'extracted-local';

export type VerificationStatus = 'verified' | 'pending' | 'user-declared' | 'unlicensed-discovery';

export type LicenceLifecycleState = 'pending' | 'approved' | 'restricted' | 'expired' | 'revoked';

export type AudioAssetType =
  | 'music'
  | 'sound-effect'
  | 'ai-generated'
  | 'user-audio'
  | 'extracted-audio'
  | 'discovery-preview';

export interface MusicArtist {
  id: string;
  name: string;
  channelId?: string;
  externalUrl?: string;
}

export interface MusicAlbum {
  id: string;
  title: string;
  artworkUrl?: string;
  releaseDate?: string;
}

export interface AudioRights {
  websitePlayback: boolean;
  audiovisualSync: boolean;
  download: boolean;
  socialSharing: boolean;
  userGeneratedExport: boolean;
  commercialUse?: boolean;
  modificationPermitted?: boolean;
  inAppDistribution?: boolean;
  offlineUse?: boolean;
  attributionRequired: boolean;
  attributionText?: string;
  commercialRestrictions: string;
  explicitContent: boolean;
  verificationStatus: VerificationStatus;
  lifecycleState?: LicenceLifecycleState;
}

export interface AudioLicence {
  licenceId: string;
  licenceName?: string;
  licenceUrl?: string;
  provider: string;
  sourceUrl?: string;
  assetType?: AudioAssetType;
  reference: string;
  permittedTerritories: string[]; // ['GLOBAL'] or ISO-3166 codes
  validFrom?: string;
  expiresAt?: string; // ISO date or undefined for perpetual
  generationModel?: string;
  generationDate?: string;
  summary: string;
  rights: AudioRights;
}

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  artists?: MusicArtist[];
  album?: MusicAlbum;
  collection?: string;
  genre: string;
  moods: StoryMood[];
  durationSec: number;
  format: string;
  source: AudioSourceKind;
  regionCode?: string;
  artworkUrl?: string;
  externalUrl?: string;
  youtubeMusicUrl?: string;
  youtubeVideoId?: string;
  embeddable?: boolean;
  publishedAt?: string;
  viewCount?: number;
  rank?: number;
  chartLabel?: string;
  licence: AudioLicence;
  bpm?: number;
  tags?: string[];
  seasonalTag?: string;
  synthPresetId?: string;
  description?: string;
}

export interface MusicChart {
  id: string;
  providerId: string;
  providerName: string;
  title: string;
  attributionLabel: string;
  regionCode: string;
  regionName: string;
  fetchedAt: string;
  cached: boolean;
  available: boolean;
  unavailableReason?: string;
  tracks: MusicTrack[];
}

export interface MusicTrend {
  id: string;
  label: string;
  regionCode: string;
  sourceLabel: string;
  trackCount: number;
  fetchedAt: string;
}

export interface AudioAsset {
  id: string;
  mediaBlobId: string;
  title: string;
  artist: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  sampleRate?: number;
  channels?: number;
  createdAt: string;
  source: 'user-local' | 'ai-imported' | 'extracted-local' | 'original-sound' | 'acquired-open-licence';
  originLabel?: string;
  generationModel?: string;
  generationDate?: string;
  generationProvider?: string;
  generationTermsUrl?: string;
  commercialAuthorised?: boolean;
  privateLocalOnly: boolean;
  userRightsConfirmed: boolean;
  userRightsConfirmedAt?: string;
  licence: AudioLicence;
  licenceCode?: 'CC0' | 'PD' | 'CC-BY' | 'CC-BY-SA' | 'CC-BY-NC' | 'CC-BY-ND' | 'CUSTOM' | 'UNKNOWN';
  fileSha256?: string;
  provenance?: {
    provider: 'openverse' | 'wikimedia' | 'freesound' | 'local-catalogue' | 'user-audio';
    providerLabel: string;
    providerItemId: string;
    sourcePageUrl: string;
    creator: string;
    creatorUrl?: string;
    licenceCode: 'CC0' | 'PD' | 'CC-BY' | 'CC-BY-SA' | 'CC-BY-NC' | 'CC-BY-ND' | 'CUSTOM' | 'UNKNOWN';
    licenceName: string;
    licenceUrl?: string;
    attributionText?: string;
    acquiredAt: string;
    verifiedByUserAt: string;
    fileSha256: string;
    compositionAndRecordingConfirmed?: boolean;
    manualShareAlikeReviewed?: boolean;
    nonCommercialPersonalOnly?: boolean;
  };
  category?: string;
  tags?: string[];
  notes?: string;
}

export interface SoundEffect {
  id: string;
  title: string;
  category: SoundEffectCategory;
  categoryLabel: string;
  description: string;
  durationSec: number;
  moods: StoryMood[];
  sceneCompatibility: string[];
  synthPresetId: string;
  source: 'original-sound';
  licence: AudioLicence;
}

export interface AudioCollection {
  id: string;
  name: string;
  description: string;
  itemIds: string[]; // track IDs, sound effect IDs, or user AudioAsset IDs
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SceneSoundCue {
  sceneId: string;
  soundEffectId: string;
  volume: number; // 0..1
  offsetSec?: number;
}

export interface SoundtrackSelection {
  trackId: string;
  source: 'licensed-catalogue' | 'user-local' | 'ai-imported' | 'extracted-local' | 'original-sound' | 'acquired-open-licence';
  title: string;
  artist: string;
  mood?: StoryMood;
  mediaBlobId?: string;
  synthPresetId?: string;
  durationSec: number;
  trimStartSec: number;
  trimEndSec: number;
  startOffsetSec?: number;
  volume: number; // 0..1
  fadeInSec: number;
  fadeOutSec: number;
  loop: boolean;
  narrationAssetId?: string;
  narrationTitle?: string;
  narrationVolume: number; // 0..1
  musicDuckingVolume: number; // 0..1 when narration is active
  sceneCues: SceneSoundCue[];
  licenceSummary: string;
  attributionText?: string;
  rightsVerified: boolean;
}

export interface AudioMixConfiguration {
  totalDurationSec: number;
  sampleRate: 44100 | 48000;
  channels: 2;
  soundtrack?: {
    trackId: string;
    source: 'licensed-catalogue' | 'user-local' | 'ai-imported' | 'extracted-local' | 'original-sound' | 'acquired-open-licence';
    title: string;
    trimStartSec: number;
    trimEndSec: number;
    startOffsetSec?: number;
    volume: number;
    fadeInSec: number;
    fadeOutSec: number;
    loop: boolean;
    rights: AudioRights;
    licenceId: string;
    licenceExpiresAt?: string;
    permittedTerritories: string[];
  };
  narration?: {
    assetId: string;
    title: string;
    volume: number;
    rights: AudioRights;
  };
  sceneCues: Array<{
    sceneId: string;
    soundEffectId: string;
    startAtSec: number;
    volume: number;
    rights: AudioRights;
  }>;
}

export interface AudioExportRequest {
  projectId: string;
  projectTitle: string;
  regionCode: string;
  outputFormat: 'mp4' | 'webm';
  mix: AudioMixConfiguration;
}

export interface AudioExportValidationResult {
  allowed: boolean;
  reasons: string[];
  warnings: string[];
  attributions?: string[];
  verifiedAssetIds: string[];
}

export type ProviderAvailabilityState =
  | 'available'
  | 'not_configured'
  | 'rate_limited'
  | 'temporarily_unavailable'
  | 'disabled'
  | 'requires_authorization';

export interface DiscoveryProviderStatus {
  id: string;
  name: string;
  kind: 'youtube-data-v3' | 'public-rss-charts';
  configured: boolean;
  available: boolean;
  availabilityState: ProviderAvailabilityState;
  attributionLabel: string;
  note: string;
  quotaLimited?: boolean;
}

export interface SoundStudioState {
  favouriteIds: string[];
  collections: AudioCollection[];
  userAudioAssets: AudioAsset[];
  recentPreviewVideoIds: string[];
  preferredRegion: string;
  rightsAuditLog?: Array<{
    id: string;
    timestamp: string;
    action: 'acquired' | 'blocked' | 'export-verified' | 'export-blocked' | 'manual-review-confirmed';
    provider: 'openverse' | 'wikimedia' | 'freesound' | 'local-catalogue' | 'user-audio';
    providerItemId: string;
    title: string;
    licenceCode: 'CC0' | 'PD' | 'CC-BY' | 'CC-BY-SA' | 'CC-BY-NC' | 'CC-BY-ND' | 'CUSTOM' | 'UNKNOWN';
    licenceUrl?: string;
    sourcePageUrl: string;
    attributionText?: string;
    commercialIntent: boolean;
    confirmedByUser: boolean;
    outcome: 'allowed' | 'blocked';
    reason?: string;
    fileSha256?: string;
  }>;
  onboarding?: SoundStudioOnboardingState;
}

export interface SoundStudioOnboardingState {
  completed: boolean;
  skipped: boolean;
  bannerDismissed: boolean;
  currentStep: number;
  goal?: 'wrapped-music' | 'sound-effects' | 'my-audio';
  hasSearched?: boolean;
  hasPreviewed?: boolean;
  hasAttachedToWrapped?: boolean;
  completedAt?: string;
}

export interface SupportedMusicRegion {
  code: string;
  name: string;
  appleStorefront: string;
  group: 'Africa' | 'Europe' | 'Americas' | 'Asia-Pacific & Middle East';
}

export interface PendingSoundtrackApply {
  source: 'licensed-catalogue' | 'user-local' | 'ai-imported' | 'extracted-local' | 'original-sound' | 'acquired-open-licence';
  id: string;
  trimStartSec?: number;
  trimEndSec?: number;
  startOffsetSec?: number;
  volume?: number;
  fadeInSec?: number;
  fadeOutSec?: number;
}
