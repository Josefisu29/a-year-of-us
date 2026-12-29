import type {
  AudioLicence,
  AudioRights,
  AudioRightsAction,
  AudioRightsDecision,
  LicenceCategory,
  RightsStatus,
} from '../contracts/licence.types.ts';

export function classifyLicenceCategory(rawIdentifier?: string, rawName?: string): LicenceCategory {
  const combined = `${rawIdentifier || ''} ${rawName || ''}`.trim().toLowerCase();
  if (!combined) return 'unknown';

  if (combined.includes('owner-created') || combined.includes('techspace original')) {
    return 'owner-created';
  }
  if (combined.includes('user-declared') || combined.includes('user personal')) {
    return 'user-declared';
  }
  if (combined.includes('cc0') || combined.includes('zero')) {
    return 'cc0';
  }
  if (
    combined === 'pdm' ||
    combined === 'pd' ||
    combined.includes('public domain') ||
    combined.includes('public-domain') ||
    combined.includes('pd-self') ||
    combined.includes('pd-old') ||
    combined.includes('pd-us') ||
    combined.includes('no known copyright')
  ) {
    return 'public-domain';
  }
  // Check restrictive CC variants before plain CC-BY!
  if (combined.includes('by-nc-nd') || combined.includes('by-nd') || combined.includes('nd')) {
    if (combined.includes('cc') || combined.includes('by-')) {
      return 'cc-by-nd';
    }
  }
  if (combined.includes('by-nc') || combined.includes('nc-sa') || combined.includes('nc')) {
    if (combined.includes('cc') || combined.includes('by-')) {
      return 'cc-by-nc';
    }
  }
  if (combined.includes('by-sa') || combined.includes('cc-by-sa') || combined.includes('attribution-sharealike')) {
    return 'cc-by-sa';
  }
  if (
    combined === 'by' ||
    combined.includes('cc-by') ||
    combined.includes('cc by') ||
    combined.includes('attribution')
  ) {
    return 'cc-by';
  }
  if (
    combined.includes('sampling') ||
    combined.includes('gpl') ||
    combined.includes('mit') ||
    combined.includes('fal') ||
    combined.includes('free art') ||
    combined.includes('custom')
  ) {
    return 'custom';
  }
  return 'unknown';
}

export function buildStandardAudioLicence(params: {
  identifier?: string;
  name?: string;
  version?: string;
  url?: string;
  creator?: string;
  title?: string;
  sourceLabel?: string;
  sourceUrl?: string;
  attributionRequiredOverride?: boolean;
  explicitCopyrighted?: boolean;
  compositionNote?: string;
  recordingNote?: string;
}): AudioLicence {
  const category = classifyLicenceCategory(params.identifier, params.name);
  const creator = params.creator?.trim() || 'Unknown creator';
  const title = params.title?.trim() || 'Untitled audio';
  const sourceSuffix = params.sourceLabel ? ` via ${params.sourceLabel}` : '';
  const versionLabel = params.version ? ` ${params.version}` : '';

  const defaultLicenceNames: Record<LicenceCategory, string> = {
    cc0: 'CC0 1.0 Universal (Public Domain Dedication)',
    'public-domain': 'Public Domain Mark',
    'cc-by': `Creative Commons Attribution${versionLabel}`,
    'cc-by-sa': `Creative Commons Attribution-ShareAlike${versionLabel}`,
    'cc-by-nc': `Creative Commons Attribution-NonCommercial${versionLabel}`,
    'cc-by-nd': `Creative Commons Attribution-NoDerivatives${versionLabel}`,
    'owner-created': 'The TechSpace Original Asset Licence',
    'user-declared': 'User-Declared Personal Audio',
    custom: params.name?.trim() || 'Custom / Other Licence',
    unknown: 'Unknown or Incomplete Licence',
  };

  const licenceName = params.name?.trim() || defaultLicenceNames[category];
  const attributionRequired =
    params.attributionRequiredOverride !== undefined
      ? params.attributionRequiredOverride
      : category === 'cc-by' ||
        category === 'cc-by-sa' ||
        category === 'cc-by-nc' ||
        category === 'cc-by-nd' ||
        category === 'owner-created';

  const attributionText = attributionRequired
    ? `"${title}" by ${creator} — ${licenceName}${sourceSuffix}${params.url ? ` (${params.url})` : ''}`
    : category === 'cc0' || category === 'public-domain'
      ? `"${title}" by ${creator} — ${licenceName}${sourceSuffix} (attribution optional, credited for transparency)`
      : undefined;

  const summaries: Record<LicenceCategory, string> = {
    cc0: 'Dedicated to the public domain under CC0. Verify that no separate underlying musical composition copyright applies if this is a recording of a modern song.',
    'public-domain': 'Marked as Public Domain. Verify both the underlying musical composition and the specific sound recording are free of copyright in your jurisdiction.',
    'cc-by': 'Permits personal, commercial, and audiovisual sync use when proper creator and licence attribution is included.',
    'cc-by-sa': 'Requires ShareAlike (derivative audiovisual works must be shared under a compatible licence). Manual review required before syncing or exporting.',
    'cc-by-nc': 'Restricted to non-commercial personal use only. Commercial use is not permitted. Attribution required.',
    'cc-by-nd': 'NoDerivatives restriction prohibits modifying, trimming, or syncing into derivative video exports. Preview only.',
    'owner-created': 'Original first-party asset created by The TechSpace for A Year of Us. Cleared for playback, Wrapped sync, and user-generated exports.',
    'user-declared': 'Personal audio file stored locally on this device. User is responsible for ensuring rights to both composition and recording.',
    custom: 'Custom or non-standard licence terms detected. Manual licence verification is required before downloading or exporting.',
    unknown: 'Licence metadata is missing, ambiguous, or incomplete. Download and Wrapped export are blocked until rights are verified.',
  };

  const recordingStatus: RightsStatus =
    params.explicitCopyrighted && category === 'unknown'
      ? 'restricted'
      : category === 'cc0' || category === 'public-domain' || category === 'cc-by' || category === 'owner-created'
        ? 'verified'
        : category === 'user-declared'
          ? 'user-declared'
          : category === 'cc-by-nd' || category === 'cc-by-nc'
            ? 'restricted'
            : 'pending-review';

  const compositionStatus: RightsStatus =
    category === 'owner-created'
      ? 'verified'
      : category === 'user-declared'
        ? 'user-declared'
        : category === 'cc0' || category === 'public-domain' || category === 'cc-by'
          ? 'pending-review'
          : recordingStatus;

  return {
    identifier: (params.identifier || category).toLowerCase(),
    name: licenceName,
    version: params.version,
    url: params.url,
    category,
    summary: summaries[category],
    attributionRequired,
    attributionText,
    compositionRights: {
      status: compositionStatus,
      note:
        params.compositionNote ||
        (category === 'owner-created'
          ? 'Original composition owned by The TechSpace.'
          : 'Musical composition rights can be separate from the sound recording licence. Confirm the underlying work is cleared.'),
    },
    recordingRights: {
      status: recordingStatus,
      note:
        params.recordingNote ||
        (category === 'owner-created'
          ? 'Original sound recording rendered on-device by The TechSpace.'
          : `Recording metadata states: ${licenceName}.`),
    },
  };
}

/**
 * Evaluates conservative permissions for an audio licence.
 * CRITICAL: Never coerces "unknown" to true.
 */
export function evaluateAudioRights(
  licence: AudioLicence,
  options?: { commercialIntent?: boolean; userRightsConfirmed?: boolean }
): AudioRightsDecision {
  const category = licence.category || classifyLicenceCategory(licence.identifier, licence.name);
  const warnings: string[] = [];
  const blockingReasons: string[] = [];

  let rights: AudioRights;
  let rightsStatus: RightsStatus;

  switch (category) {
    case 'owner-created':
      rights = {
        playback: true,
        download: false,
        audiovisualSync: true,
        modification: true,
        commercialUse: true,
        attributionRequired: licence.attributionRequired,
        shareAlikeRequired: false,
        exportEligible: true,
      };
      rightsStatus = 'verified';
      break;

    case 'user-declared': {
      const confirmed = Boolean(options?.userRightsConfirmed);
      rights = {
        playback: true,
        download: true,
        audiovisualSync: confirmed ? true : 'unknown',
        modification: confirmed ? true : 'unknown',
        commercialUse: 'unknown',
        attributionRequired: false,
        shareAlikeRequired: false,
        exportEligible: confirmed ? true : false,
      };
      rightsStatus = confirmed ? 'user-declared' : 'pending-review';
      if (!confirmed) {
        blockingReasons.push('Confirm that you own or hold permission to use this personal audio file before exporting.');
      }
      warnings.push('User-declared permission applies to personal stories; confirm third-party copyrights if sharing publicly.');
      break;
    }

    case 'cc0':
    case 'public-domain':
      rights = {
        playback: true,
        download: true,
        audiovisualSync: true,
        modification: true,
        commercialUse: true,
        attributionRequired: false,
        shareAlikeRequired: false,
        exportEligible: true,
      };
      rightsStatus = 'verified';
      warnings.push('Verify both recording and underlying musical composition are public domain before publishing.');
      break;

    case 'cc-by':
      rights = {
        playback: true,
        download: true,
        audiovisualSync: true,
        modification: true,
        commercialUse: true,
        attributionRequired: true,
        shareAlikeRequired: false,
        exportEligible: true,
      };
      rightsStatus = 'verified';
      warnings.push('Attribution is mandatory in your Wrapped credits and export attribution report.');
      break;

    case 'cc-by-sa':
      rights = {
        playback: true,
        download: 'unknown',
        audiovisualSync: 'unknown',
        modification: 'unknown',
        commercialUse: 'unknown',
        attributionRequired: true,
        shareAlikeRequired: true,
        exportEligible: false,
      };
      rightsStatus = 'pending-review';
      warnings.push('ShareAlike (CC BY-SA) requires derivative works to be released under a compatible licence.');
      blockingReasons.push('CC BY-SA requires manual ShareAlike compliance review before automatic export.');
      break;

    case 'cc-by-nc':
      rights = {
        playback: true,
        download: options?.commercialIntent ? false : true,
        audiovisualSync: options?.commercialIntent ? false : true,
        modification: options?.commercialIntent ? false : true,
        commercialUse: false,
        attributionRequired: true,
        shareAlikeRequired: false,
        exportEligible: options?.commercialIntent ? false : true,
      };
      rightsStatus = 'restricted';
      warnings.push('NonCommercial (CC BY-NC) is permitted for personal, non-commercial Wrapped stories only. Attribution is required.');
      if (options?.commercialIntent) {
        blockingReasons.push('CC BY-NC cannot be used in commercial projects.');
      }
      break;

    case 'cc-by-nd':
      rights = {
        playback: true,
        download: false,
        audiovisualSync: false,
        modification: false,
        commercialUse: false,
        attributionRequired: true,
        shareAlikeRequired: false,
        exportEligible: false,
      };
      rightsStatus = 'restricted';
      blockingReasons.push('NoDerivatives (CC BY-ND) prohibits trimming, remixing, or syncing this audio into a video export.');
      break;

    case 'custom':
      rights = {
        playback: true,
        download: 'unknown',
        audiovisualSync: 'unknown',
        modification: 'unknown',
        commercialUse: 'unknown',
        attributionRequired: true,
        shareAlikeRequired: 'unknown',
        exportEligible: false,
      };
      rightsStatus = 'pending-review';
      blockingReasons.push('Custom licence terms require manual verification before saving or exporting.');
      break;

    case 'unknown':
    default:
      rights = {
        playback: true,
        download: 'unknown',
        audiovisualSync: 'unknown',
        modification: 'unknown',
        commercialUse: 'unknown',
        attributionRequired: 'unknown',
        shareAlikeRequired: 'unknown',
        exportEligible: false,
      };
      rightsStatus = 'pending-review';
      blockingReasons.push('Licence metadata is incomplete or unknown. Download and export are blocked until verified.');
      break;
  }

  return {
    rightsStatus,
    rights,
    canPreview: rights.playback === true,
    canDownload: rights.download === true,
    canUseInWrapped: rights.audiovisualSync === true,
    canExport: rights.exportEligible === true,
    requiresManualReview: rightsStatus === 'pending-review',
    warnings,
    blockingReasons,
  };
}

/**
 * Strictly checks whether a specific action is permitted.
 * Never treats "unknown" as true.
 */
export function canPerformAction(
  decision: AudioRightsDecision,
  action: AudioRightsAction
): boolean {
  switch (action) {
    case 'preview':
      return decision.rights.playback === true;
    case 'download':
      return decision.rights.download === true;
    case 'sync':
      return decision.rights.audiovisualSync === true;
    case 'export':
      return decision.rights.exportEligible === true;
    case 'commercial':
      return decision.rights.commercialUse === true;
    default:
      return false;
  }
}

export function formatPermissionLabel(value: boolean | 'unknown'): string {
  if (value === true) return 'Permitted';
  if (value === false) return 'Not permitted';
  return 'Unknown / Review required';
}
