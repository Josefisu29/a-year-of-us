import type { AudioLicence, AudioRights } from '../../types/soundStudio';
import type {
  DetailedRightsRecord,
  LicenceCode,
  LicencePolicyDecision,
  RightClearanceLevel,
  UniversalProviderId,
} from '../../types/universalAudio';

const CANONICAL_LICENCE_META: Record<
  LicenceCode,
  { name: string; defaultUrl?: string }
> = {
  CC0: {
    name: 'Creative Commons Zero (CC0 1.0)',
    defaultUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  },
  PD: {
    name: 'Public Domain Mark',
    defaultUrl: 'https://creativecommons.org/publicdomain/mark/1.0/',
  },
  'CC-BY': {
    name: 'Creative Commons Attribution (CC BY)',
    defaultUrl: 'https://creativecommons.org/licenses/by/4.0/',
  },
  'CC-BY-SA': {
    name: 'Creative Commons Attribution-ShareAlike (CC BY-SA)',
    defaultUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
  },
  'CC-BY-NC': {
    name: 'Creative Commons Attribution-NonCommercial (CC BY-NC)',
    defaultUrl: 'https://creativecommons.org/licenses/by-nc/4.0/',
  },
  'CC-BY-ND': {
    name: 'Creative Commons Attribution-NoDerivatives (CC BY-ND)',
    defaultUrl: 'https://creativecommons.org/licenses/by-nd/4.0/',
  },
  CUSTOM: {
    name: 'Custom / Direct Licence',
  },
  UNKNOWN: {
    name: 'Unknown / Unverified Licence',
  },
};

/**
 * Normalizes raw provider licence identifiers and URLs (Openverse, Wikimedia Commons,
 * Freesound, or user-provided strings) into a canonical LicenceCode.
 */
export function normalizeLicenceCode(rawCode?: string | null, rawUrl?: string | null): LicenceCode {
  const combined = `${rawCode || ''} ${rawUrl || ''}`.trim().toLowerCase();
  if (!combined) return 'UNKNOWN';

  // Explicit CC0
  if (
    /\bcc0\b/.test(combined) ||
    combined.includes('publicdomain/zero') ||
    combined.includes('cc-zero') ||
    combined.includes('cc zero')
  ) {
    return 'CC0';
  }

  // Public Domain
  if (
    /\bpdm\b/.test(combined) ||
    /\bpd[-_/]/.test(combined) ||
    combined === 'pd' ||
    combined.includes('publicdomain/mark') ||
    combined.includes('public domain') ||
    combined.includes('public-domain')
  ) {
    return 'PD';
  }

  // Check restrictive CC variants FIRST (ND and NC must never be misclassified as CC-BY!)
  if (
    /\bby-nc-nd\b/.test(combined) ||
    /\bby-nd\b/.test(combined) ||
    combined.includes('licenses/by-nd') ||
    combined.includes('licenses/by-nc-nd') ||
    combined.includes('noderiv') ||
    combined.includes('no-deriv')
  ) {
    return 'CC-BY-ND';
  }

  if (
    /\bby-nc-sa\b/.test(combined) ||
    /\bby-nc\b/.test(combined) ||
    combined.includes('licenses/by-nc') ||
    combined.includes('noncommercial') ||
    combined.includes('non-commercial')
  ) {
    return 'CC-BY-NC';
  }

  if (
    /\bby-sa\b/.test(combined) ||
    combined.includes('licenses/by-sa') ||
    combined.includes('sharealike') ||
    combined.includes('share-alike')
  ) {
    return 'CC-BY-SA';
  }

  // Standard CC BY (only after excluding SA / NC / ND)
  if (
    combined === 'by' ||
    /\bcc[\s-_]?by\b/.test(combined) ||
    combined.includes('licenses/by/')
  ) {
    return 'CC-BY';
  }

  if (
    combined.includes('custom') ||
    combined.includes('direct-licence') ||
    combined.includes('direct license') ||
    combined.includes('royalty-free') ||
    combined.includes('in-house') ||
    combined.includes('techspace original')
  ) {
    return 'CUSTOM';
  }

  return 'UNKNOWN';
}

export function buildAttributionText(params: {
  title: string;
  creator: string;
  licenceName: string;
  licenceUrl?: string;
  sourcePageUrl?: string;
  providerLabel?: string;
}): string {
  const parts = [`"${params.title}" by ${params.creator || 'Unknown creator'}`];
  parts.push(params.licenceName);
  if (params.providerLabel) parts.push(`via ${params.providerLabel}`);
  if (params.sourcePageUrl) parts.push(`(${params.sourcePageUrl})`);
  return parts.join(' — ');
}

export interface EvaluateLicenceInput {
  rawLicence?: string | null;
  licenceUrl?: string | null;
  licenceVersion?: string | null;
  title: string;
  creator: string;
  sourcePageUrl?: string;
  providerLabel?: string;
  commercialIntent?: boolean;
  /** Explicit user confirmations collected during acquisition / review */
  confirmations?: {
    sourceVerified?: boolean;
    compositionAndRecordingConfirmed?: boolean;
    attributionPreserved?: boolean;
    shareAlikeReviewed?: boolean;
    nonCommercialOnlyConfirmed?: boolean;
    writtenNdPermission?: boolean;
    customLicenceConfirmed?: boolean;
  };
  validFrom?: string;
  expiresAt?: string;
  territories?: string[];
}

/**
 * Central Rights Validation Engine implementing Section 6 policy:
 * - CC0: eligible after source verification
 * - Public Domain: eligible after verifying both composition and recording status
 * - CC BY: eligible with required attribution
 * - CC BY-SA: requires manual review of share-alike obligations
 * - CC BY-NC: blocked from commercial use
 * - CC BY-ND: blocked from editing and adaptation workflows unless specific written permission permits it
 * - UNKNOWN: blocked
 */
export function evaluateLicencePolicy(input: EvaluateLicenceInput): LicencePolicyDecision {
  const licenceCode = normalizeLicenceCode(input.rawLicence, input.licenceUrl);
  const meta = CANONICAL_LICENCE_META[licenceCode];
  const versionSuffix =
    input.licenceVersion && !meta.name.includes(input.licenceVersion) && licenceCode.startsWith('CC')
      ? ` ${input.licenceVersion}`
      : '';
  const licenceName = `${meta.name}${versionSuffix}`;
  const licenceUrl =
    input.licenceUrl && /^https:\/\//i.test(input.licenceUrl)
      ? input.licenceUrl
      : meta.defaultUrl;

  const attributionText = buildAttributionText({
    title: input.title,
    creator: input.creator,
    licenceName,
    licenceUrl,
    sourcePageUrl: input.sourcePageUrl,
    providerLabel: input.providerLabel,
  });

  const territories = input.territories && input.territories.length > 0 ? input.territories : ['GLOBAL'];
  const commercialIntent = Boolean(input.commercialIntent);
  const conf = input.confirmations || {};

  // Expiry check if validity date provided
  if (input.expiresAt) {
    const expMs = Date.parse(input.expiresAt);
    if (Number.isFinite(expMs) && expMs < Date.now()) {
      return {
        licenceCode,
        licenceName,
        licenceUrl,
        reviewStatus: 'unverified-blocked',
        automaticExportEligible: false,
        acquisitionPermitted: false,
        requiresSourceVerification: true,
        requiresCompositionAndRecordingCheck: false,
        requiresAttribution: true,
        requiresManualReview: false,
        commercialUsePermitted: false,
        modificationPermitted: false,
        syncPermitted: false,
        blockingReason: `This licence expired on ${input.expiresAt} and cannot be used for acquisition or export.`,
        guidance: 'Choose an active CC0, Public Domain, or CC BY track instead.',
        detailedRights: {
          compositionRights: 'blocked',
          masterRecordingRights: 'blocked',
          webPlayback: false,
          editingAndModification: 'blocked',
          audiovisualSync: 'blocked',
          userGeneratedExports: 'blocked',
          commercialUse: 'blocked',
          territories,
          attributionRequired: true,
          attributionText,
          validFrom: input.validFrom,
          expiresAt: input.expiresAt,
          inAppDistribution: 'blocked',
        },
      };
    }
  }

  switch (licenceCode) {
    case 'CC0': {
      const detailedRights: DetailedRightsRecord = {
        compositionRights: conf.sourceVerified ? 'permitted' : 'unverified',
        masterRecordingRights: conf.sourceVerified ? 'permitted' : 'unverified',
        webPlayback: true,
        editingAndModification: 'permitted',
        audiovisualSync: 'permitted',
        userGeneratedExports: 'permitted',
        commercialUse: 'permitted',
        territories,
        attributionRequired: false,
        attributionText,
        validFrom: input.validFrom,
        expiresAt: input.expiresAt,
        inAppDistribution: 'permitted',
      };
      return {
        licenceCode,
        licenceName,
        licenceUrl,
        reviewStatus: 'verified-eligible',
        automaticExportEligible: true,
        acquisitionPermitted: true,
        requiresSourceVerification: true,
        requiresCompositionAndRecordingCheck: false,
        requiresAttribution: false,
        requiresManualReview: false,
        commercialUsePermitted: true,
        modificationPermitted: true,
        syncPermitted: true,
        guidance:
          'CC0 waives copyright to the extent permitted by law. Confirm the original source page before saving to verify the uploader held rights to dedicate the work.',
        detailedRights,
      };
    }

    case 'PD': {
      const verifiedBoth = Boolean(conf.compositionAndRecordingConfirmed);
      const detailedRights: DetailedRightsRecord = {
        compositionRights: verifiedBoth ? 'permitted' : 'manual-review',
        masterRecordingRights: verifiedBoth ? 'permitted' : 'manual-review',
        webPlayback: true,
        editingAndModification: verifiedBoth ? 'permitted' : 'manual-review',
        audiovisualSync: verifiedBoth ? 'permitted' : 'manual-review',
        userGeneratedExports: verifiedBoth ? 'permitted' : 'manual-review',
        commercialUse: verifiedBoth ? 'permitted' : 'manual-review',
        territories,
        attributionRequired: false,
        attributionText,
        validFrom: input.validFrom,
        expiresAt: input.expiresAt,
        inAppDistribution: verifiedBoth ? 'permitted' : 'manual-review',
      };
      return {
        licenceCode,
        licenceName,
        licenceUrl,
        reviewStatus: verifiedBoth ? 'verified-eligible' : 'manual-review-required',
        automaticExportEligible: true,
        acquisitionPermitted: true,
        requiresSourceVerification: true,
        requiresCompositionAndRecordingCheck: true,
        requiresAttribution: false,
        requiresManualReview: !verifiedBoth,
        commercialUsePermitted: true,
        modificationPermitted: true,
        syncPermitted: true,
        guidance:
          'Public Domain audio is eligible only after verifying BOTH the underlying musical composition AND the specific sound recording are in the public domain.',
        detailedRights,
      };
    }

    case 'CC-BY': {
      const detailedRights: DetailedRightsRecord = {
        compositionRights: 'attribution-required',
        masterRecordingRights: 'attribution-required',
        webPlayback: true,
        editingAndModification: 'attribution-required',
        audiovisualSync: 'attribution-required',
        userGeneratedExports: 'attribution-required',
        commercialUse: 'attribution-required',
        territories,
        attributionRequired: true,
        attributionText,
        validFrom: input.validFrom,
        expiresAt: input.expiresAt,
        inAppDistribution: 'attribution-required',
      };
      return {
        licenceCode,
        licenceName,
        licenceUrl,
        reviewStatus: 'attribution-required',
        automaticExportEligible: true,
        acquisitionPermitted: true,
        requiresSourceVerification: true,
        requiresCompositionAndRecordingCheck: false,
        requiresAttribution: true,
        requiresManualReview: false,
        commercialUsePermitted: true,
        modificationPermitted: true,
        syncPermitted: true,
        guidance:
          'CC BY permits editing, synchronization, and commercial or personal export when creator attribution and licence credits are preserved.',
        detailedRights,
      };
    }

    case 'CC-BY-SA': {
      const reviewed = Boolean(conf.shareAlikeReviewed);
      const level: RightClearanceLevel = reviewed ? 'attribution-required' : 'manual-review';
      const detailedRights: DetailedRightsRecord = {
        compositionRights: level,
        masterRecordingRights: level,
        webPlayback: true,
        editingAndModification: level,
        audiovisualSync: level,
        userGeneratedExports: level,
        commercialUse: level,
        territories,
        attributionRequired: true,
        attributionText,
        validFrom: input.validFrom,
        expiresAt: input.expiresAt,
        inAppDistribution: level,
      };
      return {
        licenceCode,
        licenceName,
        licenceUrl,
        reviewStatus: 'manual-review-required',
        automaticExportEligible: reviewed,
        acquisitionPermitted: true,
        requiresSourceVerification: true,
        requiresCompositionAndRecordingCheck: false,
        requiresAttribution: true,
        requiresManualReview: true,
        commercialUsePermitted: true,
        modificationPermitted: true,
        syncPermitted: reviewed,
        blockingReason: reviewed
          ? undefined
          : 'CC BY-SA requires manual review of ShareAlike obligations before exporting derivative Wrapped videos.',
        guidance:
          'ShareAlike requires adaptations (such as synced videos incorporating this audio) to be distributed under a compatible CC BY-SA licence with attribution.',
        detailedRights,
      };
    }

    case 'CC-BY-NC': {
      const commercialBlocked = commercialIntent;
      const nonCommercialConfirmed = Boolean(conf.nonCommercialOnlyConfirmed);
      const detailedRights: DetailedRightsRecord = {
        compositionRights: 'non-commercial-only',
        masterRecordingRights: 'non-commercial-only',
        webPlayback: true,
        editingAndModification: commercialBlocked ? 'blocked' : 'non-commercial-only',
        audiovisualSync: commercialBlocked ? 'blocked' : 'non-commercial-only',
        userGeneratedExports: commercialBlocked ? 'blocked' : 'non-commercial-only',
        commercialUse: 'blocked',
        territories,
        attributionRequired: true,
        attributionText,
        validFrom: input.validFrom,
        expiresAt: input.expiresAt,
        inAppDistribution: 'non-commercial-only',
      };
      return {
        licenceCode,
        licenceName,
        licenceUrl,
        reviewStatus: 'non-commercial-only',
        automaticExportEligible: !commercialBlocked && nonCommercialConfirmed,
        acquisitionPermitted: !commercialBlocked,
        requiresSourceVerification: true,
        requiresCompositionAndRecordingCheck: false,
        requiresAttribution: true,
        requiresManualReview: true,
        commercialUsePermitted: false,
        modificationPermitted: !commercialBlocked,
        syncPermitted: !commercialBlocked,
        blockingReason: commercialBlocked
          ? 'CC BY-NC prohibits commercial use. Switch to a CC0, Public Domain, or CC BY track for commercial projects.'
          : undefined,
        guidance:
          'CC BY-NC is blocked from commercial use. It may only be used in strictly personal, non-commercial Wrapped keepsakes with attribution.',
        detailedRights,
      };
    }

    case 'CC-BY-ND': {
      const hasWrittenPermission = Boolean(conf.writtenNdPermission);
      const detailedRights: DetailedRightsRecord = {
        compositionRights: hasWrittenPermission ? 'attribution-required' : 'blocked',
        masterRecordingRights: hasWrittenPermission ? 'attribution-required' : 'blocked',
        webPlayback: true,
        editingAndModification: hasWrittenPermission ? 'permitted' : 'blocked',
        audiovisualSync: hasWrittenPermission ? 'attribution-required' : 'blocked',
        userGeneratedExports: hasWrittenPermission ? 'attribution-required' : 'blocked',
        commercialUse: hasWrittenPermission ? 'attribution-required' : 'blocked',
        territories,
        attributionRequired: true,
        attributionText,
        validFrom: input.validFrom,
        expiresAt: input.expiresAt,
        inAppDistribution: hasWrittenPermission ? 'attribution-required' : 'blocked',
      };
      return {
        licenceCode,
        licenceName,
        licenceUrl,
        reviewStatus: 'no-derivatives-blocked',
        automaticExportEligible: hasWrittenPermission,
        acquisitionPermitted: hasWrittenPermission,
        requiresSourceVerification: true,
        requiresCompositionAndRecordingCheck: false,
        requiresAttribution: true,
        requiresManualReview: true,
        commercialUsePermitted: false,
        modificationPermitted: hasWrittenPermission,
        syncPermitted: hasWrittenPermission,
        blockingReason: hasWrittenPermission
          ? undefined
          : 'CC BY-ND prohibits editing, trimming, remixing, and audiovisual adaptation unless you hold specific written permission from the rightsholder.',
        guidance:
          'NoDerivatives works cannot enter Wrapped editing, trimming, or video export workflows without direct written permission. Choose a CC0 or CC BY track instead.',
        detailedRights,
      };
    }

    case 'CUSTOM': {
      const confirmed = Boolean(conf.customLicenceConfirmed);
      const level: RightClearanceLevel = confirmed ? 'attribution-required' : 'manual-review';
      const detailedRights: DetailedRightsRecord = {
        compositionRights: level,
        masterRecordingRights: level,
        webPlayback: true,
        editingAndModification: level,
        audiovisualSync: level,
        userGeneratedExports: level,
        commercialUse: level,
        territories,
        attributionRequired: true,
        attributionText,
        validFrom: input.validFrom,
        expiresAt: input.expiresAt,
        inAppDistribution: level,
      };
      return {
        licenceCode,
        licenceName,
        licenceUrl,
        reviewStatus: 'manual-review-required',
        automaticExportEligible: confirmed,
        acquisitionPermitted: true,
        requiresSourceVerification: true,
        requiresCompositionAndRecordingCheck: false,
        requiresAttribution: true,
        requiresManualReview: true,
        commercialUsePermitted: confirmed,
        modificationPermitted: confirmed,
        syncPermitted: confirmed,
        blockingReason: confirmed
          ? undefined
          : 'Custom or direct licences require reviewing the source licence terms before export.',
        guidance: 'Inspect the original licence page to confirm playback, sync, editing, and export permissions.',
        detailedRights,
      };
    }

    case 'UNKNOWN':
    default: {
      const detailedRights: DetailedRightsRecord = {
        compositionRights: 'blocked',
        masterRecordingRights: 'blocked',
        webPlayback: false,
        editingAndModification: 'blocked',
        audiovisualSync: 'blocked',
        userGeneratedExports: 'blocked',
        commercialUse: 'blocked',
        territories,
        attributionRequired: true,
        attributionText,
        validFrom: input.validFrom,
        expiresAt: input.expiresAt,
        inAppDistribution: 'blocked',
      };
      return {
        licenceCode: 'UNKNOWN',
        licenceName: CANONICAL_LICENCE_META.UNKNOWN.name,
        licenceUrl,
        reviewStatus: 'unverified-blocked',
        automaticExportEligible: false,
        acquisitionPermitted: false,
        requiresSourceVerification: true,
        requiresCompositionAndRecordingCheck: false,
        requiresAttribution: true,
        requiresManualReview: true,
        commercialUsePermitted: false,
        modificationPermitted: false,
        syncPermitted: false,
        blockingReason:
          'Unknown or unverified licence. A Year of Us blocks acquisition and export when clear licence terms cannot be verified.',
        guidance: 'Open the original source page to check rights manually or pick a verified CC0 / CC BY track.',
        detailedRights,
      };
    }
  }
}

/**
 * Converts a verified LicencePolicyDecision into the unified AudioLicence record
 * persisted on AudioAsset and checked again at Wrapped export time.
 */
export function buildAudioLicenceFromPolicy(params: {
  provider: UniversalProviderId;
  providerLabel: string;
  providerItemId: string;
  sourcePageUrl: string;
  decision: LicencePolicyDecision;
  userConfirmed: boolean;
}): AudioLicence {
  const { decision, userConfirmed } = params;
  const exportAllowed = userConfirmed && decision.automaticExportEligible;
  const syncAllowed = userConfirmed && decision.syncPermitted;
  const lifecycleState =
    decision.licenceCode === 'UNKNOWN' || decision.reviewStatus === 'no-derivatives-blocked'
      ? 'restricted'
      : exportAllowed
        ? 'approved'
        : 'pending';

  const rights: AudioRights = {
    websitePlayback: decision.detailedRights.webPlayback,
    audiovisualSync: syncAllowed,
    download: decision.acquisitionPermitted,
    socialSharing: exportAllowed,
    userGeneratedExport: exportAllowed,
    commercialUse: decision.commercialUsePermitted,
    modificationPermitted: decision.modificationPermitted,
    inAppDistribution: decision.detailedRights.inAppDistribution !== 'blocked',
    offlineUse: true,
    attributionRequired: decision.requiresAttribution,
    attributionText: decision.detailedRights.attributionText,
    commercialRestrictions: decision.guidance,
    explicitContent: false,
    verificationStatus: exportAllowed ? 'verified' : 'pending',
    lifecycleState,
  };

  return {
    licenceId: `univ-${params.provider}-${params.providerItemId.slice(0, 24)}`,
    licenceName: decision.licenceName,
    licenceUrl: decision.licenceUrl,
    provider: params.providerLabel,
    sourceUrl: params.sourcePageUrl,
    assetType: 'music',
    reference: `${params.provider.toUpperCase()}-${decision.licenceCode}`,
    permittedTerritories: decision.detailedRights.territories,
    validFrom: decision.detailedRights.validFrom,
    expiresAt: decision.detailedRights.expiresAt,
    summary: decision.guidance,
    rights,
  };
}

export function formatRightLevelLabel(level: RightClearanceLevel): string {
  switch (level) {
    case 'permitted':
      return 'Permitted';
    case 'attribution-required':
      return 'Permitted (attribution)';
    case 'manual-review':
      return 'Manual review';
    case 'non-commercial-only':
      return 'Non-commercial only';
    case 'blocked':
      return 'Blocked';
    case 'unverified':
      return 'Needs source check';
  }
}

export function formatReviewStatusLabel(status: LicencePolicyDecision['reviewStatus']): string {
  switch (status) {
    case 'verified-eligible':
      return 'Eligible after source check';
    case 'attribution-required':
      return 'Eligible · Attribution required';
    case 'manual-review-required':
      return 'Manual review required';
    case 'non-commercial-only':
      return 'Non-commercial only';
    case 'no-derivatives-blocked':
      return 'Blocked (NoDerivatives)';
    case 'unverified-blocked':
      return 'Blocked (Unverified licence)';
    case 'discovery-only':
      return 'Discovery preview only';
  }
}
