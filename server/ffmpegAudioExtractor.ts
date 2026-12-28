import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { SlidingWindowRateLimiter } from './musicDiscoveryService.ts';

const execFileAsync = promisify(execFile);

export const MAX_EXTRACT_VIDEO_BYTES = 60 * 1024 * 1024; // 60 MB
export const MAX_EXTRACT_DURATION_SEC = 20 * 60; // 20 minutes

export const ALLOWED_VIDEO_MIME_TYPES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-m4v',
  'video/x-matroska',
] as const;

export type ExtractAudioFormat = 'mp3' | 'wav' | 'm4a';

export interface VideoAudioProbeInfo {
  hasAudioStream: boolean;
  codecName?: string;
  durationSec: number;
  sampleRate?: number;
  channels?: number;
}

export interface ExtractedAudioResult {
  buffer: Buffer;
  mimeType: string;
  fileExtension: ExtractAudioFormat;
  outputFileName: string;
  durationSec: number;
  sampleRate: number;
  channels: number;
  sourceCodec?: string;
}

/**
 * Validates binary file-header magic bytes for supported user video containers.
 * Rejects spoofed/renamed non-video files before invoking ffprobe or ffmpeg.
 */
export function hasExpectedVideoMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (!buffer || buffer.length < 12) return false;
  const normalized = mimeType.toLowerCase().trim();

  // MP4 / QuickTime MOV / M4V ISO BMFF container: "ftyp" at byte offset 4 (or QuickTime "moov"/"wide"/"mdat")
  if (normalized === 'video/mp4' || normalized === 'video/quicktime' || normalized === 'video/x-m4v') {
    const box = buffer.subarray(4, 8).toString('ascii');
    return box === 'ftyp' || box === 'moov' || box === 'wide' || box === 'mdat' || box === 'free';
  }

  // WebM / Matroska EBML header: 0x1A 0x45 0xDF 0xA3
  if (normalized === 'video/webm' || normalized === 'video/x-matroska') {
    return buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
  }

  return false;
}

export function normalizeVideoMimeType(fileName: string, providedMime?: string): string {
  const mime = (providedMime || '').toLowerCase().split(';')[0].trim();
  if (ALLOWED_VIDEO_MIME_TYPES.includes(mime as (typeof ALLOWED_VIDEO_MIME_TYPES)[number])) {
    return mime;
  }
  const ext = fileName.toLowerCase().split('.').pop() || '';
  switch (ext) {
    case 'mp4': return 'video/mp4';
    case 'mov': return 'video/quicktime';
    case 'm4v': return 'video/x-m4v';
    case 'webm': return 'video/webm';
    case 'mkv': return 'video/x-matroska';
    default: return mime;
  }
}

export function sanitizeBaseName(fileName: string): string {
  const stem = String(fileName || 'extracted-audio')
    .replace(/^.*[\\/]/, '')
    .replace(/\.[^.]+$/, '')
    .replace(/[^A-Za-z0-9 _-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return stem || 'extracted-audio';
}

export class FfmpegAudioExtractor {
  readonly rateLimiter: SlidingWindowRateLimiter;
  private availabilityCache: { available: boolean; version?: string; checkedAt: number } | null = null;

  constructor(options?: { rateLimiter?: SlidingWindowRateLimiter }) {
    this.rateLimiter = options?.rateLimiter ?? new SlidingWindowRateLimiter(12, 15 * 60 * 1000);
  }

  async getStatus(): Promise<{
    available: boolean;
    version?: string;
    maxVideoMb: number;
    supportedVideoFormats: readonly string[];
    supportedOutputFormats: ExtractAudioFormat[];
    localOnlyNotice: string;
  }> {
    const now = Date.now();
    if (!this.availabilityCache || now - this.availabilityCache.checkedAt > 5 * 60 * 1000) {
      try {
        const { stdout } = await execFileAsync('ffmpeg', ['-version'], { timeout: 5000 });
        const firstLine = (stdout || '').split('\n')[0]?.trim();
        await execFileAsync('ffprobe', ['-version'], { timeout: 5000 });
        this.availabilityCache = { available: true, version: firstLine, checkedAt: now };
      } catch {
        this.availabilityCache = { available: false, checkedAt: now };
      }
    }

    return {
      available: this.availabilityCache.available,
      version: this.availabilityCache.version,
      maxVideoMb: Math.round(MAX_EXTRACT_VIDEO_BYTES / (1024 * 1024)),
      supportedVideoFormats: ['MP4', 'MOV', 'WebM', 'M4V', 'MKV'],
      supportedOutputFormats: ['mp3', 'wav', 'm4a'],
      localOnlyNotice: 'Accepts only your own uploaded video files. Temporary server buffers are deleted immediately after extraction and the resulting audio is stored privately in your local browser library. YouTube URLs are never downloaded or extracted.',
    };
  }

  private async probeAudioStream(inputPath: string): Promise<VideoAudioProbeInfo> {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v', 'error',
        '-select_streams', 'a:0',
        '-show_entries', 'stream=codec_name,channels,sample_rate,duration:format=duration',
        '-of', 'json',
        inputPath,
      ],
      { timeout: 15_000, maxBuffer: 1024 * 1024 }
    );

    const parsed = JSON.parse(stdout || '{}') as {
      streams?: Array<{
        codec_name?: string;
        channels?: number;
        sample_rate?: string;
        duration?: string;
      }>;
      format?: { duration?: string };
    };

    const audioStream = Array.isArray(parsed.streams) ? parsed.streams[0] : undefined;
    if (!audioStream) {
      return { hasAudioStream: false, durationSec: 0 };
    }
    const durationRaw = Number(audioStream.duration || parsed.format?.duration || 0);
    const sampleRateNum = Number(audioStream.sample_rate || 44100);
    return {
      hasAudioStream: true,
      codecName: audioStream.codec_name,
      durationSec: Number.isFinite(durationRaw) && durationRaw > 0 ? Math.round(durationRaw * 10) / 10 : 0,
      sampleRate: Number.isFinite(sampleRateNum) ? sampleRateNum : 44100,
      channels: Number(audioStream.channels) || 2,
    };
  }

  async extractAudioFromVideo(params: {
    buffer: Buffer;
    fileName: string;
    mimeType: string;
    outputFormat: ExtractAudioFormat;
    rightsConfirmed: boolean;
  }): Promise<ExtractedAudioResult> {
    if (!params.rightsConfirmed) {
      throw Object.assign(
        new Error('You must confirm that you own or hold permission to extract audio from this video file.'),
        { statusCode: 400, code: 'RIGHTS_CONFIRMATION_REQUIRED' }
      );
    }

    if (!params.buffer || params.buffer.length === 0) {
      throw Object.assign(new Error('Uploaded video file is empty.'), { statusCode: 400, code: 'EMPTY_VIDEO' });
    }
    if (params.buffer.length > MAX_EXTRACT_VIDEO_BYTES) {
      throw Object.assign(
        new Error(`Video file exceeds the ${Math.round(MAX_EXTRACT_VIDEO_BYTES / (1024 * 1024))} MB limit for audio extraction.`),
        { statusCode: 413, code: 'VIDEO_TOO_LARGE' }
      );
    }

    const normalizedMime = normalizeVideoMimeType(params.fileName, params.mimeType);
    if (!ALLOWED_VIDEO_MIME_TYPES.includes(normalizedMime as (typeof ALLOWED_VIDEO_MIME_TYPES)[number])) {
      throw Object.assign(
        new Error('Unsupported video format. Please upload an MP4, MOV, WebM, M4V, or MKV file from your device.'),
        { statusCode: 400, code: 'UNSUPPORTED_VIDEO_MIME' }
      );
    }

    if (!hasExpectedVideoMagicBytes(params.buffer, normalizedMime)) {
      throw Object.assign(
        new Error('File contents do not match a valid video container signature. Extraction rejected for safety.'),
        { statusCode: 400, code: 'INVALID_VIDEO_SIGNATURE' }
      );
    }

    const format: ExtractAudioFormat = params.outputFormat === 'wav' || params.outputFormat === 'm4a'
      ? params.outputFormat
      : 'mp3';

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ayou-ff-'));
    const inputExt = normalizedMime === 'video/webm' ? 'webm' : normalizedMime === 'video/x-matroska' ? 'mkv' : 'mp4';
    const inputPath = path.join(tmpDir, `input.${inputExt}`);
    const outputPath = path.join(tmpDir, `output.${format}`);

    try {
      await fs.writeFile(inputPath, params.buffer);

      const probe = await this.probeAudioStream(inputPath);
      if (!probe.hasAudioStream) {
        throw Object.assign(
          new Error('This video file does not contain an audio stream to extract.'),
          { statusCode: 422, code: 'NO_AUDIO_STREAM' }
        );
      }
      if (probe.durationSec > MAX_EXTRACT_DURATION_SEC) {
        throw Object.assign(
          new Error('Video duration exceeds the 20-minute ceiling for in-app audio extraction.'),
          { statusCode: 400, code: 'VIDEO_TOO_LONG' }
        );
      }

      const codecArgs = format === 'wav'
        ? ['-c:a', 'pcm_s16le']
        : format === 'm4a'
          ? ['-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart']
          : ['-c:a', 'libmp3lame', '-q:a', '2'];

      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-hide_banner',
          '-loglevel', 'error',
          '-i', inputPath,
          '-vn',
          '-map', '0:a:0',
          '-ac', '2',
          '-ar', '44100',
          ...codecArgs,
          outputPath,
        ],
        { timeout: 60_000, maxBuffer: 1024 * 1024 }
      );

      const outBuffer = await fs.readFile(outputPath);
      if (outBuffer.length < 64) {
        throw Object.assign(new Error('FFmpeg produced an empty audio file.'), { statusCode: 500, code: 'EXTRACTION_EMPTY' });
      }

      const mimeType = format === 'wav'
        ? 'audio/wav'
        : format === 'm4a'
          ? 'audio/mp4'
          : 'audio/mpeg';

      const base = sanitizeBaseName(params.fileName);
      return {
        buffer: outBuffer,
        mimeType,
        fileExtension: format,
        outputFileName: `${base} (Extracted).${format}`,
        durationSec: probe.durationSec,
        sampleRate: 44100,
        channels: 2,
        sourceCodec: probe.codecName,
      };
    } catch (error) {
      if ((error as { statusCode?: number })?.statusCode) {
        throw error;
      }
      throw Object.assign(
        new Error('Could not extract audio from this video file. Ensure the file is a valid uncorrupted video with an audio track.'),
        { statusCode: 422, code: 'FFMPEG_EXTRACTION_FAILED' }
      );
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  /**
   * Transforms an already-validated audio buffer (from an authorised open-licence
   * download or a user-selected local audio file) into a Wrapped-ready format
   * (stereo 44.1 kHz MP3, WAV, or M4A) with optional EBU R128 loudness normalization
   * and snippet trim + smooth fade-out. Never accepts URLs.
   */
  async transformAudioForWrap(params: {
    buffer: Buffer;
    fileName: string;
    mimeType?: string;
    targetFormat?: ExtractAudioFormat;
    normalizeLoudness?: boolean;
    trimDurationSec?: number;
    fadeOutSec?: number;
  }): Promise<
    ExtractedAudioResult & {
      originalFormat: string;
      normalized: boolean;
      trimmed: boolean;
      originalSizeBytes: number;
    }
  > {
    if (!params.buffer || params.buffer.length < 12) {
      throw Object.assign(new Error('Audio buffer is empty or too small to transform.'), {
        statusCode: 400,
        code: 'EMPTY_AUDIO',
      });
    }
    if (params.buffer.length > 30 * 1024 * 1024) {
      throw Object.assign(new Error('Audio file exceeds the 30 MB limit for Wrapped transformation.'), {
        statusCode: 413,
        code: 'AUDIO_TOO_LARGE',
      });
    }

    const headAscii = params.buffer.subarray(0, 64).toString('utf8').trim().toLowerCase();
    const isTextDoc =
      headAscii.startsWith('<!doctype') ||
      headAscii.startsWith('<html') ||
      headAscii.startsWith('<svg') ||
      headAscii.startsWith('<?xml') ||
      headAscii.startsWith('{');
    if (isTextDoc) {
      throw Object.assign(new Error('File does not contain valid binary audio data.'), {
        statusCode: 400,
        code: 'INVALID_AUDIO_SIGNATURE',
      });
    }

    const format: ExtractAudioFormat =
      params.targetFormat === 'wav' || params.targetFormat === 'm4a' ? params.targetFormat : 'mp3';
    const normalize = params.normalizeLoudness !== false;
    const requestedTrim =
      typeof params.trimDurationSec === 'number' && Number.isFinite(params.trimDurationSec) && params.trimDurationSec > 0
        ? Math.max(3, Math.min(MAX_EXTRACT_DURATION_SEC, params.trimDurationSec))
        : undefined;

    const extFromName = (params.fileName.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const safeInputExt = ['mp3', 'wav', 'ogg', 'oga', 'opus', 'flac', 'm4a', 'aac', 'webm'].includes(extFromName)
      ? extFromName
      : 'bin';

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ayou-wrap-'));
    const inputPath = path.join(tmpDir, `source.${safeInputExt}`);
    const outputPath = path.join(tmpDir, `wrapped.${format}`);

    try {
      await fs.writeFile(inputPath, params.buffer);

      const probe = await this.probeAudioStream(inputPath);
      if (!probe.hasAudioStream) {
        throw Object.assign(new Error('The selected file does not contain a readable audio stream.'), {
          statusCode: 422,
          code: 'NO_AUDIO_STREAM',
        });
      }
      if (probe.durationSec > MAX_EXTRACT_DURATION_SEC) {
        throw Object.assign(new Error('Audio duration exceeds the 20-minute ceiling for in-app transformation.'), {
          statusCode: 400,
          code: 'AUDIO_TOO_LONG',
        });
      }

      const willTrim = Boolean(requestedTrim && probe.durationSec > 0 && probe.durationSec > requestedTrim);
      const effectiveDuration = willTrim && requestedTrim ? requestedTrim : probe.durationSec;

      const filters: string[] = [];
      if (normalize) {
        filters.push('loudnorm=I=-16:TP=-1.5:LRA=11');
      }
      if (willTrim && requestedTrim) {
        const fadeDur = Math.max(0.5, Math.min(params.fadeOutSec ?? 2.0, requestedTrim * 0.25));
        const fadeStart = Math.max(0, requestedTrim - fadeDur);
        filters.push(`afade=t=out:st=${fadeStart.toFixed(2)}:d=${fadeDur.toFixed(2)}`);
      }

      const codecArgs =
        format === 'wav'
          ? ['-c:a', 'pcm_s16le']
          : format === 'm4a'
            ? ['-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart']
            : ['-c:a', 'libmp3lame', '-b:a', '192k'];

      const ffArgs = [
        '-y',
        '-hide_banner',
        '-loglevel', 'error',
        '-i', inputPath,
        '-vn',
        '-map', '0:a:0',
        ...(willTrim && requestedTrim ? ['-t', requestedTrim.toFixed(2)] : []),
        ...(filters.length > 0 ? ['-af', filters.join(',')] : []),
        '-ac', '2',
        '-ar', '44100',
        ...codecArgs,
        outputPath,
      ];

      await execFileAsync('ffmpeg', ffArgs, { timeout: 60_000, maxBuffer: 1024 * 1024 });

      const outBuffer = await fs.readFile(outputPath);
      if (outBuffer.length < 64) {
        throw Object.assign(new Error('FFmpeg produced an empty audio file.'), {
          statusCode: 500,
          code: 'TRANSFORM_EMPTY',
        });
      }

      const outProbe = await this.probeAudioStream(outputPath).catch(() => ({
        hasAudioStream: true,
        durationSec: effectiveDuration,
        sampleRate: 44100,
        channels: 2,
      }));

      const mimeType = format === 'wav' ? 'audio/wav' : format === 'm4a' ? 'audio/mp4' : 'audio/mpeg';
      const base = sanitizeBaseName(params.fileName);

      return {
        buffer: outBuffer,
        mimeType,
        fileExtension: format,
        outputFileName: `${base}.${format}`,
        durationSec: outProbe.durationSec || effectiveDuration || probe.durationSec,
        sampleRate: 44100,
        channels: 2,
        sourceCodec: probe.codecName,
        originalFormat: (probe.codecName || safeInputExt || 'audio').toUpperCase(),
        normalized: normalize,
        trimmed: willTrim,
        originalSizeBytes: params.buffer.length,
      };
    } catch (error) {
      if ((error as { statusCode?: number })?.statusCode) {
        throw error;
      }
      throw Object.assign(
        new Error('Could not transform this audio file into a Wrapped-ready format.'),
        { statusCode: 422, code: 'FFMPEG_TRANSFORM_FAILED' }
      );
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}
