import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy, Diamond, Eye, EyeOff, Film, Image as ImageIcon, Layers, Lock, Magnet, Music2,
  Pause, Play, Plus, Redo2, Scissors, Shapes, Sparkles, Trash2, Type, Undo2, Unlock,
  Volume2, VolumeX, ZoomIn, ZoomOut,
} from 'lucide-react';
import type {
  KeyframeEasing,
  MediaAsset,
  MediaCompositionKind,
  SceneLayer,
  TimelineTrackState,
  WrappedDesignSettings,
  WrappedProject,
  WrappedScene,
} from '../data/seed';
import { MEDIA_COMPOSITIONS } from '../data/wrappedTemplates';
import { ORIGINAL_SOUND_EFFECTS } from '../lib/sound/originalSoundService';
import { AMBIENT_SOUNDSCAPE_TEMPLATES, PROCEDURAL_SFX_TEMPLATES } from '../lib/sound/proceduralSfxGenerator';
import {
  canRedo,
  canUndo,
  createHistory,
  getSceneMediaIds,
  pushHistory,
  redoHistory,
  undoHistory,
  type HistoryStack,
} from '../lib/sceneHistory';
import {
  addLayerToScene,
  buildCanonicalTimeline,
  evaluateLayerAtTime,
  evaluateSceneTransition,
  findSceneAtTime,
  normalizeTrackStates,
  removeLayerFromScene,
  removeLayerKeyframe,
  snapTime,
  splitSceneAtPlayhead,
  updateLayerInScene,
  upsertLayerKeyframe,
} from '../lib/wrapped/timelineEngine';
import MixedMediaComposer from './MixedMediaComposer';

type Props = {
  project: WrappedProject;
  scenes: WrappedScene[];
  design: WrappedDesignSettings;
  mediaAssets: MediaAsset[];
  onScenesChange: (nextScenes: WrappedScene[]) => void;
  onProjectPatch: (patch: Partial<WrappedProject>) => void;
  notify: (message: string) => void;
};

type ProSnapshot = {
  scenes: WrappedScene[];
  timelineTracks: TimelineTrackState[];
};

const EASING_OPTIONS: { id: KeyframeEasing; label: string }[] = [
  { id: 'linear', label: 'Linear' },
  { id: 'ease-in', label: 'Ease In' },
  { id: 'ease-out', label: 'Ease Out' },
  { id: 'ease-in-out', label: 'Ease In-Out' },
  { id: 'spring', label: 'Spring' },
];

const TRANSITION_OPTIONS: Array<{ id: NonNullable<WrappedScene['transition']>; label: string }> = [
  { id: 'fade', label: 'Smooth Fade' },
  { id: 'slide', label: 'Slide Cut' },
  { id: 'zoom', label: 'Zoom Blend' },
  { id: 'cut', label: 'Clean Cut' },
];

function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export default function ProTimelineWorkspace({
  project,
  scenes,
  design,
  mediaAssets,
  onScenesChange,
  onProjectPatch,
  notify,
}: Props) {
  const normalizedTracks = useMemo(
    () => normalizeTrackStates(project.timelineTracks),
    [project.timelineTracks]
  );

  const [history, setHistory] = useState<HistoryStack<ProSnapshot>>(() =>
    createHistory({ scenes, timelineTracks: normalizedTracks })
  );

  // Sync external edits (e.g. from Guided or Advanced mode) when project ID or scene structure changes externally
  const lastCommittedRef = useRef<string>('');
  useEffect(() => {
    const signature = `${project.id}:${scenes.map(s => `${s.id}:${s.durationSec}:${s.title}:${(s.layers || []).length}`).join('|')}`;
    if (signature !== lastCommittedRef.current) {
      setHistory(createHistory({ scenes, timelineTracks: normalizedTracks }));
      lastCommittedRef.current = signature;
    }
  }, [project.id, scenes, normalizedTracks]);

  const activeScenes = history.present.scenes;
  const activeTracks = history.present.timelineTracks;

  const manifest = useMemo(
    () => buildCanonicalTimeline({ ...project, timelineTracks: activeTracks }, activeScenes, mediaAssets),
    [project, activeTracks, activeScenes, mediaAssets]
  );

  const [playheadSec, setPlayheadSec] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [zoomPxPerSec, setZoomPxPerSec] = useState(44);
  const [snapGridSec, setSnapGridSec] = useState<number>(0.25);
  const [selectedSceneId, setSelectedSceneId] = useState<string>(activeScenes[0]?.id || '');
  const [selectedLayerId, setSelectedLayerId] = useState<string>('');
  const [inspectorTab, setInspectorTab] = useState<'scene' | 'layer'>('scene');
  const [keyframeEasing, setKeyframeEasing] = useState<KeyframeEasing>('ease-in-out');

  const rafRef = useRef<number | null>(null);
  const lastFrameTsRef = useRef<number>(0);

  const playheadHit = useMemo(
    () => findSceneAtTime(manifest, playheadSec),
    [manifest, playheadSec]
  );
  const playheadEntry = playheadHit?.entry || manifest.scenes[0] || null;

  const selectedScene = useMemo(
    () => activeScenes.find(s => s.id === selectedSceneId) || playheadEntry?.scene || activeScenes[0] || null,
    [activeScenes, selectedSceneId, playheadEntry]
  );

  const selectedSceneEntry = useMemo(
    () => manifest.scenes.find(e => e.scene.id === selectedScene?.id) || playheadEntry,
    [manifest, selectedScene, playheadEntry]
  );

  const selectedLayer: SceneLayer | null = useMemo(() => {
    if (!selectedScene || !selectedLayerId) return null;
    return (selectedScene.layers || []).find(l => l.id === selectedLayerId) || null;
  }, [selectedScene, selectedLayerId]);

  const projectMedia = useMemo(
    () =>
      project.mediaIds
        .map(id => mediaAssets.find(a => a.id === id))
        .filter((a): a is MediaAsset => Boolean(a)),
    [project.mediaIds, mediaAssets]
  );

  const commit = (nextScenes: WrappedScene[], nextTracks: TimelineTrackState[] = activeTracks) => {
    const snap: ProSnapshot = { scenes: nextScenes, timelineTracks: nextTracks };
    lastCommittedRef.current = `${project.id}:${nextScenes.map(s => `${s.id}:${s.durationSec}:${s.title}:${(s.layers || []).length}`).join('|')}`;
    setHistory(prev => pushHistory(prev, snap));
    onScenesChange(nextScenes);
    if (nextTracks !== activeTracks) {
      onProjectPatch({ timelineTracks: nextTracks });
    }
  };

  const handleUndo = () => {
    if (!canUndo(history)) return;
    const prev = undoHistory(history);
    lastCommittedRef.current = `${project.id}:${prev.present.scenes.map(s => `${s.id}:${s.durationSec}:${s.title}:${(s.layers || []).length}`).join('|')}`;
    setHistory(prev);
    onScenesChange(prev.present.scenes);
    onProjectPatch({ timelineTracks: prev.present.timelineTracks });
  };

  const handleRedo = () => {
    if (!canRedo(history)) return;
    const next = redoHistory(history);
    lastCommittedRef.current = `${project.id}:${next.present.scenes.map(s => `${s.id}:${s.durationSec}:${s.title}:${(s.layers || []).length}`).join('|')}`;
    setHistory(next);
    onScenesChange(next.present.scenes);
    onProjectPatch({ timelineTracks: next.present.timelineTracks });
  };

  // Playback loop synced to canonical manifest
  useEffect(() => {
    if (!playing) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      return;
    }
    lastFrameTsRef.current = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastFrameTsRef.current) / 1000);
      lastFrameTsRef.current = now;
      setPlayheadSec(prev => {
        const next = prev + dt;
        if (next >= manifest.totalDurationSec) {
          setPlaying(false);
          return 0;
        }
        return next;
      });
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, manifest.totalDurationSec]);

  // Keep selected scene synchronized when scrubbing
  const seekTo = (rawSec: number) => {
    const snapped = snapGridSec > 0 ? snapTime(rawSec, snapGridSec, true) : Number(Math.max(0, rawSec).toFixed(2));
    const clamped = Math.max(0, Math.min(manifest.totalDurationSec, snapped));
    setPlayheadSec(clamped);
    const hit = findSceneAtTime(manifest, clamped);
    if (hit && hit.entry.scene.id !== selectedSceneId) {
      setSelectedSceneId(hit.entry.scene.id);
    }
  };

  const patchScene = (sceneId: string, patch: Partial<WrappedScene>) => {
    const next = activeScenes.map(s => (s.id === sceneId ? { ...s, ...patch } : s));
    commit(next);
  };

  const handleSplitAtPlayhead = () => {
    const targetEntry = playheadEntry || selectedSceneEntry;
    if (!targetEntry) return;
    // If playhead is at the exact start or end of a scene, split cleanly near its midpoint so the action feels responsive
    let splitGlobalSec = playheadSec;
    if (splitGlobalSec <= targetEntry.startSec + 0.55 || splitGlobalSec >= targetEntry.endSec - 0.55) {
      splitGlobalSec = targetEntry.startSec + targetEntry.durationSec / 2;
    }
    const newId = `scene-${crypto.randomUUID().slice(0, 8)}`;
    const res = splitSceneAtPlayhead(activeScenes, splitGlobalSec, newId);
    if (!res.newSceneId) {
      notify('Choose an unlocked scene that is at least 1.5 seconds long to split it.');
      return;
    }
    commit(res.scenes);
    setSelectedSceneId(res.newSceneId);
    const nextScene = res.scenes.find(s => s.id === res.newSceneId);
    if (nextScene?.layers?.length) {
      setSelectedLayerId(nextScene.layers[0].id);
    }
    notify(`Split "${targetEntry.scene.title || targetEntry.scene.label}" at ${formatTimecode(splitGlobalSec)}.`);
  };

  const handleDuplicateScene = () => {
    if (!selectedScene) return;
    const idx = activeScenes.findIndex(s => s.id === selectedScene.id);
    if (idx === -1) return;
    const copy: WrappedScene = {
      ...selectedScene,
      id: `scene-${crypto.randomUUID().slice(0, 8)}`,
      title: `${selectedScene.title} (Copy)`.slice(0, 90),
      layers: (selectedScene.layers || []).map(l => ({ ...l, id: `layer-${crypto.randomUUID().slice(0, 8)}` })),
    };
    const next = [...activeScenes.slice(0, idx + 1), copy, ...activeScenes.slice(idx + 1)];
    commit(next);
    setSelectedSceneId(copy.id);
    notify(`Duplicated scene "${selectedScene.title || selectedScene.label}".`);
  };

  const handleDeleteScene = () => {
    if (!selectedScene) return;
    if (activeScenes.length <= 1) {
      notify('A story must keep at least one scene.');
      return;
    }
    const next = activeScenes.filter(s => s.id !== selectedScene.id);
    commit(next);
    setSelectedSceneId(next[0].id);
    setSelectedLayerId('');
    notify(`Deleted scene "${selectedScene.title || selectedScene.label}".`);
  };

  const handleAddScene = () => {
    const created: WrappedScene = {
      id: `scene-${crypto.randomUUID().slice(0, 8)}`,
      kind: 'highlights',
      label: 'Custom Scene',
      title: 'New story moment',
      subtitle: 'Add a caption or media layer',
      body: 'Describe this memory in your own words.',
      mediaIds: [],
      composition: 'full-photo',
      durationSec: 4,
      transition: 'fade',
      hidden: false,
      layers: [],
    };
    const next = [...activeScenes, created];
    commit(next);
    setSelectedSceneId(created.id);
    notify('Added a new scene to the timeline.');
  };

  const handleAddLayer = (kind: SceneLayer['kind'], opts?: Partial<Omit<SceneLayer, 'zIndex'>>) => {
    if (!selectedScene) return;
    const layerId = `layer-${crypto.randomUUID().slice(0, 8)}`;
    const base: Omit<SceneLayer, 'zIndex'> = {
      id: layerId,
      kind,
      name:
        kind === 'text'
          ? 'Title Overlay'
          : kind === 'shape'
            ? 'Accent Frame'
            : kind === 'overlay'
              ? 'Warm Atmosphere'
              : kind === 'image'
                ? 'Photo Layer'
                : 'Video Layer',
      x: 50,
      y: kind === 'text' ? 22 : 50,
      width: kind === 'text' ? 76 : kind === 'overlay' ? 100 : 34,
      height: kind === 'text' ? 16 : kind === 'overlay' ? 100 : 28,
      scale: 1,
      rotation: 0,
      opacity: kind === 'overlay' ? 0.55 : 0.96,
      visible: true,
      locked: false,
      text: kind === 'text' ? 'A moment worth keeping' : undefined,
      color: kind === 'text' ? design.foregroundColor : design.accentColor,
      backgroundColor: kind === 'shape' ? `${design.accentColor}26` : 'transparent',
      fontSize: kind === 'text' ? 24 : undefined,
      shapeKind: kind === 'shape' ? 'pill' : undefined,
      overlayKind: kind === 'overlay' ? 'glow' : undefined,
      keyframes: [],
      ...opts,
    };
    const updatedScenes = addLayerToScene(activeScenes, selectedScene.id, base);
    commit(updatedScenes);
    setSelectedLayerId(layerId);
    setInspectorTab('layer');
    notify(`Added ${base.name} to "${selectedScene.title || selectedScene.label}".`);
  };

  const handleUpdateLayer = (patch: Partial<SceneLayer>) => {
    if (!selectedScene || !selectedLayer) return;
    if (selectedLayer.locked && patch.locked !== false) {
      notify('Unlock this layer first to edit its properties.');
      return;
    }
    const updatedScenes = updateLayerInScene(activeScenes, selectedScene.id, selectedLayer.id, patch);
    commit(updatedScenes);
  };

  const handleDeleteLayer = (layerId: string) => {
    if (!selectedScene) return;
    const updatedScenes = removeLayerFromScene(activeScenes, selectedScene.id, layerId);
    commit(updatedScenes);
    if (selectedLayerId === layerId) {
      setSelectedLayerId('');
      setInspectorTab('scene');
    }
    notify('Removed layer from scene.');
  };

  const sceneLocalTime = useMemo(() => {
    if (!selectedSceneEntry) return 0;
    return Math.max(0, Math.min(selectedSceneEntry.durationSec, playheadSec - selectedSceneEntry.startSec));
  }, [selectedSceneEntry, playheadSec]);

  const handleUpsertKeyframe = () => {
    if (!selectedScene || !selectedLayer) return;
    const evalNow = evaluateLayerAtTime(selectedLayer, sceneLocalTime);
    const updatedScenes = upsertLayerKeyframe(activeScenes, selectedScene.id, selectedLayer.id, {
      timeSec: Number(sceneLocalTime.toFixed(2)),
      x: Number(evalNow.x.toFixed(1)),
      y: Number(evalNow.y.toFixed(1)),
      scale: Number(evalNow.scale.toFixed(2)),
      rotation: Number(evalNow.rotation.toFixed(1)),
      opacity: Number(evalNow.opacity.toFixed(2)),
      easing: keyframeEasing,
    });
    commit(updatedScenes);
    notify(`Saved keyframe at ${sceneLocalTime.toFixed(1)}s (${keyframeEasing}).`);
  };

  const handleDeleteKeyframe = (timeSec: number) => {
    if (!selectedScene || !selectedLayer) return;
    const updatedScenes = removeLayerKeyframe(activeScenes, selectedScene.id, selectedLayer.id, timeSec);
    commit(updatedScenes);
  };

  const toggleTrackProp = (trackId: TimelineTrackState['id'], prop: 'visible' | 'locked' | 'muted') => {
    const nextTracks = activeTracks.map(t => (t.id === trackId ? { ...t, [prop]: !t[prop] } : t));
    commit(activeScenes, nextTracks);
  };

  const toggleMediaOnSelectedScene = (mediaId: string) => {
    if (!selectedScene) return;
    const currentIds = getSceneMediaIds(selectedScene);
    const exists = currentIds.includes(mediaId);
    const nextIds = exists ? currentIds.filter(id => id !== mediaId) : [...currentIds, mediaId];
    patchScene(selectedScene.id, { mediaIds: nextIds, mediaId: nextIds[0] });
  };

  const isTrackVisible = (id: TimelineTrackState['id']) =>
    activeTracks.find(t => t.id === id)?.visible !== false;

  const stageEntry = playheadEntry || selectedSceneEntry;
  const stageScene = stageEntry?.scene || selectedScene;
  const stageLocalTime = stageEntry ? Math.max(0, playheadSec - stageEntry.startSec) : 0;
  const stageProgress = stageEntry && stageEntry.durationSec > 0 ? stageLocalTime / stageEntry.durationSec : 0;
  const stageTransition = stageEntry
    ? evaluateSceneTransition(stageScene?.transition, stageProgress, 360)
    : { alpha: 1, offsetX: 0, scale: 1 };

  const stageMediaAssets = useMemo(() => {
    if (!stageScene) return [];
    const showVideo = isTrackVisible('video');
    const showImages = isTrackVisible('image');
    return getSceneMediaIds(stageScene)
      .map(id => mediaAssets.find(a => a.id === id))
      .filter((a): a is MediaAsset => Boolean(a))
      .filter(a => (a.kind === 'video' ? showVideo : showImages));
  }, [stageScene, mediaAssets, activeTracks]);

  const timelineWidthPx = Math.max(680, Math.ceil(manifest.totalDurationSec * zoomPxPerSec) + 80);

  const stageAspectClass =
    project.outputFormat === 'cinematic'
      ? 'pro-aspect-wide'
      : project.outputFormat === 'square'
        ? 'pro-aspect-square'
        : project.outputFormat === 'print'
          ? 'pro-aspect-card'
          : 'pro-aspect-vertical';

  const rulerTicks = useMemo(() => {
    const step = zoomPxPerSec >= 60 ? 1 : zoomPxPerSec >= 32 ? 2 : 5;
    const ticks: number[] = [];
    for (let t = 0; t <= Math.ceil(manifest.totalDurationSec); t += step) {
      ticks.push(t);
    }
    return ticks;
  }, [manifest.totalDurationSec, zoomPxPerSec]);

  return (
    <section className="pro-timeline-workspace" aria-label="Pro Timeline Editor">
      {/* Top Editing Toolbar */}
      <div className="pro-top-toolbar">
        <div className="pro-toolbar-group">
          <button
            type="button"
            className="wrapped-primary compact"
            onClick={() => setPlaying(p => !p)}
            aria-label={playing ? 'Pause timeline' : 'Play timeline'}
          >
            {playing ? <Pause size={14} /> : <Play size={14} />}
            {playing ? 'Pause' : 'Play'}
          </button>
          <span className="pro-timecode" aria-live="off">
            {formatTimecode(playheadSec)} / {formatTimecode(manifest.totalDurationSec)}
          </span>
        </div>

        <div className="pro-toolbar-group">
          <button type="button" className="wrapped-outline compact" onClick={handleUndo} disabled={!canUndo(history)} title="Undo">
            <Undo2 size={14} /> Undo
          </button>
          <button type="button" className="wrapped-outline compact" onClick={handleRedo} disabled={!canRedo(history)} title="Redo">
            <Redo2 size={14} /> Redo
          </button>
          <button type="button" className="wrapped-outline compact" onClick={handleSplitAtPlayhead} title="Split scene at playhead">
            <Scissors size={14} /> Split
          </button>
          <button type="button" className="wrapped-outline compact" onClick={handleDuplicateScene} disabled={!selectedScene} title="Duplicate scene">
            <Copy size={14} /> Duplicate
          </button>
          <button type="button" className="wrapped-outline compact" onClick={handleAddScene} title="Add scene">
            <Plus size={14} /> Scene
          </button>
          <button type="button" className="wrapped-outline compact" onClick={handleDeleteScene} disabled={activeScenes.length <= 1} title="Delete scene">
            <Trash2 size={14} />
          </button>
        </div>

        <div className="pro-toolbar-group">
          <label className="pro-snap-control" title="Timeline snapping">
            <Magnet size={13} />
            <select
              value={snapGridSec}
              onChange={e => setSnapGridSec(Number(e.target.value))}
              aria-label="Snap grid interval"
            >
              <option value={0}>Snap Off</option>
              <option value={0.25}>0.25s</option>
              <option value={0.5}>0.5s</option>
              <option value={1}>1.0s</option>
            </select>
          </label>
          <button
            type="button"
            className="wrapped-outline compact"
            onClick={() => setZoomPxPerSec(z => Math.max(20, z - 12))}
            aria-label="Zoom out timeline"
          >
            <ZoomOut size={14} />
          </button>
          <button
            type="button"
            className="wrapped-outline compact"
            onClick={() => setZoomPxPerSec(z => Math.min(110, z + 12))}
            aria-label="Zoom in timeline"
          >
            <ZoomIn size={14} />
          </button>
        </div>
      </div>

      {/* Main 3-Column Editing Deck */}
      <div className="pro-main-deck">
        {/* Left Panel: Media & Layer Library */}
        <aside className="pro-left-panel">
          <div className="pro-panel-block">
            <div className="pro-panel-heading">
              <Layers size={14} />
              <strong>Add Layers</strong>
            </div>
            <div className="pro-layer-quick-grid">
              <button type="button" className="pro-tool-tile" onClick={() => handleAddLayer('text')}>
                <Type size={15} />
                <span>Text Overlay</span>
              </button>
              <button type="button" className="pro-tool-tile" onClick={() => handleAddLayer('shape')}>
                <Shapes size={15} />
                <span>Accent Shape</span>
              </button>
              <button type="button" className="pro-tool-tile" onClick={() => handleAddLayer('overlay')}>
                <Sparkles size={15} />
                <span>Light Overlay</span>
              </button>
            </div>
          </div>

          <div className="pro-panel-block">
            <div className="pro-panel-heading">
              <Film size={14} />
              <strong>Project Media ({projectMedia.length})</strong>
            </div>
            {projectMedia.length === 0 ? (
              <p className="pro-panel-empty">Upload photos or videos in Media step to place them on scenes.</p>
            ) : (
              <div className="pro-media-list">
                {projectMedia.map(asset => {
                  const attached = Boolean(selectedScene && getSceneMediaIds(selectedScene).includes(asset.id));
                  return (
                    <button
                      type="button"
                      key={asset.id}
                      className={`pro-media-chip ${attached ? 'attached' : ''}`}
                      onClick={() => toggleMediaOnSelectedScene(asset.id)}
                      title={attached ? 'Remove from active scene' : 'Attach to active scene'}
                    >
                      {asset.kind === 'video' ? <Film size={13} /> : <ImageIcon size={13} />}
                      <span className="pro-media-name">{asset.name}</span>
                      <span className="pro-media-tag">{attached ? 'On scene' : 'Add'}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pro-panel-block">
            <div className="pro-panel-heading">
              <Music2 size={14} />
              <strong>Ambient Bed</strong>
            </div>
            <select
              className="pro-compact-select"
              value={(project.audioLayers || []).find(l => l.kind === 'ambient')?.assetId || ''}
              onChange={e => {
                const tplId = e.target.value;
                const others = (project.audioLayers || []).filter(l => l.kind !== 'ambient');
                if (!tplId) {
                  onProjectPatch({ audioLayers: others });
                  return;
                }
                const tpl = AMBIENT_SOUNDSCAPE_TEMPLATES.find(a => a.id === tplId);
                if (!tpl) return;
                onProjectPatch({
                  audioLayers: [
                    ...others,
                    {
                      id: `layer-ambient-${tpl.id}`,
                      kind: 'ambient',
                      title: tpl.label,
                      assetId: tpl.id,
                      startAtSec: 0,
                      durationSec: tpl.defaultDurationSec,
                      volume: 0.28,
                      fadeInSec: 1.2,
                      fadeOutSec: 1.5,
                    },
                  ],
                });
                notify(`Layered "${tpl.label}" onto the Sound Effects track.`);
              }}
              aria-label="Select ambient soundbed"
            >
              <option value="">No ambient bed</option>
              {AMBIENT_SOUNDSCAPE_TEMPLATES.map(a => (
                <option key={a.id} value={a.id}>{a.label}</option>
              ))}
            </select>
          </div>
        </aside>

        {/* Centre Panel: Live Synchronised Canvas Preview */}
        <div className="pro-centre-stage">
          <div className="pro-stage-meta">
            <span>{stageScene?.label || 'Scene'}</span>
            <span>{project.outputFormat.toUpperCase()} · {project.theme.toUpperCase()}</span>
          </div>

          <div className={`pro-canvas-shell ${stageAspectClass}`} style={{ background: design.backgroundColor, color: design.foregroundColor }}>
            {stageScene && (
              <div
                className="pro-canvas-scene-layer"
                style={{
                  opacity: playing ? stageTransition.alpha : 1,
                  transform: playing
                    ? `translateX(${stageTransition.offsetX}px) scale(${stageTransition.scale})`
                    : 'none',
                }}
              >
                {stageMediaAssets.length > 0 ? (
                  <MixedMediaComposer
                    mediaAssets={stageMediaAssets}
                    composition={stageScene.composition || 'full-photo'}
                    design={design}
                    photoEdits={project.photoEdits}
                    videoEdits={project.videoEdits}
                    playVideos={playing}
                    mutedVideos={activeTracks.some(t => t.id === 'video' && t.muted)}
                  />
                ) : (
                  <div className="pro-canvas-backdrop" style={{ background: `radial-gradient(circle at 25% 20%, ${design.accentColor}38, transparent 60%)` }} />
                )}

                {isTrackVisible('text') && (
                  <div className="pro-canvas-copy">
                    <span className="pro-canvas-eyebrow" style={{ color: design.accentColor }}>
                      {stageScene.label}
                    </span>
                    <h3 style={{ color: design.foregroundColor }}>{stageScene.title}</h3>
                    {stageScene.subtitle && <p className="pro-canvas-sub">{stageScene.subtitle}</p>}
                  </div>
                )}

                {/* Independent Scene Layers with Evaluated Keyframe Transforms */}
                {(stageScene.layers || [])
                  .slice()
                  .sort((a, b) => a.zIndex - b.zIndex)
                  .map(layer => {
                    if (layer.visible === false) return null;
                    if (layer.kind === 'text' && !isTrackVisible('text')) return null;
                    if ((layer.kind === 'shape' || layer.kind === 'overlay') && !isTrackVisible('overlay')) return null;
                    if (layer.kind === 'image' && !isTrackVisible('image')) return null;
                    const evaluated = evaluateLayerAtTime(layer, stageLocalTime);
                    if (evaluated.opacity <= 0.01) return null;
                    const isSelected = layer.id === selectedLayerId && stageScene.id === selectedScene?.id;
                    return (
                      <div
                        key={layer.id}
                        role="button"
                        tabIndex={0}
                        className={`pro-canvas-layer-node ${isSelected ? 'selected' : ''} kind-${layer.kind}`}
                        onClick={e => {
                          e.stopPropagation();
                          setSelectedSceneId(stageScene.id);
                          setSelectedLayerId(layer.id);
                          setInspectorTab('layer');
                        }}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            setSelectedSceneId(stageScene.id);
                            setSelectedLayerId(layer.id);
                            setInspectorTab('layer');
                          }
                        }}
                        style={{
                          left: `${evaluated.x}%`,
                          top: `${evaluated.y}%`,
                          width: `${layer.width}%`,
                          height: layer.kind === 'text' ? 'auto' : `${layer.height}%`,
                          opacity: evaluated.opacity,
                          zIndex: layer.zIndex + 10,
                          transform: `translate(-50%, -50%) scale(${evaluated.scale}) rotate(${evaluated.rotation}deg)`,
                          color: layer.color || design.foregroundColor,
                          background:
                            layer.kind === 'overlay'
                              ? layer.overlayKind === 'glow' || layer.overlayKind === 'light-leak'
                                ? `radial-gradient(circle, ${design.accentColor}44, transparent 70%)`
                                : 'rgba(20,18,16,0.28)'
                              : layer.backgroundColor || 'transparent',
                          borderRadius:
                            layer.shapeKind === 'circle'
                              ? '999px'
                              : layer.shapeKind === 'pill'
                                ? '18px'
                                : '6px',
                          border:
                            layer.kind === 'shape'
                              ? `2px solid ${layer.color || design.accentColor}`
                              : layer.kind === 'overlay' && layer.overlayKind === 'frame-border'
                                ? `1px solid ${design.accentColor}99`
                                : undefined,
                          fontSize: layer.fontSize ? `${Math.round(layer.fontSize * 0.72)}px` : undefined,
                        }}
                      >
                        {layer.kind === 'text' && <span>{layer.text || layer.name}</span>}
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>

        {/* Right Panel: Properties & Keyframe Inspector */}
        <aside className="pro-right-inspector">
          <div className="pro-inspector-tabs">
            <button
              type="button"
              className={inspectorTab === 'scene' ? 'active' : ''}
              onClick={() => setInspectorTab('scene')}
            >
              Scene
            </button>
            <button
              type="button"
              className={inspectorTab === 'layer' ? 'active' : ''}
              onClick={() => setInspectorTab('layer')}
            >
              Layer ({selectedScene?.layers?.length || 0})
            </button>
          </div>

          {inspectorTab === 'scene' && selectedScene && (
            <div className="pro-inspector-body">
              <label>
                Title
                <input
                  value={selectedScene.title}
                  maxLength={90}
                  onChange={e => patchScene(selectedScene.id, { title: e.target.value })}
                />
              </label>
              <label>
                Subtitle
                <input
                  value={selectedScene.subtitle || ''}
                  maxLength={140}
                  onChange={e => patchScene(selectedScene.id, { subtitle: e.target.value })}
                />
              </label>
              <label>
                Duration ({selectedScene.durationSec}s)
                <input
                  type="range"
                  min={1}
                  max={20}
                  step={0.5}
                  value={selectedScene.durationSec}
                  onChange={e => patchScene(selectedScene.id, { durationSec: Number(e.target.value) })}
                />
              </label>
              <label>
                Composition
                <select
                  value={selectedScene.composition || 'full-photo'}
                  onChange={e => patchScene(selectedScene.id, { composition: e.target.value as MediaCompositionKind })}
                >
                  {MEDIA_COMPOSITIONS.map(c => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
              </label>
              <label>
                Transition
                <select
                  value={selectedScene.transition || 'fade'}
                  onChange={e => patchScene(selectedScene.id, { transition: e.target.value as WrappedScene['transition'] })}
                >
                  {TRANSITION_OPTIONS.map(t => (
                    <option key={t.id} value={t.id}>{t.label}</option>
                  ))}
                </select>
              </label>
              <label>
                Scene sound cue
                <select
                  value={selectedScene.soundEffectId || ''}
                  onChange={e => patchScene(selectedScene.id, { soundEffectId: e.target.value || undefined })}
                >
                  <option value="">None</option>
                  <optgroup label="Original Sound Effects">
                    {ORIGINAL_SOUND_EFFECTS.map(s => (
                      <option key={s.id} value={s.id}>{s.title}</option>
                    ))}
                  </optgroup>
                  <optgroup label="Procedural Studio SFX">
                    {PROCEDURAL_SFX_TEMPLATES.map(s => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </optgroup>
                </select>
              </label>
            </div>
          )}

          {inspectorTab === 'layer' && (
            <div className="pro-inspector-body">
              {selectedScene && (selectedScene.layers || []).length > 0 && (
                <div className="pro-layer-selector-list">
                  {(selectedScene.layers || []).map(l => (
                    <button
                      type="button"
                      key={l.id}
                      className={`pro-layer-pill ${l.id === selectedLayerId ? 'active' : ''}`}
                      onClick={() => setSelectedLayerId(l.id)}
                    >
                      <span>{l.name}</span>
                      <small>{(l.keyframes || []).length} kf</small>
                    </button>
                  ))}
                </div>
              )}

              {selectedLayer ? (
                <>
                  <div className="pro-layer-action-bar">
                    <button
                      type="button"
                      className="wrapped-outline compact"
                      onClick={() => handleUpdateLayer({ visible: selectedLayer.visible === false })}
                      aria-label={selectedLayer.visible === false ? 'Show layer' : 'Hide layer'}
                    >
                      {selectedLayer.visible === false ? <EyeOff size={13} /> : <Eye size={13} />}
                    </button>
                    <button
                      type="button"
                      className="wrapped-outline compact"
                      onClick={() => handleUpdateLayer({ locked: !selectedLayer.locked })}
                      aria-label={selectedLayer.locked ? 'Unlock layer' : 'Lock layer'}
                    >
                      {selectedLayer.locked ? <Lock size={13} /> : <Unlock size={13} />}
                    </button>
                    <button
                      type="button"
                      className="wrapped-outline compact"
                      onClick={() => handleDeleteLayer(selectedLayer.id)}
                    >
                      <Trash2 size={13} /> Remove
                    </button>
                  </div>

                  <label>
                    Layer name
                    <input value={selectedLayer.name} maxLength={60} onChange={e => handleUpdateLayer({ name: e.target.value })} />
                  </label>

                  {selectedLayer.kind === 'text' && (
                    <label>
                      Text copy
                      <input value={selectedLayer.text || ''} maxLength={140} onChange={e => handleUpdateLayer({ text: e.target.value })} />
                    </label>
                  )}

                  <div className="pro-two-col">
                    <label>
                      X ({selectedLayer.x}%)
                      <input type="range" min={5} max={95} step={1} value={selectedLayer.x} onChange={e => handleUpdateLayer({ x: Number(e.target.value) })} />
                    </label>
                    <label>
                      Y ({selectedLayer.y}%)
                      <input type="range" min={5} max={95} step={1} value={selectedLayer.y} onChange={e => handleUpdateLayer({ y: Number(e.target.value) })} />
                    </label>
                  </div>

                  <div className="pro-two-col">
                    <label>
                      Scale ({selectedLayer.scale.toFixed(2)}×)
                      <input type="range" min={0.3} max={2.5} step={0.05} value={selectedLayer.scale} onChange={e => handleUpdateLayer({ scale: Number(e.target.value) })} />
                    </label>
                    <label>
                      Rotate ({selectedLayer.rotation}°)
                      <input type="range" min={-180} max={180} step={2} value={selectedLayer.rotation} onChange={e => handleUpdateLayer({ rotation: Number(e.target.value) })} />
                    </label>
                  </div>

                  <div className="pro-two-col">
                    <label>
                      Opacity ({Math.round(selectedLayer.opacity * 100)}%)
                      <input type="range" min={0} max={1} step={0.05} value={selectedLayer.opacity} onChange={e => handleUpdateLayer({ opacity: Number(e.target.value) })} />
                    </label>
                    <label>
                      Accent Colour
                      <input type="color" value={selectedLayer.color || design.accentColor} onChange={e => handleUpdateLayer({ color: e.target.value })} />
                    </label>
                  </div>

                  {/* Keyframe Controls */}
                  <div className="pro-keyframe-box">
                    <div className="pro-panel-heading">
                      <Diamond size={13} />
                      <strong>Keyframes @ {sceneLocalTime.toFixed(1)}s</strong>
                    </div>
                    <div className="pro-two-col">
                      <select
                        value={keyframeEasing}
                        onChange={e => setKeyframeEasing(e.target.value as KeyframeEasing)}
                        aria-label="Keyframe easing curve"
                      >
                        {EASING_OPTIONS.map(opt => (
                          <option key={opt.id} value={opt.id}>{opt.label}</option>
                        ))}
                      </select>
                      <button type="button" className="wrapped-primary compact" onClick={handleUpsertKeyframe}>
                        <Diamond size={12} /> Keyframe
                      </button>
                    </div>
                    {(selectedLayer.keyframes || []).length > 0 && (
                      <div className="pro-kf-list">
                        {(selectedLayer.keyframes || []).map(kf => (
                          <div key={kf.timeSec} className="pro-kf-row">
                            <button
                              type="button"
                              className="pro-kf-jump"
                              onClick={() => selectedSceneEntry && seekTo(selectedSceneEntry.startSec + kf.timeSec)}
                            >
                              {kf.timeSec.toFixed(1)}s · {kf.easing || 'ease-in-out'}
                            </button>
                            <button type="button" className="pro-kf-del" onClick={() => handleDeleteKeyframe(kf.timeSec)} aria-label="Remove keyframe">
                              <Trash2 size={12} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <p className="pro-panel-empty">
                  Add a Text, Shape, or Light Overlay from the left panel, then animate its position, scale, rotation, or opacity with keyframes.
                </p>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* Bottom 7-Track Canonical Multitrack Timeline */}
      <div className="pro-bottom-timeline">
        <div className="pro-track-headers">
          <div className="pro-ruler-corner">Tracks</div>
          {activeTracks.map(track => {
            const isAudio = track.id === 'music' || track.id === 'sfx' || track.id === 'narration';
            return (
              <div key={track.id} className={`pro-track-header ${track.locked ? 'locked' : ''}`}>
                <span className="pro-track-label">{track.label}</span>
                <div className="pro-track-controls">
                  {isAudio ? (
                    <button
                      type="button"
                      className={track.muted ? 'active-flag' : ''}
                      onClick={() => toggleTrackProp(track.id, 'muted')}
                      aria-label={track.muted ? `Unmute ${track.label}` : `Mute ${track.label}`}
                      title={track.muted ? 'Unmute track' : 'Mute track'}
                    >
                      {track.muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={!track.visible ? 'active-flag' : ''}
                      onClick={() => toggleTrackProp(track.id, 'visible')}
                      aria-label={track.visible ? `Hide ${track.label}` : `Show ${track.label}`}
                      title={track.visible ? 'Hide track' : 'Show track'}
                    >
                      {track.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                    </button>
                  )}
                  <button
                    type="button"
                    className={track.locked ? 'active-flag' : ''}
                    onClick={() => toggleTrackProp(track.id, 'locked')}
                    aria-label={track.locked ? `Unlock ${track.label}` : `Lock ${track.label}`}
                    title={track.locked ? 'Unlock track' : 'Lock track'}
                  >
                    {track.locked ? <Lock size={12} /> : <Unlock size={12} />}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="pro-timeline-scroll">
          <div className="pro-timeline-canvas" style={{ width: `${timelineWidthPx}px` }}>
            {/* Playhead Needle */}
            <div
              className="pro-playhead-needle"
              style={{ left: `${playheadSec * zoomPxPerSec}px` }}
              aria-hidden="true"
            />

            {/* Time Ruler */}
            <div
              className="pro-time-ruler"
              role="slider"
              tabIndex={0}
              aria-label="Timeline playhead"
              aria-valuemin={0}
              aria-valuemax={Math.round(manifest.totalDurationSec)}
              aria-valuenow={Math.round(playheadSec)}
              onClick={e => {
                const rect = e.currentTarget.getBoundingClientRect();
                const sec = (e.clientX - rect.left) / zoomPxPerSec;
                seekTo(sec);
              }}
              onKeyDown={e => {
                if (e.key === 'ArrowRight') seekTo(playheadSec + 0.5);
                if (e.key === 'ArrowLeft') seekTo(playheadSec - 0.5);
              }}
            >
              {rulerTicks.map(t => (
                <span key={t} className="pro-ruler-tick" style={{ left: `${t * zoomPxPerSec}px` }}>
                  {t}s
                </span>
              ))}
            </div>

            {/* 7 Track Lanes */}
            {activeTracks.map(track => (
              <div key={track.id} className={`pro-track-lane lane-${track.id} ${!track.visible || track.muted ? 'dimmed' : ''}`}>
                {/* Track 1: Video */}
                {track.id === 'video' &&
                  manifest.scenes.map(entry => {
                    const hasVideo = entry.mediaIds.some(id => mediaAssets.find(m => m.id === id)?.kind === 'video');
                    return (
                      <button
                        type="button"
                        key={entry.scene.id}
                        className={`pro-clip-block clip-video ${entry.scene.id === selectedScene?.id ? 'selected' : ''} ${hasVideo ? 'has-media' : 'empty-slot'}`}
                        style={{ left: `${entry.startSec * zoomPxPerSec}px`, width: `${Math.max(24, entry.durationSec * zoomPxPerSec - 2)}px` }}
                        onClick={() => {
                          setSelectedSceneId(entry.scene.id);
                          setPlayheadSec(entry.startSec);
                          setInspectorTab('scene');
                        }}
                      >
                        <span>{hasVideo ? `Video · ${entry.scene.title}` : entry.scene.title || entry.scene.label}</span>
                        <small>{entry.durationSec}s</small>
                      </button>
                    );
                  })}

                {/* Track 2: Images */}
                {track.id === 'image' &&
                  manifest.scenes.map(entry => {
                    const photoCount = entry.mediaIds.filter(id => mediaAssets.find(m => m.id === id)?.kind === 'image').length;
                    if (photoCount === 0) return null;
                    return (
                      <button
                        type="button"
                        key={entry.scene.id}
                        className={`pro-clip-block clip-image ${entry.scene.id === selectedScene?.id ? 'selected' : ''}`}
                        style={{ left: `${entry.startSec * zoomPxPerSec}px`, width: `${Math.max(24, entry.durationSec * zoomPxPerSec - 2)}px` }}
                        onClick={() => {
                          setSelectedSceneId(entry.scene.id);
                          setPlayheadSec(entry.startSec);
                        }}
                      >
                        <span>{photoCount} photo{photoCount > 1 ? 's' : ''}</span>
                      </button>
                    );
                  })}

                {/* Track 3: Text */}
                {track.id === 'text' &&
                  manifest.scenes.flatMap(entry =>
                    (entry.scene.layers || [])
                      .filter(l => l.kind === 'text')
                      .map(layer => (
                        <button
                          type="button"
                          key={layer.id}
                          className={`pro-clip-block clip-text ${layer.id === selectedLayerId ? 'selected' : ''}`}
                          style={{
                            left: `${entry.startSec * zoomPxPerSec}px`,
                            width: `${Math.max(26, entry.durationSec * zoomPxPerSec - 2)}px`,
                          }}
                          onClick={() => {
                            setSelectedSceneId(entry.scene.id);
                            setSelectedLayerId(layer.id);
                            setInspectorTab('layer');
                          }}
                        >
                          <span>{layer.text || layer.name}</span>
                          {(layer.keyframes || []).map(kf => (
                            <i
                              key={kf.timeSec}
                              className="pro-kf-diamond"
                              style={{ left: `${Math.max(4, kf.timeSec * zoomPxPerSec)}px` }}
                            />
                          ))}
                        </button>
                      ))
                  )}

                {/* Track 4: Overlays & Shapes */}
                {track.id === 'overlay' &&
                  manifest.scenes.flatMap(entry =>
                    (entry.scene.layers || [])
                      .filter(l => l.kind === 'shape' || l.kind === 'overlay')
                      .map(layer => (
                        <button
                          type="button"
                          key={layer.id}
                          className={`pro-clip-block clip-overlay ${layer.id === selectedLayerId ? 'selected' : ''}`}
                          style={{
                            left: `${entry.startSec * zoomPxPerSec}px`,
                            width: `${Math.max(26, entry.durationSec * zoomPxPerSec - 2)}px`,
                          }}
                          onClick={() => {
                            setSelectedSceneId(entry.scene.id);
                            setSelectedLayerId(layer.id);
                            setInspectorTab('layer');
                          }}
                        >
                          <span>{layer.name}</span>
                          {(layer.keyframes || []).map(kf => (
                            <i
                              key={kf.timeSec}
                              className="pro-kf-diamond"
                              style={{ left: `${Math.max(4, kf.timeSec * zoomPxPerSec)}px` }}
                            />
                          ))}
                        </button>
                      ))
                  )}

                {/* Track 5: Music */}
                {track.id === 'music' && project.soundtrack && (
                  <div
                    className="pro-clip-block clip-music"
                    style={{
                      left: `${(project.soundtrack.startOffsetSec || 0) * zoomPxPerSec}px`,
                      width: `${Math.max(48, (manifest.totalDurationSec - (project.soundtrack.startOffsetSec || 0)) * zoomPxPerSec - 2)}px`,
                    }}
                  >
                    <span>{project.soundtrack.title}</span>
                    <small>{Math.round(project.soundtrack.volume * 100)}%</small>
                  </div>
                )}

                {/* Track 6: Sound Effects & Ambient */}
                {track.id === 'sfx' && (
                  <>
                    {(project.audioLayers || [])
                      .filter(l => l.kind === 'ambient' || l.kind === 'sfx')
                      .map(layer => (
                        <div
                          key={layer.id}
                          className="pro-clip-block clip-sfx"
                          style={{
                            left: `${layer.startAtSec * zoomPxPerSec}px`,
                            width: `${Math.max(44, (layer.kind === 'ambient' ? manifest.totalDurationSec - layer.startAtSec : Math.max(1.5, layer.durationSec)) * zoomPxPerSec - 2)}px`,
                          }}
                        >
                          <span>{layer.title}</span>
                        </div>
                      ))}
                    {manifest.scenes
                      .filter(e => Boolean(e.scene.soundEffectId))
                      .map(entry => (
                        <div
                          key={`sfx-${entry.scene.id}`}
                          className="pro-clip-block clip-sfx-cue"
                          style={{ left: `${entry.startSec * zoomPxPerSec}px`, width: `${Math.max(36, 1.8 * zoomPxPerSec)}px` }}
                        >
                          <span>SFX · {entry.scene.label}</span>
                        </div>
                      ))}
                  </>
                )}

                {/* Track 7: Narration / Voice */}
                {track.id === 'narration' && project.soundtrack?.narrationAssetId && (
                  <div
                    className="pro-clip-block clip-narration"
                    style={{ left: 0, width: `${Math.max(60, manifest.totalDurationSec * zoomPxPerSec - 2)}px` }}
                  >
                    <span>{project.soundtrack.narrationTitle || 'Voice Narration'}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
