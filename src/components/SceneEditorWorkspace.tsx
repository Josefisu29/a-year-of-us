import { useEffect, useMemo, useState, type CSSProperties, type DragEvent } from 'react';
import {
  ArrowDown, ArrowUp, CheckCircle2, Copy, Eye, EyeOff, GripVertical, Image as ImageIcon,
  Layers, Lock, Mic, Music2, Plus, Redo2, RotateCcw, Trash2, Undo2, Unlock, Video, Volume2, X, ZoomIn, ZoomOut
} from 'lucide-react';
import type {
  CustomWrappedTemplate,
  MediaAsset,
  MediaCompositionKind,
  SceneArchetype,
  WrappedProject,
  WrappedScene,
} from '../data/seed';
import {
  MEDIA_COMPOSITIONS,
  SCENE_ARCHETYPES,
  getTypographyPairing,
} from '../data/wrappedTemplates';
import {
  attachMediaToScene,
  buildDefaultScenes,
  canRedo,
  canUndo,
  createHistory,
  deleteScene,
  duplicateScene,
  getSceneMediaIds,
  getSceneTimelineRanges,
  insertScene,
  moveSceneByDelta,
  pushHistory,
  redoHistory,
  removeMediaFromScene,
  reorderSceneMedia,
  reorderScenes,
  suggestComposition,
  totalScenesDuration,
  undoHistory,
  updateScene,
  type HistoryStack,
} from '../lib/sceneHistory';
import { resolveEffectiveSceneDesign } from '../lib/wrapped/customTemplates';
import { ORIGINAL_SOUND_EFFECTS } from '../lib/sound/originalSoundService';
import MixedMediaComposer from './MixedMediaComposer';

type Props = {
  project: WrappedProject;
  mediaAssets: MediaAsset[];
  customTemplates?: CustomWrappedTemplate[];
  onScenesChange: (scenes: WrappedScene[]) => void;
  notify: (message: string) => void;
};

export default function SceneEditorWorkspace({
  project,
  mediaAssets,
  customTemplates = [],
  onScenesChange,
  notify,
}: Props) {
  const initialScenes = project.scenes && project.scenes.length > 0
    ? project.scenes
    : buildDefaultScenes(project, mediaAssets, customTemplates);
  const [history, setHistory] = useState<HistoryStack<WrappedScene[]>>(() => createHistory(initialScenes));
  const [selectedId, setSelectedId] = useState<string>(initialScenes[0]?.id || '');
  const [dragSceneIndex, setDragSceneIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);
  const [draggingMediaId, setDraggingMediaId] = useState<string | null>(null);
  const [timelineZoom, setTimelineZoom] = useState<number>(1);
  const [snapToSec, setSnapToSec] = useState<boolean>(true);
  const [playheadSec, setPlayheadSec] = useState<number>(0);

  const scenes = history.present;
  const selectedScene = scenes.find(s => s.id === selectedId) || scenes[0];
  const visualAssets = useMemo(
    () => mediaAssets.filter(a => a.kind === 'image' || a.kind === 'video'),
    [mediaAssets]
  );

  const safeSceneId = () =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `scene-${crypto.randomUUID().slice(0, 8)}`
      : `scene-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  useEffect(() => {
    const next = project.scenes && project.scenes.length > 0
      ? project.scenes
      : buildDefaultScenes(project, mediaAssets, customTemplates);
    setHistory(createHistory(next));
    setSelectedId(next[0]?.id || '');
    setPlayheadSec(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  const commit = (nextScenes: WrappedScene[]) => {
    setHistory(prev => pushHistory(prev, nextScenes));
    onScenesChange(nextScenes);
  };

  const handleUndo = () => {
    if (!canUndo(history)) return;
    const next = undoHistory(history);
    setHistory(next);
    onScenesChange(next.present);
  };

  const handleRedo = () => {
    if (!canRedo(history)) return;
    const next = redoHistory(history);
    setHistory(next);
    onScenesChange(next.present);
  };

  const handleAddScene = (archetypeId?: SceneArchetype) => {
    const arch = SCENE_ARCHETYPES.find(a => a.id === archetypeId) || SCENE_ARCHETYPES.find(a => a.id === 'photo-hero')!;
    const newScene: WrappedScene = {
      id: safeSceneId(),
      kind: arch.sceneKind,
      archetype: arch.id,
      composition: arch.defaultComposition,
      label: arch.label,
      title: arch.label,
      body: arch.description,
      durationSec: arch.defaultDurationSec,
      group: 'Custom',
      transition: arch.defaultTransition,
    };
    const idx = scenes.findIndex(s => s.id === selectedId);
    const next = insertScene(scenes, newScene, idx >= 0 ? idx + 1 : scenes.length);
    commit(next);
    setSelectedId(newScene.id);
    notify(`Added "${arch.label}" scene to timeline.`);
  };

  const handleDuplicate = (sceneId: string) => {
    const newId = safeSceneId();
    const next = duplicateScene(scenes, sceneId, newId);
    commit(next);
    setSelectedId(newId);
    notify('Scene duplicated.');
  };

  const handleDelete = (sceneId: string) => {
    const target = scenes.find(s => s.id === sceneId);
    if (!target) return;
    if (target.locked) return notify('Unlock this scene before deleting it.');
    if (scenes.length <= 1) return notify('Keep at least one scene in your story.');
    const next = deleteScene(scenes, sceneId);
    commit(next);
    if (selectedId === sceneId) setSelectedId(next[0]?.id || '');
    notify('Scene removed from timeline.');
  };

  const handleResetToTemplate = () => {
    const fresh = buildDefaultScenes(project, mediaAssets, customTemplates);
    commit(fresh);
    setSelectedId(fresh[0]?.id || '');
    setPlayheadSec(0);
    notify('Scene sequence synced from your active template recipe and media.');
  };

  const onSceneDragStart = (index: number, e: DragEvent) => {
    setDragSceneIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const onSceneDrop = (targetIndex: number, e: DragEvent) => {
    e.preventDefault();
    setDropTargetIndex(null);

    if (draggingMediaId) {
      const targetScene = scenes[targetIndex];
      if (targetScene && !targetScene.locked) {
        commit(attachMediaToScene(scenes, targetScene.id, draggingMediaId, visualAssets, true));
        setSelectedId(targetScene.id);
        notify(`Added media to “${targetScene.title}”.`);
      }
      setDraggingMediaId(null);
      return;
    }

    if (dragSceneIndex !== null && dragSceneIndex !== targetIndex) {
      const next = reorderScenes(scenes, dragSceneIndex, targetIndex);
      if (next !== scenes) {
        commit(next);
        notify('Scene order updated.');
      } else {
        notify('Locked scenes cannot be reordered until unlocked.');
      }
    }
    setDragSceneIndex(null);
  };

  const selectedMediaIds = selectedScene ? getSceneMediaIds(selectedScene) : [];
  const selectedMediaAssets = selectedMediaIds
    .map(id => visualAssets.find(a => a.id === id))
    .filter((a): a is MediaAsset => Boolean(a));
  const selectedDesign = resolveEffectiveSceneDesign(project, selectedScene, customTemplates);
  const selectedTypo = getTypographyPairing(selectedDesign.fontPairing);
  const totalSec = totalScenesDuration(scenes);
  const ranges = useMemo(() => getSceneTimelineRanges(scenes), [scenes]);

  const scrubTimeline = (rawSec: number) => {
    const snapped = snapToSec ? Math.round(rawSec * 2) / 2 : rawSec;
    const clamped = Math.max(0, Math.min(totalSec, snapped));
    setPlayheadSec(clamped);
    const hit = ranges.find(r => clamped >= r.startSec && clamped <= r.endSec) || ranges[ranges.length - 1];
    if (hit) setSelectedId(hit.scene.id);
  };

  const pxPerSec = 26 * timelineZoom;
  const trackWidth = Math.max(640, Math.round(totalSec * pxPerSec));

  return (
    <div className="scene-studio-root">
      <div className="scene-studio-toolbar">
        <div className="scene-studio-toolbar-left">
          <span className="scene-autosave-pill">
            <CheckCircle2 size={13} /> {scenes.filter(s => !s.hidden).length} active scenes · {totalSec.toFixed(1)}s runtime
          </span>
        </div>
        <div className="scene-studio-toolbar-actions">
          <button type="button" className="wrapped-outline compact" onClick={handleUndo} disabled={!canUndo(history)} aria-label="Undo scene edit">
            <Undo2 size={14} /> Undo
          </button>
          <button type="button" className="wrapped-outline compact" onClick={handleRedo} disabled={!canRedo(history)} aria-label="Redo scene edit">
            <Redo2 size={14} /> Redo
          </button>
          <button type="button" className="wrapped-outline compact" onClick={handleResetToTemplate}>
            <RotateCcw size={14} /> Sync from template
          </button>
          <select
            className="scene-add-select"
            aria-label="Add scene by archetype"
            defaultValue=""
            onChange={e => {
              if (!e.target.value) return;
              handleAddScene(e.target.value as SceneArchetype);
              e.target.value = '';
            }}
          >
            <option value="">+ Add archetype…</option>
            {SCENE_ARCHETYPES.map(a => (
              <option key={a.id} value={a.id}>{a.label}</option>
            ))}
          </select>
          <button type="button" className="wrapped-primary compact" onClick={() => handleAddScene('photo-hero')}>
            <Plus size={14} /> Add scene
          </button>
        </div>
      </div>

      {/* 3-Area Workspace: Left Scene & Media Library | Center Live Stage | Right Properties */}
      <div className="scene-studio-grid">
        {/* LEFT PANEL */}
        <aside className="scene-panel scene-library-panel" aria-label="Scene and media library">
          <div className="scene-panel-head">
            <strong>Scenes ({scenes.length})</strong>
            <small>Drag or arrows to reorder</small>
          </div>
          <ul className="scene-list">
            {scenes.map((scene, index) => {
              const isSelected = scene.id === selectedScene?.id;
              const mediaCount = getSceneMediaIds(scene).length;
              return (
                <li
                  key={scene.id}
                  draggable={!scene.locked}
                  onDragStart={e => onSceneDragStart(index, e)}
                  onDragOver={e => { e.preventDefault(); setDropTargetIndex(index); }}
                  onDragLeave={() => setDropTargetIndex(null)}
                  onDrop={e => onSceneDrop(index, e)}
                  className={`scene-list-item ${isSelected ? 'selected' : ''} ${dropTargetIndex === index ? 'drop-target' : ''} ${scene.hidden ? 'is-hidden' : ''}`}
                >
                  <button
                    type="button"
                    className="scene-list-select"
                    onClick={() => setSelectedId(scene.id)}
                    onKeyDown={e => {
                      if (e.altKey && e.key === 'ArrowUp') { e.preventDefault(); commit(moveSceneByDelta(scenes, scene.id, -1)); }
                      if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); commit(moveSceneByDelta(scenes, scene.id, 1)); }
                    }}
                  >
                    <GripVertical size={14} className="scene-grip" aria-hidden="true" />
                    <span className="scene-index">{String(index + 1).padStart(2, '0')}</span>
                    <span className="scene-list-text">
                      <strong>{scene.title || 'Untitled scene'}</strong>
                      <small>{scene.durationSec}s · {mediaCount} media{scene.composition ? ` · ${scene.composition}` : ''}</small>
                    </span>
                  </button>
                  <div className="scene-item-mini-actions">
                    <button type="button" onClick={() => commit(moveSceneByDelta(scenes, scene.id, -1))} disabled={index === 0 || scene.locked} aria-label={`Move ${scene.title} up`}><ArrowUp size={12} /></button>
                    <button type="button" onClick={() => commit(moveSceneByDelta(scenes, scene.id, 1))} disabled={index === scenes.length - 1 || scene.locked} aria-label={`Move ${scene.title} down`}><ArrowDown size={12} /></button>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="scene-panel-head scene-media-head">
            <strong>Media Tray</strong>
            <small>Click to layer into active scene (up to 6)</small>
          </div>
          <div className="scene-media-tray">
            {visualAssets.length ? visualAssets.map(asset => {
              const attached = selectedMediaIds.includes(asset.id);
              return (
                <button
                  type="button"
                  key={asset.id}
                  draggable
                  onDragStart={() => setDraggingMediaId(asset.id)}
                  onDragEnd={() => setDraggingMediaId(null)}
                  onClick={() => {
                    if (!selectedScene) return;
                    if (selectedScene.locked) return notify('Unlock the selected scene first.');
                    if (attached) {
                      commit(removeMediaFromScene(scenes, selectedScene.id, asset.id, visualAssets));
                    } else {
                      commit(attachMediaToScene(scenes, selectedScene.id, asset.id, visualAssets, true));
                    }
                  }}
                  className={`scene-media-chip ${attached ? 'attached' : ''}`}
                >
                  {asset.kind === 'video' ? <Video size={13} /> : <ImageIcon size={13} />}
                  <span>{asset.name}</span>
                </button>
              );
            }) : <p className="field-hint">Upload photos or videos in Step 02 to compose mixed-media scenes.</p>}
          </div>
        </aside>

        {/* CENTER LIVE STAGE */}
        <div
          className="scene-stage-panel"
          onDragOver={e => e.preventDefault()}
          onDrop={e => {
            e.preventDefault();
            if (draggingMediaId && selectedScene && !selectedScene.locked) {
              commit(attachMediaToScene(scenes, selectedScene.id, draggingMediaId, visualAssets, true));
              notify(`Added media to “${selectedScene.title}”.`);
              setDraggingMediaId(null);
            }
          }}
        >
          {selectedScene && (
            <div
              className={`scene-live-canvas format-${project.outputFormat}`}
              style={{
                background: selectedDesign.backgroundGradient || selectedDesign.backgroundColor,
                ['--stage-bg' as string]: selectedDesign.backgroundColor,
                ['--stage-fg' as string]: selectedDesign.foregroundColor,
                ['--stage-accent' as string]: selectedDesign.accentColor,
                color: selectedDesign.foregroundColor,
                textAlign: selectedDesign.textAlign,
              } as CSSProperties}
            >
              <div className="scene-live-header">
                <span>A YEAR OF US · {project.year}</span>
                <span>{selectedScene.durationSec}s · {selectedScene.transition || 'fade'} · {selectedScene.composition || 'full-photo'}</span>
              </div>

              {selectedMediaAssets.length > 0 ? (
                <div className="scene-live-media-composer">
                  <MixedMediaComposer
                    mediaAssets={selectedMediaAssets}
                    composition={selectedScene.composition || suggestComposition(selectedMediaIds, visualAssets)}
                    design={selectedDesign}
                    photoEdits={project.photoEdits}
                    videoEdits={project.videoEdits}
                    playVideos={false}
                    mutedVideos
                  />
                </div>
              ) : (
                <div className="scene-live-drop-hint">
                  <span>✦</span>
                  <small>Click or drop photos &amp; videos to build a mixed-media layout</small>
                </div>
              )}

              <span className="scene-live-eyebrow" style={{ color: selectedDesign.accentColor }}>
                {selectedScene.label.toUpperCase()}
              </span>
              <h3
                style={{
                  fontFamily: selectedTypo.headingFont,
                  fontWeight: selectedDesign.headingWeight,
                  letterSpacing: `${selectedDesign.letterSpacing}em`,
                  lineHeight: selectedDesign.lineHeight,
                }}
              >
                {selectedScene.title}
              </h3>
              <p style={{ fontFamily: selectedTypo.bodyFont, lineHeight: selectedDesign.lineHeight }}>
                {selectedScene.body}
              </p>
              {selectedScene.hidden && <span className="scene-hidden-banner">Hidden from playback &amp; video export</span>}
              {selectedScene.locked && <span className="scene-locked-banner"><Lock size={12} /> Locked</span>}
            </div>
          )}
        </div>

        {/* RIGHT PROPERTIES PANEL */}
        <aside className="scene-panel scene-props-panel" aria-label="Selected scene properties">
          {selectedScene ? (
            <>
              <div className="scene-panel-head">
                <strong>Scene Properties</strong>
                <div className="scene-prop-quick">
                  <button type="button" className="wrapped-icon-btn" onClick={() => commit(updateScene(scenes, selectedScene.id, { locked: !selectedScene.locked }))} aria-label={selectedScene.locked ? 'Unlock scene' : 'Lock scene'}>
                    {selectedScene.locked ? <Lock size={14} /> : <Unlock size={14} />}
                  </button>
                  <button type="button" className="wrapped-icon-btn" onClick={() => commit(updateScene(scenes, selectedScene.id, { hidden: !selectedScene.hidden }))} disabled={selectedScene.locked} aria-label={selectedScene.hidden ? 'Show scene' : 'Hide scene'}>
                    {selectedScene.hidden ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                  <button type="button" className="wrapped-icon-btn" onClick={() => handleDuplicate(selectedScene.id)} aria-label="Duplicate scene">
                    <Copy size={14} />
                  </button>
                  <button type="button" className="wrapped-icon-btn" onClick={() => handleDelete(selectedScene.id)} disabled={selectedScene.locked || scenes.length <= 1} aria-label="Delete scene">
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              <div className="scene-props-form">
                <label>
                  Composition Layout (<Layers size={11} /> {selectedMediaAssets.length} media)
                  <select
                    value={selectedScene.composition || 'full-photo'}
                    disabled={selectedScene.locked}
                    onChange={e => commit(updateScene(scenes, selectedScene.id, { composition: e.target.value as MediaCompositionKind }))}
                  >
                    {MEDIA_COMPOSITIONS.map(c => (
                      <option key={c.id} value={c.id}>{c.label} — {c.recommendedFor}</option>
                    ))}
                  </select>
                </label>

                {selectedMediaAssets.length > 0 && (
                  <div className="scene-attached-list">
                    <small>Layer order in scene</small>
                    {selectedMediaAssets.map((a, idx) => (
                      <div key={a.id} className="scene-attached-row">
                        {a.kind === 'video' ? <Video size={12} /> : <ImageIcon size={12} />}
                        <span>{a.name}</span>
                        <div>
                          <button type="button" disabled={idx === 0 || selectedScene.locked} onClick={() => commit(reorderSceneMedia(scenes, selectedScene.id, idx, idx - 1))} aria-label="Move layer earlier"><ArrowUp size={11} /></button>
                          <button type="button" disabled={idx === selectedMediaAssets.length - 1 || selectedScene.locked} onClick={() => commit(reorderSceneMedia(scenes, selectedScene.id, idx, idx + 1))} aria-label="Move layer later"><ArrowDown size={11} /></button>
                          <button type="button" disabled={selectedScene.locked} onClick={() => commit(removeMediaFromScene(scenes, selectedScene.id, a.id, visualAssets))} aria-label="Remove layer"><X size={11} /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <label>
                  Eyebrow label
                  <input value={selectedScene.label} disabled={selectedScene.locked} maxLength={60} onChange={e => commit(updateScene(scenes, selectedScene.id, { label: e.target.value }))} />
                </label>
                <label>
                  Headline
                  <input value={selectedScene.title} disabled={selectedScene.locked} maxLength={140} onChange={e => commit(updateScene(scenes, selectedScene.id, { title: e.target.value }))} />
                </label>
                <label>
                  Caption / story text
                  <textarea rows={3} value={selectedScene.body} disabled={selectedScene.locked} maxLength={2000} onChange={e => commit(updateScene(scenes, selectedScene.id, { body: e.target.value }))} />
                </label>
                <div className="scene-props-row">
                  <label>
                    Duration (sec)
                    <input type="number" min={1} max={30} step={0.5} value={selectedScene.durationSec} disabled={selectedScene.locked} onChange={e => commit(updateScene(scenes, selectedScene.id, { durationSec: Number(e.target.value) }))} />
                  </label>
                  <label>
                    Transition
                    <select value={selectedScene.transition || 'fade'} disabled={selectedScene.locked} onChange={e => commit(updateScene(scenes, selectedScene.id, { transition: e.target.value as WrappedScene['transition'] }))}>
                      <option value="fade">Crossfade</option>
                      <option value="slide">Editorial slide</option>
                      <option value="zoom">Gentle zoom</option>
                      <option value="cut">Direct cut</option>
                    </select>
                  </label>
                </div>
                <div className="scene-props-row">
                  <label>
                    <Volume2 size={11} /> Scene SFX
                    <select
                      value={selectedScene.soundEffectId || ''}
                      disabled={selectedScene.locked}
                      onChange={e => commit(updateScene(scenes, selectedScene.id, { soundEffectId: e.target.value || undefined }))}
                    >
                      <option value="">None</option>
                      {ORIGINAL_SOUND_EFFECTS.map(sfx => (
                        <option key={sfx.id} value={sfx.id}>{sfx.title}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    SFX level ({Math.round((selectedScene.soundEffectVolume ?? 0.72) * 100)}%)
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      disabled={selectedScene.locked || !selectedScene.soundEffectId}
                      value={selectedScene.soundEffectVolume ?? 0.72}
                      onChange={e => commit(updateScene(scenes, selectedScene.id, { soundEffectVolume: Number(e.target.value) }))}
                    />
                  </label>
                </div>
              </div>
            </>
          ) : (
            <p className="field-hint">Select a scene to edit its properties.</p>
          )}
        </aside>
      </div>

      {/* LOWER MULTI-TRACK MIXED-MEDIA TIMELINE */}
      <div className="scene-timeline-strip multitrack-timeline" role="region" aria-label="Mixed-media visual timeline">
        <div className="scene-timeline-header">
          <div>
            <strong>Mixed-Media Timeline</strong>
            <small> · Playhead {playheadSec.toFixed(1)}s / {totalSec.toFixed(1)}s</small>
          </div>
          <div className="timeline-tools">
            <label className="timeline-snap-toggle">
              <input type="checkbox" checked={snapToSec} onChange={e => setSnapToSec(e.target.checked)} />
              Snap 0.5s
            </label>
            <button type="button" className="wrapped-outline compact" onClick={() => setTimelineZoom(z => Math.max(0.6, Number((z - 0.25).toFixed(2))))} aria-label="Zoom out timeline"><ZoomOut size={13} /></button>
            <small>{Math.round(timelineZoom * 100)}%</small>
            <button type="button" className="wrapped-outline compact" onClick={() => setTimelineZoom(z => Math.min(2.5, Number((z + 0.25).toFixed(2))))} aria-label="Zoom in timeline"><ZoomIn size={13} /></button>
          </div>
        </div>

        <div className="timeline-scroll-area">
          <div className="timeline-canvas" style={{ width: `${trackWidth}px` }}>
            {/* Time ruler */}
            <div
              className="timeline-ruler"
              role="slider"
              aria-label="Timeline playhead scrubber"
              aria-valuemin={0}
              aria-valuemax={totalSec}
              aria-valuenow={Number(playheadSec.toFixed(1))}
              tabIndex={0}
              onClick={e => {
                const rect = e.currentTarget.getBoundingClientRect();
                scrubTimeline(((e.clientX - rect.left) / rect.width) * totalSec);
              }}
            >
              {Array.from({ length: Math.max(2, Math.ceil(totalSec / 5) + 1) }).map((_, i) => {
                const sec = i * 5;
                if (sec > totalSec + 0.5) return null;
                return (
                  <span key={sec} style={{ left: `${(Math.min(totalSec, sec) / Math.max(1, totalSec)) * 100}%` }}>
                    {sec}s
                  </span>
                );
              })}
            </div>

            {/* Playhead line */}
            <div
              className="timeline-playhead"
              style={{ left: `${(playheadSec / Math.max(1, totalSec)) * 100}%` }}
              aria-hidden="true"
            />

            {/* Track 1: Visual Scenes + Transitions */}
            <div className="mt-track-row">
              <span className="mt-track-label">Scenes</span>
              <div className="mt-track-lane">
                {ranges.map(({ scene, index, startSec, durationSec }) => {
                  const mediaCount = getSceneMediaIds(scene).length;
                  return (
                    <button
                      type="button"
                      key={scene.id}
                      draggable={!scene.locked}
                      onDragStart={e => onSceneDragStart(index, e)}
                      onDragOver={e => { e.preventDefault(); setDropTargetIndex(index); }}
                      onDragLeave={() => setDropTargetIndex(null)}
                      onDrop={e => onSceneDrop(index, e)}
                      onClick={() => { setSelectedId(scene.id); setPlayheadSec(startSec); }}
                      className={`mt-clip mt-clip-scene ${scene.id === selectedScene?.id ? 'active' : ''} ${dropTargetIndex === index ? 'drop-target' : ''}`}
                      style={{ width: `${(durationSec / Math.max(1, totalSec)) * 100}%` }}
                    >
                      <strong>{String(index + 1).padStart(2, '0')} · {scene.title || scene.label}</strong>
                      <small>{durationSec}s · {mediaCount} media · {scene.transition || 'fade'}</small>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Track 2: Soundtrack */}
            <div className="mt-track-row">
              <span className="mt-track-label"><Music2 size={11} /> Music</span>
              <div className="mt-track-lane">
                {project.soundtrack ? (
                  <div
                    className="mt-clip mt-clip-music"
                    style={{
                      left: `${Math.min(85, ((project.soundtrack.startOffsetSec || 0) / Math.max(1, totalSec)) * 100)}%`,
                      width: `${Math.max(15, 100 - Math.min(85, ((project.soundtrack.startOffsetSec || 0) / Math.max(1, totalSec)) * 100))}%`,
                    }}
                  >
                    <strong>{project.soundtrack.title}</strong>
                    <small>Vol {Math.round(project.soundtrack.volume * 100)}% · Fade {project.soundtrack.fadeInSec}s/{project.soundtrack.fadeOutSec}s · {project.soundtrack.loop ? 'Loop' : 'Once'}</small>
                  </div>
                ) : (
                  <span className="mt-empty-lane">No soundtrack selected (attach in 05 · Audio &amp; Video)</span>
                )}
              </div>
            </div>

            {/* Track 3: Sound Effects */}
            <div className="mt-track-row">
              <span className="mt-track-label"><Volume2 size={11} /> SFX</span>
              <div className="mt-track-lane">
                {ranges.filter(r => Boolean(r.scene.soundEffectId)).length > 0 ? (
                  ranges
                    .filter(r => Boolean(r.scene.soundEffectId))
                    .map(({ scene, startSec }) => {
                      const sfx = ORIGINAL_SOUND_EFFECTS.find(e => e.id === scene.soundEffectId);
                      return (
                        <button
                          type="button"
                          key={`cue-${scene.id}`}
                          className="mt-sfx-marker"
                          style={{ left: `${(startSec / Math.max(1, totalSec)) * 100}%` }}
                          onClick={() => { setSelectedId(scene.id); setPlayheadSec(startSec); }}
                          title={`${sfx?.title || scene.soundEffectId} at ${startSec.toFixed(1)}s`}
                        >
                          {sfx?.title?.slice(0, 16) || 'SFX'}
                        </button>
                      );
                    })
                ) : (
                  <span className="mt-empty-lane">Select a scene above to attach transition SFX cues</span>
                )}
              </div>
            </div>

            {/* Track 4: Narration / Voice-Over */}
            <div className="mt-track-row">
              <span className="mt-track-label"><Mic size={11} /> Voice</span>
              <div className="mt-track-lane">
                {project.soundtrack?.narrationAssetId ? (
                  <div className="mt-clip mt-clip-narration" style={{ width: '100%' }}>
                    <strong>{project.soundtrack.narrationTitle || 'Voice-Over Narration'}</strong>
                    <small>Music ducks to {Math.round((project.soundtrack.musicDuckingVolume ?? 0.28) * 100)}% under narration</small>
                  </div>
                ) : (
                  <span className="mt-empty-lane">Optional voice-over narration (record or attach in 05 · Audio &amp; Video)</span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
