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
};

export function getExportDimensions(aspectRatio: ExportAspectRatio, quality: ExportQuality): { width: number; height: number } {
  const high = quality === '1080p';
  if (aspectRatio === '9:16') return high ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
  if (aspectRatio === '1:1') return high ? { width: 1080, height: 1080 } : { width: 720, height: 720 };
  return high ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
}

export function estimateRenderSizeMb(durationSec: number, quality: ExportQuality, fps: ExportFps): number {
  const bitrateBps = (quality === '1080p' ? 5_500_000 : 2_800_000) * (fps / 30);
  const bytes = (bitrateBps / 8) * Math.max(1, durationSec);
  return Math.max(0.2, Math.round((bytes / (1024 * 1024)) * 10) / 10);
}

export async function detectVideoExportCapabilities(): Promise<VideoExportCapabilities> {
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

  const candidateCodecs = ['avc1.42002a', 'avc1.4d002a', 'avc1.42001f', 'avc1.640028'];
  let workingCodec = '';
  for (const codec of candidateCodecs) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec,
        width: 720,
        height: 1280,
        bitrate: 2_800_000,
        framerate: 30,
      });
      if (support.supported) {
        workingCodec = codec;
        break;
      }
    } catch {
      // try next profile
    }
  }

  let supportsAacAudio = false;
  if (typeof AudioEncoder !== 'undefined' && typeof AudioData !== 'undefined') {
    try {
      const audioCheck = await AudioEncoder.isConfigSupported({
        codec: 'mp4a.40.2',
        numberOfChannels: 2,
        sampleRate: 48000,
        bitrate: 128000,
      });
      supportsAacAudio = Boolean(audioCheck.supported);
    } catch {
      supportsAacAudio = false;
    }
  }

  return {
    supportsWebCodecsMp4: Boolean(workingCodec),
    supportsAacAudio,
    supportsWebmFallback,
    h264Codec: workingCodec,
    reason: workingCodec
      ? undefined
      : 'WebCodecs is present, but no H.264 encoder profile is supported in this environment. You can export as genuine WebM instead.',
  };
}

type PreparedMedia =
  | { kind: 'image'; image: HTMLImageElement }
  | { kind: 'video'; video: HTMLVideoElement; objectUrl: string; duration: number };

async function prepareSceneMedia(
  scenes: WrappedScene[],
  assets: MediaAsset[]
): Promise<{ map: Map<string, PreparedMedia>; cleanup: () => void }> {
  const map = new Map<string, PreparedMedia>();
  const urls: string[] = [];

  for (const scene of scenes) {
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
        el.onload = () => resolve(el);
        el.onerror = () => resolve(null);
        el.src = url;
      });
      if (img) map.set(asset.id, { kind: 'image', image: img });
    } else if (asset.kind === 'video') {
      const vid = await new Promise<HTMLVideoElement | null>(resolve => {
        const el = document.createElement('video');
        el.muted = true;
        el.playsInline = true;
        el.preload = 'auto';
        el.onloadeddata = () => resolve(el);
        el.onerror = () => resolve(null);
        el.src = url;
      });
      if (vid) map.set(asset.id, { kind: 'video', video: vid, objectUrl: url, duration: vid.duration || 6 });
    }
  }

  return {
    map,
    cleanup: () => {
      urls.forEach(u => URL.revokeObjectURL(u));
    },
  };
}

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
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

  const glow = ctx.createRadialGradient(width * 0.82, height * 0.14, 10, width * 0.82, height * 0.14, Math.max(width, height) * 0.65);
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
  if (media) {
    const boxW = width - pad * 2;
    const boxH = Math.round(height * (height > width ? 0.44 : 0.48));
    const boxX = pad;
    const boxY = contentTop;
    const radius = 22;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, radius);
    ctx.clip();
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.fillRect(boxX, boxY, boxW, boxH);

    const source = media.kind === 'image' ? media.image : media.video;
    const srcW = media.kind === 'image' ? media.image.naturalWidth : media.video.videoWidth || 640;
    const srcH = media.kind === 'image' ? media.image.naturalHeight : media.video.videoHeight || 480;
    const rotRad = ((videoEdit?.rotation || 0) * Math.PI) / 180;
    const zoom = scene.transition === 'zoom' ? 1 + sceneProgress * 0.06 : 1 + sceneProgress * 0.025;

    ctx.translate(boxX + boxW / 2, boxY + boxH / 2);
    if (rotRad) ctx.rotate(rotRad);
    const scale = Math.min(boxW / Math.max(1, srcW), boxH / Math.max(1, srcH)) * zoom;
    ctx.drawImage(source, (-srcW * scale) / 2, (-srcH * scale) / 2, srcW * scale, srcH * scale);
    ctx.restore();

    ctx.strokeStyle = `${palette.accent}55`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, radius);
    ctx.stroke();

    contentTop = boxY + boxH + 44;
  } else {
    contentTop = Math.round(height * 0.28);
  }

  // Scene eyebrow
  ctx.fillStyle = palette.accent;
  ctx.font = `700 ${Math.round(Math.min(width, height) * 0.024)}px "DM Sans", sans-serif`;
  ctx.fillText(scene.label.toUpperCase(), pad, contentTop);

  // Scene title
  const titleSize = Math.round(Math.min(width, height) * (media ? 0.056 : 0.072));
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
  const bodyLines = wrapCanvasText(ctx, scene.body, width - pad * 2, media ? 4 : 7);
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
  const clamped = Math.max(0, Math.min(Math.max(0, (video.duration || 1) - 0.05), timeSec));
  if (Math.abs(video.currentTime - clamped) < 0.02) return;
  await new Promise<void>(resolve => {
    const done = () => {
      video.removeEventListener('seeked', done);
      resolve();
    };
    video.addEventListener('seeked', done, { once: true });
    video.currentTime = clamped;
    window.setTimeout(done, 150);
  });
}

async function decodeAudioTrackBuffer(
  audioTrack: AudioTrackConfig | undefined,
  totalDurationSec: number
): Promise<AudioBuffer | null> {
  if (!audioTrack || audioTrack.mode === 'muted' || !audioTrack.soundtrackMediaId) return null;
  const blob = await getMediaBlob(audioTrack.soundtrackMediaId);
  if (!blob) return null;
  const sampleRate = 48000;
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

  const capabilities = await detectVideoExportCapabilities();
  const useMp4 = options.preferredFormat === 'mp4' && capabilities.supportsWebCodecsMp4;
  if (options.preferredFormat === 'mp4' && !capabilities.supportsWebCodecsMp4 && !capabilities.supportsWebmFallback) {
    throw new Error(capabilities.reason || 'Video rendering is not supported in this browser.');
  }

  const { width, height } = getExportDimensions(options.aspectRatio, options.quality);
  const fps = options.fps;
  const totalDurationSec = visibleScenes.reduce((sum, s) => sum + Math.max(1, s.durationSec || 4), 0);
  const totalFrames = Math.max(1, Math.round(totalDurationSec * fps));

  options.onProgress?.({ phase: 'preparing', percent: 2, currentFrame: 0, totalFrames, sceneTitle: 'Loading media assets…' });
  const prepared = await prepareSceneMedia(visibleScenes, options.assets);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    prepared.cleanup();
    throw new Error('Could not initialise 2D canvas for rendering.');
  }

  try {
    if (useMp4) {
      return await renderWithWebCodecsMp4({
        ctx,
        canvas,
        width,
        height,
        fps,
        totalFrames,
        totalDurationSec,
        h264Codec: capabilities.h264Codec,
        supportsAacAudio: capabilities.supportsAacAudio,
        project: options.project,
        scenes: visibleScenes,
        userAudioAssets: options.userAudioAssets || [],
        regionCode: options.regionCode || 'NG',
        preparedMap: prepared.map,
        onProgress: options.onProgress,
        signal: options.signal,
      });
    }

    return await renderWithMediaRecorderWebm({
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
  } finally {
    prepared.cleanup();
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
  supportsAacAudio: boolean;
  project: WrappedProject;
  scenes: WrappedScene[];
  userAudioAssets: AudioAsset[];
  regionCode: string;
  preparedMap: Map<string, PreparedMedia>;
  onProgress?: (progress: RenderProgress) => void;
  signal?: AbortSignal;
}): Promise<RenderedVideoOutput> {
  const { ctx, canvas, width, height, fps, totalFrames, totalDurationSec, h264Codec, supportsAacAudio, project, scenes, userAudioAssets, regionCode, preparedMap, onProgress, signal } = params;

  // Enforce Sound Studio audio rights & mix verified soundtrack + narration + scene SFX when present
  let audioBuffer: AudioBuffer | null = null;
  if (supportsAacAudio) {
    if (project.soundtrack || scenes.some(s => Boolean(s.soundEffectId))) {
      audioBuffer = await renderVerifiedAudioMixBuffer({
        project,
        scenes,
        userAudioAssets,
        regionCode,
        outputFormat: 'mp4',
      });
    } else {
      audioBuffer = await decodeAudioTrackBuffer(project.audioTrack, totalDurationSec);
    }
  }
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width, height },
    ...(audioBuffer ? { audio: { codec: 'aac', numberOfChannels: 2, sampleRate: audioBuffer.sampleRate } } : {}),
    fastStart: 'in-memory',
  });

  let encodeError: Error | null = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: err => { encodeError = err instanceof Error ? err : new Error(String(err)); },
  });

  videoEncoder.configure({
    codec: h264Codec,
    width,
    height,
    bitrate: width >= 1080 ? 5_500_000 : 2_800_000,
    framerate: fps,
  });

  let frameIndex = 0;
  for (let sIdx = 0; sIdx < scenes.length; sIdx += 1) {
    const scene = scenes[sIdx];
    const sceneFrames = Math.max(1, Math.round((scene.durationSec || 4) * fps));
    const media = scene.mediaId ? preparedMap.get(scene.mediaId) : undefined;
    const videoEdit = scene.mediaId ? project.videoEdits?.[scene.mediaId] : undefined;

    for (let f = 0; f < sceneFrames; f += 1) {
      if (signal?.aborted) {
        videoEncoder.close();
        throw new Error('Video rendering was cancelled.');
      }
      if (encodeError) throw encodeError;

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
      videoEncoder.encode(frame, { keyFrame: frameIndex % (fps * 2) === 0 });
      frame.close();

      frameIndex += 1;
      if (frameIndex % 6 === 0 || frameIndex === totalFrames) {
        onProgress?.({
          phase: 'rendering',
          percent: Math.min(90, Math.round((frameIndex / totalFrames) * 90)),
          currentFrame: frameIndex,
          totalFrames,
          sceneTitle: scene.title,
        });
        // Yield briefly to keep browser UI responsive
        await new Promise(r => window.setTimeout(r, 0));
      }
    }
  }

  onProgress?.({ phase: 'muxing', percent: 92, currentFrame: totalFrames, totalFrames, sceneTitle: 'Finalising MP4 container…' });
  await videoEncoder.flush();
  videoEncoder.close();

  let audioIncluded = false;
  if (audioBuffer && typeof AudioEncoder !== 'undefined' && typeof AudioData !== 'undefined') {
    const audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: () => {},
    });
    audioEncoder.configure({
      codec: 'mp4a.40.2',
      numberOfChannels: 2,
      sampleRate: audioBuffer.sampleRate,
      bitrate: 128_000,
    });

    const chunkSamples = 1024;
    const ch0 = audioBuffer.getChannelData(0);
    const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : ch0;
    for (let offset = 0; offset < audioBuffer.length; offset += chunkSamples) {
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
      audioEncoder.encode(audioData);
      audioData.close();
    }
    await audioEncoder.flush();
    audioEncoder.close();
    audioIncluded = true;
  }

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

  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: width >= 1080 ? 4_500_000 : 2_500_000 });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
  const stopped = new Promise<void>(resolve => { recorder.onstop = () => resolve(); });
  recorder.start(250);

  let frameIndex = 0;
  const frameIntervalMs = Math.round(1000 / fps);
  for (let sIdx = 0; sIdx < scenes.length; sIdx += 1) {
    const scene = scenes[sIdx];
    const sceneFrames = Math.max(1, Math.round((scene.durationSec || 4) * fps));
    const media = scene.mediaId ? preparedMap.get(scene.mediaId) : undefined;
    const videoEdit = scene.mediaId ? project.videoEdits?.[scene.mediaId] : undefined;

    for (let f = 0; f < sceneFrames; f += 1) {
      if (signal?.aborted) {
        recorder.stop();
        await stopped;
        throw new Error('Video rendering was cancelled.');
      }
      const sceneProgress = f / Math.max(1, sceneFrames - 1);
      if (media?.kind === 'video') {
        const start = videoEdit?.trimStart || 0;
        const end = videoEdit && videoEdit.trimEnd > start ? videoEdit.trimEnd : media.duration;
        await seekVideoTo(media.video, start + sceneProgress * Math.max(0.1, end - start));
      }
      drawSceneFrame({ ctx, width, height, project, scene, sceneIndex: sIdx, totalScenes: scenes.length, sceneProgress, media, videoEdit });
      frameIndex += 1;
      if (frameIndex % 5 === 0 || frameIndex === totalFrames) {
        onProgress?.({
          phase: 'rendering',
          percent: Math.min(95, Math.round((frameIndex / totalFrames) * 95)),
          currentFrame: frameIndex,
          totalFrames,
          sceneTitle: scene.title,
        });
      }
      await new Promise(r => window.setTimeout(r, frameIntervalMs));
    }
  }

  recorder.stop();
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
}
