import type { AudioLicence, AudioRights, ProviderAvailabilityState } from './soundStudio';

export type { ProviderAvailabilityState };

export type UniversalProviderId =
  | 'openverse'
  | 'wikimedia'
  | 'freesound'
  | 'local-catalogue'
  | 'user-audio';

export type UniversalSearchCategory =
  | 'all'
  | 'music'
  | 'instrumentals'
  | 'sound-effects'
  | 'ambient'
  | 'voice-narration'
  | 'user-audio'
  | 'public-domain'
  | 'creative-commons';

export type LicenceCode =
  | 'CC0'
  | 'PD'
  | 'CC-BY'
  | 'CC-BY-SA'
  | 'CC-BY-NC'
  | 'CC-BY-ND'
  | 'CUSTOM'
  | 'UNKNOWN';

export type RightsReviewStatus =
  | 'verified-eligible'
  | 'attribution-required'
  | 'manual-review-required'
  | 'non-commercial-only'
  | 'no-derivatives-blocked'
  | 'unverified-blocked'
  | 'discovery-only';

export type RightClearanceLevel =
  | 'permitted'
  | 'attribution-required'
  | 'manual-review'
  | 'non-commercial-only'
  | 'blocked'
  | 'unverified';

export interface DetailedRightsRecord {
  compositionRights: RightClearanceLevel;
  masterRecordingRights: RightClearanceLevel;
  webPlayback: boolean;
  editingAndModification: RightClearanceLevel;
  audiovisualSync: RightClearanceLevel;
  userGeneratedExports: RightClearanceLevel;
  commercialUse: RightClearanceLevel;
  territories: string[];
  attributionRequired: boolean;
  attributionText?: string;
  validFrom?: string;
  expiresAt?: string;
  inAppDistribution: RightClearanceLevel;
}

export interface LicencePolicyDecision {
  licenceCode: LicenceCode;
  licenceName: string;
  licenceUrl?: string;
  reviewStatus: RightsReviewStatus;
  automaticExportEligible: boolean;
  acquisitionPermitted: boolean;
  requiresSourceVerification: boolean;
  requiresCompositionAndRecordingCheck: boolean;
  requiresAttribution: boolean;
  requiresManualReview: boolean;
  commercialUsePermitted: boolean;
  modificationPermitted: boolean;
  syncPermitted: boolean;
  blockingReason?: string;
  guidance: string;
  detailedRights: DetailedRightsRecord;
}

export interface UniversalAudioCandidate {
  id: string;
  providerItemId: string;
  provider: UniversalProviderId;
  providerLabel: string;
  providerRank: number;
  title: string;
  creator: string;
  creatorUrl?: string;
  artworkUrl?: string;
  durationSec: number;
  format: string;
  mimeType: string;
  sizeBytes?: number;
  sourcePageUrl: string;
  previewAvailable: boolean;
  previewUrl?: string;
  downloadUrl?: string;
  directDownloadPermitted: boolean;
  manualDownloadReason?: string;
  licenceCode: LicenceCode;
  licenceName: string;
  licenceUrl?: string;
  attributionRequired: boolean;
  attributionText?: string;
  commercialUse: RightClearanceLevel;
  modificationPermitted: RightClearanceLevel;
  syncPermitted: RightClearanceLevel;
  rightsReviewStatus: RightsReviewStatus;
  rightsSummary: string;
  detailedRights: DetailedRightsRecord;
  licenceDecision: LicencePolicyDecision;
  category: Exclude<UniversalSearchCategory, 'all' | 'public-domain' | 'creative-commons'>;
  tags: string[];
  description?: string;
  fetchedAt: string;
  /** Present only for local built-in or user-local library items */
  localSynthPresetId?: string;
  localMediaBlobId?: string;
  localAssetId?: string;
}

/**
 * Distinct TypeScript type for YouTube discovery entries.
 * YouTube entries can NEVER be cast to licensed audio assets, downloaded,
 * extracted, or attached as background soundtracks in Wrapped Studio.
 */
export interface YouTubeDiscoveryEntry {
  readonly entryKind: 'youtube-discovery-only';
  readonly id: string;
  readonly youtubeVideoId: string;
  readonly title: string;
  readonly channelTitle: string;
  readonly artworkUrl?: string;
  readonly durationSec: number;
  readonly watchUrl: string;
  readonly youtubeMusicUrl?: string;
  readonly embeddable: boolean;
  readonly publishedAt?: string;
  readonly viewCount?: number;
  readonly providerLabel: 'YouTube Data API v3';
  readonly providerRank: number;
  readonly rightsReviewStatus: 'discovery-only';
  readonly attributionNotice: string;
}

export interface UniversalProviderStatus {
  id: UniversalProviderId | 'youtube-discovery';
  name: string;
  enabled: boolean;
  configured: boolean;
  availabilityState: ProviderAvailabilityState;
  commercialPermitted: boolean;
  directDownloadSupported: boolean;
  requiresAttributionByDefault: boolean;
  statusNote: string;
  docsUrl: string;
}

export interface UniversalProviderSearchBucket {
  provider: UniversalProviderId;
  providerLabel: string;
  available: boolean;
  availabilityState: ProviderAvailabilityState;
  cached: boolean;
  fetchedAt: string;
  totalEstimate?: number;
  page?: number;
  pageCount?: number;
  hasNextPage?: boolean;
  error?: string;
  rankingNote: string;
  items: UniversalAudioCandidate[];
}

export interface UniversalSearchResponse {
  query: string;
  fetchedAt: string;
  providers: UniversalProviderStatus[];
  buckets: UniversalProviderSearchBucket[];
  youtubeDiscovery: {
    available: boolean;
    availabilityState: ProviderAvailabilityState;
    unavailableReason?: string;
    directSearchUrl?: string;
    entries: YouTubeDiscoveryEntry[];
  };
}

export interface RightsAuditRecord {
  id: string;
  timestamp: string;
  action: 'acquired' | 'blocked' | 'export-verified' | 'export-blocked' | 'manual-review-confirmed';
  provider: UniversalProviderId;
  providerItemId: string;
  title: string;
  licenceCode: LicenceCode;
  licenceUrl?: string;
  sourcePageUrl: string;
  attributionText?: string;
  commercialIntent: boolean;
  confirmedByUser: boolean;
  outcome: 'allowed' | 'blocked';
  reason?: string;
  fileSha256?: string;
}

export interface AudioProvenance {
  provider: UniversalProviderId;
  providerLabel: string;
  providerItemId: string;
  sourcePageUrl: string;
  creator: string;
  creatorUrl?: string;
  licenceCode: LicenceCode;
  licenceName: string;
  licenceUrl?: string;
  attributionText?: string;
  acquiredAt: string;
  verifiedByUserAt: string;
  fileSha256: string;
  compositionAndRecordingConfirmed?: boolean;
  manualShareAlikeReviewed?: boolean;
  nonCommercialPersonalOnly?: boolean;
}

export interface AcquisitionConfirmationPayload {
  provider: Extract<UniversalProviderId, 'openverse' | 'wikimedia' | 'freesound'>;
  providerItemId: string;
  intendedUse: 'personal-wrapped' | 'commercial-project' | 'reference-only';
  commercialIntent: boolean;
  confirmedByUser: boolean;
  confirmedSourceVerified: boolean;
  confirmedCompositionAndRecording?: boolean;
  confirmedAttributionPreserved?: boolean;
  confirmedShareAlikeReviewed?: boolean;
  confirmedNonCommercialOnly?: boolean;
  confirmedWrittenNdPermission?: boolean;
  /** Automatically convert & normalize downloaded audio into a Wrapped-ready format */
  transformForWrap?: boolean;
  targetFormat?: 'mp3' | 'wav' | 'm4a';
  normalizeLoudness?: boolean;
  trimDurationSec?: number;
}

export interface AcquiredAssetServerHeaders {
  provider: UniversalProviderId;
  providerItemId: string;
  title: string;
  creator: string;
  licenceCode: LicenceCode;
  licenceUrl?: string;
  sourcePageUrl: string;
  attributionText?: string;
  mimeType: string;
  fileName: string;
  sha256: string;
  sizeBytes: number;
  licence: AudioLicence;
  rights: AudioRights;
}
