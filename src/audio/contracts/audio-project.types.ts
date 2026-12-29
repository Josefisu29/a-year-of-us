import type { AudioProviderId } from './audio.types';
import type { AttributionReportEntry, AudioLicence } from './licence.types';

export type WrappedAudioRole =
  | 'background-music'
  | 'sound-effect'
  | 'original-video-audio'
  | 'narration';

export interface WrappedAudioTrack {
  id: string;
  assetId: string;
  provider: AudioProviderId;
  role: WrappedAudioRole;
  title?: string;
  creator?: string;
  mediaBlobId?: string;
  synthPresetId?: string;
  sceneId?: string;
  startTime: number;
  endTime?: number;
  trimStart: number;
  trimEnd?: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
  muted: boolean;
  licenceSnapshot: AudioLicence;
}

export interface AudioProjectReferenceRecord {
  id: string;
  projectId: string;
  projectTitle: string;
  audioAssetId: string;
  providerId: AudioProviderId;
  role: WrappedAudioRole;
  sceneId?: string;
  updatedAt: string;
}

export interface ProjectAttributionReport {
  projectId: string;
  projectTitle: string;
  generatedAt: string;
  entries: AttributionReportEntry[];
  hasRequiredAttributions: boolean;
  hasUnverifiedRights: boolean;
  warnings: string[];
}
