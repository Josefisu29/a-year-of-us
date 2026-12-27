import { useEffect, useMemo, useState, type CSSProperties, type DragEvent } from 'react';
import {
  ArrowDown, ArrowUp, CheckCircle2, Copy, Eye, EyeOff, GripVertical, Image as ImageIcon,
  Lock, Plus, Redo2, RotateCcw, Trash2, Undo2, Unlock, Video
} from 'lucide-react';
import type { MediaAsset, WrappedProject, WrappedScene } from '../data/seed';
import { getWrappedPalette } from '../data/wrappedTemplates';
import {
  buildDefaultScenes, canRedo, canUndo, createHistory, deleteScene, duplicateScene,
  insertScene, moveSceneByDelta, pushHistory, redoHistory, reorderScenes,
  replaceSceneMedia, totalScenesDuration, undoHistory, updateScene, type HistoryStack
} from '../lib/sceneHistory';
import { MediaPreview } from './MediaPreview';

type Props = {
  project: WrappedProject;
  mediaAssets: MediaAsset[];
  onScenesChange: (scenes: WrappedScene[]) => void;
  notify: (message: string) => void;
};

export default function SceneEditorWorkspace({ project, mediaAssets, onScenesChange, notify }: Props) {
  const initialScenes = project.scenes && project.scenes.length > 0 ? project.scenes : buildDefaultScenes(project, mediaAssets);
  const [history, setHistory] = useState<HistoryStack<WrappedScene[]>>(() => createHistory(initialScenes));
  const [selectedId, setSelectedId] = useState<string>(initialScenes[0]?.id || '');
  const [dragSceneIndex, setDragSceneIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);
  const [draggingMediaId, setDraggingMediaId] = useState<string | null>(null);

  const scenes = history.present;
  const selectedScene = scenes.find(s => s.id === selectedId) || scenes[0];
  const palette = getWrappedPalette(project.theme);
  const visualAssets = useMemo(
    () => mediaAssets.filter(a => a.kind === 'image' || a.kind === 'video'),
    [mediaAssets]
  );

  const safeSceneId = () =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `scene-${crypto.randomUUID().slice(0, 8)}`
      : `scene-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  // Re-initialize only when switching to a different project ID
  useEffect(() => {
    const next = project.scenes && project.scenes.length > 0 ? project.scenes : buildDefaultScenes(project, mediaAssets);
    setHistory(createHistory(next));
    setSelectedId(next[0]?.id || '');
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

  const handleAddScene = () => {
    const newScene: WrappedScene = {
      id: safeSceneId(),
      kind: 'custom',
      label: 'Chapter',
      title: 'A moment worth remembering',
      body: 'Write the words that belong to this part of your year.',
      durationSec: 4,
      group: 'Custom',
      transition: 'fade',
    };
    const idx = scenes.findIndex(s => s.id === selectedId);
    const next = insertScene(scenes, newScene, idx >= 0 ? idx + 1 : scenes.length);
    commit(next);
    setSelectedId(newScene.id);
    notify('New scene added to timeline.');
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
    const fresh = buildDefaultScenes(project, mediaAssets);
    commit(fresh);
    setSelectedId(fresh[0]?.id || '');
    notify('Scene sequence reset to match your current template and media.');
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
        commit(replaceSceneMedia(scenes, targetScene.id, draggingMediaId));
        setSelectedId(targetScene.id);
        notify(`Attached media to “${targetScene.title}”.`);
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

  const selectedMedia = selectedScene?.mediaId ? visualAssets.find(a => a.id === selectedScene.mediaId) : undefined;
  const totalSec = totalScenesDuration(scenes);

  return (
    <div className="scene-studio-root">
      <div className="scene-studio-toolbar">
        <div className="scene-studio-toolbar-left">
          <span className="scene-autosave-pill"><CheckCircle2 size={13} /> Autosaved · {scenes.filter(s => !s.hidden).length} active scenes · {totalSec.toFixed(1)}s total</span>
        </div>
        <div className="scene-studio-toolbar-actions">
          <button type="button" className="wrapped-outline compact" onClick={handleUndo} disabled={!canUndo(history)} aria-label="Undo scene edit">
            <Undo2 size={14} /> Undo
          </button>
          <button type="button" className="wrapped-outline compact" onClick={handleRedo} disabled={!canRedo(history)} aria-label="Redo scene edit">
            <Redo2 size={14} /> Redo
          </button>
          <button type="button" className="wrapped-outline compact" onClick={handleResetToTemplate}>
            <RotateCcw size={14} /> Sync from story
          </button>
          <button type="button" className="wrapped-primary compact" onClick={handleAddScene}>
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
            <small>Drag or use arrows to reorder</small>
          </div>
          <ul className="scene-list">
            {scenes.map((scene, index) => {
              const isSelected = scene.id === selectedScene?.id;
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
                      <small>{scene.label} · {scene.durationSec}s{scene.group ? ` · ${scene.group}` : ''}</small>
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
            <small>Drag onto any scene or click to attach</small>
          </div>
          <div className="scene-media-tray">
            {visualAssets.length ? visualAssets.map(asset => (
              <button
                type="button"
                key={asset.id}
                draggable
                onDragStart={() => setDraggingMediaId(asset.id)}
                onDragEnd={() => setDraggingMediaId(null)}
                onClick={() => {
                  if (!selectedScene) return;
                  if (selectedScene.locked) return notify('Unlock the selected scene first.');
                  commit(replaceSceneMedia(scenes, selectedScene.id, asset.id));
                  notify(`Attached “${asset.name}” to current scene.`);
                }}
                className={`scene-media-chip ${selectedScene?.mediaId === asset.id ? 'attached' : ''}`}
              >
                {asset.kind === 'video' ? <Video size={13} /> : <ImageIcon size={13} />}
                <span>{asset.name}</span>
              </button>
            )) : <p className="field-hint">Upload photos or videos in Step 02 to drag them into scenes.</p>}
          </div>
        </aside>

        {/* CENTER LIVE CANVAS */}
        <div
          className="scene-stage-panel"
          onDragOver={e => e.preventDefault()}
          onDrop={e => {
            e.preventDefault();
            if (draggingMediaId && selectedScene && !selectedScene.locked) {
              commit(replaceSceneMedia(scenes, selectedScene.id, draggingMediaId));
              notify(`Dropped media into “${selectedScene.title}”.`);
              setDraggingMediaId(null);
            }
          }}
        >
          {selectedScene && (
            <div
              className={`scene-live-canvas format-${project.outputFormat}`}
              style={{ '--stage-bg': palette.background, '--stage-fg': palette.foreground, '--stage-accent': palette.accent } as CSSProperties}
            >
              <div className="scene-live-header">
                <span>A YEAR OF US · {project.year}</span>
                <span>{selectedScene.durationSec}s · {selectedScene.transition || 'fade'}</span>
              </div>
              {selectedMedia ? (
                <div className="scene-live-media">
                  <MediaPreview asset={selectedMedia} className="scene-live-asset" objectFit="contain" />
                </div>
              ) : (
                <div className="scene-live-drop-hint">
                  <span>✦</span>
                  <small>Drop a photo or video here, or keep as typography card</small>
                </div>
              )}
              <span className="scene-live-eyebrow">{selectedScene.label.toUpperCase()}</span>
              <h3>{selectedScene.title}</h3>
              <p>{selectedScene.body}</p>
              {selectedScene.hidden && <span className="scene-hidden-banner">Hidden from playback & video export</span>}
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
                  <button
                    type="button"
                    className="wrapped-icon-btn"
                    onClick={() => commit(updateScene(scenes, selectedScene.id, { locked: !selectedScene.locked }))}
                    aria-label={selectedScene.locked ? 'Unlock scene' : 'Lock scene'}
                    title={selectedScene.locked ? 'Unlock scene' : 'Lock scene'}
                  >
                    {selectedScene.locked ? <Lock size={14} /> : <Unlock size={14} />}
                  </button>
                  <button
                    type="button"
                    className="wrapped-icon-btn"
                    onClick={() => commit(updateScene(scenes, selectedScene.id, { hidden: !selectedScene.hidden }))}
                    disabled={selectedScene.locked}
                    aria-label={selectedScene.hidden ? 'Show scene' : 'Hide scene'}
                    title={selectedScene.hidden ? 'Show scene' : 'Hide scene'}
                  >
                    {selectedScene.hidden ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                  <button
                    type="button"
                    className="wrapped-icon-btn"
                    onClick={() => handleDuplicate(selectedScene.id)}
                    aria-label="Duplicate scene"
                    title="Duplicate scene"
                  >
                    <Copy size={14} />
                  </button>
                  <button
                    type="button"
                    className="wrapped-icon-btn"
                    onClick={() => handleDelete(selectedScene.id)}
                    disabled={selectedScene.locked || scenes.length <= 1}
                    aria-label="Delete scene"
                    title="Delete scene"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              <div className="scene-props-form">
                <label>
                  Eyebrow label
                  <input
                    value={selectedScene.label}
                    disabled={selectedScene.locked}
                    maxLength={60}
                    onChange={e => commit(updateScene(scenes, selectedScene.id, { label: e.target.value }))}
                  />
                </label>
                <label>
                  Headline
                  <input
                    value={selectedScene.title}
                    disabled={selectedScene.locked}
                    maxLength={140}
                    onChange={e => commit(updateScene(scenes, selectedScene.id, { title: e.target.value }))}
                  />
                </label>
                <label>
                  Caption / story text
                  <textarea
                    rows={4}
                    value={selectedScene.body}
                    disabled={selectedScene.locked}
                    maxLength={2000}
                    onChange={e => commit(updateScene(scenes, selectedScene.id, { body: e.target.value }))}
                  />
                </label>
                <div className="scene-props-row">
                  <label>
                    Duration (sec)
                    <input
                      type="number"
                      min={1}
                      max={30}
                      step={0.5}
                      value={selectedScene.durationSec}
                      disabled={selectedScene.locked}
                      onChange={e => commit(updateScene(scenes, selectedScene.id, { durationSec: Number(e.target.value) }))}
                    />
                  </label>
                  <label>
                    Transition
                    <select
                      value={selectedScene.transition || 'fade'}
                      disabled={selectedScene.locked}
                      onChange={e => commit(updateScene(scenes, selectedScene.id, { transition: e.target.value as WrappedScene['transition'] }))}
                    >
                      <option value="fade">Crossfade</option>
                      <option value="slide">Editorial slide</option>
                      <option value="zoom">Gentle zoom</option>
                      <option value="cut">Direct cut</option>
                    </select>
                  </label>
                </div>
                <label>
                  Chapter / group
                  <input
                    value={selectedScene.group || ''}
                    disabled={selectedScene.locked}
                    maxLength={40}
                    placeholder="e.g. Intro, Summer, People"
                    onChange={e => commit(updateScene(scenes, selectedScene.id, { group: e.target.value }))}
                  />
                </label>
                <label>
                  Attached media
                  <select
                    value={selectedScene.mediaId || ''}
                    disabled={selectedScene.locked}
                    onChange={e => commit(replaceSceneMedia(scenes, selectedScene.id, e.target.value || undefined))}
                  >
                    <option value="">Typography only (no media)</option>
                    {visualAssets.map(a => (
                      <option key={a.id} value={a.id}>{a.kind.toUpperCase()} · {a.name}</option>
                    ))}
                  </select>
                </label>
              </div>
            </>
          ) : (
            <p className="field-hint">Select a scene to edit its properties.</p>
          )}
        </aside>
      </div>

      {/* LOWER HORIZONTAL TIMELINE */}
      <div className="scene-timeline-strip" role="region" aria-label="Story timeline">
        <div className="scene-timeline-header">
          <strong>Timeline Track</strong>
          <small>Drag cards horizontally to reorder · {totalSec.toFixed(1)}s runtime</small>
        </div>
        <div className="scene-timeline-cards">
          {scenes.map((scene, index) => (
            <button
              type="button"
              key={scene.id}
              draggable={!scene.locked}
              onDragStart={e => onSceneDragStart(index, e)}
              onDragOver={e => { e.preventDefault(); setDropTargetIndex(index); }}
              onDragLeave={() => setDropTargetIndex(null)}
              onDrop={e => onSceneDrop(index, e)}
              onClick={() => setSelectedId(scene.id)}
              className={`timeline-card ${scene.id === selectedScene?.id ? 'active' : ''} ${dropTargetIndex === index ? 'drop-target' : ''} ${scene.hidden ? 'is-hidden' : ''}`}
              style={{ flexGrow: Math.max(1, Math.round(scene.durationSec)) }}
            >
              <span>{String(index + 1).padStart(2, '0')} · {scene.durationSec}s</span>
              <strong>{scene.title || scene.label}</strong>
              <small>{scene.mediaId ? 'With media' : scene.label}</small>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
