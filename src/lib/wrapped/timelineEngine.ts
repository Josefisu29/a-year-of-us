import type {
  ColourAdjustments,
  KeyframeEasing,
  LayerKeyframe,
  MediaAsset,
  SceneLayer,
  TimelineTrackState,
  WrappedProject,
  WrappedScene,
} from '../../data/seed';
import { getSceneMediaIds } from '../sceneHistory';

export type EvaluatedLayerTransform = {
  x: number; // % 0..100
  y: number; // % 0..100
  scale: number; // 0.1..4
  rotation: number; // degrees
  opacity: number; // 0..1
};

export type CanonicalSceneEntry = {
  scene: WrappedScene;
  index: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  layers: SceneLayer[];
  mediaIds: string[];
};

export type CanonicalAudioClip = {
  id: string;
  track: 'music' | 'sfx' | 'narration' | 'ambient' | 'video-audio';
  title: string;
  assetId: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  volume: number;
  fadeInSec: number;
  fadeOutSec: number;
  loop: boolean;
};

export type CanonicalTimelineManifest = {
  projectId: string;
  totalDurationSec: number;
  scenes: CanonicalSceneEntry[];
  audioClips: CanonicalAudioClip[];
  tracks: TimelineTrackState[];
};

export const DEFAULT_TIMELINE_TRACKS: TimelineTrackState[] = [
  { id: 'video', label: 'Video', kind: 'video', visible: true, locked: false, muted: false },
  { id: 'image', label: 'Images', kind: 'image', visible: true, locked: false, muted: false },
  { id: 'text', label: 'Text', kind: 'text', visible: true, locked: false, muted: false },
  { id: 'overlay', label: 'Overlays & Shapes', kind: 'overlay', visible: true, locked: false, muted: false },
  { id: 'music', label: 'Music', kind: 'music', visible: true, locked: false, muted: false },
  { id: 'sfx', label: 'Sound Effects', kind: 'sfx', visible: true, locked: false, muted: false },
  { id: 'narration', label: 'Narration / Voice', kind: 'narration', visible: true, locked: false, muted: false },
];

export const DEFAULT_COLOUR_ADJUSTMENTS: ColourAdjustments = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  warmth: 0,
};

/**
 * Evaluates a normalized easing curve for t in [0, 1].
 * Used identically across live preview, Pro Timeline scrubber, and final MP4 canvas render.
 */
export function applyEasing(t: number, easing: KeyframeEasing = 'ease-in-out'): number {
  const x = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'linear':
      return x;
    case 'ease-in':
      return x * x * x;
    case 'ease-out':
      return 1 - Math.pow(1 - x, 3);
    case 'spring': {
      const c4 = (2 * Math.PI) / 3;
      if (x === 0 || x === 1) return x;
      return Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * c4) + 1;
    }
    case 'ease-in-out':
    default:
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }
}

/**
 * Evaluates a layer's transform (x, y, scale, rotation, opacity) at a local scene time (in seconds).
 * Smoothly interpolates between surrounding keyframes using each destination keyframe's easing.
 */
export function evaluateLayerAtTime(layer: SceneLayer, localTimeSec: number): EvaluatedLayerTransform {
  const base: EvaluatedLayerTransform = {
    x: layer.x,
    y: layer.y,
    scale: layer.scale,
    rotation: layer.rotation,
    opacity: layer.opacity,
  };
  const kfs = layer.keyframes;
  if (!kfs || kfs.length === 0) return base;

  const sorted = [...kfs].sort((a, b) => a.timeSec - b.timeSec);
  if (localTimeSec <= sorted[0].timeSec) {
    return {
      x: sorted[0].x ?? base.x,
      y: sorted[0].y ?? base.y,
      scale: sorted[0].scale ?? base.scale,
      rotation: sorted[0].rotation ?? base.rotation,
      opacity: sorted[0].opacity ?? base.opacity,
    };
  }
  const last = sorted[sorted.length - 1];
  if (localTimeSec >= last.timeSec) {
    return {
      x: last.x ?? base.x,
      y: last.y ?? base.y,
      scale: last.scale ?? base.scale,
      rotation: last.rotation ?? base.rotation,
      opacity: last.opacity ?? base.opacity,
    };
  }

  let prev: LayerKeyframe = sorted[0];
  let next: LayerKeyframe = last;
  for (let i = 0; i < sorted.length - 1; i += 1) {
    if (localTimeSec >= sorted[i].timeSec && localTimeSec <= sorted[i + 1].timeSec) {
      prev = sorted[i];
      next = sorted[i + 1];
      break;
    }
  }

  const span = Math.max(0.0001, next.timeSec - prev.timeSec);
  const rawT = (localTimeSec - prev.timeSec) / span;
  const eased = applyEasing(rawT, next.easing || 'ease-in-out');

  const lerp = (a: number, b: number) => a + (b - a) * eased;
  return {
    x: lerp(prev.x ?? base.x, next.x ?? base.x),
    y: lerp(prev.y ?? base.y, next.y ?? base.y),
    scale: lerp(prev.scale ?? base.scale, next.scale ?? base.scale),
    rotation: lerp(prev.rotation ?? base.rotation, next.rotation ?? base.rotation),
    opacity: Math.max(0, Math.min(1, lerp(prev.opacity ?? base.opacity, next.opacity ?? base.opacity))),
  };
}

/**
 * Evaluates scene transition transform & alpha at normalized progress [0..1].
 * Shared by preview player and MP4 frame renderer.
 */
export function evaluateSceneTransition(
  transition: WrappedScene['transition'] | undefined,
  sceneProgress: number,
  width: number
): { alpha: number; offsetX: number; scale: number } {
  const p = Math.max(0, Math.min(1, sceneProgress));
  if (transition === 'cut') return { alpha: 1, offsetX: 0, scale: 1 };

  const edge = 0.1;
  const enterT = p < edge ? applyEasing(p / edge, 'ease-out') : 1;
  const exitT = p > 1 - edge ? applyEasing((1 - p) / edge, 'ease-in') : 1;
  const alpha = Math.max(0.04, Math.min(1, Math.min(enterT, exitT)));

  if (transition === 'slide') {
    const offsetX = p < edge ? (1 - enterT) * Math.round(width * 0.08) : p > 1 - edge ? -(1 - exitT) * Math.round(width * 0.05) : 0;
    return { alpha, offsetX, scale: 1 };
  }
  if (transition === 'zoom') {
    const scale = p < edge ? 0.94 + enterT * 0.06 : p > 1 - edge ? 1 + (1 - exitT) * 0.04 : 1;
    return { alpha, offsetX: 0, scale };
  }
  return { alpha, offsetX: 0, scale: 1 };
}

/**
 * Builds a CSS/Canvas filter string combining a preset filter with colour adjustments.
 */
export function composeColourFilterCss(baseFilterCss: string, adjustments?: ColourAdjustments): string {
  const parts: string[] = [];
  if (baseFilterCss && baseFilterCss !== 'none') parts.push(baseFilterCss);
  if (adjustments) {
    if (adjustments.brightness !== undefined && adjustments.brightness !== 100) {
      parts.push(`brightness(${Math.max(0.4, Math.min(1.8, adjustments.brightness / 100)).toFixed(2)})`);
    }
    if (adjustments.contrast !== undefined && adjustments.contrast !== 100) {
      parts.push(`contrast(${Math.max(0.4, Math.min(1.8, adjustments.contrast / 100)).toFixed(2)})`);
    }
    if (adjustments.saturation !== undefined && adjustments.saturation !== 100) {
      parts.push(`saturate(${Math.max(0, Math.min(2.0, adjustments.saturation / 100)).toFixed(2)})`);
    }
    if (adjustments.warmth && adjustments.warmth > 0) {
      parts.push(`sepia(${Math.min(0.6, (adjustments.warmth / 100) * 0.45).toFixed(2)})`);
    } else if (adjustments.warmth && adjustments.warmth < 0) {
      parts.push(`hue-rotate(${Math.max(-24, Math.round((adjustments.warmth / 100) * 20))}deg)`);
    }
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}

export function normalizeTrackStates(tracks?: TimelineTrackState[]): TimelineTrackState[] {
  if (!tracks || tracks.length === 0) return DEFAULT_TIMELINE_TRACKS.map(t => ({ ...t }));
  return DEFAULT_TIMELINE_TRACKS.map(def => {
    const found = tracks.find(t => t.id === def.id);
    return found ? { ...def, ...found } : { ...def };
  });
}

/**
 * Canonical project timeline builder consumed by Storyboard, Pro Timeline,
 * Mobile Editor, Live Story Player, and final MP4 Video Renderer.
 */
export function buildCanonicalTimeline(
  project: WrappedProject,
  scenes: WrappedScene[],
  _assets: MediaAsset[] = []
): CanonicalTimelineManifest {
  const visibleScenes = scenes.filter(s => !s.hidden);
  const tracks = normalizeTrackStates(project.timelineTracks);
  let cursor = 0;

  const sceneEntries: CanonicalSceneEntry[] = visibleScenes.map((scene, index) => {
    const durationSec = Math.max(1, Math.min(60, Number(scene.durationSec) || 4));
    const startSec = Number(cursor.toFixed(3));
    const endSec = Number((cursor + durationSec).toFixed(3));
    cursor = endSec;
    return {
      scene,
      index,
      startSec,
      endSec,
      durationSec,
      layers: (scene.layers || []).slice().sort((a, b) => a.zIndex - b.zIndex),
      mediaIds: getSceneMediaIds(scene),
    };
  });

  const totalDurationSec = Math.max(1, Number(cursor.toFixed(3)));
  const audioClips: CanonicalAudioClip[] = [];
  const trackById = new Map(tracks.map(t => [t.id, t]));

  const musicMuted = Boolean(trackById.get('music')?.muted);
  if (project.soundtrack && !musicMuted) {
    const st = project.soundtrack;
    const startSec = Math.max(0, Math.min(totalDurationSec - 0.5, st.startOffsetSec || 0));
    audioClips.push({
      id: `music-${st.trackId}`,
      track: 'music',
      title: st.title,
      assetId: st.trackId,
      startSec,
      endSec: totalDurationSec,
      durationSec: Math.max(0.5, totalDurationSec - startSec),
      volume: st.volume,
      fadeInSec: st.fadeInSec || 0,
      fadeOutSec: st.fadeOutSec || 0,
      loop: st.loop !== false,
    });
  }

  const narrationMuted = Boolean(trackById.get('narration')?.muted);
  if (project.soundtrack?.narrationAssetId && !narrationMuted) {
    audioClips.push({
      id: `narration-${project.soundtrack.narrationAssetId}`,
      track: 'narration',
      title: project.soundtrack.narrationTitle || 'Voice-Over Narration',
      assetId: project.soundtrack.narrationAssetId,
      startSec: 0,
      endSec: totalDurationSec,
      durationSec: totalDurationSec,
      volume: project.soundtrack.narrationVolume ?? 0.95,
      fadeInSec: 0.2,
      fadeOutSec: 0.2,
      loop: false,
    });
  }

  const sfxMuted = Boolean(trackById.get('sfx')?.muted);
  if (!sfxMuted) {
    for (const entry of sceneEntries) {
      const sfxId =
        entry.scene.soundEffectId ||
        project.soundtrack?.sceneCues?.find(c => c.sceneId === entry.scene.id)?.soundEffectId;
      if (sfxId) {
        const offset = entry.scene.soundEffectOffsetSec || 0;
        const startSec = Math.min(entry.endSec - 0.2, entry.startSec + Math.max(0, offset));
        audioClips.push({
          id: `sfx-${entry.scene.id}-${sfxId}`,
          track: 'sfx',
          title: entry.scene.soundEffectTitle || sfxId,
          assetId: sfxId,
          startSec,
          endSec: Math.min(totalDurationSec, startSec + 2.5),
          durationSec: Math.min(2.5, Math.max(0.2, totalDurationSec - startSec)),
          volume: entry.scene.soundEffectVolume ?? 0.72,
          fadeInSec: 0,
          fadeOutSec: 0.15,
          loop: false,
        });
      }
    }
  }

  // Additional multitrack audio layers (ambient soundscapes, extra SFX, extra narration)
  for (const layer of project.audioLayers || []) {
    const trackKey = layer.kind === 'ambient' ? 'music' : layer.kind;
    if (trackById.get(trackKey)?.muted) continue;
    const startSec = Math.max(0, Math.min(totalDurationSec - 0.2, layer.startAtSec));
    const endSec = Math.min(totalDurationSec, startSec + Math.max(0.5, layer.durationSec));
    audioClips.push({
      id: layer.id,
      track: layer.kind === 'ambient' ? 'ambient' : layer.kind,
      title: layer.title,
      assetId: layer.assetId,
      startSec,
      endSec,
      durationSec: Math.max(0.5, endSec - startSec),
      volume: layer.volume,
      fadeInSec: layer.fadeInSec ?? 0.5,
      fadeOutSec: layer.fadeOutSec ?? 0.5,
      loop: layer.kind === 'ambient',
    });
  }

  return {
    projectId: project.id,
    totalDurationSec,
    scenes: sceneEntries,
    audioClips,
    tracks,
  };
}

/**
 * Splits a scene cleanly at a global timeline playhead position (in seconds).
 * Both resulting halves preserve layers, media, design, and adjust durations accurately.
 */
export function splitSceneAtPlayhead(
  scenes: WrappedScene[],
  globalPlayheadSec: number,
  newSceneId: string
): { scenes: WrappedScene[]; newSceneId: string | null } {
  let cursor = 0;
  for (let i = 0; i < scenes.length; i += 1) {
    const scene = scenes[i];
    if (scene.hidden) continue;
    const dur = Math.max(1, scene.durationSec || 4);
    const start = cursor;
    const end = cursor + dur;
    cursor = end;

    if (globalPlayheadSec > start + 0.5 && globalPlayheadSec < end - 0.5) {
      if (scene.locked) return { scenes, newSceneId: null };
      const firstDur = Math.max(1, Number((globalPlayheadSec - start).toFixed(1)));
      const secondDur = Math.max(1, Number((dur - firstDur).toFixed(1)));
      const firstHalf: WrappedScene = {
        ...scene,
        durationSec: firstDur,
        layers: scene.layers?.map(l => ({
          ...l,
          keyframes: l.keyframes?.filter(k => k.timeSec <= firstDur),
        })),
      };
      const secondHalf: WrappedScene = {
        ...scene,
        id: newSceneId,
        title: `${scene.title} (Part 2)`.slice(0, 140),
        durationSec: secondDur,
        locked: false,
        mediaIds: scene.mediaIds ? [...scene.mediaIds] : undefined,
        design: scene.design ? { ...scene.design } : undefined,
        layers: scene.layers?.map(l => ({
          ...l,
          id: `${l.id}-b`,
          keyframes: l.keyframes
            ?.filter(k => k.timeSec >= firstDur)
            .map(k => ({ ...k, timeSec: Number((k.timeSec - firstDur).toFixed(2)) })),
        })),
      };
      const next = [...scenes.slice(0, i), firstHalf, secondHalf, ...scenes.slice(i + 1)];
      return { scenes: next, newSceneId };
    }
  }
  return { scenes, newSceneId: null };
}

export function addLayerToScene(
  scenes: WrappedScene[],
  sceneId: string,
  layer: Omit<SceneLayer, 'zIndex'>
): WrappedScene[] {
  return scenes.map(s => {
    if (s.id !== sceneId || s.locked) return s;
    const existing = s.layers || [];
    const maxZ = existing.reduce((m, l) => Math.max(m, l.zIndex), 0);
    return {
      ...s,
      layers: [...existing, { ...layer, zIndex: maxZ + 1 }],
    };
  });
}

export function updateLayerInScene(
  scenes: WrappedScene[],
  sceneId: string,
  layerId: string,
  patch: Partial<SceneLayer>
): WrappedScene[] {
  return scenes.map(s => {
    if (s.id !== sceneId || s.locked) return s;
    const existing = s.layers || [];
    return {
      ...s,
      layers: existing.map(l => {
        if (l.id !== layerId) return l;
        const onlyUnlock = Object.keys(patch).length === 1 && 'locked' in patch;
        if (l.locked && !onlyUnlock) return l;
        return { ...l, ...patch };
      }),
    };
  });
}

export function removeLayerFromScene(scenes: WrappedScene[], sceneId: string, layerId: string): WrappedScene[] {
  return scenes.map(s => {
    if (s.id !== sceneId || s.locked) return s;
    return {
      ...s,
      layers: (s.layers || []).filter(l => l.id !== layerId || l.locked),
    };
  });
}

export function upsertLayerKeyframe(
  scenes: WrappedScene[],
  sceneId: string,
  layerId: string,
  keyframe: LayerKeyframe
): WrappedScene[] {
  return scenes.map(s => {
    if (s.id !== sceneId || s.locked) return s;
    return {
      ...s,
      layers: (s.layers || []).map(l => {
        if (l.id !== layerId || l.locked) return l;
        const existing = l.keyframes || [];
        const snappedTime = Math.max(0, Number(keyframe.timeSec.toFixed(2)));
        const filtered = existing.filter(k => Math.abs(k.timeSec - snappedTime) > 0.08);
        const nextKfs = [...filtered, { ...keyframe, timeSec: snappedTime }].sort((a, b) => a.timeSec - b.timeSec);
        return { ...l, keyframes: nextKfs };
      }),
    };
  });
}

export function removeLayerKeyframe(
  scenes: WrappedScene[],
  sceneId: string,
  layerId: string,
  timeSec: number
): WrappedScene[] {
  return scenes.map(s => {
    if (s.id !== sceneId || s.locked) return s;
    return {
      ...s,
      layers: (s.layers || []).map(l => {
        if (l.id !== layerId || l.locked) return l;
        return {
          ...l,
          keyframes: (l.keyframes || []).filter(k => Math.abs(k.timeSec - timeSec) > 0.08),
        };
      }),
    };
  });
}

export function findSceneAtTime(
  manifest: CanonicalTimelineManifest,
  globalTimeSec: number
): { entry: CanonicalSceneEntry; localTimeSec: number; sceneProgress: number } | null {
  if (manifest.scenes.length === 0) return null;
  const clamped = Math.max(0, Math.min(manifest.totalDurationSec, globalTimeSec));
  const entry =
    manifest.scenes.find(s => clamped >= s.startSec && clamped < s.endSec) ||
    manifest.scenes[manifest.scenes.length - 1];
  const localTimeSec = Math.max(0, Math.min(entry.durationSec, clamped - entry.startSec));
  const sceneProgress = entry.durationSec > 0 ? Math.max(0, Math.min(1, localTimeSec / entry.durationSec)) : 0;
  return { entry, localTimeSec, sceneProgress };
}

export function snapTime(rawSec: number, stepSec = 0.5, enabled = true): number {
  if (!enabled || stepSec <= 0) return Number(Math.max(0, rawSec).toFixed(2));
  return Number((Math.round(Math.max(0, rawSec) / stepSec) * stepSec).toFixed(2));
}
