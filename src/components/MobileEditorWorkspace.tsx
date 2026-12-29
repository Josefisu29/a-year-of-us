import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download, Film, Layers, Music2, Palette, Pause, Play, Plus, Scissors, Sparkles, Type, X,
} from 'lucide-react';
import type {
  MediaAsset,
  SceneLayer,
  WrappedDesignSettings,
  WrappedProject,
  WrappedScene,
} from '../data/seed';
import { WRAPPED_THEME_PALETTES, type WrappedTheme } from '../data/wrappedTemplates';
import { getSceneMediaIds } from '../lib/sceneHistory';
import {
  addLayerToScene,
  buildCanonicalTimeline,
  evaluateLayerAtTime,
  findSceneAtTime,
  removeLayerFromScene,
  splitSceneAtPlayhead,
} from '../lib/wrapped/timelineEngine';
import MixedMediaComposer from './MixedMediaComposer';

type DrawerKind = 'scenes' | 'media' | 'layers' | 'design' | 'audio' | 'export' | null;

const MOBILE_THEME_OPTIONS: Array<{ id: WrappedTheme; label: string }> = [
  { id: 'midnight', label: 'Midnight Gold' },
  { id: 'warm', label: 'Warm Linen' },
  { id: 'celebration', label: 'Celebration Dusk' },
];

const MOBILE_TRANSITIONS: Array<{ id: NonNullable<WrappedScene['transition']>; label: string }> = [
  { id: 'fade', label: 'Smooth Fade' },
  { id: 'slide', label: 'Slide Cut' },
  { id: 'zoom', label: 'Zoom Blend' },
  { id: 'cut', label: 'Clean Cut' },
];

type Props = {
  project: WrappedProject;
  scenes: WrappedScene[];
  design: WrappedDesignSettings;
  mediaAssets: MediaAsset[];
  onScenesChange: (nextScenes: WrappedScene[]) => void;
  onDesignPatch: (patch: Partial<WrappedDesignSettings>) => void;
  onProjectPatch: (patch: Partial<WrappedProject>) => void;
  onOpenStep: (step: 'soundtrack' | 'mp4' | 'export' | 'preview') => void;
  onUploadFiles: (files: FileList | null) => void;
  notify: (message: string) => void;
};

export default function MobileEditorWorkspace({
  project,
  scenes,
  design,
  mediaAssets,
  onScenesChange,
  onDesignPatch,
  onProjectPatch,
  onOpenStep,
  onUploadFiles,
  notify,
}: Props) {
  const manifest = useMemo(() => buildCanonicalTimeline(project, scenes, mediaAssets), [project, scenes, mediaAssets]);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [activeSceneId, setActiveSceneId] = useState<string>(scenes[0]?.id || '');
  const [drawer, setDrawer] = useState<DrawerKind>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setPlayheadSec(prev => {
        const next = prev + 0.1;
        if (next >= manifest.totalDurationSec) {
          setPlaying(false);
          return 0;
        }
        return next;
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [playing, manifest.totalDurationSec]);

  const activeEntry = useMemo(
    () =>
      (playing
        ? findSceneAtTime(manifest, playheadSec)?.entry
        : manifest.scenes.find(s => s.scene.id === activeSceneId)) ||
      manifest.scenes[0] ||
      null,
    [playing, manifest, playheadSec, activeSceneId]
  );

  const activeScene = activeEntry?.scene || scenes[0] || null;
  const localTime = activeEntry ? Math.max(0, playheadSec - activeEntry.startSec) : 0;

  const activeMedia = useMemo(() => {
    if (!activeScene) return [];
    return getSceneMediaIds(activeScene)
      .map(id => mediaAssets.find(a => a.id === id))
      .filter((a): a is MediaAsset => Boolean(a));
  }, [activeScene, mediaAssets]);

  const projectMedia = useMemo(
    () =>
      project.mediaIds
        .map(id => mediaAssets.find(a => a.id === id))
        .filter((a): a is MediaAsset => Boolean(a)),
    [project.mediaIds, mediaAssets]
  );

  const patchActiveScene = (patch: Partial<WrappedScene>) => {
    if (!activeScene) return;
    onScenesChange(scenes.map(s => (s.id === activeScene.id ? { ...s, ...patch } : s)));
  };

  const handleAddScene = () => {
    const created: WrappedScene = {
      id: `scene-${crypto.randomUUID().slice(0, 8)}`,
      kind: 'highlights',
      label: 'Moment',
      title: 'New scene',
      subtitle: 'Tap to personalise',
      body: '',
      mediaIds: [],
      composition: 'full-photo',
      durationSec: 4,
      transition: 'fade',
      hidden: false,
      layers: [],
    };
    onScenesChange([...scenes, created]);
    setActiveSceneId(created.id);
    notify('Added a new scene.');
  };

  const handleSplitActive = () => {
    if (!activeEntry) return;
    const midGlobal = activeEntry.startSec + activeEntry.durationSec / 2;
    const newId = `scene-${crypto.randomUUID().slice(0, 8)}`;
    const res = splitSceneAtPlayhead(scenes, midGlobal, newId);
    if (!res.newSceneId) {
      notify('Increase scene duration to at least 2 seconds to split.');
      return;
    }
    onScenesChange(res.scenes);
    setActiveSceneId(res.newSceneId);
    notify('Split scene into two parts.');
  };

  const handleAddMobileLayer = (kind: SceneLayer['kind']) => {
    if (!activeScene) return;
    const nextScenes = addLayerToScene(scenes, activeScene.id, {
      id: `layer-${crypto.randomUUID().slice(0, 8)}`,
      kind,
      name: kind === 'text' ? 'Title Overlay' : 'Warm Glow',
      x: 50,
      y: kind === 'text' ? 24 : 50,
      width: kind === 'text' ? 82 : 100,
      height: kind === 'text' ? 18 : 100,
      scale: 1,
      rotation: 0,
      opacity: kind === 'overlay' ? 0.5 : 0.96,
      visible: true,
      locked: false,
      text: kind === 'text' ? 'A year to remember' : undefined,
      color: kind === 'text' ? design.foregroundColor : design.accentColor,
      overlayKind: kind === 'overlay' ? 'glow' : undefined,
      fontSize: 22,
      keyframes: [],
    });
    onScenesChange(nextScenes);
    notify(`Added ${kind} layer.`);
  };

  return (
    <section className="mobile-editor-root" aria-label="Mobile Story Editor">
      {/* Full-Screen Preview Stage */}
      <div className="mobile-editor-stage" style={{ background: design.backgroundColor, color: design.foregroundColor }}>
        {activeScene && (
          <>
            {activeMedia.length > 0 ? (
              <MixedMediaComposer
                mediaAssets={activeMedia}
                composition={activeScene.composition || 'full-photo'}
                design={design}
                photoEdits={project.photoEdits}
                videoEdits={project.videoEdits}
                playVideos={playing}
                mutedVideos
              />
            ) : (
              <div
                className="mobile-editor-backdrop"
                style={{ background: `radial-gradient(circle at 30% 20%, ${design.accentColor}40, transparent 65%)` }}
              />
            )}

            <div className="mobile-editor-overlay-copy">
              <span className="mobile-editor-eyebrow" style={{ color: design.accentColor }}>{activeScene.label}</span>
              <h3>{activeScene.title}</h3>
              {activeScene.subtitle && <p>{activeScene.subtitle}</p>}
            </div>

            {(activeScene.layers || []).map(layer => {
              if (layer.visible === false) return null;
              const ev = evaluateLayerAtTime(layer, localTime);
              if (ev.opacity <= 0.01) return null;
              return (
                <div
                  key={layer.id}
                  className="mobile-editor-layer-node"
                  style={{
                    left: `${ev.x}%`,
                    top: `${ev.y}%`,
                    opacity: ev.opacity,
                    transform: `translate(-50%, -50%) scale(${ev.scale}) rotate(${ev.rotation}deg)`,
                    color: layer.color || design.foregroundColor,
                  }}
                >
                  {layer.kind === 'text' && <span>{layer.text}</span>}
                </div>
              );
            })}
          </>
        )}

        <div className="mobile-stage-transport">
          <button
            type="button"
            className="mobile-play-fab"
            onClick={() => setPlaying(p => !p)}
            aria-label={playing ? 'Pause story' : 'Play story'}
          >
            {playing ? <Pause size={18} /> : <Play size={18} />}
          </button>
          <input
            type="range"
            className="mobile-scrub-slider"
            min={0}
            max={Math.max(1, manifest.totalDurationSec)}
            step={0.1}
            value={playheadSec}
            onChange={e => {
              const t = Number(e.target.value);
              setPlayheadSec(t);
              const hit = findSceneAtTime(manifest, t);
              if (hit) setActiveSceneId(hit.entry.scene.id);
            }}
            aria-label="Scrub timeline"
          />
          <span className="mobile-stage-time">{playheadSec.toFixed(1)}s</span>
        </div>
      </div>

      {/* Horizontal Touch Scene Timeline Strip */}
      <div className="mobile-scene-strip-wrap">
        <div className="mobile-scene-strip">
          {manifest.scenes.map((entry, idx) => (
            <button
              type="button"
              key={entry.scene.id}
              className={`mobile-scene-pill ${entry.scene.id === activeScene?.id ? 'active' : ''}`}
              onClick={() => {
                setActiveSceneId(entry.scene.id);
                setPlayheadSec(entry.startSec);
              }}
            >
              <span className="mobile-scene-num">{String(idx + 1).padStart(2, '0')}</span>
              <span className="mobile-scene-title">{entry.scene.title || entry.scene.label}</span>
              <small>{entry.durationSec}s</small>
            </button>
          ))}
          <button type="button" className="mobile-scene-pill action" onClick={handleAddScene}>
            <Plus size={16} /> Add
          </button>
          <button type="button" className="mobile-scene-pill action" onClick={handleSplitActive}>
            <Scissors size={15} /> Split
          </button>
        </div>
      </div>

      {/* Ergonomic Mobile Bottom Editing Toolbar (<= 60px) */}
      <div className="mobile-editor-toolbar" role="toolbar" aria-label="Mobile editing tools">
        <button type="button" className={drawer === 'scenes' ? 'active' : ''} onClick={() => setDrawer(d => (d === 'scenes' ? null : 'scenes'))}>
          <Film size={17} /><span>Scene</span>
        </button>
        <button type="button" className={drawer === 'media' ? 'active' : ''} onClick={() => setDrawer(d => (d === 'media' ? null : 'media'))}>
          <Sparkles size={17} /><span>Media</span>
        </button>
        <button type="button" className={drawer === 'layers' ? 'active' : ''} onClick={() => setDrawer(d => (d === 'layers' ? null : 'layers'))}>
          <Layers size={17} /><span>Layers</span>
        </button>
        <button type="button" className={drawer === 'design' ? 'active' : ''} onClick={() => setDrawer(d => (d === 'design' ? null : 'design'))}>
          <Palette size={17} /><span>Design</span>
        </button>
        <button type="button" className={drawer === 'audio' ? 'active' : ''} onClick={() => setDrawer(d => (d === 'audio' ? null : 'audio'))}>
          <Music2 size={17} /><span>Audio</span>
        </button>
        <button type="button" className={drawer === 'export' ? 'active' : ''} onClick={() => setDrawer(d => (d === 'export' ? null : 'export'))}>
          <Download size={17} /><span>Export</span>
        </button>
      </div>

      {/* Bottom-Sheet Property Drawer */}
      {drawer && (
        <div className="mobile-bottom-sheet" role="dialog" aria-label={`${drawer} controls`}>
          <div className="mobile-sheet-head">
            <div className="mobile-sheet-handle" aria-hidden="true" />
            <div className="mobile-sheet-title-row">
              <strong>
                {drawer === 'scenes' && 'Edit Active Scene'}
                {drawer === 'media' && 'Scene Photos & Videos'}
                {drawer === 'layers' && 'Scene Layers'}
                {drawer === 'design' && 'Theme & Accent'}
                {drawer === 'audio' && 'Soundtrack & Mixing'}
                {drawer === 'export' && 'Preview & Export'}
              </strong>
              <button type="button" className="mobile-sheet-close" onClick={() => setDrawer(null)} aria-label="Close drawer">
                <X size={18} />
              </button>
            </div>
          </div>

          <div className="mobile-sheet-body">
            {drawer === 'scenes' && activeScene && (
              <div className="mobile-sheet-stack">
                <label>
                  Scene Title
                  <input value={activeScene.title} maxLength={90} onChange={e => patchActiveScene({ title: e.target.value })} />
                </label>
                <label>
                  Subtitle
                  <input value={activeScene.subtitle || ''} maxLength={140} onChange={e => patchActiveScene({ subtitle: e.target.value })} />
                </label>
                <label>
                  Duration ({activeScene.durationSec}s)
                  <input
                    type="range"
                    min={1}
                    max={15}
                    step={0.5}
                    value={activeScene.durationSec}
                    onChange={e => patchActiveScene({ durationSec: Number(e.target.value) })}
                  />
                </label>
                <label>
                  Transition
                  <select
                    value={activeScene.transition || 'fade'}
                    onChange={e => patchActiveScene({ transition: e.target.value as WrappedScene['transition'] })}
                  >
                    {MOBILE_TRANSITIONS.map(t => (
                      <option key={t.id} value={t.id}>{t.label}</option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            {drawer === 'media' && activeScene && (
              <div className="mobile-sheet-stack">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  hidden
                  onChange={e => onUploadFiles(e.target.files)}
                />
                <button type="button" className="wrapped-primary" onClick={() => fileInputRef.current?.click()}>
                  <Plus size={16} /> Upload Photos or Videos
                </button>
                <div className="mobile-media-toggle-list">
                  {projectMedia.map(asset => {
                    const currentIds = getSceneMediaIds(activeScene);
                    const attached = currentIds.includes(asset.id);
                    return (
                      <button
                        type="button"
                        key={asset.id}
                        className={`mobile-touch-row ${attached ? 'active' : ''}`}
                        onClick={() => {
                          const nextIds = attached
                            ? currentIds.filter(id => id !== asset.id)
                            : [...currentIds, asset.id];
                          patchActiveScene({ mediaIds: nextIds, mediaId: nextIds[0] });
                        }}
                      >
                        <span>{asset.name}</span>
                        <small>{attached ? 'Attached' : 'Tap to attach'}</small>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {drawer === 'layers' && activeScene && (
              <div className="mobile-sheet-stack">
                <div className="mobile-sheet-row">
                  <button type="button" className="wrapped-outline" onClick={() => handleAddMobileLayer('text')}>
                    <Type size={15} /> + Text Layer
                  </button>
                  <button type="button" className="wrapped-outline" onClick={() => handleAddMobileLayer('overlay')}>
                    <Sparkles size={15} /> + Warm Glow
                  </button>
                </div>
                {(activeScene.layers || []).map(layer => (
                  <div key={layer.id} className="mobile-touch-row">
                    <span>{layer.text || layer.name}</span>
                    <button
                      type="button"
                      className="wrapped-outline compact"
                      onClick={() => onScenesChange(removeLayerFromScene(scenes, activeScene.id, layer.id))}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}

            {drawer === 'design' && (
              <div className="mobile-sheet-stack">
                <div className="mobile-theme-grid">
                  {MOBILE_THEME_OPTIONS.map(theme => {
                    const palette = WRAPPED_THEME_PALETTES[theme.id];
                    return (
                      <button
                        type="button"
                        key={theme.id}
                        className={`mobile-touch-row ${project.theme === theme.id ? 'active' : ''}`}
                        onClick={() => {
                          onDesignPatch({
                            backgroundColor: palette.background,
                            foregroundColor: palette.foreground,
                            accentColor: palette.accent,
                          });
                          onProjectPatch({ theme: theme.id });
                        }}
                      >
                        <span>{theme.label}</span>
                        <span className="mobile-swatch" style={{ background: palette.accent }} />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {drawer === 'audio' && (
              <div className="mobile-sheet-stack">
                <p className="mobile-sheet-note">
                  {project.soundtrack
                    ? `Current soundtrack: ${project.soundtrack.title} (${Math.round(project.soundtrack.volume * 100)}%)`
                    : 'No soundtrack attached yet.'}
                </p>
                <button
                  type="button"
                  className="wrapped-primary"
                  onClick={() => {
                    setDrawer(null);
                    onOpenStep('soundtrack');
                  }}
                >
                  <Music2 size={16} /> Open Full Soundtrack &amp; SFX Mixer
                </button>
              </div>
            )}

            {drawer === 'export' && (
              <div className="mobile-sheet-stack">
                <button
                  type="button"
                  className="wrapped-primary"
                  onClick={() => {
                    setDrawer(null);
                    onOpenStep('mp4');
                  }}
                >
                  <Download size={16} /> Export MP4 Video
                </button>
                <button
                  type="button"
                  className="wrapped-outline"
                  onClick={() => {
                    setDrawer(null);
                    onOpenStep('preview');
                  }}
                >
                  <Play size={16} /> Full-Screen Story Preview
                </button>
                <button
                  type="button"
                  className="wrapped-outline"
                  onClick={() => {
                    setDrawer(null);
                    onOpenStep('export');
                  }}
                >
                  Share Link &amp; Keepsake HTML
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
