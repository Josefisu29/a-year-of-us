import type { AudioAsset, AudioLicence } from '../../types/soundStudio';
import { sanitizeAudioFileName } from './audioMetadataService';
import type { WavWorkerRequest, WavWorkerResponse } from './wavEncoderWorker';

export const MAX_LOCAL_VIDEO_EXTRACT_BYTES = 60 * 1024 * 1024; // 60 MB

export const SUPPORTED_LOCAL_VIDEO_MIMES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-m4v',
  'video/x-matroska',
] as const;

export type LocalExtractFormat = 'wav' | 'mp3' | 'm4a';

export interface ExtractionStatusInfo {
  browserNativeAvailable: boolean;
  ffmpegServerAvailable: boolean;
  ffmpegVersion?: string;
  maxVideoMb: number;
  supportedVideoFormats: string[];
  supportedOutputFormats: LocalExtractFormat[];
}

export async function fetchExtractionCapabilities(): Promise<ExtractionStatusInfo> {
  const browserNativeAvailable = typeof window !== 'undefined' && typeof AudioContext !== 'undefined';
  try {
    const res = await fetch('/api/audio/extract/status');
    if (res.ok) {
      const data = (await res.json()) as {
        available?: boolean;
        version?: string;
        maxVideoMb?: number;
        supportedVideoFormats?: string[];
        supportedOutputFormats?: LocalExtractFormat[];
      };
      return {
        browserNativeAvailable,
        ffmpegServerAvailable: Boolean(data.available),
        ffmpegVersion: data.version,
        maxVideoMb: data.maxVideoMb ?? 60,
        supportedVideoFormats: data.supportedVideoFormats ?? ['MP4', 'MOV', 'WebM', 'M4V', 'MKV'],
        supportedOutputFormats: data.supportedOutputFormats ?? ['mp3', 'wav', 'm4a'],
      };
    }
  } catch {
    // Offline or local-only mode: browser-native extraction still works
  }
  return {
    browserNativeAvailable,
    ffmpegServerAvailable: false,
    maxVideoMb: 60,
    supportedVideoFormats: ['MP4', 'WebM', 'MOV'],
    supportedOutputFormats: ['wav'],
  };
}

export function validateLocalVideoFile(file: File): { valid: boolean; mimeType: string; error?: string } {
  if (!file || file.size === 0) {
    return { valid: false, mimeType: '', error: 'The selected video file is empty.' };
  }
  if (file.size > MAX_LOCAL_VIDEO_EXTRACT_BYTES) {
    return {
      valid: false,
      mimeType: file.type,
      error: `Video files must be ${Math.round(MAX_LOCAL_VIDEO_EXTRACT_BYTES / (1024 * 1024))} MB or smaller. For larger files, use a desktop audio tool and import the resulting MP3/WAV.`,
    };
  }
  const lowerType = (file.type || '').toLowerCase().split(';')[0].trim();
  const ext = file.name.toLowerCase().split('.').pop() || '';
  const inferred = SUPPORTED_LOCAL_VIDEO_MIMES.includes(lowerType as (typeof SUPPORTED_LOCAL_VIDEO_MIMES)[number])
    ? lowerType
    : ext === 'mp4'
      ? 'video/mp4'
      : ext === 'webm'
        ? 'video/webm'
        : ext === 'mov'
          ? 'video/quicktime'
          : ext === 'm4v'
            ? 'video/x-m4v'
            : ext === 'mkv'
              ? 'video/x-matroska'
              : '';

  if (!inferred) {
    return {
      valid: false,
      mimeType: lowerType,
      error: 'Unsupported video container. Select an MP4, WebM, MOV, M4V, or MKV file from your device.',
    };
  }
  return { valid: true, mimeType: inferred };
}

/**
 * Runs stereo WAV encoding/trimming inside a dedicated Web Worker so heavy PCM processing
 * never blocks the main UI thread.
 */
export async function encodeAudioInWorker(params: {
  audioBuffer: AudioBuffer;
  trimStartSec?: number;
  trimEndSec?: number;
  volume?: number;
  fadeInSec?: number;
  fadeOutSec?: number;
}): Promise<{ blob: Blob; durationSec: number; sampleRate: number; channels: 2 }> {
  const sampleRate = params.audioBuffer.sampleRate;
  const left = new Float32Array(params.audioBuffer.getChannelData(0));
  const right = params.audioBuffer.numberOfChannels > 1
    ? new Float32Array(params.audioBuffer.getChannelData(1))
    : new Float32Array(left);

  if (typeof Worker === 'undefined') {
    throw new Error('Web Workers are unavailable in this browser environment.');
  }

  const worker = new Worker(new URL('./wavEncoderWorker.ts', import.meta.url), { type: 'module' });
  const reqId = `wav-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  try {
    const result = await new Promise<WavWorkerResponse>((resolve, reject) => {
      worker.onmessage = (event: MessageEvent<WavWorkerResponse>) => {
        if (event.data?.id === reqId) resolve(event.data);
      };
      worker.onerror = err => reject(new Error(err.message || 'Audio worker failed.'));
      const payload: WavWorkerRequest = {
        id: reqId,
        sampleRate,
        left,
        right,
        trimStartSec: params.trimStartSec ?? 0,
        trimEndSec: params.trimEndSec ?? 0,
        volume: params.volume ?? 1,
        fadeInSec: params.fadeInSec ?? 0,
        fadeOutSec: params.fadeOutSec ?? 0,
      };
      worker.postMessage(payload, [left.buffer, right.buffer]);
    });

    if (!result.ok || !result.wavBuffer) {
      throw new Error(result.error || 'Could not encode WAV audio.');
    }

    return {
      blob: new Blob([result.wavBuffer], { type: 'audio/wav' }),
      durationSec: result.durationSec || params.audioBuffer.duration,
      sampleRate,
      channels: 2,
    };
  } finally {
    worker.terminate();
  }
}

/**
 * Trims and shapes any audio Blob (licensed, AI-imported, or personal) inside a Web Worker.
 */
export async function exportTrimmedAudioBlob(params: {
  sourceBlob: Blob;
  trimStartSec: number;
  trimEndSec: number;
  volume: number;
  fadeInSec: number;
  fadeOutSec: number;
}): Promise<{ blob: Blob; durationSec: number; sampleRate: number; channels: 2 }> {
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') {
    throw new Error('Web Audio API is required to trim and export audio.');
  }
  const ctx = new AudioContext();
  try {
    const decoded = await ctx.decodeAudioData(await params.sourceBlob.arrayBuffer());
    return await encodeAudioInWorker({
      audioBuffer: decoded,
      trimStartSec: params.trimStartSec,
      trimEndSec: params.trimEndSec,
      volume: params.volume,
      fadeInSec: params.fadeInSec,
      fadeOutSec: params.fadeOutSec,
    });
  } finally {
    await ctx.close().catch(() => {});
  }
}

/**
 * Extracts audio from an explicitly user-selected local video file.
 * - Uses 100% browser-local Web Audio + Web Worker when outputFormat === 'wav' and the browser can decode the container.
 * - Uses local open-source FFmpeg (/api/audio/extract-from-video) for MP3/M4A or containers the browser cannot decode natively.
 * - Never accepts URLs or YouTube videos.
 */
export async function extractAudioFromLocalVideo(params: {
  file: File;
  outputFormat: LocalExtractFormat;
  rightsConfirmed: boolean;
  onProgress?: (stage: string) => void;
}): Promise<{
  blob: Blob;
  mimeType: string;
  fileName: string;
  durationSec: number;
  sampleRate: number;
  channels: number;
  engineUsed: 'browser-web-audio-worker' | 'local-ffmpeg';
}> {
  if (!params.rightsConfirmed) {
    throw new Error('Please confirm that you own or hold permission to extract audio from this video file.');
  }
  const check = validateLocalVideoFile(params.file);
  if (!check.valid) {
    throw new Error(check.error || 'Invalid video file.');
  }

  const baseName = sanitizeAudioFileName(params.file.name).replace(/\.[^.]+$/, '') || 'extracted-audio';

  // Fast, 100% browser-local path for WAV output when Web Audio can decode the local video container
  if (params.outputFormat === 'wav' && typeof window !== 'undefined' && typeof AudioContext !== 'undefined') {
    params.onProgress?.('Decoding video audio locally in browser…');
    const ctx = new AudioContext();
    try {
      const arrayBuf = await params.file.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuf);
      params.onProgress?.('Encoding stereo WAV inside Web Worker…');
      const encoded = await encodeAudioInWorker({ audioBuffer: decoded });
      return {
        blob: encoded.blob,
        mimeType: 'audio/wav',
        fileName: `${baseName} (Extracted).wav`,
        durationSec: encoded.durationSec,
        sampleRate: encoded.sampleRate,
        channels: encoded.channels,
        engineUsed: 'browser-web-audio-worker',
      };
    } catch {
      // Browser couldn't decode this container natively; fall through to local FFmpeg
    } finally {
      await ctx.close().catch(() => {});
    }
  }

  params.onProgress?.(`Extracting ${params.outputFormat.toUpperCase()} audio with open-source FFmpeg…`);
  const res = await fetch('/api/audio/extract-from-video', {
    method: 'POST',
    headers: {
      'Content-Type': check.mimeType,
      'x-video-mime': check.mimeType,
      'x-video-name': encodeURIComponent(params.file.name),
      'x-output-format': params.outputFormat,
      'x-rights-confirmed': 'true',
    },
    body: params.file,
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Audio extraction failed (HTTP ${res.status}).`);
  }

  const blob = await res.blob();
  const durationSec = Number(res.headers.get('X-Extracted-Duration') || 0);
  const sampleRate = Number(res.headers.get('X-Extracted-Sample-Rate') || 44100);
  const channels = Number(res.headers.get('X-Extracted-Channels') || 2);
  const headerFileName = res.headers.get('X-Extracted-Filename');
  const fileName = headerFileName ? decodeURIComponent(headerFileName) : `${baseName} (Extracted).${params.outputFormat}`;

  return {
    blob,
    mimeType: blob.type || (params.outputFormat === 'wav' ? 'audio/wav' : params.outputFormat === 'm4a' ? 'audio/mp4' : 'audio/mpeg'),
    fileName,
    durationSec,
    sampleRate,
    channels,
    engineUsed: 'local-ffmpeg',
  };
}

export function createExtractedAudioAsset(params: {
  id: string;
  mediaBlobId: string;
  sourceVideoName: string;
  outputFileName: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  sampleRate?: number;
  channels?: number;
  engineUsed: 'browser-web-audio-worker' | 'local-ffmpeg';
  userRightsConfirmed: boolean;
}): AudioAsset {
  const safeFileName = sanitizeAudioFileName(params.outputFileName);
  const title = safeFileName.replace(/\.[^.]+$/, '').trim().slice(0, 120) || 'Extracted Video Audio';
  const now = new Date().toISOString();

  const licence: AudioLicence = {
    licenceId: `extracted-audio-${params.id}`,
    licenceName: 'User-Owned Local Video Extraction',
    provider: params.engineUsed === 'browser-web-audio-worker'
      ? 'Local Browser Extraction (Web Audio Worker)'
      : 'Local Open-Source FFmpeg Extraction',
    assetType: 'extracted-audio',
    reference: `EXTRACTED-${params.id.slice(-8).toUpperCase()}`,
    permittedTerritories: ['GLOBAL'],
    validFrom: now.slice(0, 10),
    summary: params.userRightsConfirmed
      ? `Audio extracted from user-supplied local video "${sanitizeAudioFileName(params.sourceVideoName)}". Stored privately in IndexedDB. User rights confirmation does not prove third-party copyright ownership.`
      : `Audio extracted from "${sanitizeAudioFileName(params.sourceVideoName)}". Rights confirmation pending before Wrapped story export.`,
    rights: {
      websitePlayback: true,
      audiovisualSync: params.userRightsConfirmed,
      download: true,
      socialSharing: params.userRightsConfirmed,
      userGeneratedExport: params.userRightsConfirmed,
      commercialUse: false,
      modificationPermitted: true,
      inAppDistribution: false,
      offlineUse: true,
      attributionRequired: false,
      commercialRestrictions: 'Local personal video extraction; user is responsible for ensuring rights to the source video.',
      explicitContent: false,
      verificationStatus: params.userRightsConfirmed ? 'user-declared' : 'pending',
      lifecycleState: params.userRightsConfirmed ? 'approved' : 'pending',
    },
  };

  return {
    id: params.id,
    mediaBlobId: params.mediaBlobId,
    title,
    artist: 'Extracted from My Video',
    fileName: safeFileName,
    mimeType: params.mimeType,
    sizeBytes: params.sizeBytes,
    durationSec: params.durationSec,
    sampleRate: params.sampleRate,
    channels: params.channels,
    createdAt: now,
    source: 'extracted-local',
    originLabel: params.engineUsed === 'browser-web-audio-worker' ? 'Browser Worker Extraction' : 'Open-Source FFmpeg Extraction',
    privateLocalOnly: true,
    userRightsConfirmed: params.userRightsConfirmed,
    userRightsConfirmedAt: params.userRightsConfirmed ? now : undefined,
    licence,
    notes: `Extracted from local video: ${sanitizeAudioFileName(params.sourceVideoName)}`,
  };
}
