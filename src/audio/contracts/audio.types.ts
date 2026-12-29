import type { AudioLicence, AudioRights, RightsStatus } from './licence.types';

export type AudioProviderId =
  | 'techspace'
  | 'local'
  | 'openverse'
  | 'wikimedia';

export type AudioCategory =
  | 'featured'
  | 'music'
  | 'instrumental'
  | 'cinematic'
  | 'emotional'
  | 'celebration'
  | 'family'
  | 'friendship'
  | 'romantic'
  | 'nigerian-vibes'
  | 'nature'
  | 'transition'
  | 'sound-effect'
  | 'ambient'
  | 'narration'
  | 'my-audio'
  | 'other';

export type AudioDownloadMethod =
  | 'local-only'
  | 'verified-direct'
  | 'external-only'
  | 'not-available';

export interface AudioSearchResult {
  id: string;
  providerId: AudioProviderId;
  providerLabel: string;

  title: string;
  creator: string;
  creatorUrl?: string;
  description?: string;

  durationSeconds?: number;
  category: AudioCategory;
  tags: string[];

  format?: string;
  mimeType?: string;
  fileSizeBytes?: number;

  previewUrl?: string;
  streamUrl?: string;
  sourceUrl?: string;
  artworkUrl?: string;

  licence: AudioLicence;
  rights: AudioRights;
  rightsStatus: RightsStatus;

  downloadable: boolean;
  downloadMethod: AudioDownloadMethod;
  exportEligible: boolean;
  requiresManualReview: boolean;
  warnings: string[];
  blockingReasons: string[];

  /** Local resolution hooks for offline/synthesized/IndexedDB assets */
  synthPresetId?: string;
  mediaBlobId?: string;
}

export interface StoredAudioAsset {
  id: string;
  mediaBlobId: string;
  title: string;
  creator?: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  durationSeconds?: number;
  sampleRate?: number;
  channels?: number;
  checksumSha256?: string;
  category: AudioCategory;
  tags: string[];
  sourceType: 'user-local' | 'acquired-open-licence' | 'original-sound' | 'ai-imported' | 'extracted-local';
  providerId: AudioProviderId;
  licence: AudioLicence;
  rightsStatus: RightsStatus;
  userRightsConfirmed: boolean;
  userRightsConfirmedAt?: string;
  privateLocalOnly: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  blob?: Blob;
}

export interface AudioCollectionRecord {
  id: string;
  name: string;
  description: string;
  assetIds: string[];
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AudioFavouriteRecord {
  id: string;
  provider: AudioProviderId;
  savedAt: string;
}

export interface AudioImportJob {
  id: string;
  fileName: string;
  fileSizeBytes: number;
  provider: AudioProviderId;
  status: 'validating' | 'saving' | 'completed' | 'rolled-back' | 'failed';
  assetId?: string;
  mediaBlobId?: string;
  error?: string;
  startedAt: string;
  finishedAt?: string;
}

export interface AudioStorageQuotaStatus {
  supported: boolean;
  usageBytes: number;
  quotaBytes: number;
  availableBytes: number;
  percentUsed: number;
  audioBytesUsed: number;
  audioAssetCount: number;
  persisted: boolean;
  isLow: boolean;
  isCritical: boolean;
}

export interface AudioPlaybackCapability {
  mimeType: string;
  extension: string;
  playable: boolean;
  confidence: 'probably' | 'maybe' | 'none';
  note?: string;
}
