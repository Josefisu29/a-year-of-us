import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import type { AudioTrackConfig, MediaAsset, VideoEditConfig, WrappedProject, WrappedScene } from '../data/seed';
import type { AudioAsset } from '../types/soundStudio';
import { getWrappedPalette } from '../data/wrappedTemplates';
import { getMediaBlob } from './mediaStore';
import { renderVerifiedAudioMixBuffer } from './sound/audioExportAdapter';

export type ExportAspectRatio = '9:16' | '16:9' | '1:1';
export type ExportQuality = '720p' | '1080p';
export type ExportFps = 24 | 30;
export type ExportFormatPreference = 'mp4' | 'webm';

export type VideoExportCapabilities = {
  supportsWebCodecsMp4: boolean;
  supportsAacAudio: boolean;
  supportsWebmFallback: boolean;
  h264Codec: string;
  reason?: string;
};

export type RenderProgress = {
  phase: 'preparing' | 'rendering' | 'muxing' | 'complete';
  percent: number;
  currentFrame: number;
  totalFrames: number;
  sceneTitle: string;
};

export type RenderedVideoOutput = {
  blob: Blob;
  mimeType: 'video/mp4' | 'video/webm';
  extension: 'mp4' | 'webm';
  width: number;
  height: number;
  fps: ExportFps;
  durationSec: number;
  codecLabel: string;
  audioIncluded: boolean;
  warnings?: string[];
};

const MAX_VIDEO_QUEUE_SIZE = 4;
const MAX_AUDIO_QUEUE_SIZE = 8;
const MAX_SAFE_DURATION_SEC = 300; // 5 min safe browser RAM limit
const MEDIA_LOAD_TIMEOUT_MS = 10_000;
const VIDEO_SEEK_TIMEOUT_MS = 250;

export function getExportDimensions(aspectRatio: ExportAspectRatio, quality: ExportQuality): { width: number; height: number } {
  const high = quality === '1080p';
  const raw =
    aspectRatio === '9:16'
      ? high ? { width: 1080, height: 1920 } : { width: 720, height: 1280 }
      : aspectRatio === '1:1'
        ? high ? { width: 1080, height: 1080 } : { width: 720, height: 720 }
        : high ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
  // H.264 requires even pixel dimensions
  return {
    width: raw.width - (raw.width % 2),
    height: raw.height - (raw.height % 2),
  };
}

export function estimateRenderSizeMb(durationSec: number, quality: ExportQuality, fps: ExportFps): number {
  const bitrateBps = (quality === '1080p' ? 4_800_000 : 2_600_000) * (fps / 30);
  const bytes = (bitrateBps / 8) * Math.max(1, durationSec);
  return Math.max(0.2, Math.round((bytes / (1024 * 1024)) * 10) / 10);
}

export async function pickSupportedH264Codec(
  width: number,
  height: number,
  bitrate: number,
  fps: ExportFps
): Promise<string> {
  if (typeof VideoEncoder === 'undefined') return '';
  // Order profiles so Level 4.2 / 4.0 cover 1080p cleanly and Level 3.1 covers 720p
  const candidateCodecs =
    width * height > 1280 * 720
      ? ['avc1.64002a', 'avc1.4d002a', 'avc1.42002a', 'avc1.640028', 'avc1.4d0028']
      : ['avc1.42002a', 'avc1.4d002a', 'avc1.42001f', 'avc1.640028'];

  for (const codec of candidateCodecs) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
      });
      if (support.supported) return codec;
    } catch {
      // try next profile
    }
  }
  return '';
}

async function checkAacSupport(sampleRate: number): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return false;
  try {
    const audioCheck = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      numberOfChannels: 2,
      sampleRate,
      bitrate: 128_000,
    });
    return Boolean(audioCheck.supported);
  } catch {
    return false;
  }
}

export async function detectVideoExportCapabilities(
  target?: { width: number; height: number; fps: ExportFps }
): Promise<VideoExportCapabilities> {
  const hasMediaRecorder = typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined';
  const supportsWebmFallback =
    hasMediaRecorder &&
    (MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ||
      MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ||
      MediaRecorder.isTypeSupported('video/webm'));

  if (typeof window === 'undefined' || typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return {
      supportsWebCodecsMp4: false,
      supportsAacAudio: false,
      supportsWebmFallback,
      h264Codec: '',
      reason: 'This browser does not expose WebCodecs VideoEncoder. Genuine MP4 rendering requires Chromium/Edge/Safari with WebCodecs; WebM export is available where supported.',
    };
  }

  const w = target?.width ?? 720;
  const h = target?.height ?? 1280;
  const fps = target?.fps ?? 24;
  const bitrate = w * h > 1280 * 720 ? 4_800_000 : 2_600_000;

  const workingCodec = await pickSupportedH264Codec(w, h, bitrate, fps);
  const supportsAacAudio = await checkAacSupport(48_000);

  return {
    supportsWebCodecsMp4: Boolean(workingCodec),
    supportsAacAudio,
    supportsWebmFallback,
    h264Codec: workingCodec,
    reason: workingCodec
      ? undefined
      : 'WebCodecs is present, but no H.264 encoder profile is supported for this resolution. Try 720p or export as genuine WebM instead.',
  };
}

type PreparedMedia =
  | { kind: 'image'; source: CanvasImageSource; width: number; height: number; release?: () => void }
  | { kind: 'video'; video: HTMLVideoElement; objectUrl: string; duration: number };

function releaseCanvas(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

/**
 * Downscales huge camera photos (e.g. 12MP–48MP) once into a bounded offscreen canvas
 * so every frame draw stays fast and memory stays flat during long renders.
 */
function prerasterizeImage(img: HTMLImageElement, maxEdge: number): PreparedMedia | null {
  const natW = img.naturalWidth;
  const natH = img.naturalHeight;
  if (!natW || !natH) return null;
  const longest = Math.max(natW, natH);
  const scale = longest > maxEdge ? maxEdge / longest : 1;
  const dstW = Math.max(1, Math.round(natW * scale));
  const dstH = Math.max(1, Math.round(natH * scale));

  const offscreen = document.createElement('canvas');
  offscreen.width = dstW;
  offscreen.height = dstH;
  const octx = offscreen.getContext('2d');
  if (!octx) return { kind: 'image', source: img, width: natW, height: natH };
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(img, 0, 0, dstW, dstH);
  return {
    kind: 'image',
    source: offscreen,
    width: dstW,
    height: dstH,
    release: () => releaseCanvas(offscreen),
  };
}

async function prepareSceneMedia(
  scenes: WrappedScene[],
  assets: MediaAsset[],
  renderWidth: number,
  renderHeight: number,
  signal?: AbortSignal
): Promise<{ map: Map<string, PreparedMedia>; cleanup: () => void }> {
  const map = new Map<string, PreparedMedia>();
  const urls: string[] = [];
  const videos: HTMLVideoElement[] = [];
  const imageReleasers: Array<() => void> = [];
  const maxEdge = Math.min(1920, Math.max(640, Math.round(Math.max(renderWidth, renderHeight) * 1.1)));

  const cleanup = () => {
    for (const release of imageReleasers) {
      try { release(); } catch { /* ignore */ }
    }
    for (const vid of videos) {
      try {
        vid.pause();
        vid.removeAttribute('src');
        vid.load();
      } catch { /* ignore */ }
    }
    for (const u of urls) {
      try { URL.revokeObjectURL(u); } catch { /* ignore */ }
    }
    map.clear();
  };

  try {
    for (const scene of scenes) {
      if (signal?.aborted) throw new Error('Video rendering was cancelled.');
      if (!scene.mediaId || map.has(scene.mediaId)) continue;
      const asset = assets.find(a => a.id === scene.mediaId);
      if (!asset) continue;
      const blob = await getMediaBlob(asset.id);
      if (!blob) continue;
      const url = URL.createObjectURL(blob);
      urls.push(url);

      if (asset.kind === 'image') {
        const img = await new Promise<HTMLImageElement | null>(resolve => {
          const el = new Image();
          el.decoding = 'async';
          const timer = window.setTimeout(() => {
            el.onload = null;
            el.onerror = null;
            resolve(null);
          }, MEDIA_LOAD_TIMEOUT_MS);
          el.onload = () => {
            window.clearTimeout(timer);
            resolve(el);
          };
          el.onerror = () => {
            window.clearTimeout(timer);
            resolve(null);
          };
          el.src = url;
        });
        if (img) {
          const prepared = prerasterizeImage(img, maxEdge);
          if (prepared && prepared.kind === 'image') {
            if (prepared.release) imageReleasers.push(prepared.release);
            map.set(asset.id, prepared);
          }
          // Release original image reference so browser frees full-res decoded bitmap
          img.src = '';
        }
      } else if (asset.kind === 'video') {
        const vid = await new Promise<HTMLVideoElement | null>(resolve => {
          const el = document.createElement('video');
          el.muted = true;
          el.playsInline = true;
          el.preload = 'auto';
          const timer = window.setTimeout(() => {
            el.onloadeddata = null;
            el.onerror = null;
            resolve(null);
          }, MEDIA_LOAD_TIMEOUT_MS);
          el.onloadeddata = () => {
            window.clearTimeout(timer);
            resolve(el);
          };
          el.onerror = () => {
            window.clearTimeout(timer);
            resolve(null);
          };
          el.src = url;
        });
        if (vid && vid.videoWidth > 0 && vid.videoHeight > 0) {
          videos.push(vid);
          map.set(asset.id, {
            kind: 'video',
            video: vid,
            objectUrl: url,
            duration: Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 6,
          });
        } else if (vid) {
          vid.removeAttribute('src');
          vid.load();
        }
      }
    }
  } catch (err) {
    cleanup();
    throw err;
  }

  return { map, cleanup };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, radius);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const safeText = (text || '').replace(/\s+/g, ' ').trim();
  if (!safeText) return [];
  const words = safeText.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length >= maxLines) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

function drawSceneFrame(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  project: WrappedProject;
  scene: WrappedScene;
  sceneIndex: number;
  totalScenes: number;
  sceneProgress: number; // 0..1
  media?: PreparedMedia;
  videoEdit?: VideoEditConfig;
}): void {
  const { ctx, width, height, project, scene, sceneIndex, totalScenes, sceneProgress, media, videoEdit } = params;
  const palette = getWrappedPalette(project.theme);
  const pad = Math.round(Math.min(width, height) * 0.08);

  // Background gradient
  ctx.fillStyle = palette.background;
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(
    width * 0.82,
    height * 0.14,
    10,
    width * 0.82,
    height * 0.14,
    Math.max(width, height) * 0.65
  );
  glow.addColorStop(0, `${palette.accent}33`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Subtle fade/slide transition at scene edges
  const fadeAlpha = sceneProgress < 0.1 ? sceneProgress / 0.1 : sceneProgress > 0.9 ? (1 - sceneProgress) / 0.1 : 1;
  ctx.save();
  ctx.globalAlpha = Math.max(0.05, Math.min(1, fadeAlpha));
  if (scene.transition === 'slide' && sceneProgress < 0.12) {
    ctx.translate((1 - sceneProgress / 0.12) * 40, 0);
  }

  // Top progress segments
  const barY = Math.round(pad * 0.65);
  const gap = 8;
  const segW = (width - pad * 2 - gap * Math.max(0, totalScenes - 1)) / Math.max(1, totalScenes);
  for (let i = 0; i < totalScenes; i += 1) {
    const x = pad + i * (segW + gap);
    ctx.fillStyle = `${palette.foreground}28`;
    ctx.fillRect(x, barY, segW, 4);
    if (i < sceneIndex) {
      ctx.fillStyle = palette.accent;
      ctx.fillRect(x, barY, segW, 4);
    } else if (i === sceneIndex) {
      ctx.fillStyle = palette.accent;
      ctx.fillRect(x, barY, segW * sceneProgress, 4);
    }
  }

  // Header brand line
  ctx.fillStyle = palette.accent;
  ctx.font = `700 ${Math.round(Math.min(width, height) * 0.022)}px "DM Sans", sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText(`A YEAR OF US · ${project.year} WRAPPED`, pad, barY + 34);

  let contentTop = barY + 70;

  // Media box (photo or video frame)
  const hasDrawableMedia =
    media &&
    (media.kind === 'image'
      ? media.width > 0 && media.height > 0
      : media.video.readyState >= 2 && media.video.videoWidth > 0 && media.video.videoHeight > 0);

  if (hasDrawableMedia && media) {
    const boxW = width - pad * 2;
    const boxH = Math.round(height * (height > width ? 0.44 : 0.48));
    const boxX = pad;
    const boxY = contentTop;
    const radius = 22;

    ctx.save();
    drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, radius);
    ctx.clip();
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.fillRect(boxX, boxY, boxW, boxH);

    const source = media.kind === 'image' ? media.source : media.video;
    const srcW = media.kind === 'image' ? media.width : media.video.videoWidth;
    const srcH = media.kind === 'image' ? media.height : media.video.videoHeight;
    const rotRad = ((videoEdit?.rotation || 0) * Math.PI) / 180;
    const zoom = scene.transition === 'zoom' ? 1 + sceneProgress * 0.06 : 1 + sceneProgress * 0.025;
    const scale = Math.min(boxW / Math.max(1, srcW), boxH / Math.max(1, srcH)) * zoom;

    if (Number.isFinite(scale) && scale > 0) {
      try {
        ctx.translate(boxX + boxW / 2, boxY + boxH / 2);
        if (rotRad) ctx.rotate(rotRad);
        ctx.drawImage(source, (-srcW * scale) / 2, (-srcH * scale) / 2, srcW * scale, srcH * scale);
      } catch {
        // Skip corrupt frame draw instead of crashing the whole render
      }
    }
    ctx.restore();

    ctx.strokeStyle = `${palette.accent}55`;
    ctx.lineWidth = 2;
    drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, radius);
    ctx.stroke();

    contentTop = boxY + boxH + 44;
  } else {
    contentTop = Math.round(height * 0.28);
  }

  // Scene eyebrow
  ctx.fillStyle = palette.accent;
  ctx.font = `700 ${Math.round(Math.min(width, height) * 0.024)}px "DM Sans", sans-serif`;
  ctx.fillText((scene.label || 'MOMENT').toUpperCase(), pad, contentTop);

  // Scene title
  const titleSize = Math.round(Math.min(width, height) * (hasDrawableMedia ? 0.056 : 0.072));
  ctx.fillStyle = palette.foreground;
  ctx.font = `600 ${titleSize}px "Playfair Display", Georgia, serif`;
  const titleLines = wrapCanvasText(ctx, scene.title, width - pad * 2, 3);
  let cursorY = contentTop + titleSize * 1.25;
  for (const line of titleLines) {
    ctx.fillText(line, pad, cursorY);
    cursorY += titleSize * 1.16;
  }

  // Scene body
  const bodySize = Math.round(Math.min(width, height) * 0.03);
  ctx.fillStyle = `${palette.foreground}d9`;
  ctx.font = `400 ${bodySize}px "DM Sans", sans-serif`;
  const bodyLines = wrapCanvasText(ctx, scene.body, width - pad * 2, hasDrawableMedia ? 4 : 7);
  cursorY += 16;
  for (const line of bodyLines) {
    ctx.fillText(line, pad, cursorY);
    cursorY += bodySize * 1.48;
  }

  // Footer
  ctx.fillStyle = `${palette.accent}cc`;
  ctx.font = `600 ${Math.round(Math.min(width, height) * 0.02)}px "DM Sans", sans-serif`;
  ctx.fillText(`${project.ownerName || 'A Year of Us'} · THE TECHSPACE PRESENTS`, pad, height - Math.round(pad * 0.6));

  ctx.restore();
}

async function seekVideoTo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
  const clamped = Math.max(0, Math.min(Math.max(0, duration - 0.05), timeSec));
  if (Math.abs(video.currentTime - clamped) < 0.02) return;
  await new Promise<void>(resolve => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.removeEventListener('seeked', done);
      resolve();
    };
    const timer = window.setTimeout(done, VIDEO_SEEK_TIMEOUT_MS);
    video.addEventListener('seeked', done, { once: true });
    try {
      video.currentTime = clamped;
    } catch {
      done();
    }
  });
}

async function waitForEncoderQueue(
  getQueueSize: () => number,
  getState: () => string,
  maxQueue: number,
  signal?: AbortSignal
): Promise<void> {
  let spins = 0;
  while (getQueueSize() >= maxQueue && getState() === 'configured') {
    if (signal?.aborted) throw new Error('Video rendering was cancelled.');
    await new Promise(resolve => window.setTimeout(resolve, spins < 10 ? 8 : 20));
    spins += 1;
    if (spins > 600) {
      // ~12s stall safeguard
      throw new Error('The browser video encoder stopped responding. Try lowering resolution to 720p or using WebM format.');
    }
  }
}

async function flushEncoderWithTimeout(
  encoder: { state: string; flush: () => Promise<void> },
  timeoutMs = 15_000,
  label = 'encoder'
): Promise<void> {
  if (encoder.state !== 'configured') return;
  let timer: number | undefined;
  try {
    await Promise.race([
      encoder.flush(),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(
          () => reject(new Error(`The browser ${label} timed out while finishing your video. Try 720p or WebM.`)),
          timeoutMs
        );
      }),
    ]);
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
  }
}

async function decodeAudioTrackBuffer(
  audioTrack: AudioTrackConfig | undefined,
  totalDurationSec: number
): Promise<AudioBuffer | null> {
  if (!audioTrack || audioTrack.mode === 'muted' || !audioTrack.soundtrackMediaId) return null;
  const blob = await getMediaBlob(audioTrack.soundtrackMediaId);
  if (!blob) return null;
  const sampleRate = 48_000;
  const totalSamples = Math.max(sampleRate, Math.ceil(totalDurationSec * sampleRate));
  const offline = new OfflineAudioContext(2, totalSamples, sampleRate);
  try {
    const raw = await offline.decodeAudioData(await blob.arrayBuffer());
    const source = offline.createBufferSource();
    source.buffer = raw;
    source.loop = true;

    const gain = offline.createGain();
    const vol = Math.max(0, Math.min(1, audioTrack.soundtrackVolume ?? 0.65));
    const fadeIn = Math.max(0, Math.min(totalDurationSec / 2, audioTrack.fadeInSec || 0));
    const fadeOut = Math.max(0, Math.min(totalDurationSec / 2, audioTrack.fadeOutSec || 0));
    if (fadeIn > 0) {
      gain.gain.setValueAtTime(0.0001, 0);
      gain.gain.linearRampToValueAtTime(vol, fadeIn);
    } else {
      gain.gain.setValueAtTime(vol, 0);
    }
    if (fadeOut > 0) {
      gain.gain.setValueAtTime(vol, Math.max(fadeIn, totalDurationSec - fadeOut));
      gain.gain.linearRampToValueAtTime(0.0001, totalDurationSec);
    }
    source.connect(gain);
    gain.connect(offline.destination);
    source.start(0);
    return await offline.startRendering();
  } catch {
    return null;
  }
}

export async function renderWrappedVideo(options: {
  project: WrappedProject;
  scenes: WrappedScene[];
  assets: MediaAsset[];
  userAudioAssets?: AudioAsset[];
  regionCode?: string;
  aspectRatio: ExportAspectRatio;
  quality: ExportQuality;
  fps: ExportFps;
  preferredFormat: ExportFormatPreference;
  onProgress?: (progress: RenderProgress) => void;
  signal?: AbortSignal;
}): Promise<RenderedVideoOutput> {
  const visibleScenes = options.scenes.filter(s => !s.hidden);
  if (!visibleScenes.length) throw new Error('Add at least one visible scene before rendering.');

  const totalDurationSec = visibleScenes.reduce((sum, s) => sum + Math.max(1, Math.min(60, s.durationSec || 4)), 0);
  if (totalDurationSec > MAX_SAFE_DURATION_SEC) {
    throw new Error(`This story is ${Math.round(totalDurationSec)}s long. Shorten scenes under 5 minutes (${MAX_SAFE_DURATION_SEC}s) to render safely inside a browser.`);
  }

  let { width, height } = getExportDimensions(options.aspectRatio, options.quality);
  const fps = options.fps;
  const warnings: string[] = [];

  const capabilities = await detectVideoExportCapabilities({ width, height, fps });
  let h264Codec = capabilities.h264Codec;
  let useMp4 = options.preferredFormat === 'mp4' && capabilities.supportsWebCodecsMp4;

  // Automatic resolution downgrade safeguard if 1080p H.264 profile is unsupported on this GPU/browser
  if (options.preferredFormat === 'mp4' && !useMp4 && options.quality === '1080p') {
    const fallbackDims = getExportDimensions(options.aspectRatio, '720p');
    const fallbackCodec = await pickSupportedH264Codec(fallbackDims.width, fallbackDims.height, 2_600_000, fps);
    if (fallbackCodec) {
      width = fallbackDims.width;
      height = fallbackDims.height;
      h264Codec = fallbackCodec;
      useMp4 = true;
      warnings.push('1080p H.264 is unsupported on this device; automatically rendered at 720p for stability.');
    }
  }

  if (options.preferredFormat === 'mp4' && !useMp4 && !capabilities.supportsWebmFallback) {
    throw new Error(capabilities.reason || 'Video rendering is not supported in this browser.');
  }
  if (options.preferredFormat === 'mp4' && !useMp4 && capabilities.supportsWebmFallback) {
    warnings.push('WebCodecs H.264 is unavailable on this browser; exported as genuine WebM instead.');
  }

  const totalFrames = Math.max(1, Math.round(totalDurationSec * fps));

  options.onProgress?.({
    phase: 'preparing',
    percent: 2,
    currentFrame: 0,
    totalFrames,
    sceneTitle: 'Preparing scenes & optimizing images…',
  });

  const prepared = await prepareSceneMedia(visibleScenes, options.assets, width, height, options.signal);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    prepared.cleanup();
    releaseCanvas(canvas);
    throw new Error('Could not initialise 2D canvas for rendering.');
  }

  try {
    const result = useMp4
      ? await renderWithWebCodecsMp4({
          ctx,
          canvas,
          width,
          height,
          fps,
          totalFrames,
          totalDurationSec,
          h264Codec,
          project: options.project,
          scenes: visibleScenes,
          userAudioAssets: options.userAudioAssets || [],
          regionCode: options.regionCode || 'NG',
          preparedMap: prepared.map,
          onProgress: options.onProgress,
          signal: options.signal,
        })
      : await renderWithMediaRecorderWebm({
          ctx,
          canvas,
          width,
          height,
          fps,
          totalFrames,
          totalDurationSec,
          project: options.project,
          scenes: visibleScenes,
          preparedMap: prepared.map,
          onProgress: options.onProgress,
          signal: options.signal,
        });

    if (warnings.length > 0) {
      result.warnings = [...(result.warnings || []), ...warnings];
    }
    return result;
  } finally {
    prepared.cleanup();
    releaseCanvas(canvas);
  }
}

async function renderWithWebCodecsMp4(params: {
  ctx: CanvasRenderingContext2D;
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  fps: ExportFps;
  totalFrames: number;
  totalDurationSec: number;
  h264Codec: string;
  project: WrappedProject;
  scenes: WrappedScene[];
  userAudioAssets: AudioAsset[];
  regionCode: string;
  preparedMap: Map<string, PreparedMedia>;
  onProgress?: (progress: RenderProgress) => void;
  signal?: AbortSignal;
}): Promise<RenderedVideoOutput> {
  const { ctx, canvas, width, height, fps, totalFrames, totalDurationSec, h264Codec, project, scenes, userAudioAssets, regionCode, preparedMap, onProgress, signal } = params;
  const warnings: string[] = [];

  // Enforce Sound Studio audio rights & mix verified soundtrack + narration + scene SFX when present
  let audioBuffer: AudioBuffer | null = null;
  try {
    if (project.soundtrack || scenes.some(s => Boolean(s.soundEffectId))) {
      onProgress?.({ phase: 'preparing', percent: 5, currentFrame: 0, totalFrames, sceneTitle: 'Mixing verified soundtrack…' });
      audioBuffer = await renderVerifiedAudioMixBuffer({
        project,
        scenes,
        userAudioAssets,
        regionCode,
        outputFormat: 'mp4',
      });
    } else if (project.audioTrack && project.audioTrack.mode !== 'muted' && project.audioTrack.soundtrackMediaId) {
      onProgress?.({ phase: 'preparing', percent: 5, currentFrame: 0, totalFrames, sceneTitle: 'Decoding audio track…' });
      audioBuffer = await decodeAudioTrackBuffer(project.audioTrack, totalDurationSec);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Audio mix could not be prepared.';
    // Re-throw explicit rights violations; gracefully skip only decode/memory errors
    if (/rights|licence|license|territory|blocked|expired|revoked|youtube|discovery/i.test(message)) {
      throw err;
    }
    warnings.push(`Audio mix was skipped so your video could still finish (${message}).`);
    audioBuffer = null;
  }

  const canEncodeAudio = Boolean(audioBuffer && (await checkAacSupport(audioBuffer.sampleRate)));
  if (audioBuffer && !canEncodeAudio) {
    warnings.push('AAC audio encoding is unavailable in this browser; exported clean video track only.');
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width, height },
    ...(canEncodeAudio && audioBuffer
      ? { audio: { codec: 'aac', numberOfChannels: 2, sampleRate: audioBuffer.sampleRate } }
      : {}),
    fastStart: 'in-memory',
  });

  let encodeError: Error | null = null;
  let encodedVideoChunks = 0;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      encodedVideoChunks += 1;
      muxer.addVideoChunk(chunk, meta);
    },
    error: err => {
      encodeError = err instanceof Error ? err : new Error(String(err));
    },
  });

  try {
    videoEncoder.configure({
      codec: h264Codec,
      width,
      height,
      bitrate: width * height > 1280 * 720 ? 4_800_000 : 2_600_000,
      framerate: fps,
    });

    let frameIndex = 0;
    for (let sIdx = 0; sIdx < scenes.length; sIdx += 1) {
      const scene = scenes[sIdx];
      const sceneDuration = Math.max(1, Math.min(60, scene.durationSec || 4));
      const sceneFrames = Math.max(1, Math.round(sceneDuration * fps));
      const media = scene.mediaId ? preparedMap.get(scene.mediaId) : undefined;
      const videoEdit = scene.mediaId ? project.videoEdits?.[scene.mediaId] : undefined;

      for (let f = 0; f < sceneFrames; f += 1) {
        if (signal?.aborted) throw new Error('Video rendering was cancelled.');
        if (encodeError) throw encodeError;
        if (videoEncoder.state !== 'configured') {
          throw new Error('The video encoder closed unexpectedly. Try 720p or export as WebM.');
        }

        // Critical backpressure: prevent OOM tab crash by keeping queued GPU frames bounded
        if (videoEncoder.encodeQueueSize >= MAX_VIDEO_QUEUE_SIZE) {
          await waitForEncoderQueue(
            () => videoEncoder.encodeQueueSize,
            () => videoEncoder.state,
            MAX_VIDEO_QUEUE_SIZE,
            signal
          );
          if (encodeError) throw encodeError;
        }

        const sceneProgress = f / Math.max(1, sceneFrames - 1);
        if (media?.kind === 'video') {
          const start = videoEdit?.trimStart || 0;
          const end = videoEdit && videoEdit.trimEnd > start ? videoEdit.trimEnd : media.duration;
          const t = start + sceneProgress * Math.max(0.1, end - start);
          await seekVideoTo(media.video, t);
        }

        drawSceneFrame({
          ctx,
          width,
          height,
          project,
          scene,
          sceneIndex: sIdx,
          totalScenes: scenes.length,
          sceneProgress,
          media,
          videoEdit,
        });

        const timestamp = Math.round((frameIndex / fps) * 1_000_000);
        const duration = Math.round((1 / fps) * 1_000_000);
        const frame = new VideoFrame(canvas, { timestamp, duration });
        try {
          videoEncoder.encode(frame, { keyFrame: frameIndex % (fps * 2) === 0 });
        } finally {
          frame.close();
        }

        frameIndex += 1;
        if (frameIndex % 4 === 0 || frameIndex === totalFrames) {
          onProgress?.({
            phase: 'rendering',
            percent: Math.min(88, 6 + Math.round((frameIndex / totalFrames) * 82)),
            currentFrame: frameIndex,
            totalFrames,
            sceneTitle: scene.title || `Scene ${sIdx + 1}`,
          });
          // Yield to browser UI thread so progress updates & cancel clicks stay responsive
          await new Promise(r => window.setTimeout(r, 0));
        }
      }
    }

    onProgress?.({ phase: 'muxing', percent: 90, currentFrame: totalFrames, totalFrames, sceneTitle: 'Flushing video frames…' });
    await flushEncoderWithTimeout(videoEncoder, 20_000, 'video encoder');
    if (encodeError) throw encodeError;
    if (encodedVideoChunks === 0) {
      throw new Error('No video frames were produced. Try lowering resolution to 720p or switching to WebM.');
    }
  } finally {
    if (videoEncoder.state !== 'closed') {
      try { videoEncoder.close(); } catch { /* ignore */ }
    }
  }

  let audioIncluded = false;
  if (canEncodeAudio && audioBuffer && typeof AudioEncoder !== 'undefined' && typeof AudioData !== 'undefined') {
    onProgress?.({ phase: 'muxing', percent: 94, currentFrame: totalFrames, totalFrames, sceneTitle: 'Encoding soundtrack audio…' });
    let audioError: Error | null = null;
    const audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: err => {
        audioError = err instanceof Error ? err : new Error(String(err));
      },
    });

    try {
      audioEncoder.configure({
        codec: 'mp4a.40.2',
        numberOfChannels: 2,
        sampleRate: audioBuffer.sampleRate,
        bitrate: 128_000,
      });

      const chunkSamples = 1024;
      const ch0 = audioBuffer.getChannelData(0);
      const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : ch0;
      let audioStep = 0;

      for (let offset = 0; offset < audioBuffer.length; offset += chunkSamples) {
        if (signal?.aborted) throw new Error('Video rendering was cancelled.');
        if (audioError) throw audioError;
        if (audioEncoder.state !== 'configured') break;

        if (audioEncoder.encodeQueueSize >= MAX_AUDIO_QUEUE_SIZE) {
          await waitForEncoderQueue(
            () => audioEncoder.encodeQueueSize,
            () => audioEncoder.state,
            MAX_AUDIO_QUEUE_SIZE,
            signal
          );
        }

        const count = Math.min(chunkSamples, audioBuffer.length - offset);
        const planar = new Float32Array(count * 2);
        planar.set(ch0.subarray(offset, offset + count), 0);
        planar.set(ch1.subarray(offset, offset + count), count);
        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate: audioBuffer.sampleRate,
          numberOfFrames: count,
          numberOfChannels: 2,
          timestamp: Math.round((offset / audioBuffer.sampleRate) * 1_000_000),
          data: planar,
        });
        try {
          audioEncoder.encode(audioData);
        } finally {
          audioData.close();
        }

        audioStep += 1;
        if (audioStep % 32 === 0) {
          await new Promise(r => window.setTimeout(r, 0));
        }
      }

      await flushEncoderWithTimeout(audioEncoder, 15_000, 'audio encoder');
      if (!audioError) {
        audioIncluded = true;
      } else {
        warnings.push('Audio track hit an encoder error; exported clean video track only.');
      }
    } catch (err) {
      if (signal?.aborted) throw err;
      warnings.push('Audio track could not be encoded in this browser; exported video track only.');
    } finally {
      if (audioEncoder.state !== 'closed') {
        try { audioEncoder.close(); } catch { /* ignore */ }
      }
    }
  }

  onProgress?.({ phase: 'muxing', percent: 98, currentFrame: totalFrames, totalFrames, sceneTitle: 'Finalising MP4 container…' });
  muxer.finalize();
  const blob = new Blob([target.buffer], { type: 'video/mp4' });
  onProgress?.({ phase: 'complete', percent: 100, currentFrame: totalFrames, totalFrames, sceneTitle: 'MP4 ready' });
  return {
    blob,
    mimeType: 'video/mp4',
    extension: 'mp4',
    width,
    height,
    fps,
    durationSec: totalDurationSec,
    codecLabel: `MP4 (H.264 ${h264Codec}${audioIncluded ? ' + AAC' : ''})`,
    audioIncluded,
    warnings: warnings.length > 0 ? warnings : undefined,
  };
}

async function renderWithMediaRecorderWebm(params: {
  ctx: CanvasRenderingContext2D;
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  fps: ExportFps;
  totalFrames: number;
  totalDurationSec: number;
  project: WrappedProject;
  scenes: WrappedScene[];
  preparedMap: Map<string, PreparedMedia>;
  onProgress?: (progress: RenderProgress) => void;
  signal?: AbortSignal;
}): Promise<RenderedVideoOutput> {
  const { ctx, canvas, width, height, fps, totalFrames, totalDurationSec, project, scenes, preparedMap, onProgress, signal } = params;
  const stream = canvas.captureStream(fps);
  const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
      ? 'video/webm;codecs=vp8'
      : 'video/webm';

  const recorder = new MediaRecorder(stream, {
    mimeType: mime,
    videoBitsPerSecond: width * height > 1280 * 720 ? 4_000_000 : 2_400_000,
  });

  const chunks: BlobPart[] = [];
  let recorderError: Error | null = null;
  const stopped = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = event => {
      const errEvent = event as Event & { error?: DOMException };
      recorderError = new Error(errEvent.error?.message || 'WebM recorder encountered an error.');
      reject(recorderError);
    };
  });
  recorder.ondataavailable = e => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  try {
    recorder.start(250);
    let frameIndex = 0;
    const frameIntervalMs = Math.max(16, Math.round(1000 / fps));

    for (let sIdx = 0; sIdx < scenes.length; sIdx += 1) {
      const scene = scenes[sIdx];
      const sceneDuration = Math.max(1, Math.min(60, scene.durationSec || 4));
      const sceneFrames = Math.max(1, Math.round(sceneDuration * fps));
      const media = scene.mediaId ? preparedMap.get(scene.mediaId) : undefined;
      const videoEdit = scene.mediaId ? project.videoEdits?.[scene.mediaId] : undefined;

      for (let f = 0; f < sceneFrames; f += 1) {
        if (signal?.aborted) throw new Error('Video rendering was cancelled.');
        if (recorderError) throw recorderError;
        const frameStart = performance.now();

        const sceneProgress = f / Math.max(1, sceneFrames - 1);
        if (media?.kind === 'video') {
          const start = videoEdit?.trimStart || 0;
          const end = videoEdit && videoEdit.trimEnd > start ? videoEdit.trimEnd : media.duration;
          await seekVideoTo(media.video, start + sceneProgress * Math.max(0.1, end - start));
        }
        drawSceneFrame({
          ctx,
          width,
          height,
          project,
          scene,
          sceneIndex: sIdx,
          totalScenes: scenes.length,
          sceneProgress,
          media,
          videoEdit,
        });

        frameIndex += 1;
        if (frameIndex % 5 === 0 || frameIndex === totalFrames) {
          onProgress?.({
            phase: 'rendering',
            percent: Math.min(95, Math.round((frameIndex / totalFrames) * 95)),
            currentFrame: frameIndex,
            totalFrames,
            sceneTitle: scene.title || `Scene ${sIdx + 1}`,
          });
        }

        const elapsed = performance.now() - frameStart;
        await new Promise(r => window.setTimeout(r, Math.max(4, frameIntervalMs - elapsed)));
      }
    }

    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    await stopped;
    const blob = new Blob(chunks, { type: 'video/webm' });
    onProgress?.({ phase: 'complete', percent: 100, currentFrame: totalFrames, totalFrames, sceneTitle: 'WebM ready' });
    return {
      blob,
      mimeType: 'video/webm',
      extension: 'webm',
      width,
      height,
      fps,
      durationSec: totalDurationSec,
      codecLabel: 'WebM (MediaRecorder fallback)',
      audioIncluded: false,
    };
  } finally {
    if (recorder.state !== 'inactive') {
      try { recorder.stop(); } catch { /* ignore */ }
    }
    try { await stopped; } catch { /* ignore */ }
    stream.getTracks().forEach(track => {
      try { track.stop(); } catch { /* ignore */ }
    });
  }
}
