import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  ChevronLeft, ChevronRight, Pause, Play, RotateCcw, Volume2, VolumeX,
} from 'lucide-react';
import type {
  CustomWrappedTemplate,
  MediaAsset,
  WrappedProject,
  WrappedScene,
} from '../data/seed';
import type { AudioAsset } from '../types/soundStudio';
import { getTypographyPairing } from '../data/wrappedTemplates';
import { getSceneMediaIds, getSceneTimelineRanges, totalScenesDuration } from '../lib/sceneHistory';
import { resolveEffectiveSceneDesign } from '../lib/wrapped/customTemplates';
import { getMediaBlob } from '../lib/mediaStore';
import { getSynthesizedAudioUrl, hasSynthPreset } from '../lib/sound/audioSynthEngine';
import { getSoundEffectById } from '../lib/sound/originalSoundService';
import { getLicensedTrackById } from '../lib/sound/licensedAudioService';
import { PROCEDURAL_SFX_TEMPLATES, buildProceduralSfxBlob } from '../lib/sound/proceduralSfxGenerator';
import { buildCanonicalTimeline, evaluateLayerAtTime, normalizeTrackStates } from '../lib/wrapped/timelineEngine';
import MixedMediaComposer from './MixedMediaComposer';

type Props = {
  project: WrappedProject;
  scenes: WrappedScene[];
  mediaAssets: MediaAsset[];
  userAudioAssets: AudioAsset[];
  customTemplates?: CustomWrappedTemplate[];
  onClose?: () => void;
};

/**
 * Full-story recipient player synced to exact scene manifest durations,
 * mixed-media compositions, custom design settings, continuous soundtrack,
 * timed scene SFX cues, and optional narration ducking.
 */
export default function WrappedStoryPlayer({
  project,
  scenes,
  mediaAssets,
  userAudioAssets,
  customTemplates = [],
}: Props) {
  const manifest = useMemo(() => buildCanonicalTimeline(project, scenes), [project, scenes]);
  const trackStates = useMemo(() => normalizeTrackStates(project.timelineTracks), [project.timelineTracks]);
  const ranges = useMemo(() => getSceneTimelineRanges(scenes), [scenes]);
  const totalSec = useMemo(() => manifest.totalDurationSec || totalScenesDuration(scenes), [manifest.totalDurationSec, scenes]);

  const [playing, setPlaying] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [muted, setMuted] = useState(false);
  const [sceneIndex, setSceneIndex] = useState(0);
  const [soundtrackNotice, setSoundtrackNotice] = useState('');

  const musicAudioRef = useRef<HTMLAudioElement | null>(null);
  const narrationAudioRef = useRef<HTMLAudioElement | null>(null);
  const sfxAudioRef = useRef<HTMLAudioElement | null>(null);
  const objUrlsRef = useRef<string[]>([]);
  const lastSfxSceneRef = useRef<string>('');
  const lastTickRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);

  const activeRange = ranges[sceneIndex] || ranges[0];
  const activeScene = activeRange?.scene;
  const activeDesign = resolveEffectiveSceneDesign(project, activeScene, customTemplates);
  const activeTypo = getTypographyPairing(activeDesign.fontPairing);
  const visualAssets = useMemo(
    () => mediaAssets.filter(a => a.kind === 'image' || a.kind === 'video'),
    [mediaAssets]
  );
  const activeMediaAssets = useMemo(() => {
    if (!activeScene) return [];
    return getSceneMediaIds(activeScene)
      .map(id => visualAssets.find(a => a.id === id))
      .filter((a): a is MediaAsset => Boolean(a));
  }, [activeScene, visualAssets]);

  // Cleanup all audio & object URLs on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      musicAudioRef.current?.pause();
      narrationAudioRef.current?.pause();
      sfxAudioRef.current?.pause();
      objUrlsRef.current.forEach(u => {
        try { URL.revokeObjectURL(u); } catch { /* ignore */ }
      });
      objUrlsRef.current = [];
    };
  }, []);

  const ensureAudioSourcesLoaded = async () => {
    const st = project.soundtrack;
    if (!st) return;
    const sourceKind = st.source as string;
    if (sourceKind === 'youtube-discovery' || sourceKind === 'public-chart-discovery') {
      setSoundtrackNotice('External discovery tracks stay preview-only and are not played inside stories.');
      return;
    }

    // Load continuous soundtrack once
    if (!musicAudioRef.current) {
      let url = '';
      if (st.source === 'licensed-catalogue') {
        const track = getLicensedTrackById(st.trackId);
        const preset = st.synthPresetId || track?.synthPresetId;
        if (preset && hasSynthPreset(preset)) {
          url = getSynthesizedAudioUrl(preset);
        }
      } else {
        const asset = userAudioAssets.find(a => a.id === st.trackId);
        const blobId = st.mediaBlobId || asset?.mediaBlobId;
        if (blobId) {
          const blob = await getMediaBlob(blobId);
          if (blob) {
            url = URL.createObjectURL(blob);
            objUrlsRef.current.push(url);
          }
        }
      }
      if (url) {
        const el = new Audio(url);
        el.loop = st.loop !== false;
        el.preload = 'auto';
        musicAudioRef.current = el;
      }
    }

    // Load narration track if present
    if (!narrationAudioRef.current && st.narrationAssetId) {
      const narr = userAudioAssets.find(a => a.id === st.narrationAssetId);
      if (narr?.mediaBlobId) {
        const blob = await getMediaBlob(narr.mediaBlobId);
        if (blob) {
          const url = URL.createObjectURL(blob);
          objUrlsRef.current.push(url);
          const el = new Audio(url);
          el.preload = 'auto';
          narrationAudioRef.current = el;
        }
      }
    }
  };

  // Trigger timed scene SFX cue on scene change while playing
  useEffect(() => {
    if (!playing || muted || !activeScene) return;
    if (lastSfxSceneRef.current === activeScene.id) return;
    lastSfxSceneRef.current = activeScene.id;

    const cueId = activeScene.soundEffectId || project.soundtrack?.sceneCues?.find(c => c.sceneId === activeScene.id)?.soundEffectId;
    if (!cueId) return;
    if (trackStates.some(t => t.id === 'sfx' && t.muted)) return;
    const sfx = getSoundEffectById(cueId);
    let url = '';
    if (sfx && hasSynthPreset(sfx.synthPresetId)) {
      url = getSynthesizedAudioUrl(sfx.synthPresetId);
    } else {
      const proc = PROCEDURAL_SFX_TEMPLATES.find(p => p.id === cueId);
      if (proc) {
        const res = buildProceduralSfxBlob({
          kind: proc.id,
          durationSec: Math.min(6, proc.defaultDurationSec),
          intensity: proc.defaultIntensity,
          volume: proc.defaultVolume,
        });
        url = URL.createObjectURL(res.blob);
        objUrlsRef.current.push(url);
      }
    }
    if (!url) return;
    try {
      if (!sfxAudioRef.current) sfxAudioRef.current = new Audio();
      sfxAudioRef.current.src = url;
      sfxAudioRef.current.volume = Math.max(0, Math.min(1, activeScene.soundEffectVolume ?? 0.72));
      void sfxAudioRef.current.play().catch(() => {});
    } catch {
      // ignore SFX decode issues
    }
  }, [playing, muted, activeScene, project.soundtrack?.sceneCues, trackStates]);

  // Keep mute & volume synced
  useEffect(() => {
    const st = project.soundtrack;
    const baseVol = st
      ? (st.narrationAssetId ? Math.min(st.volume, st.musicDuckingVolume ?? 0.28) : st.volume)
      : 0.65;
    if (musicAudioRef.current) {
      musicAudioRef.current.muted = muted;
      musicAudioRef.current.volume = Math.max(0, Math.min(1, baseVol));
    }
    if (narrationAudioRef.current) {
      narrationAudioRef.current.muted = muted;
      narrationAudioRef.current.volume = Math.max(0, Math.min(1, st?.narrationVolume ?? 0.95));
    }
    if (sfxAudioRef.current) {
      sfxAudioRef.current.muted = muted;
    }
  }, [muted, project.soundtrack]);

  // Smooth playback clock advancing scenes automatically
  useEffect(() => {
    if (!playing) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      musicAudioRef.current?.pause();
      narrationAudioRef.current?.pause();
      return;
    }

    lastTickRef.current = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.25, Math.max(0, (now - lastTickRef.current) / 1000));
      lastTickRef.current = now;
      setElapsedSec(prev => {
        const next = prev + dt;
        if (next >= totalSec) {
          setPlaying(false);
          musicAudioRef.current?.pause();
          narrationAudioRef.current?.pause();
          setSceneIndex(Math.max(0, ranges.length - 1));
          return totalSec;
        }
        const hitIdx = ranges.findIndex(r => next >= r.startSec && next < r.endSec);
        if (hitIdx >= 0 && hitIdx !== sceneIndex) setSceneIndex(hitIdx);
        return next;
      });
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, totalSec, ranges, sceneIndex]);

  const handleTogglePlay = async () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (elapsedSec >= totalSec - 0.1) {
      setElapsedSec(0);
      setSceneIndex(0);
      lastSfxSceneRef.current = '';
      if (musicAudioRef.current) musicAudioRef.current.currentTime = project.soundtrack?.trimStartSec || 0;
      if (narrationAudioRef.current) narrationAudioRef.current.currentTime = 0;
    }
    await ensureAudioSourcesLoaded();
    const st = project.soundtrack;
    const baseVol = st
      ? (st.narrationAssetId ? Math.min(st.volume, st.musicDuckingVolume ?? 0.28) : st.volume)
      : 0.65;
    if (musicAudioRef.current) {
      musicAudioRef.current.muted = muted;
      musicAudioRef.current.volume = Math.max(0, Math.min(1, baseVol));
      if (musicAudioRef.current.currentTime < (st?.trimStartSec || 0)) {
        musicAudioRef.current.currentTime = st?.trimStartSec || 0;
      }
      void musicAudioRef.current.play().catch(() => {});
    }
    if (narrationAudioRef.current) {
      narrationAudioRef.current.muted = muted;
      narrationAudioRef.current.volume = Math.max(0, Math.min(1, st?.narrationVolume ?? 0.95));
      void narrationAudioRef.current.play().catch(() => {});
    }
    setPlaying(true);
  };

  const jumpToScene = (idx: number) => {
    const clamped = Math.max(0, Math.min(ranges.length - 1, idx));
    const target = ranges[clamped];
    if (!target) return;
    setSceneIndex(clamped);
    setElapsedSec(target.startSec);
    lastSfxSceneRef.current = '';
    if (musicAudioRef.current && target.startSec < (musicAudioRef.current.duration || 999)) {
      musicAudioRef.current.currentTime = (project.soundtrack?.trimStartSec || 0) + target.startSec % Math.max(1, musicAudioRef.current.duration || 20);
    }
    if (narrationAudioRef.current && target.startSec < (narrationAudioRef.current.duration || 999)) {
      narrationAudioRef.current.currentTime = target.startSec;
    }
  };

  const handleRestart = () => {
    setPlaying(false);
    setElapsedSec(0);
    setSceneIndex(0);
    lastSfxSceneRef.current = '';
    if (musicAudioRef.current) musicAudioRef.current.currentTime = project.soundtrack?.trimStartSec || 0;
    if (narrationAudioRef.current) narrationAudioRef.current.currentTime = 0;
  };

  if (!activeScene) return null;

  const progressPct = totalSec > 0 ? Math.min(100, (elapsedSec / totalSec) * 100) : 0;
  const animClass = `story-anim-${activeDesign.entranceAnim || 'fade-soft'} story-transition-${activeScene.transition || 'fade'}`;

  return (
    <div className="story-player-shell">
      <div className="story-player-bars" role="tablist" aria-label="Story progress segments">
        {ranges.map((r, i) => {
          const fill = i < sceneIndex ? 100 : i > sceneIndex ? 0 : Math.min(100, Math.max(0, ((elapsedSec - r.startSec) / Math.max(0.5, r.durationSec)) * 100));
          return (
            <button
              key={r.scene.id}
              type="button"
              role="tab"
              aria-selected={i === sceneIndex}
              aria-label={`Jump to scene ${i + 1}: ${r.scene.title}`}
              className="story-bar-segment"
              onClick={() => jumpToScene(i)}
            >
              <span style={{ width: `${fill}%`, background: activeDesign.accentColor }} />
            </button>
          );
        })}
      </div>

      <article
        key={activeScene.id}
        className={`wrapped-stage-card story-player-stage format-${project.outputFormat} ${animClass}`}
        style={{
          background: activeDesign.backgroundGradient || activeDesign.backgroundColor,
          color: activeDesign.foregroundColor,
          ['--wrapped-accent' as string]: activeDesign.accentColor,
          textAlign: activeDesign.textAlign,
        } as CSSProperties}
      >
        <div className="wrapped-stage-top">
          <span>A YEAR OF US · {project.year}</span>
          <span>{activeScene.label.toUpperCase()}</span>
        </div>

        {activeMediaAssets.length > 0 && (
          <div className="story-player-media">
            <MixedMediaComposer
              mediaAssets={activeMediaAssets}
              composition={activeScene.composition || 'full-photo'}
              design={activeDesign}
              photoEdits={project.photoEdits}
              videoEdits={project.videoEdits}
              playVideos={playing}
              mutedVideos={muted || activeDesign.includeVideoAudio === false}
              masterVideoVolume={activeDesign.videoAudioVolume ?? 0.85}
            />
          </div>
        )}

        <div className="story-player-copy">
          <h2
            style={{
              fontFamily: activeTypo.headingFont,
              fontWeight: activeDesign.headingWeight,
              letterSpacing: `${activeDesign.letterSpacing}em`,
              lineHeight: activeDesign.lineHeight,
            }}
          >
            {activeScene.title}
          </h2>
          <p style={{ fontFamily: activeTypo.bodyFont, lineHeight: activeDesign.lineHeight }}>
            {activeScene.body}
          </p>
        </div>

        {/* Evaluated Multi-Layer Keyframed Overlays (Text, Shapes, Overlays) */}
        {(activeScene.layers || [])
          .slice()
          .sort((a, b) => a.zIndex - b.zIndex)
          .map(layer => {
            if (layer.visible === false) return null;
            if (layer.kind === 'text' && trackStates.some(t => t.id === 'text' && !t.visible)) return null;
            if ((layer.kind === 'shape' || layer.kind === 'overlay') && trackStates.some(t => t.id === 'overlay' && !t.visible)) return null;
            const localTime = Math.max(0, elapsedSec - (activeRange?.startSec || 0));
            const ev = evaluateLayerAtTime(layer, localTime);
            if (ev.opacity <= 0.01) return null;
            return (
              <div
                key={layer.id}
                className={`story-player-custom-layer kind-${layer.kind}`}
                style={{
                  left: `${ev.x}%`,
                  top: `${ev.y}%`,
                  width: `${layer.width}%`,
                  height: layer.kind === 'text' ? 'auto' : `${layer.height}%`,
                  opacity: ev.opacity,
                  zIndex: layer.zIndex + 5,
                  transform: `translate(-50%, -50%) scale(${ev.scale}) rotate(${ev.rotation}deg)`,
                  color: layer.color || activeDesign.foregroundColor,
                  background:
                    layer.kind === 'overlay'
                      ? layer.overlayKind === 'glow' || layer.overlayKind === 'light-leak'
                        ? `radial-gradient(circle, ${activeDesign.accentColor}44, transparent 70%)`
                        : 'rgba(18,16,14,0.28)'
                      : layer.backgroundColor || 'transparent',
                  borderRadius: layer.shapeKind === 'circle' ? '999px' : layer.shapeKind === 'pill' ? '18px' : '6px',
                  border: layer.kind === 'shape' ? `2px solid ${layer.color || activeDesign.accentColor}` : undefined,
                  fontSize: layer.fontSize ? `${Math.round(layer.fontSize * 0.8)}px` : undefined,
                }}
              >
                {layer.kind === 'text' && <span>{layer.text || layer.name}</span>}
              </div>
            );
          })}

        <div className="wrapped-stage-footer">
          <span>{project.recipient ? `For ${project.recipient}` : project.ownerName || 'The TechSpace'}</span>
          <span>{sceneIndex + 1} / {ranges.length}</span>
        </div>
      </article>

      <div className="story-player-controls">
        <button type="button" className="wrapped-outline compact" onClick={() => jumpToScene(sceneIndex - 1)} disabled={sceneIndex === 0} aria-label="Previous scene">
          <ChevronLeft size={15} />
        </button>
        <button type="button" className="wrapped-primary compact" onClick={() => void handleTogglePlay()}>
          {playing ? <><Pause size={15} /> Pause story</> : <><Play size={15} /> {elapsedSec > 0 && elapsedSec < totalSec ? 'Resume story' : 'Play full story'}</>}
        </button>
        <button type="button" className="wrapped-outline compact" onClick={() => jumpToScene(sceneIndex + 1)} disabled={sceneIndex >= ranges.length - 1} aria-label="Next scene">
          <ChevronRight size={15} />
        </button>
        <button type="button" className="wrapped-outline compact" onClick={handleRestart} aria-label="Restart story">
          <RotateCcw size={14} />
        </button>
        <button type="button" className="wrapped-outline compact" onClick={() => setMuted(m => !m)} aria-label={muted ? 'Unmute audio' : 'Mute audio'}>
          {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
        </button>
        <span className="story-player-clock">{elapsedSec.toFixed(1)}s / {totalSec.toFixed(1)}s ({Math.round(progressPct)}%)</span>
      </div>

      {soundtrackNotice && <p className="story-player-notice">{soundtrackNotice}</p>}
      {project.soundtrack && (
        <p className="story-player-track-tag">
          Soundtrack: <strong>{project.soundtrack.title}</strong>
          {project.soundtrack.narrationTitle ? ` · Narration: ${project.soundtrack.narrationTitle} (music ducks automatically)` : ''}
        </p>
      )}
    </div>
  );
}
