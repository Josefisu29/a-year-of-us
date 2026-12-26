import type { MediaAsset, WrappedProject, WrappedScene } from '../data/seed';
import { getWrappedTemplate } from '../data/wrappedTemplates';

export type HistoryStack<T> = {
  past: T[];
  present: T;
  future: T[];
};

const MAX_HISTORY = 50;

export function createHistory<T>(initial: T): HistoryStack<T> {
  return { past: [], present: initial, future: [] };
}

export function pushHistory<T>(stack: HistoryStack<T>, next: T): HistoryStack<T> {
  return {
    past: [...stack.past.slice(-(MAX_HISTORY - 1)), stack.present],
    present: next,
    future: [],
  };
}

export function undoHistory<T>(stack: HistoryStack<T>): HistoryStack<T> {
  if (!stack.past.length) return stack;
  const previous = stack.past[stack.past.length - 1];
  return {
    past: stack.past.slice(0, -1),
    present: previous,
    future: [stack.present, ...stack.future.slice(0, MAX_HISTORY - 1)],
  };
}

export function redoHistory<T>(stack: HistoryStack<T>): HistoryStack<T> {
  if (!stack.future.length) return stack;
  const next = stack.future[0];
  return {
    past: [...stack.past.slice(-(MAX_HISTORY - 1)), stack.present],
    present: next,
    future: stack.future.slice(1),
  };
}

export function canUndo<T>(stack: HistoryStack<T>): boolean {
  return stack.past.length > 0;
}

export function canRedo<T>(stack: HistoryStack<T>): boolean {
  return stack.future.length > 0;
}

export function buildDefaultScenes(project: WrappedProject, assets: MediaAsset[]): WrappedScene[] {
  const template = getWrappedTemplate(project.templateId);
  const orderedAssets = project.mediaIds
    .map(id => assets.find(asset => asset.id === id))
    .filter((asset): asset is MediaAsset => Boolean(asset));

  const scenes: WrappedScene[] = [
    {
      id: `scene-open-${project.id}`,
      kind: 'opening',
      label: 'Opening',
      title: project.title || `${project.year}, in stories`,
      body: project.intro || 'The people. The moments. The memories.',
      durationSec: 4,
      group: 'Intro',
      transition: 'fade',
    },
  ];

  const mediaScenes: WrappedScene[] = orderedAssets.map((asset, index) => {
    const edit = project.videoEdits?.[asset.id];
    const clipDuration =
      asset.kind === 'video' && edit && edit.trimEnd > edit.trimStart
        ? Math.max(2, Math.min(30, Math.round((edit.trimEnd - edit.trimStart) * 10) / 10))
        : asset.kind === 'video'
          ? 6
          : 4;
    return {
      id: `scene-media-${asset.id}`,
      kind: 'media',
      label: asset.kind === 'video' ? 'A year in motion' : 'A moment to keep',
      title: edit?.caption || asset.caption || `${asset.kind === 'video' ? 'Moving memory' : 'Memory'} · ${index + 1}`,
      body: asset.name,
      mediaId: asset.id,
      durationSec: clipDuration,
      group: 'Memories',
      transition: 'fade',
    };
  });

  const statsScene: WrappedScene = {
    id: `scene-stats-${project.id}`,
    kind: 'stats',
    label: 'Your year, in numbers',
    title: 'A collection of moments',
    body: `${orderedAssets.filter(a => a.kind === 'image').length} photographs · ${orderedAssets.filter(a => a.kind === 'video').length} videos · ${project.people.length} people named · ${orderedAssets.length} memories included.`,
    durationSec: 4,
    group: 'Story',
    transition: 'slide',
  };

  const optional: Array<WrappedScene | null> = [
    project.highlights.trim()
      ? { id: `scene-highlights-${project.id}`, kind: 'highlights', label: 'Highlights', title: 'The moments that stayed', body: project.highlights, durationSec: 5, group: 'Story', transition: 'fade' }
      : null,
    project.achievements.trim()
      ? { id: `scene-milestones-${project.id}`, kind: 'milestones', label: 'Milestones', title: 'Things worth celebrating', body: project.achievements, durationSec: 5, group: 'Story', transition: 'slide' }
      : null,
    project.lessons.trim()
      ? { id: `scene-reflection-${project.id}`, kind: 'reflection', label: 'Reflection', title: 'What this year taught me', body: project.lessons, durationSec: 5, group: 'Story', transition: 'fade' }
      : null,
    project.people.length
      ? { id: `scene-people-${project.id}`, kind: 'people', label: 'People', title: 'The people who made it ours', body: project.people.join(' · '), durationSec: 4, group: 'People', transition: 'zoom' }
      : null,
    project.gratitude.trim()
      ? { id: `scene-gratitude-${project.id}`, kind: 'gratitude', label: 'Appreciation', title: 'A thank you from the heart', body: project.gratitude, durationSec: 5, group: 'People', transition: 'fade' }
      : null,
    project.wishes.trim()
      ? { id: `scene-wishes-${project.id}`, kind: 'wishes', label: 'Next chapter', title: 'Here’s to what comes next', body: project.wishes, durationSec: 4, group: 'Closing', transition: 'fade' }
      : null,
  ];

  const validOptional = optional.filter((s): s is WrappedScene => Boolean(s));
  if (template.storyStyle === 'stats' || template.storyStyle === 'celebration') {
    scenes.push(statsScene, ...mediaScenes, ...validOptional);
  } else {
    scenes.push(...mediaScenes, ...validOptional);
  }

  scenes.push({
    id: `scene-close-${project.id}`,
    kind: 'closing',
    label: 'Closing',
    title: 'Thank you for being part of my year.',
    body: `${project.ownerName || 'With gratitude'} · A Year of Us · ${project.year} → ${project.year + 1}`,
    durationSec: 4,
    group: 'Closing',
    transition: 'fade',
  });

  return scenes;
}

export function reorderScenes(scenes: WrappedScene[], fromIndex: number, toIndex: number): WrappedScene[] {
  if (fromIndex < 0 || toIndex < 0 || fromIndex >= scenes.length || toIndex >= scenes.length || fromIndex === toIndex) {
    return scenes;
  }
  if (scenes[fromIndex].locked || scenes[toIndex].locked) return scenes;
  const next = [...scenes];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function moveSceneByDelta(scenes: WrappedScene[], sceneId: string, delta: -1 | 1): WrappedScene[] {
  const index = scenes.findIndex(s => s.id === sceneId);
  if (index < 0) return scenes;
  return reorderScenes(scenes, index, index + delta);
}

export function insertScene(scenes: WrappedScene[], scene: WrappedScene, atIndex?: number): WrappedScene[] {
  const idx = atIndex === undefined ? scenes.length : Math.max(0, Math.min(scenes.length, atIndex));
  return [...scenes.slice(0, idx), scene, ...scenes.slice(idx)];
}

export function duplicateScene(scenes: WrappedScene[], sceneId: string, newId: string): WrappedScene[] {
  const index = scenes.findIndex(s => s.id === sceneId);
  if (index < 0) return scenes;
  const copy: WrappedScene = {
    ...scenes[index],
    id: newId,
    title: `${scenes[index].title} (Copy)`.slice(0, 140),
    locked: false,
  };
  return insertScene(scenes, copy, index + 1);
}

export function deleteScene(scenes: WrappedScene[], sceneId: string): WrappedScene[] {
  if (scenes.length <= 1) return scenes;
  const target = scenes.find(s => s.id === sceneId);
  if (!target || target.locked) return scenes;
  return scenes.filter(s => s.id !== sceneId);
}

export function updateScene(scenes: WrappedScene[], sceneId: string, patch: Partial<WrappedScene>): WrappedScene[] {
  return scenes.map(scene => {
    if (scene.id !== sceneId) return scene;
    const onlyUnlocking = Object.keys(patch).length === 1 && 'locked' in patch;
    if (scene.locked && !onlyUnlocking) return scene;
    return {
      ...scene,
      ...patch,
      durationSec: patch.durationSec !== undefined ? Math.max(1, Math.min(30, Number(patch.durationSec) || 4)) : scene.durationSec,
    };
  });
}

export function replaceSceneMedia(scenes: WrappedScene[], sceneId: string, mediaId: string | undefined): WrappedScene[] {
  return updateScene(scenes, sceneId, { mediaId });
}

export function totalScenesDuration(scenes: WrappedScene[]): number {
  return scenes.filter(s => !s.hidden).reduce((sum, s) => sum + Math.max(1, s.durationSec || 4), 0);
}
