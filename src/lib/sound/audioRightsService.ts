import type {
  AudioAsset,
  AudioLicence,
  AudioRights,
  LicenceLifecycleState,
  MusicTrack,
  SoundEffect,
} from '../../types/soundStudio';

export type RightsAction =
  | 'websitePlayback'
  | 'audiovisualSync'
  | 'download'
  | 'socialSharing'
  | 'userGeneratedExport';

export interface RightsCheckResult {
  allowed: boolean;
  lifecycleState: LicenceLifecycleState;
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

export function resolveLicenceLifecycleState(
  item: Pick<MusicTrack | SoundEffect | AudioAsset, 'source' | 'licence'>,
  nowMs = Date.now()
): LicenceLifecycleState {
  const explicit = item.licence?.rights?.lifecycleState;
  if (explicit === 'revoked') return 'revoked';
  if (item.licence && isLicenceExpired(item.licence, nowMs)) return 'expired';
  if (explicit) return explicit;
  if (item.source === 'youtube-discovery' || item.source === 'public-chart-discovery') return 'restricted';
  if (item.licence?.rights?.verificationStatus === 'unlicensed-discovery') return 'restricted';
  if (item.licence?.rights?.verificationStatus === 'pending') return 'pending';
  return 'approved';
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
  const lifecycleState = resolveLicenceLifecycleState(item, nowMs);

  if (!licence || !rights) {
    return { allowed: false, lifecycleState: 'pending', reason: `"${title}" is missing a valid rights record.` };
  }

  // Hard enforcement: YouTube and public chart discovery items are NEVER licensed for local playback/export
  if (source === 'youtube-discovery' || source === 'public-chart-discovery') {
    return {
      allowed: false,
      lifecycleState: 'restricted',
      reason: `"${title}" is a discovery-only preview item and is not licensed for ${formatActionLabel(action)}. Use a Licensed Music track, Original Sound, ACE-Step imported audio, or confirmed My Audio file instead.`,
    };
  }

  if (lifecycleState === 'revoked') {
    return {
      allowed: false,
      lifecycleState,
      reason: `The licence for "${title}" has been revoked and cannot be used for ${formatActionLabel(action)}.`,
    };
  }

  if (lifecycleState === 'expired' || isLicenceExpired(licence, nowMs)) {
    return {
      allowed: false,
      lifecycleState: 'expired',
      reason: `The licence for "${title}" expired on ${licence.expiresAt}.`,
    };
  }

  if (lifecycleState === 'restricted' && action !== 'websitePlayback') {
    return {
      allowed: false,
      lifecycleState,
      reason: `"${title}" is restricted and cannot enter ${formatActionLabel(action)} workflows.`,
    };
  }

  if (rights.verificationStatus === 'unlicensed-discovery') {
    return {
      allowed: false,
      lifecycleState: 'restricted',
      reason: `"${title}" is marked discovery-only and cannot be used for ${formatActionLabel(action)}.`,
    };
  }

  if (!isTerritoryPermitted(licence, regionCode)) {
    return {
      allowed: false,
      lifecycleState: 'restricted',
      reason: `"${title}" is not licensed in territory ${regionCode}.`,
    };
  }

  if (!rights[action]) {
    return {
      allowed: false,
      lifecycleState,
      reason: `Licence "${licence.reference}" for "${title}" does not permit ${formatActionLabel(action)}.`,
    };
  }

  let disclaimer: string | undefined;
  if (source === 'user-local' || source === 'extracted-local') {
    disclaimer = 'User-confirmed local audio. Confirming permission in this app does not prove copyright ownership or guarantee third-party clearance.';
  } else if (source === 'ai-imported') {
    disclaimer = 'AI-generated track imported under provider terms. AI generation does not guarantee copyright ownership, exclusivity, or universal rights clearance.';
  } else if (source === 'acquired-open-licence') {
    disclaimer = 'Acquired under an open-licence record. Always retain attribution credits when required and verify commercial terms before commercial publication.';
  }

  return {
    allowed: true,
    lifecycleState,
    attributionNotice: rights.attributionRequired ? (rights.attributionText || `Audio by ${licence.provider}`) : undefined,
    disclaimer,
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
    case 'download': return 'direct standalone download';
    case 'socialSharing': return 'social sharing';
    case 'userGeneratedExport': return 'video export';
  }
}

export function formatRightsSummaryLine(item: Pick<MusicTrack | SoundEffect | AudioAsset, 'source' | 'licence'>): string {
  const state = resolveLicenceLifecycleState(item);
  if (item.source === 'youtube-discovery' || item.source === 'public-chart-discovery') {
    return 'Discovery Preview Only · Restricted (Not Licensed for Export)';
  }
  if (state === 'revoked') return 'Licence Revoked · Blocked';
  if (state === 'expired') return 'Licence Expired · Blocked';
  const r = item.licence.rights;
  if (item.source === 'acquired-open-licence') {
    const licName = item.licence.licenceName || item.licence.reference;
    const attrNote = r.attributionRequired ? 'Attribution Required' : 'No Attribution Required';
    const commNote = r.commercialUse ? 'Commercial OK' : 'Non-Commercial Only';
    return `${licName} · ${commNote} · ${attrNote}`;
  }
  if (item.source === 'ai-imported') {
    const model = item.licence.generationModel || 'AI Generator';
    return r.commercialUse
      ? `${model} · Commercial Terms Recorded · Local Import`
      : `${model} · Personal Use Only · Local Import`;
  }
  if (item.source === 'extracted-local') {
    return r.userGeneratedExport
      ? 'Extracted Local Video Audio · User Rights Confirmed'
      : 'Extracted Local Video Audio · Rights Confirmation Pending';
  }
  if (item.source === 'user-local') {
    return r.userGeneratedExport
      ? 'Personal Audio · User Rights Confirmed'
      : 'Personal Audio · Rights Confirmation Pending';
  }
  const flags: string[] = [];
  if (r.websitePlayback) flags.push('In-App Play');
  if (r.audiovisualSync) flags.push('Story Sync');
  if (r.userGeneratedExport) flags.push('Video Export');
  if (r.socialSharing) flags.push('Sharing');
  return `${item.licence.provider} · ${flags.join(' · ')}`;
}
