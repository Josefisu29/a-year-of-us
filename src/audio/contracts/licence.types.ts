export type RightsStatus =
  | 'verified'
  | 'pending-review'
  | 'user-declared'
  | 'restricted'
  | 'unknown'
  | 'revoked';

export type LicenceCategory =
  | 'cc0'
  | 'public-domain'
  | 'cc-by'
  | 'cc-by-sa'
  | 'cc-by-nc'
  | 'cc-by-nd'
  | 'custom'
  | 'owner-created'
  | 'user-declared'
  | 'unknown';

export type AudioRightsAction =
  | 'preview'
  | 'download'
  | 'sync'
  | 'export'
  | 'commercial';

export interface AudioRights {
  playback: boolean | 'unknown';
  download: boolean | 'unknown';
  audiovisualSync: boolean | 'unknown';
  modification: boolean | 'unknown';
  commercialUse: boolean | 'unknown';
  attributionRequired: boolean | 'unknown';
  shareAlikeRequired: boolean | 'unknown';
  exportEligible: boolean | 'unknown';
}

export interface RightsAspectDetail {
  status: RightsStatus;
  note: string;
}

export interface AudioLicence {
  identifier: string;
  name: string;
  version?: string;
  url?: string;
  category: LicenceCategory;
  summary: string;
  attributionRequired: boolean;
  attributionText?: string;
  compositionRights: RightsAspectDetail;
  recordingRights: RightsAspectDetail;
}

export interface AudioRightsDecision {
  rightsStatus: RightsStatus;
  rights: AudioRights;
  canPreview: boolean;
  canDownload: boolean;
  canUseInWrapped: boolean;
  canExport: boolean;
  requiresManualReview: boolean;
  warnings: string[];
  blockingReasons: string[];
}

export interface AttributionReportEntry {
  assetId: string;
  title: string;
  creator: string;
  sourceName: string;
  sourceUrl?: string;
  licenceName: string;
  licenceUrl?: string;
  attributionRequired: boolean;
  attributionText: string;
  modificationsMade?: string;
}
