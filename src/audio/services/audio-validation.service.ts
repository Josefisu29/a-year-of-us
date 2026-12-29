import type { AudioPlaybackCapability } from '../contracts/audio.types';
import { checkBrowserAudioPlaybackSupport, hasExpectedAudioSignature } from '../../lib/mediaStore';
import {
  ALLOWED_AUDIO_MIME_TYPES,
  MAX_USER_AUDIO_BYTES,
  inferAudioMimeFromName,
} from '../../lib/sound/audioMetadataService';

export interface AudioFileValidationResult {
  valid: boolean;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  playbackCapability: AudioPlaybackCapability;
  warning?: string;
  error?: string;
}

export const SUPPORTED_IMPORT_FORMAT_SPECS: Array<{
  extension: string;
  label: string;
  mimeType: string;
  notes: string;
}> = [
  { extension: 'mp3', label: 'MP3', mimeType: 'audio/mpeg', notes: 'Universal playback across desktop and mobile browsers.' },
  { extension: 'wav', label: 'WAV', mimeType: 'audio/wav', notes: 'Uncompressed PCM stereo; best for lossless editing and SFX.' },
  { extension: 'm4a', label: 'M4A', mimeType: 'audio/mp4', notes: 'Compact AAC container supported on macOS, iOS, Windows, and Android.' },
  { extension: 'aac', label: 'AAC', mimeType: 'audio/aac', notes: 'High-efficiency compressed audio stream.' },
  { extension: 'ogg', label: 'OGG', mimeType: 'audio/ogg', notes: 'Open container (Vorbis/Opus); note limited native support on older Safari.' },
  { extension: 'opus', label: 'OPUS', mimeType: 'audio/opus', notes: 'Modern low-bitrate open audio codec.' },
  { extension: 'flac', label: 'FLAC', mimeType: 'audio/flac', notes: 'Lossless compressed audio; larger file sizes.' },
  { extension: 'webm', label: 'WebM Audio', mimeType: 'audio/webm', notes: 'Web-native Opus/Vorbis container.' },
];

export async function computeBlobSha256Hex(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', buf);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  }
  // Deterministic fallback hash only if SubtleCrypto is unavailable in a restricted context
  const bytes = new Uint8Array(buf);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i += 1) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= bytes[i] + ((i & 0xff) << 1);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}-${bytes.length.toString(16)}`;
}

export function getBrowserAudioFormatCapabilities(): AudioPlaybackCapability[] {
  return SUPPORTED_IMPORT_FORMAT_SPECS.map(spec => {
    const support = checkBrowserAudioPlaybackSupport(spec.mimeType, `sample.${spec.extension}`);
    return {
      mimeType: spec.mimeType,
      extension: spec.extension,
      playable: support.playable,
      confidence: support.confidence,
      note: support.note || spec.notes,
    };
  });
}

export async function validateLocalAudioFile(
  file: File,
  options?: { maxBytes?: number }
): Promise<AudioFileValidationResult> {
  const limitBytes = options?.maxBytes ?? MAX_USER_AUDIO_BYTES;
  const extension = (file?.name || '').toLowerCase().split('.').pop() || '';
  if (!file || file.size === 0) {
    return {
      valid: false,
      mimeType: '',
      extension,
      sizeBytes: 0,
      playbackCapability: { mimeType: '', extension, playable: false, confidence: 'none' },
      error: 'The selected audio file is empty.',
    };
  }
  if (file.size > limitBytes) {
    return {
      valid: false,
      mimeType: file.type || '',
      extension,
      sizeBytes: file.size,
      playbackCapability: { mimeType: file.type || '', extension, playable: false, confidence: 'none' },
      error: `Audio files must be ${Math.round(limitBytes / (1024 * 1024))} MB or smaller.`,
    };
  }
  if (extension === 'mid' || extension === 'midi' || file.type === 'audio/midi' || file.type === 'audio/x-midi') {
    return {
      valid: false,
      mimeType: 'audio/midi',
      extension,
      sizeBytes: file.size,
      playbackCapability: {
        mimeType: 'audio/midi',
        extension,
        playable: false,
        confidence: 'none',
        note: 'MIDI files are not recorded audio and cannot be played directly.',
      },
      error: 'MIDI files cannot be imported as playable audio. Please export your MIDI track as WAV or MP3 first.',
    };
  }

  const mimeType = inferAudioMimeFromName(file.name, file.type);
  if (!ALLOWED_AUDIO_MIME_TYPES.includes(mimeType as (typeof ALLOWED_AUDIO_MIME_TYPES)[number])) {
    return {
      valid: false,
      mimeType,
      extension,
      sizeBytes: file.size,
      playbackCapability: { mimeType, extension, playable: false, confidence: 'none' },
      error: 'Unsupported audio format. Choose MP3, WAV, M4A, AAC, OGG, OPUS, FLAC, or WebM audio.',
    };
  }

  const signatureOk = await hasExpectedAudioSignature(file, mimeType);
  if (!signatureOk) {
    return {
      valid: false,
      mimeType,
      extension,
      sizeBytes: file.size,
      playbackCapability: { mimeType, extension, playable: false, confidence: 'none' },
      error: 'File header does not match a valid audio container. Import blocked for safety.',
    };
  }

  const support = checkBrowserAudioPlaybackSupport(mimeType, file.name);
  const playbackCapability: AudioPlaybackCapability = {
    mimeType,
    extension,
    playable: support.playable,
    confidence: support.confidence,
    note: support.note,
  };
  if (!support.playable) {
    return {
      valid: false,
      mimeType,
      extension,
      sizeBytes: file.size,
      playbackCapability,
      error: support.note || 'This browser cannot decode the selected audio format.',
    };
  }

  return {
    valid: true,
    mimeType,
    extension,
    sizeBytes: file.size,
    playbackCapability,
    warning: support.confidence === 'maybe'
      ? 'This format has partial browser support. Preview playback before attaching to a Wrapped export.'
      : undefined,
  };
}
