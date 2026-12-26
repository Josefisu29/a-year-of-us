import type { AudioAsset, AudioLicence, AudioRights, MusicTrack, SoundEffect } from '../../types/soundStudio';

export type RightsAction =
  | 'websitePlayback'
  | 'audiovisualSync'
  | 'download'
  | 'socialSharing'
  | 'userGeneratedExport';

export interface RightsCheckResult {
  allowed: boolean;
  reason?: string;
  attributionNotice?: string;
  disclaimer?: string;
}

export function isLicenceExpired(licence: AudioLicence, nowMs = Date.now()): boolean {
  if (!licence.expiresAt) return false;
  const parsed = Date.parse(licence.expiresAt);
  return Number.isFinite(parsed) && parsed < nowMs;
}

export function isTerritoryPermitted(licence: AudioLicence, regionCode = 'NG'): boolean {
  const territories = licence.permittedTerritories || [];
  if (territories.includes('GLOBAL')) return true;
  if (territories.includes('DISCOVERY_PREVIEW_ONLY')) return false;
  return territories.includes(regionCode.toUpperCase());
}

export function checkAudioRights(
  item: Pick<MusicTrack | SoundEffect | AudioAsset, 'title' | 'source' | 'licence'>,
  action: RightsAction,
  options?: { regionCode?: string; nowMs?: number }
): RightsCheckResult {
  const { licence, source, title } = item;
  const rights: AudioRights | undefined = licence?.rights;
  const regionCode = (options?.regionCode || 'NG').toUpperCase();
  const nowMs = options?.nowMs ?? Date.now();

  if (!licence || !rights) {
    return { allowed: false, reason: `"${title}" is missing a valid rights record.` };
  }

  // Hard enforcement: YouTube and public chart discovery items are NEVER licensed for local playback/export
  if (source === 'youtube-discovery' || source === 'public-chart-discovery') {
    return {
      allowed: false,
      reason: `"${title}" is a discovery-only preview item and is not licensed for ${formatActionLabel(action)}. Use a Licensed Music track, Original Sound, or confirmed My Audio file instead.`,
    };
  }

  if (rights.verificationStatus === 'unlicensed-discovery') {
    return {
      allowed: false,
      reason: `"${title}" is marked discovery-only and cannot be used for ${formatActionLabel(action)}.`,
    };
  }

  if (isLicenceExpired(licence, nowMs)) {
    return {
      allowed: false,
      reason: `The licence for "${title}" expired on ${licence.expiresAt}.`,
    };
  }

  if (!isTerritoryPermitted(licence, regionCode)) {
    return {
      allowed: false,
      reason: `"${title}" is not licensed in territory ${regionCode}.`,
    };
  }

  if (!rights[action]) {
    return {
      allowed: false,
      reason: `Licence "${licence.reference}" for "${title}" does not permit ${formatActionLabel(action)}.`,
    };
  }

  return {
    allowed: true,
    attributionNotice: rights.attributionRequired ? (rights.attributionText || `Audio by ${licence.provider}`) : undefined,
    disclaimer: source === 'user-local'
      ? 'User-confirmed local audio. Confirming permission in this app does not guarantee third-party copyright clearance.'
      : undefined,
  };
}

export function canUseInWrappedStory(
  item: Pick<MusicTrack | SoundEffect | AudioAsset, 'title' | 'source' | 'licence'>,
  regionCode = 'NG'
): RightsCheckResult {
  const sync = checkAudioRights(item, 'audiovisualSync', { regionCode });
  if (!sync.allowed) return sync;
  return checkAudioRights(item, 'userGeneratedExport', { regionCode });
}

export function formatActionLabel(action: RightsAction): string {
  switch (action) {
    case 'websitePlayback': return 'in-app playback';
    case 'audiovisualSync': return 'story soundtrack sync';
    case 'download': return 'direct file download';
    case 'socialSharing': return 'social sharing';
    case 'userGeneratedExport': return 'video export';
  }
}

export function formatRightsSummaryLine(item: Pick<MusicTrack | SoundEffect | AudioAsset, 'source' | 'licence'>): string {
  if (item.source === 'youtube-discovery' || item.source === 'public-chart-discovery') {
    return 'Discovery Preview Only · Not Licensed for Export';
  }
  const r = item.licence.rights;
  const flags: string[] = [];
  if (r.websitePlayback) flags.push('In-App Play');
  if (r.audiovisualSync) flags.push('Story Sync');
  if (r.userGeneratedExport) flags.push('Video Export');
  if (r.socialSharing) flags.push('Sharing');
  if (item.source === 'user-local') {
    return r.userGeneratedExport
      ? 'Personal Audio · User Rights Confirmed'
      : 'Personal Audio · Rights Confirmation Required';
  }
  return `${item.licence.provider} · ${flags.join(' · ')}`;
}
