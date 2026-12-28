import type { AudioAsset, MusicTrack, SoundEffect } from '../../types/soundStudio';
import type {
  AcquisitionConfirmationPayload,
  RightsAuditRecord,
  UniversalAudioCandidate,
  UniversalProviderId,
  UniversalProviderSearchBucket,
  UniversalProviderStatus,
  UniversalSearchCategory,
  UniversalSearchResponse,
} from '../../types/universalAudio';
import { saveMediaBlob } from '../mediaStore';
import { extractAudioMetadata, sanitizeAudioFileName, validateAudioUpload } from './audioMetadataService';
import { buildAudioLicenceFromPolicy, evaluateLicencePolicy, normalizeLicenceCode } from './licencePolicyEngine';
import { LICENSED_MUSIC_CATALOGUE } from './licensedAudioService';
import { ORIGINAL_SOUND_EFFECTS } from './originalSoundService';

export async function fetchUniversalProviderStatus(): Promise<UniversalProviderStatus[]> {
  const res = await fetch('/api/audio/universal/status', { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('Could not load audio provider status.');
  const data = (await res.json()) as { providers?: UniversalProviderStatus[] };
  return Array.isArray(data.providers) ? data.providers : [];
}

export async function searchUniversalAudio(params: {
  query: string;
  providers?: string[];
  category?: UniversalSearchCategory;
  licence?: string;
  creator?: string;
  region?: string;
  limit?: number;
  page?: number;
}): Promise<UniversalSearchResponse> {
  const url = new URL('/api/audio/universal/search', window.location.origin);
  url.searchParams.set('q', params.query);
  if (params.providers && params.providers.length > 0) {
    url.searchParams.set('providers', params.providers.join(','));
  }
  if (params.category && params.category !== 'all') {
    url.searchParams.set('category', params.category);
  }
  if (params.licence && params.licence !== 'all') {
    url.searchParams.set('licence', params.licence);
  }
  if (params.creator?.trim()) {
    url.searchParams.set('creator', params.creator.trim());
  }
  if (params.region) {
    url.searchParams.set('region', params.region);
  }
  if (params.limit) {
    url.searchParams.set('limit', String(params.limit));
  }
  if (params.page && params.page > 1) {
    url.searchParams.set('page', String(params.page));
  }

  const res = await fetch(url.toString(), { headers: { Accept: 'application/json' } });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || 'Universal audio search failed.');
  }
  return (await res.json()) as UniversalSearchResponse;
}

export async function fetchUniversalItemMetadata(
  provider: Extract<UniversalProviderId, 'openverse' | 'wikimedia' | 'freesound'>,
  providerItemId: string
): Promise<UniversalAudioCandidate> {
  const url = new URL('/api/audio/universal/metadata', window.location.origin);
  url.searchParams.set('provider', provider);
  url.searchParams.set('id', providerItemId);
  const res = await fetch(url.toString(), { headers: { Accept: 'application/json' } });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || 'Could not retrieve authoritative item metadata from provider.');
  }
  const data = (await res.json()) as { item?: UniversalAudioCandidate };
  if (!data.item) throw new Error('Provider returned empty audio metadata.');
  return data.item;
}

export async function computeBlobSha256(blob: Blob): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    return Array.from(new Uint8Array(hashBuffer))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `size-${blob.size}-${Date.now()}`;
}

export interface AudioTransformMeta {
  transformed: boolean;
  originalFormat: string;
  outputFormat: string;
  durationSec?: number;
  sampleRate?: number;
  channels?: number;
  normalized: boolean;
  trimmed: boolean;
  transformNote?: string;
}

export type AcquireStage = 'verifying' | 'downloading' | 'transforming' | 'saving';

export type AcquireResult =
  | {
      status: 'acquired';
      asset: AudioAsset;
      auditRecord: RightsAuditRecord;
      duplicateOf?: AudioAsset;
      transformMeta?: AudioTransformMeta;
    }
  | {
      status: 'manual-download';
      sourcePageUrl: string;
      message: string;
      auditRecord: RightsAuditRecord;
    }
  | {
      status: 'blocked';
      message: string;
      auditRecord: RightsAuditRecord;
    };

function safeDecodeHeader(val: string | null, fallback = ''): string {
  if (!val) return fallback;
  try {
    return decodeURIComponent(val);
  } catch {
    return val;
  }
}

export async function transformLocalAudioForWrap(
  file: File | Blob,
  fileName: string,
  options: {
    targetFormat: 'mp3' | 'wav' | 'm4a';
    normalizeLoudness?: boolean;
    trimDurationSec?: number;
  }
): Promise<{
  blob: Blob;
  fileName: string;
  mimeType: string;
  durationSec: number;
  sampleRate: number;
  channels: number;
  originalFormat: string;
  outputFormat: string;
  normalized: boolean;
  trimmed: boolean;
  transformNote: string;
}> {
  const bytes = await file.arrayBuffer();
  const res = await fetch('/api/audio/transform-for-wrap', {
    method: 'POST',
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
      'X-Audio-Name': encodeURIComponent(fileName),
      'X-Audio-Mime': file.type || 'application/octet-stream',
      'X-Output-Format': options.targetFormat,
      'X-Normalize-Loudness': options.normalizeLoudness === false ? 'false' : 'true',
      'X-Trim-Duration-Sec': String(options.trimDurationSec && options.trimDurationSec > 0 ? options.trimDurationSec : 0),
    },
    body: bytes,
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Audio conversion failed (HTTP ${res.status}).`);
  }

  const blob = await res.blob();
  const outName = sanitizeAudioFileName(
    safeDecodeHeader(res.headers.get('X-Audio-Filename'), `${fileName.replace(/\.[^.]+$/, '')}-wrapped.${options.targetFormat}`)
  );
  const mimeType = res.headers.get('Content-Type') || (options.targetFormat === 'wav' ? 'audio/wav' : options.targetFormat === 'm4a' ? 'audio/mp4' : 'audio/mpeg');
  const originalFormat = res.headers.get('X-Audio-Original-Format') || 'AUDIO';
  const outputFormat = res.headers.get('X-Audio-Output-Format') || options.targetFormat.toUpperCase();
  const durationSec = Number(res.headers.get('X-Audio-Duration') || 0);
  const sampleRate = Number(res.headers.get('X-Audio-Sample-Rate') || 44100);
  const channels = Number(res.headers.get('X-Audio-Channels') || 2);
  const normalized = res.headers.get('X-Audio-Normalized') === 'true';
  const trimmed = res.headers.get('X-Audio-Trimmed') === 'true';

  const parts = [`${originalFormat} → ${outputFormat}`, `${(sampleRate / 1000).toFixed(1)} kHz Stereo`];
  if (normalized) parts.push('Normalized (-16 LUFS)');
  if (trimmed && durationSec > 0) parts.push(`Trimmed ${Math.round(durationSec)}s`);

  return {
    blob,
    fileName: outName,
    mimeType,
    durationSec,
    sampleRate,
    channels,
    originalFormat,
    outputFormat,
    normalized,
    trimmed,
    transformNote: parts.join(' · '),
  };
}

export async function acquireUniversalAudioAsset(params: {
  candidate: UniversalAudioCandidate;
  confirmation: AcquisitionConfirmationPayload;
  existingAssets: AudioAsset[];
  onStage?: (stage: AcquireStage) => void;
}): Promise<AcquireResult> {
  const { candidate, confirmation, existingAssets, onStage } = params;
  const now = new Date().toISOString();

  onStage?.('verifying');

  // Check duplicate by provider + providerItemId before network download
  const existingByProvider = existingAssets.find(
    a => a.provenance?.provider === candidate.provider && a.provenance?.providerItemId === candidate.providerItemId
  );
  if (existingByProvider) {
    const auditRecord: RightsAuditRecord = {
      id: `audit-${crypto.randomUUID().slice(0, 10)}`,
      timestamp: now,
      action: 'acquired',
      provider: candidate.provider,
      providerItemId: candidate.providerItemId,
      title: candidate.title,
      licenceCode: candidate.licenceCode,
      licenceUrl: candidate.licenceUrl,
      sourcePageUrl: candidate.sourcePageUrl,
      attributionText: candidate.attributionText,
      commercialIntent: confirmation.commercialIntent,
      confirmedByUser: true,
      outcome: 'allowed',
      reason: 'Already saved in My Audio library (duplicate prevented).',
      fileSha256: existingByProvider.fileSha256,
    };
    return { status: 'acquired', asset: existingByProvider, auditRecord, duplicateOf: existingByProvider };
  }

  onStage?.('downloading');
  const stageTimer =
    confirmation.transformForWrap !== false && typeof window !== 'undefined'
      ? window.setTimeout(() => onStage?.('transforming'), 950)
      : undefined;

  let response: Response;
  try {
    response = await fetch('/api/audio/universal/acquire', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(confirmation),
    });
  } finally {
    if (stageTimer !== undefined) window.clearTimeout(stageTimer);
  }

  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as {
      error?: string;
      code?: string;
      sourcePageUrl?: string;
    };
    const message = errBody.error || `Authorised download failed (HTTP ${response.status}).`;
    const auditRecord: RightsAuditRecord = {
      id: `audit-${crypto.randomUUID().slice(0, 10)}`,
      timestamp: now,
      action: 'blocked',
      provider: candidate.provider,
      providerItemId: candidate.providerItemId,
      title: candidate.title,
      licenceCode: candidate.licenceCode,
      licenceUrl: candidate.licenceUrl,
      sourcePageUrl: errBody.sourcePageUrl || candidate.sourcePageUrl,
      attributionText: candidate.attributionText,
      commercialIntent: confirmation.commercialIntent,
      confirmedByUser: confirmation.confirmedByUser,
      outcome: 'blocked',
      reason: message,
    };
    if (errBody.code === 'MANUAL_DOWNLOAD_REQUIRED') {
      return {
        status: 'manual-download',
        sourcePageUrl: errBody.sourcePageUrl || candidate.sourcePageUrl,
        message,
        auditRecord,
      };
    }
    return { status: 'blocked', message, auditRecord };
  }

  onStage?.('saving');
  const blob = await response.blob();
  const transformed = response.headers.get('X-Audio-Transformed') === 'true';
  const originalFormat = response.headers.get('X-Audio-Original-Format') || candidate.format || 'AUDIO';
  const outputFormat = response.headers.get('X-Audio-Output-Format') || candidate.format || 'AUDIO';
  const headerDuration = Number(response.headers.get('X-Audio-Duration') || 0);
  const headerSampleRate = Number(response.headers.get('X-Audio-Sample-Rate') || 0);
  const headerChannels = Number(response.headers.get('X-Audio-Channels') || 0);
  const normalized = response.headers.get('X-Audio-Normalized') === 'true';
  const trimmed = response.headers.get('X-Audio-Trimmed') === 'true';
  const decodedTransformNote = safeDecodeHeader(response.headers.get('X-Audio-Transform-Note'), '');

  const transformMeta: AudioTransformMeta = {
    transformed,
    originalFormat,
    outputFormat,
    durationSec: headerDuration > 0 ? headerDuration : undefined,
    sampleRate: headerSampleRate > 0 ? headerSampleRate : undefined,
    channels: headerChannels > 0 ? headerChannels : undefined,
    normalized,
    trimmed,
    transformNote:
      decodedTransformNote ||
      (transformed
        ? [
            `${originalFormat} → ${outputFormat}`,
            headerSampleRate ? `${(headerSampleRate / 1000).toFixed(1)} kHz Stereo` : '44.1 kHz Stereo',
            normalized ? 'Normalized (-16 LUFS)' : '',
            trimmed && headerDuration > 0 ? `Trimmed ${Math.round(headerDuration)}s` : '',
          ]
            .filter(Boolean)
            .join(' · ')
        : undefined),
  };

  const fileName = sanitizeAudioFileName(
    safeDecodeHeader(response.headers.get('X-Audio-Filename'), `${candidate.title}.${outputFormat.toLowerCase()}`)
  );
  const mimeType = response.headers.get('Content-Type') || candidate.mimeType || 'audio/mpeg';
  const file = new File([blob], fileName, { type: mimeType });

  // Independent client-side file signature & size check before IndexedDB persistence
  const validation = await validateAudioUpload(file);
  if (!validation.valid) {
    const msg = validation.error || 'Downloaded audio failed local signature validation.';
    return {
      status: 'blocked',
      message: msg,
      auditRecord: {
        id: `audit-${crypto.randomUUID().slice(0, 10)}`,
        timestamp: now,
        action: 'blocked',
        provider: candidate.provider,
        providerItemId: candidate.providerItemId,
        title: candidate.title,
        licenceCode: candidate.licenceCode,
        licenceUrl: candidate.licenceUrl,
        sourcePageUrl: candidate.sourcePageUrl,
        commercialIntent: confirmation.commercialIntent,
        confirmedByUser: true,
        outcome: 'blocked',
        reason: msg,
      },
    };
  }

  const serverSha = response.headers.get('X-Audio-Sha256') || (await computeBlobSha256(blob));
  const duplicateByHash = existingAssets.find(a => a.fileSha256 && a.fileSha256 === serverSha);
  if (duplicateByHash) {
    const auditRecord: RightsAuditRecord = {
      id: `audit-${crypto.randomUUID().slice(0, 10)}`,
      timestamp: now,
      action: 'acquired',
      provider: candidate.provider,
      providerItemId: candidate.providerItemId,
      title: candidate.title,
      licenceCode: candidate.licenceCode,
      licenceUrl: candidate.licenceUrl,
      sourcePageUrl: candidate.sourcePageUrl,
      attributionText: candidate.attributionText,
      commercialIntent: confirmation.commercialIntent,
      confirmedByUser: true,
      outcome: 'allowed',
      reason: `Duplicate file detected (matches "${duplicateByHash.title}"). Reusing existing local asset.`,
      fileSha256: serverSha,
    };
    return { status: 'acquired', asset: duplicateByHash, auditRecord, duplicateOf: duplicateByHash, transformMeta };
  }

  const meta = await extractAudioMetadata(blob);
  const id = `acq-${crypto.randomUUID().slice(0, 10)}`;
  const mediaBlobId = `soundblob-${id}`;
  await saveMediaBlob(mediaBlobId, blob);

  const licenceCode = normalizeLicenceCode(
    response.headers.get('X-Audio-Licence-Code') || candidate.licenceCode,
    candidate.licenceUrl
  );
  const decision = evaluateLicencePolicy({
    rawLicence: licenceCode,
    licenceUrl: candidate.licenceUrl,
    title: candidate.title,
    creator: candidate.creator,
    sourcePageUrl: candidate.sourcePageUrl,
    providerLabel: candidate.providerLabel,
    commercialIntent: confirmation.commercialIntent,
    confirmations: {
      sourceVerified: confirmation.confirmedSourceVerified,
      compositionAndRecordingConfirmed: confirmation.confirmedCompositionAndRecording,
      attributionPreserved: confirmation.confirmedAttributionPreserved,
      shareAlikeReviewed: confirmation.confirmedShareAlikeReviewed,
      nonCommercialOnlyConfirmed: confirmation.confirmedNonCommercialOnly,
      writtenNdPermission: confirmation.confirmedWrittenNdPermission,
    },
  });

  const licence = buildAudioLicenceFromPolicy({
    provider: candidate.provider,
    providerLabel: candidate.providerLabel,
    providerItemId: candidate.providerItemId,
    sourcePageUrl: candidate.sourcePageUrl,
    decision,
    userConfirmed: true,
  });

  const asset: AudioAsset = {
    id,
    mediaBlobId,
    title: candidate.title.slice(0, 120),
    artist: candidate.creator.slice(0, 100),
    fileName,
    mimeType: validation.mimeType,
    sizeBytes: blob.size,
    durationSec: headerDuration || meta.durationSec || candidate.durationSec || 0,
    sampleRate: headerSampleRate || meta.sampleRate,
    channels: headerChannels || meta.channels,
    createdAt: now,
    source: 'acquired-open-licence',
    originLabel: transformed
      ? `${candidate.providerLabel} · ${decision.licenceCode} · Wrapped ${outputFormat}`
      : `${candidate.providerLabel} · ${decision.licenceCode}`,
    commercialAuthorised: decision.commercialUsePermitted,
    privateLocalOnly: true,
    userRightsConfirmed: true,
    userRightsConfirmedAt: now,
    licence,
    licenceCode: decision.licenceCode,
    fileSha256: serverSha,
    provenance: {
      provider: candidate.provider,
      providerLabel: candidate.providerLabel,
      providerItemId: candidate.providerItemId,
      sourcePageUrl: candidate.sourcePageUrl,
      creator: candidate.creator,
      creatorUrl: candidate.creatorUrl,
      licenceCode: decision.licenceCode,
      licenceName: decision.licenceName,
      licenceUrl: decision.licenceUrl,
      attributionText: decision.detailedRights.attributionText,
      acquiredAt: now,
      verifiedByUserAt: now,
      fileSha256: serverSha,
      compositionAndRecordingConfirmed: confirmation.confirmedCompositionAndRecording,
      manualShareAlikeReviewed: confirmation.confirmedShareAlikeReviewed,
      nonCommercialPersonalOnly: confirmation.confirmedNonCommercialOnly,
    },
    notes: transformMeta.transformNote
      ? `${decision.detailedRights.attributionText || ''}${decision.detailedRights.attributionText ? ' | ' : ''}Wrapped-ready: ${transformMeta.transformNote}`
      : decision.detailedRights.attributionText,
  };

  const auditRecord: RightsAuditRecord = {
    id: `audit-${crypto.randomUUID().slice(0, 10)}`,
    timestamp: now,
    action: confirmation.confirmedShareAlikeReviewed ? 'manual-review-confirmed' : 'acquired',
    provider: candidate.provider,
    providerItemId: candidate.providerItemId,
    title: candidate.title,
    licenceCode: decision.licenceCode,
    licenceUrl: decision.licenceUrl,
    sourcePageUrl: candidate.sourcePageUrl,
    attributionText: decision.detailedRights.attributionText,
    commercialIntent: confirmation.commercialIntent,
    confirmedByUser: true,
    outcome: 'allowed',
    fileSha256: serverSha,
  };

  return { status: 'acquired', asset, auditRecord, transformMeta };
}

function trackMatchesQuery(haystack: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const tokens = q.split(/\s+/).filter(Boolean);
  const lower = haystack.toLowerCase();
  return tokens.every(tok => lower.includes(tok));
}

function mapBuiltInTrackToCandidate(track: MusicTrack, rank: number, fetchedAt: string): UniversalAudioCandidate {
  const decision = evaluateLicencePolicy({
    rawLicence: 'custom',
    title: track.title,
    creator: track.artist,
    providerLabel: 'A Year of Us Verified Catalogue',
    confirmations: { sourceVerified: true, customLicenceConfirmed: true },
  });
  return {
    id: `local-cat:${track.id}`,
    providerItemId: track.id,
    provider: 'local-catalogue',
    providerLabel: 'A Year of Us Original Catalogue',
    providerRank: rank,
    title: track.title,
    creator: track.artist,
    durationSec: track.durationSec,
    format: 'WAV',
    mimeType: 'audio/wav',
    sourcePageUrl: '#sound-library',
    previewAvailable: true,
    directDownloadPermitted: true,
    licenceCode: 'CUSTOM',
    licenceName: 'A Year of Us Original Verified Licence',
    attributionRequired: track.licence.rights.attributionRequired,
    attributionText: track.licence.rights.attributionText,
    commercialUse: 'permitted',
    modificationPermitted: 'permitted',
    syncPermitted: 'permitted',
    rightsReviewStatus: 'verified-eligible',
    rightsSummary: track.licence.summary,
    detailedRights: {
      ...decision.detailedRights,
      compositionRights: 'permitted',
      masterRecordingRights: 'permitted',
      editingAndModification: 'permitted',
      audiovisualSync: 'permitted',
      userGeneratedExports: 'permitted',
      commercialUse: 'permitted',
      inAppDistribution: 'permitted',
    },
    licenceDecision: {
      ...decision,
      reviewStatus: 'verified-eligible',
      automaticExportEligible: true,
      acquisitionPermitted: true,
      commercialUsePermitted: true,
      modificationPermitted: true,
      syncPermitted: true,
    },
    category: track.genre.toLowerCase().includes('ambient') ? 'ambient' : 'instrumentals',
    tags: [track.genre, ...(track.moods || []), ...(track.tags || []), track.collection || ''].filter(Boolean),
    description: track.description,
    fetchedAt,
    localSynthPresetId: track.synthPresetId,
  };
}

function mapOriginalSfxToCandidate(sfx: SoundEffect, rank: number, fetchedAt: string): UniversalAudioCandidate {
  const decision = evaluateLicencePolicy({
    rawLicence: 'custom',
    title: sfx.title,
    creator: 'The TechSpace Original Sound Effects',
    providerLabel: 'A Year of Us Original SFX',
    confirmations: { sourceVerified: true, customLicenceConfirmed: true },
  });
  return {
    id: `local-sfx:${sfx.id}`,
    providerItemId: sfx.id,
    provider: 'local-catalogue',
    providerLabel: 'A Year of Us Original SFX',
    providerRank: rank,
    title: sfx.title,
    creator: 'The TechSpace Studio',
    durationSec: sfx.durationSec,
    format: 'WAV',
    mimeType: 'audio/wav',
    sourcePageUrl: '#sound-library',
    previewAvailable: true,
    directDownloadPermitted: true,
    licenceCode: 'CUSTOM',
    licenceName: 'A Year of Us Original SFX Licence',
    attributionRequired: false,
    commercialUse: 'permitted',
    modificationPermitted: 'permitted',
    syncPermitted: 'permitted',
    rightsReviewStatus: 'verified-eligible',
    rightsSummary: sfx.licence.summary,
    detailedRights: {
      ...decision.detailedRights,
      compositionRights: 'permitted',
      masterRecordingRights: 'permitted',
      editingAndModification: 'permitted',
      audiovisualSync: 'permitted',
      userGeneratedExports: 'permitted',
      commercialUse: 'permitted',
      inAppDistribution: 'permitted',
    },
    licenceDecision: {
      ...decision,
      reviewStatus: 'verified-eligible',
      automaticExportEligible: true,
      acquisitionPermitted: true,
      commercialUsePermitted: true,
      modificationPermitted: true,
      syncPermitted: true,
    },
    category: sfx.category === 'ambient-backgrounds' ? 'ambient' : 'sound-effects',
    tags: [sfx.categoryLabel, ...sfx.moods],
    description: sfx.description,
    fetchedAt,
    localSynthPresetId: sfx.synthPresetId,
  };
}

function mapUserAssetToCandidate(asset: AudioAsset, rank: number, fetchedAt: string): UniversalAudioCandidate {
  const licCode = asset.licenceCode || (asset.source === 'original-sound' ? 'CUSTOM' : 'CUSTOM');
  const decision = evaluateLicencePolicy({
    rawLicence: licCode,
    licenceUrl: asset.licence.licenceUrl,
    title: asset.title,
    creator: asset.artist,
    sourcePageUrl: asset.provenance?.sourcePageUrl,
    providerLabel: asset.provenance?.providerLabel || asset.originLabel || 'My Audio (Local)',
    confirmations: {
      sourceVerified: asset.userRightsConfirmed,
      customLicenceConfirmed: asset.userRightsConfirmed,
      attributionPreserved: asset.userRightsConfirmed,
      compositionAndRecordingConfirmed: asset.provenance?.compositionAndRecordingConfirmed ?? asset.userRightsConfirmed,
      shareAlikeReviewed: asset.provenance?.manualShareAlikeReviewed ?? asset.userRightsConfirmed,
      nonCommercialOnlyConfirmed: asset.provenance?.nonCommercialPersonalOnly ?? asset.userRightsConfirmed,
    },
  });
  const ext = asset.fileName.split('.').pop()?.toUpperCase() || 'AUDIO';
  return {
    id: `user-audio:${asset.id}`,
    providerItemId: asset.id,
    provider: 'user-audio',
    providerLabel: asset.provenance ? `My Audio (${asset.provenance.providerLabel})` : 'My Audio (Local Device)',
    providerRank: rank,
    title: asset.title,
    creator: asset.artist,
    durationSec: asset.durationSec,
    format: ext,
    mimeType: asset.mimeType,
    sizeBytes: asset.sizeBytes,
    sourcePageUrl: asset.provenance?.sourcePageUrl || '#my-audio',
    previewAvailable: true,
    directDownloadPermitted: true,
    licenceCode: licCode,
    licenceName: asset.licence.licenceName || asset.licence.reference,
    licenceUrl: asset.licence.licenceUrl,
    attributionRequired: asset.licence.rights.attributionRequired,
    attributionText: asset.licence.rights.attributionText,
    commercialUse: asset.licence.rights.commercialUse ? 'permitted' : 'non-commercial-only',
    modificationPermitted: asset.licence.rights.modificationPermitted === false ? 'blocked' : 'permitted',
    syncPermitted: asset.licence.rights.audiovisualSync ? 'permitted' : 'manual-review',
    rightsReviewStatus: asset.userRightsConfirmed ? 'verified-eligible' : 'manual-review-required',
    rightsSummary: asset.licence.summary,
    detailedRights: decision.detailedRights,
    licenceDecision: decision,
    category: 'user-audio',
    tags: [asset.originLabel || 'Local', licCode].filter(Boolean),
    description: asset.notes,
    fetchedAt,
    localMediaBlobId: asset.mediaBlobId,
    localAssetId: asset.id,
  };
}

export function buildLocalSearchBuckets(params: {
  query: string;
  category: UniversalSearchCategory;
  licence: string;
  creator: string;
  userAudioAssets: AudioAsset[];
  includeBuiltIn: boolean;
  includeUserAudio: boolean;
}): UniversalProviderSearchBucket[] {
  const fetchedAt = new Date().toISOString();
  const buckets: UniversalProviderSearchBucket[] = [];
  const creatorFilter = params.creator.trim().toLowerCase();

  if (params.includeBuiltIn && params.category !== 'user-audio' && params.category !== 'public-domain' && params.category !== 'creative-commons') {
    const builtInMusic = LICENSED_MUSIC_CATALOGUE.filter(t => {
      const hay = `${t.title} ${t.artist} ${t.genre} ${t.collection || ''} ${t.moods.join(' ')} ${(t.tags || []).join(' ')} ${t.description || ''}`;
      if (!trackMatchesQuery(hay, params.query)) return false;
      if (creatorFilter && !t.artist.toLowerCase().includes(creatorFilter)) return false;
      return true;
    }).map((t, idx) => mapBuiltInTrackToCandidate(t, idx + 1, fetchedAt));

    const builtInSfx = ORIGINAL_SOUND_EFFECTS.filter(s => {
      const hay = `${s.title} ${s.categoryLabel} ${s.moods.join(' ')} ${s.description}`;
      if (!trackMatchesQuery(hay, params.query)) return false;
      if (creatorFilter && !'the techspace studio'.includes(creatorFilter)) return false;
      return true;
    }).map((s, idx) => mapOriginalSfxToCandidate(s, builtInMusic.length + idx + 1, fetchedAt));

    const combined = [...builtInMusic, ...builtInSfx].filter(item => {
      if (params.category === 'all') return true;
      if (params.category === 'music') return item.category === 'music' || item.category === 'instrumentals';
      return item.category === params.category;
    });

    if (params.licence === 'all' || params.licence === 'CUSTOM') {
      buckets.push({
        provider: 'local-catalogue',
        providerLabel: 'A Year of Us Verified Originals',
        available: true,
        availabilityState: 'available',
        cached: false,
        fetchedAt,
        totalEstimate: combined.length,
        rankingNote: 'In-app verified original instrumentals & sound effects (ready for instant Wrapped sync & export)',
        items: combined,
      });
    }
  }

  if (params.includeUserAudio) {
    const userItems = params.userAudioAssets
      .filter(a => {
        const hay = `${a.title} ${a.artist} ${a.fileName} ${a.originLabel || ''} ${a.notes || ''}`;
        if (!trackMatchesQuery(hay, params.query)) return false;
        if (creatorFilter && !a.artist.toLowerCase().includes(creatorFilter)) return false;
        if (params.licence !== 'all' && a.licenceCode !== params.licence) return false;
        if (params.category === 'public-domain') return a.licenceCode === 'CC0' || a.licenceCode === 'PD';
        if (params.category === 'creative-commons') return Boolean(a.licenceCode?.startsWith('CC-BY'));
        return true;
      })
      .map((a, idx) => mapUserAssetToCandidate(a, idx + 1, fetchedAt));

    if (userItems.length > 0 || params.category === 'user-audio') {
      buckets.push({
        provider: 'user-audio',
        providerLabel: 'My Audio (Saved Locally)',
        available: true,
        availabilityState: 'available',
        cached: false,
        fetchedAt,
        totalEstimate: userItems.length,
        rankingNote: 'Your device-local IndexedDB library (imported, extracted, AI-imported & acquired tracks)',
        items: userItems,
      });
    }
  }

  return buckets;
}
