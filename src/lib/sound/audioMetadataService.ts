import type { AudioAsset, AudioLicence } from '../../types/soundStudio';
import { checkBrowserAudioPlaybackSupport, hasExpectedAudioSignature } from '../mediaStore';

export const ALLOWED_AUDIO_MIME_TYPES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/ogg',
  'audio/opus',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/webm',
  'audio/flac',
  'audio/x-flac',
  'audio/aac',
  'audio/x-aac',
] as const;

const configuredLimitMb = (() => {
  const raw =
    typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_AUDIO_MAX_IMPORT_MB;
  const parsed = raw ? Number(raw) : NaN;
  if (Number.isFinite(parsed) && parsed >= 5 && parsed <= 250) {
    return Math.round(parsed);
  }
  return 100;
})();

export const MAX_USER_AUDIO_BYTES = configuredLimitMb * 1024 * 1024; // Configurable, default 100 MB

export function sanitizeAudioFileName(name: string): string {
  const cleaned = String(name || 'audio-track')
    .replace(/[/\\:*?"<>|\u0000-\u001F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  return cleaned || 'personal-audio';
}

export function inferAudioMimeFromName(fileName: string, providedType?: string): string {
  const normalized = (providedType || '').toLowerCase().split(';', 1)[0].trim();
  if (ALLOWED_AUDIO_MIME_TYPES.includes(normalized as (typeof ALLOWED_AUDIO_MIME_TYPES)[number])) {
    return normalized;
  }
  const ext = fileName.toLowerCase().split('.').pop() || '';
  switch (ext) {
    case 'mp3': return 'audio/mpeg';
    case 'wav': return 'audio/wav';
    case 'ogg': return 'audio/ogg';
    case 'opus': return 'audio/opus';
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

export async function validateAudioUpload(
  file: File,
  options?: { maxBytes?: number }
): Promise<{
  valid: boolean;
  mimeType: string;
  warning?: string;
  error?: string;
}> {
  const limitBytes = options?.maxBytes ?? MAX_USER_AUDIO_BYTES;
  if (!file || file.size === 0) {
    return { valid: false, mimeType: '', error: 'The selected audio file is empty.' };
  }
  if (file.size > limitBytes) {
    return {
      valid: false,
      mimeType: file.type,
      error: `Audio files must be ${Math.round(limitBytes / (1024 * 1024))} MB or smaller.`,
    };
  }
  const mimeType = inferAudioMimeFromName(file.name, file.type);
  if (!ALLOWED_AUDIO_MIME_TYPES.includes(mimeType as (typeof ALLOWED_AUDIO_MIME_TYPES)[number])) {
    return {
      valid: false,
      mimeType,
      error: 'Unsupported audio format. Please choose an MP3, WAV, M4A, AAC, OGG, OPUS, FLAC, or WebM audio file.',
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
  const playbackSupport = checkBrowserAudioPlaybackSupport(mimeType, file.name);
  if (!playbackSupport.playable) {
    return {
      valid: false,
      mimeType,
      error: playbackSupport.note || 'This browser cannot play this audio format.',
    };
  }
  return {
    valid: true,
    mimeType,
    warning: playbackSupport.confidence === 'maybe'
      ? 'Browser playback support for this container is partial. Verify preview playback before exporting.'
      : undefined,
  };
}

/**
 * Probes audio metadata using a lightweight HTMLAudioElement first (avoiding
 * decoding large files into uncompressed PCM RAM). Falls back to Web Audio
 * decodeAudioData only for small files (<= 8 MB) when duration could not be
 * determined via HTMLAudioElement.
 */
export async function extractAudioMetadata(file: Blob): Promise<{
  durationSec: number;
  sampleRate?: number;
  channels?: number;
}> {
  if (typeof window !== 'undefined' && typeof Audio !== 'undefined') {
    const url = URL.createObjectURL(file);
    try {
      const duration = await new Promise<number>(resolve => {
        const audio = new Audio();
        audio.preload = 'metadata';
        let settled = false;
        const done = (val: number) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          audio.onloadedmetadata = null;
          audio.ondurationchange = null;
          audio.onerror = null;
          audio.removeAttribute('src');
          try { audio.load(); } catch { /* ignore */ }
          resolve(val);
        };
        const timer = window.setTimeout(() => done(0), 3000);
        audio.onloadedmetadata = () => {
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            done(audio.duration);
          }
        };
        audio.ondurationchange = () => {
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            done(audio.duration);
          }
        };
        audio.onerror = () => done(0);
        audio.src = url;
      });
      if (duration > 0) {
        return { durationSec: Math.max(0.1, Math.round(duration * 10) / 10) };
      }
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // Fallback for small WAV/compressed files or headless environments when metadata event did not resolve
  const SMALL_DECODE_LIMIT_BYTES = 8 * 1024 * 1024;
  if (
    file.size <= SMALL_DECODE_LIMIT_BYTES &&
    typeof window !== 'undefined' &&
    typeof AudioContext !== 'undefined'
  ) {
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
      // Ignore decode failure for unsupported codec
    } finally {
      if (ctx) {
        await ctx.close().catch(() => {});
      }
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
  fileSha256?: string;
  category?: string;
  tags?: string[];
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
    fileSha256: params.fileSha256,
    category: params.category || 'my-audio',
    tags: Array.isArray(params.tags)
      ? params.tags.map(t => t.trim().toLowerCase()).filter(Boolean).slice(0, 12)
      : [],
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

