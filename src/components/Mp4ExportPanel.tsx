import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Clapperboard, Download, Film, Music2, ShieldCheck, Square } from 'lucide-react';
import type { MediaAsset, WrappedProject, WrappedScene } from '../data/seed';
import type { AudioAsset } from '../types/soundStudio';
import {
  detectVideoExportCapabilities, estimateRenderSizeMb, getExportDimensions,
  renderWrappedVideo, type ExportAspectRatio, type ExportFormatPreference,
  type ExportFps, type ExportQuality, type RenderProgress, type RenderedVideoOutput,
  type VideoExportCapabilities
} from '../lib/mp4Renderer';
import { totalScenesDuration } from '../lib/sceneHistory';
import { buildAudioExportRequest, suggestEligibleExportAlternatives } from '../lib/sound/audioExportAdapter';
import { generateProjectAttributionReport } from '../audio/services/audio-attribution.service';
import AttributionPanel from './sound-studio/AttributionPanel';
import { assessHardwareExportProfile, readStorageQuota, type StorageQuotaSnapshot } from '../lib/mediaPipeline';
import { trackUsageEvent } from '../lib/usageTracker';

type Props = {
  project: WrappedProject;
  scenes: WrappedScene[];
  mediaAssets: MediaAsset[];
  userAudioAssets?: AudioAsset[];
  regionCode?: string;
  notify: (message: string) => void;
};

export default function Mp4ExportPanel({ project, scenes, mediaAssets, userAudioAssets = [], regionCode = 'NG', notify }: Props) {
  const hwProfile = useMemo(() => assessHardwareExportProfile(), []);
  const [caps, setCaps] = useState<VideoExportCapabilities | null>(null);
  const [storageInfo, setStorageInfo] = useState<StorageQuotaSnapshot | null>(null);
  const [aspectRatio, setAspectRatio] = useState<ExportAspectRatio>(
    project.outputFormat === 'cinematic' ? '16:9' : project.outputFormat === 'square' ? '1:1' : '9:16'
  );
  const [quality, setQuality] = useState<ExportQuality>(hwProfile.recommendedQuality);
  const [fps, setFps] = useState<ExportFps>(hwProfile.recommendedFps);
  const [format, setFormat] = useState<ExportFormatPreference>('mp4');
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState<RenderProgress | null>(null);
  const [output, setOutput] = useState<RenderedVideoOutput | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const previewUrlRef = useRef<string | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);

  const releasePreviewVideo = () => {
    const vid = previewVideoRef.current;
    if (vid) {
      try {
        vid.pause();
        vid.removeAttribute('src');
        vid.load();
      } catch { /* ignore */ }
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
      abortRef.current = null;
      releasePreviewVideo();
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  const dims = getExportDimensions(aspectRatio, quality);

  useEffect(() => {
    let active = true;
    readStorageQuota().then(q => { if (active && mountedRef.current) setStorageInfo(q); }).catch(() => {});
    detectVideoExportCapabilities({ width: dims.width, height: dims.height, fps })
      .then(res => {
        if (!active || !mountedRef.current) return;
        setCaps(res);
        if (!res.supportsWebCodecsMp4 && res.supportsWebmFallback) {
          setFormat('webm');
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [dims.width, dims.height, fps]);

  const durationSec = totalScenesDuration(scenes);
  const estMb = estimateRenderSizeMb(durationSec, quality, fps);
  const audioCheck = useMemo(
    () =>
      buildAudioExportRequest({
        project,
        scenes,
        userAudioAssets,
        regionCode,
        outputFormat: format,
      }),
    [project, scenes, userAudioAssets, regionCode, format]
  );
  const attributionReport = useMemo(
    () => generateProjectAttributionReport(project, userAudioAssets),
    [project, userAudioAssets]
  );

  const startRender = async () => {
    if (!audioCheck.clientValidation.allowed) {
      const msg = audioCheck.clientValidation.reasons[0] || 'Audio rights verification blocked this export.';
      setError(msg);
      notify(msg);
      return;
    }
    setError('');
    setRendering(true);
    setProgress({ phase: 'preparing', percent: 0, currentFrame: 0, totalFrames: 1, sceneTitle: 'Starting render…' });
    releasePreviewVideo();
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
      setPreviewUrl(null);
    }
    setOutput(null);

    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const result = await renderWrappedVideo({
        project,
        scenes,
        assets: mediaAssets,
        userAudioAssets,
        regionCode,
        aspectRatio,
        quality,
        fps,
        preferredFormat: format,
        onProgress: next => {
          if (mountedRef.current) setProgress(next);
        },
        signal: controller.signal,
      });
      if (!mountedRef.current) return;
      const url = URL.createObjectURL(result.blob);
      previewUrlRef.current = url;
      setOutput(result);
      setPreviewUrl(url);
      trackUsageEvent(result.extension === 'mp4' ? 'wrapsExportedMp4' : 'wrapsExportedWebm');
      notify(`Rendered genuine ${result.extension.toUpperCase()} video (${(result.blob.size / 1024 / 1024).toFixed(1)} MB).`);
    } catch (err) {
      if (!mountedRef.current) return;
      const msg = err instanceof Error ? err.message : 'Video rendering failed.';
      setError(msg);
      notify(msg);
    } finally {
      if (mountedRef.current) setRendering(false);
      abortRef.current = null;
    }
  };

  const cancelRender = () => {
    abortRef.current?.abort();
  };

  const downloadOutput = () => {
    if (!output) return;
    const url = URL.createObjectURL(output.blob);
    const a = document.createElement('a');
    const safeTitle = (project.title || 'a-year-of-us-wrapped').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60);
    a.href = url;
    a.download = `${safeTitle}-${project.year}.${output.extension}`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2500);
  };

  return (
    <div className="mp4-export-panel">
      <div className="mp4-head">
        <div>
          <span className="eyebrow-small">VIDEO RENDERING PIPELINE</span>
          <h3><Clapperboard size={17} /> Render Playable Video</h3>
          <p>Export your scenes, photos, trimmed video clips, captions, and soundtrack directly into a genuine video file in your browser.</p>
        </div>
        {caps && (
          <div className={`mp4-cap-badge ${caps.supportsWebCodecsMp4 ? 'ready' : 'fallback'}`}>
            {caps.supportsWebCodecsMp4 ? (
              <><CheckCircle2 size={14} /> True H.264 MP4 supported ({caps.h264Codec})</>
            ) : (
              <><AlertCircle size={14} /> WebCodecs MP4 unavailable · {caps.supportsWebmFallback ? 'WebM fallback ready' : 'Unsupported browser'}</>
            )}
          </div>
        )}
      </div>

      {caps && !caps.supportsWebCodecsMp4 && caps.reason && (
        <p className="mp4-cap-note">{caps.reason} We never rename WebM files to .mp4.</p>
      )}

      <div className="mp4-options-grid">
        <label>
          Aspect Ratio
          <select value={aspectRatio} disabled={rendering} onChange={e => setAspectRatio(e.target.value as ExportAspectRatio)}>
            <option value="9:16">Vertical Story (9:16)</option>
            <option value="16:9">Cinematic Widescreen (16:9)</option>
            <option value="1:1">Square Feed (1:1)</option>
          </select>
        </label>
        <label>
          Resolution
          <select value={quality} disabled={rendering} onChange={e => setQuality(e.target.value as ExportQuality)}>
            <option value="720p">HD 720p (faster)</option>
            <option value="1080p">Full HD 1080p (crisp)</option>
          </select>
        </label>
        <label>
          Frame Rate
          <select value={fps} disabled={rendering} onChange={e => setFps(Number(e.target.value) as ExportFps)}>
            <option value={24}>24 fps (cinematic)</option>
            <option value={30}>30 fps (smooth)</option>
          </select>
        </label>
        <label>
          Container Format
          <select value={format} disabled={rendering} onChange={e => setFormat(e.target.value as ExportFormatPreference)}>
            <option value="mp4" disabled={caps ? !caps.supportsWebCodecsMp4 : false}>MP4 (H.264 / ISO BMFF)</option>
            <option value="webm" disabled={caps ? !caps.supportsWebmFallback : false}>WebM (MediaRecorder)</option>
          </select>
        </label>
      </div>

      <div className="mp4-summary-bar">
        <span><Film size={14} /> {dims.width} × {dims.height} · {fps} fps</span>
        <span>{scenes.filter(s => !s.hidden).length} visible scenes · {durationSec.toFixed(1)}s runtime</span>
        <span>Est. ~{estMb} MB</span>
        {storageInfo && storageInfo.quotaBytes > 0 && (
          <span>
            Device space: {Math.round(storageInfo.usedBytes / (1024 * 1024))} / {Math.round(storageInfo.quotaBytes / (1024 * 1024))} MB ({storageInfo.percentUsed}%)
          </span>
        )}
      </div>
      {hwProfile.advisory && <p className="mp4-cap-note">{hwProfile.advisory}</p>}

      <div className={`mp4-audio-rights-bar ${audioCheck.clientValidation.allowed ? 'verified' : 'blocked'}`}>
        {audioCheck.clientValidation.allowed ? (
          <>
            <ShieldCheck size={15} />
            <div>
              <strong>
                {project.soundtrack
                  ? `Audio mix verified · ${project.soundtrack.title}`
                  : audioCheck.request.mix.sceneCues.length > 0
                    ? `Scene audio verified · ${audioCheck.request.mix.sceneCues.length} original sound cue(s)`
                    : 'Visual export ready · Optional soundtrack can be added in 05 · Video & Audio'}
              </strong>
              <span>
                <Music2 size={12} />{' '}
                {project.soundtrack
                  ? `${project.soundtrack.source === 'licensed-catalogue'
                    ? 'Licensed Studio Original'
                    : project.soundtrack.source === 'acquired-open-licence'
                      ? 'Acquired Open-Licence Audio (Verified)'
                      : project.soundtrack.source === 'ai-imported'
                        ? 'ACE-Step AI Import (User Confirmed)'
                        : project.soundtrack.source === 'extracted-local'
                          ? 'Local Video Extraction (User Confirmed)'
                          : project.soundtrack.source === 'original-sound'
                            ? 'First-Party Procedural Audio'
                            : 'User Rights Confirmed'}${project.soundtrack.narrationTitle ? ` · Narration: ${project.soundtrack.narrationTitle}` : ''} · ${audioCheck.request.mix.sceneCues.length} scene cue(s)`
                  : 'YouTube discovery tracks are never mixed into video exports.'}
                {audioCheck.clientValidation.attributions && audioCheck.clientValidation.attributions.length > 0
                  ? ` · Attribution: ${audioCheck.clientValidation.attributions[0]}`
                  : ''}
              </span>
            </div>
          </>
        ) : (
          <>
            <AlertCircle size={15} />
            <div>
              <strong>Audio rights check blocked export</strong>
              <span>{audioCheck.clientValidation.reasons.join(' ')}</span>
              <span className="mp4-alt-suggestions">
                Eligible alternatives in Sound Studio:{' '}
                {suggestEligibleExportAlternatives(project.soundtrack?.mood, 3)
                  .map(alt => `${alt.title} (${alt.genre})`)
                  .join(' · ')}
              </span>
            </div>
          </>
        )}
      </div>

      <AttributionPanel report={attributionReport} compact />

      <div className="mp4-actions">
        {!rendering ? (
          <button
            type="button"
            className="wrapped-primary"
            onClick={() => void startRender()}
            disabled={!audioCheck.clientValidation.allowed || (caps ? (!caps.supportsWebCodecsMp4 && !caps.supportsWebmFallback) : false)}
          >
            <Clapperboard size={15} /> Render {format.toUpperCase()} Video
          </button>
        ) : (
          <button type="button" className="wrapped-outline" onClick={cancelRender}>
            <Square size={14} /> Cancel rendering
          </button>
        )}
      </div>

      {rendering && progress && (
        <div className="mp4-progress-box" role="status" aria-live="polite">
          <div className="mp4-progress-meta">
            <strong>{progress.sceneTitle}</strong>
            <span>{progress.percent}% · frame {progress.currentFrame}/{progress.totalFrames}</span>
          </div>
          <div className="mp4-progress-track">
            <div className="mp4-progress-fill" style={{ width: `${progress.percent}%` }} />
          </div>
        </div>
      )}

      {error && <p className="mp4-error-note"><AlertCircle size={14} /> {error}</p>}

      {output && previewUrl && (
        <div className="mp4-output-card">
          <div className="mp4-output-head">
            <div>
              <strong><CheckCircle2 size={15} /> Render Complete · {output.codecLabel}</strong>
              <small>
                {output.width}×{output.height} · {output.durationSec.toFixed(1)}s · {(output.blob.size / 1024 / 1024).toFixed(2)} MB · {output.audioIncluded ? 'Audio mixed' : 'Visual track'}
                {output.validation?.valid ? ` · Container verified (${output.validation.majorBrand || 'mp4'}: ftyp/moov/mdat)` : ''}
              </small>
            </div>
            <button type="button" className="wrapped-primary compact" onClick={downloadOutput}>
              <Download size={14} /> Download .{output.extension}
            </button>
          </div>
          <video ref={previewVideoRef} controls playsInline preload="metadata" src={previewUrl} className="mp4-output-video" />
          {output.warnings && output.warnings.length > 0 && (
            <p className="mp4-cap-note">{output.warnings.join(' ')}</p>
          )}
        </div>
      )}
    </div>
  );
}
