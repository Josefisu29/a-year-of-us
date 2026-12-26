import type { AudioAsset, AudioLicence } from '../../types/soundStudio';
import { hasExpectedAudioSignature } from '../mediaStore';

export const ALLOWED_AUDIO_MIME_TYPES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/webm',
  'audio/flac',
  'audio/x-flac',
  'audio/aac',
  'audio/x-aac',
] as const;

export const MAX_USER_AUDIO_BYTES = 30 * 1024 * 1024; // 30 MB

export function sanitizeAudioFileName(name: string): string {
  const cleaned = String(name || 'audio-track')
    .replace(/[/\\:*?"<>|\u0000-\u001F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  return cleaned || 'personal-audio';
}

export function inferAudioMimeFromName(fileName: string, providedType?: string): string {
  const normalized = (providedType || '').toLowerCase().trim();
  if (ALLOWED_AUDIO_MIME_TYPES.includes(normalized as (typeof ALLOWED_AUDIO_MIME_TYPES)[number])) {
    return normalized;
  }
  const ext = fileName.toLowerCase().split('.').pop() || '';
  switch (ext) {
    case 'mp3': return 'audio/mpeg';
    case 'wav': return 'audio/wav';
    case 'ogg': return 'audio/ogg';
    case 'm4a': return 'audio/mp4';
    case 'webm': return 'audio/webm';
    case 'flac': return 'audio/flac';
    case 'aac': return 'audio/aac';
    default: return normalized;
  }
}

export function buildUserAudioLicence(assetId: string, title: string, confirmed: boolean): AudioLicence {
  return {
    licenceId: `user-audio-${assetId}`,
    provider: 'User Personal Library (Local Only)',
    reference: `USER-LOCAL-${assetId.slice(-8).toUpperCase()}`,
    permittedTerritories: ['GLOBAL'],
    summary: confirmed
      ? `User confirmed rights to use "${title}" in personal A Year of Us stories. Confirming permission does not guarantee third-party copyright ownership.`
      : `Rights confirmation not yet completed for "${title}". Confirm that you own or hold permission before syncing into a story or video export.`,
    rights: {
      websitePlayback: true,
      audiovisualSync: confirmed,
      download: true,
      socialSharing: confirmed,
      userGeneratedExport: confirmed,
      attributionRequired: false,
      commercialRestrictions: 'User assumes responsibility for ensuring necessary rights for any third-party recordings.',
      explicitContent: false,
      verificationStatus: confirmed ? 'user-declared' : 'pending',
    },
  };
}

export async function validateAudioUpload(file: File): Promise<{
  valid: boolean;
  mimeType: string;
  error?: string;
}> {
  if (!file || file.size === 0) {
    return { valid: false, mimeType: '', error: 'The selected audio file is empty.' };
  }
  if (file.size > MAX_USER_AUDIO_BYTES) {
    return {
      valid: false,
      mimeType: file.type,
      error: `Audio files must be ${Math.round(MAX_USER_AUDIO_BYTES / (1024 * 1024))} MB or smaller.`,
    };
  }
  const mimeType = inferAudioMimeFromName(file.name, file.type);
  if (!ALLOWED_AUDIO_MIME_TYPES.includes(mimeType as (typeof ALLOWED_AUDIO_MIME_TYPES)[number])) {
    return {
      valid: false,
      mimeType,
      error: 'Unsupported audio format. Please choose an MP3, WAV, M4A, OGG, WebM, AAC, or FLAC file.',
    };
  }
  const validSignature = await hasExpectedAudioSignature(file, mimeType);
  if (!validSignature) {
    return {
      valid: false,
      mimeType,
      error: 'File content does not match a valid audio header. Upload aborted for safety.',
    };
  }
  return { valid: true, mimeType };
}

export async function extractAudioMetadata(file: Blob): Promise<{
  durationSec: number;
  sampleRate?: number;
  channels?: number;
}> {
  // Try Web Audio decodeAudioData first for accurate sample rate & channels
  if (typeof window !== 'undefined' && typeof AudioContext !== 'undefined') {
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioContext();
      const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
      return {
        durationSec: Math.max(0.1, Math.round(buffer.duration * 10) / 10),
        sampleRate: buffer.sampleRate,
        channels: buffer.numberOfChannels,
      };
    } catch {
      // Fall back to HTMLAudioElement metadata probing
    } finally {
      if (ctx) {
        await ctx.close().catch(() => {});
      }
    }
  }

  if (typeof window !== 'undefined' && typeof Audio !== 'undefined') {
    const url = URL.createObjectURL(file);
    try {
      const duration = await new Promise<number>(resolve => {
        const audio = new Audio();
        audio.preload = 'metadata';
        const done = (val: number) => {
          audio.onloadedmetadata = null;
          audio.onerror = null;
          resolve(val);
        };
        audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) ? audio.duration : 0);
        audio.onerror = () => done(0);
        audio.src = url;
        window.setTimeout(() => done(0), 2500);
      });
      return { durationSec: Math.round(duration * 10) / 10 };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  return { durationSec: 0 };
}

export function createUserAudioAssetRecord(params: {
  id: string;
  mediaBlobId: string;
  fileName: string;
  title?: string;
  artist?: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  sampleRate?: number;
  channels?: number;
  userRightsConfirmed: boolean;
  notes?: string;
}): AudioAsset {
  const safeFileName = sanitizeAudioFileName(params.fileName);
  const defaultTitle = safeFileName.replace(/\.[^.]+$/, '').trim() || 'Personal Audio';
  const title = (params.title || defaultTitle).trim().slice(0, 120);
  const artist = (params.artist || 'My Recording').trim().slice(0, 100);
  const now = new Date().toISOString();

  return {
    id: params.id,
    mediaBlobId: params.mediaBlobId,
    title,
    artist,
    fileName: safeFileName,
    mimeType: params.mimeType,
    sizeBytes: params.sizeBytes,
    durationSec: params.durationSec,
    sampleRate: params.sampleRate,
    channels: params.channels,
    createdAt: now,
    source: 'user-local',
    privateLocalOnly: true,
    userRightsConfirmed: params.userRightsConfirmed,
    userRightsConfirmedAt: params.userRightsConfirmed ? now : undefined,
    licence: buildUserAudioLicence(params.id, title, params.userRightsConfirmed),
    notes: params.notes?.trim().slice(0, 300),
  };
}

export function formatDurationTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
