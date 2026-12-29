import type {
  CustomWrappedTemplate,
  MediaAsset,
  MediaCompositionKind,
  WrappedProject,
  WrappedScene,
} from '../data/seed';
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

/**
 * Returns the ordered unique list of media IDs attached to a scene,
 * supporting both legacy single `mediaId` and v4.0 multi-media `mediaIds`.
 */
export function getSceneMediaIds(scene: WrappedScene): string[] {
  const combined: string[] = [];
  if (Array.isArray(scene.mediaIds)) {
    for (const id of scene.mediaIds) {
      if (id && !combined.includes(id)) combined.push(id);
    }
  }
  if (scene.mediaId && !combined.includes(scene.mediaId)) {
    combined.unshift(scene.mediaId);
  }
  return combined;
}

/**
 * Suggests the best mixed-media composition for a given set of assets.
 * Always leaves the user free to override manually.
 */
export function suggestComposition(
  mediaIds: string[],
  assets: MediaAsset[],
  fallback: MediaCompositionKind = 'full-photo'
): MediaCompositionKind {
  const selected = mediaIds
    .map(id => assets.find(a => a.id === id))
    .filter((a): a is MediaAsset => Boolean(a));
  if (selected.length === 0) return fallback;
  const videos = selected.filter(a => a.kind === 'video');
  const photos = selected.filter(a => a.kind === 'image');

  if (selected.length === 1) {
    return videos.length === 1 ? 'full-video' : 'full-photo';
  }
  if (videos.length >= 1 && photos.length >= 1) {
    if (selected.length === 2) return 'photo-with-video-pip';
    if (videos.length === 1 && photos.length >= 2) return 'video-with-photo-strip';
    return 'full-montage';
  }
  if (photos.length === 2) return 'split-screen';
  if (photos.length === 3) return 'stacked-scrapbook';
  if (photos.length >= 4) return 'memory-grid';
  return fallback;
}

function pickMediaForStep(
  pref: 'any' | 'photo' | 'video' | 'mixed' | 'none' | undefined,
  desiredCount: number,
  orderedAssets: MediaAsset[],
  photoCursor: { idx: number },
  videoCursor: { idx: number },
  anyCursor: { idx: number }
): string[] {
  if (pref === 'none' || orderedAssets.length === 0) return [];
  const photos = orderedAssets.filter(a => a.kind === 'image');
  const videos = orderedAssets.filter(a => a.kind === 'video');
  const picked: string[] = [];

  const pushUnique = (asset?: MediaAsset) => {
    if (asset && !picked.includes(asset.id)) picked.push(asset.id);
  };

  if (pref === 'video') {
    for (let i = 0; i < desiredCount && videos.length > 0; i++) {
      pushUnique(videos[videoCursor.idx % videos.length]);
      videoCursor.idx += 1;
    }
    if (picked.length === 0 && photos.length > 0) {
      pushUnique(photos[photoCursor.idx % photos.length]);
      photoCursor.idx += 1;
    }
  } else if (pref === 'photo') {
    for (let i = 0; i < desiredCount && photos.length > 0; i++) {
      pushUnique(photos[photoCursor.idx % photos.length]);
      photoCursor.idx += 1;
    }
    if (picked.length === 0 && videos.length > 0) {
      pushUnique(videos[videoCursor.idx % videos.length]);
      videoCursor.idx += 1;
    }
  } else if (pref === 'mixed') {
    if (photos.length > 0) {
      pushUnique(photos[photoCursor.idx % photos.length]);
      photoCursor.idx += 1;
    }
    if (videos.length > 0) {
      pushUnique(videos[videoCursor.idx % videos.length]);
      videoCursor.idx += 1;
    }
    while (picked.length < desiredCount && orderedAssets.length > picked.length) {
      pushUnique(orderedAssets[anyCursor.idx % orderedAssets.length]);
      anyCursor.idx += 1;
    }
  } else {
    for (let i = 0; i < desiredCount && orderedAssets.length > picked.length; i++) {
      pushUnique(orderedAssets[anyCursor.idx % orderedAssets.length]);
      anyCursor.idx += 1;
    }
  }
  return picked;
}

/**
 * Data-driven scene builder powered by the template's `sceneRecipe` (no storyStyle switch).
 * Preserves project text, real counts, and video trim durations.
 */
export function buildDefaultScenes(
  project: WrappedProject,
  assets: MediaAsset[],
  customTemplates: CustomWrappedTemplate[] = []
): WrappedScene[] {
  const template = getWrappedTemplate(project.templateId, customTemplates);
  const orderedAssets = project.mediaIds
    .map(id => assets.find(asset => asset.id === id))
    .filter((asset): asset is MediaAsset => Boolean(asset));
  const photoCount = orderedAssets.filter(a => a.kind === 'image').length;
  const videoCount = orderedAssets.filter(a => a.kind === 'video').length;

  const photoCursor = { idx: 0 };
  const videoCursor = { idx: 0 };
  const anyCursor = { idx: 0 };

  const recipe = template.sceneRecipe && template.sceneRecipe.length > 0
    ? template.sceneRecipe
    : [
        { archetype: 'opening' as const, kind: 'opening' as const, label: 'Opening', titleHint: project.title || `${project.year}, in stories`, composition: 'full-photo' as const, durationSec: 4, transition: 'fade' as const, mediaPreference: 'any' as const },
        { archetype: 'closing' as const, kind: 'closing' as const, label: 'Closing', titleHint: 'Thank you for being part of my year.', composition: 'full-photo' as const, durationSec: 4, transition: 'fade' as const, mediaPreference: 'none' as const },
      ];

  const scenes: WrappedScene[] = recipe.map((step, index) => {
    const wantsMulti =
      step.composition === 'photo-collage' ||
      step.composition === 'filmstrip' ||
      step.composition === 'memory-grid' ||
      step.composition === 'stacked-scrapbook' ||
      step.composition === 'chronological-timeline' ||
      step.composition === 'video-with-photo-strip' ||
      step.composition === 'full-montage';
    const wantsPair =
      step.composition === 'split-screen' ||
      step.composition === 'photo-with-video-pip' ||
      step.composition === 'before-after';

    const desiredCount = wantsMulti
      ? Math.min(step.composition === 'full-montage' ? 4 : 3, orderedAssets.length)
      : wantsPair
        ? Math.min(2, orderedAssets.length)
        : 1;

    const assignedIds = pickMediaForStep(
      step.mediaPreference,
      desiredCount,
      orderedAssets,
      photoCursor,
      videoCursor,
      anyCursor
    );

    let title = step.titleHint;
    let body = step.bodyHint || '';
    let durationSec = step.durationSec;

    switch (step.kind) {
      case 'opening':
        title = project.title || step.titleHint || `${project.year}, in stories`;
        body = project.intro || (project.recipient ? `A keepsake created for ${project.recipient}.` : 'The people. The moments. The memories.');
        break;
      case 'stats':
        title = step.titleHint || 'A collection of moments';
        body = `${photoCount} photograph${photoCount === 1 ? '' : 's'} · ${videoCount} video${videoCount === 1 ? '' : 's'} · ${project.people.length} people named · ${orderedAssets.length} memories included.`;
        break;
      case 'highlights':
        body = project.highlights.trim() || step.bodyHint || 'Add the moments you want to remember most.';
        break;
      case 'milestones':
        body = project.achievements.trim() || step.bodyHint || 'Record the wins, launches and turning points that mattered.';
        break;
      case 'reflection':
        body = project.lessons.trim() || step.bodyHint || 'Write down what this year taught you.';
        break;
      case 'people':
        body = project.people.length > 0 ? project.people.join(' · ') : (step.bodyHint || 'Name the people who shaped your year.');
        break;
      case 'gratitude':
        body = project.gratitude.trim() || step.bodyHint || 'Share a note of appreciation for someone special.';
        break;
      case 'wishes':
        body = project.wishes.trim() || step.bodyHint || 'Here is to the chapter ahead.';
        break;
      case 'closing':
        title = step.titleHint || 'Thank you for being part of my year.';
        body = `${project.ownerName || 'With gratitude'} · A Year of Us · ${project.year} → ${project.year + 1}`;
        break;
      case 'media': {
        const primaryAsset = orderedAssets.find(a => a.id === assignedIds[0]);
        if (primaryAsset) {
          const edit = project.videoEdits?.[primaryAsset.id];
          title = edit?.caption || primaryAsset.caption || step.titleHint;
          body = body || (assignedIds.length > 1 ? `${assignedIds.length} memories curated together.` : primaryAsset.name);
          if (primaryAsset.kind === 'video' && edit && edit.trimEnd > edit.trimStart) {
            const speed = Math.max(0.5, Math.min(2.0, edit.playbackSpeed || 1));
            durationSec = Math.max(2, Math.min(30, Math.round(((edit.trimEnd - edit.trimStart) / speed) * 10) / 10));
          }
        }
        break;
      }
      default:
        break;
    }

    const effectiveComposition: MediaCompositionKind =
      assignedIds.length >= 2
        ? step.composition
        : assignedIds.length === 1 && orderedAssets.find(a => a.id === assignedIds[0])?.kind === 'video'
          ? 'full-video'
          : step.composition === 'full-video' && assignedIds.length === 0
            ? 'full-photo'
            : step.composition;

    return {
      id: `scene-${project.id}-${index + 1}-${step.archetype}`,
      kind: step.kind,
      archetype: step.archetype,
      composition: effectiveComposition,
      label: step.label,
      title,
      body,
      mediaId: assignedIds[0],
      mediaIds: assignedIds.length > 0 ? assignedIds : undefined,
      durationSec: Math.max(1.5, Math.min(30, durationSec)),
      group: step.kind === 'opening' ? 'Intro' : step.kind === 'closing' || step.kind === 'wishes' ? 'Closing' : step.kind === 'people' || step.kind === 'gratitude' ? 'People' : 'Story',
      transition: step.transition || template.design.defaultTransition || 'fade',
    };
  });

  // Ensure every user-selected media asset appears at least once if there are extras not yet placed.
  const placedIds = new Set(scenes.flatMap(s => getSceneMediaIds(s)));
  const unplaced = orderedAssets.filter(a => !placedIds.has(a.id));
  if (unplaced.length > 0) {
    const insertIdx = Math.max(1, scenes.length - 1);
    const extraScenes: WrappedScene[] = unplaced.map((asset, i) => {
      const edit = project.videoEdits?.[asset.id];
      const speed = Math.max(0.5, Math.min(2.0, edit?.playbackSpeed || 1));
      const dur =
        asset.kind === 'video' && edit && edit.trimEnd > edit.trimStart
          ? Math.max(2, Math.min(30, Math.round(((edit.trimEnd - edit.trimStart) / speed) * 10) / 10))
          : asset.kind === 'video'
            ? 5.5
            : 4.5;
      return {
        id: `scene-media-${asset.id}`,
        kind: 'media',
        archetype: asset.kind === 'video' ? 'video-hero' : 'photo-hero',
        composition: asset.kind === 'video' ? 'full-video' : 'full-photo',
        label: asset.kind === 'video' ? 'In Motion' : 'Memory',
        title: edit?.caption || asset.caption || `${asset.kind === 'video' ? 'Moving memory' : 'Memory'} · ${i + 1}`,
        body: asset.name,
        mediaId: asset.id,
        mediaIds: [asset.id],
        durationSec: dur,
        group: 'Memories',
        transition: template.design.defaultTransition || 'fade',
      };
    });
    scenes.splice(insertIdx, 0, ...extraScenes);
  }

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
    mediaIds: scenes[index].mediaIds ? [...scenes[index].mediaIds!] : undefined,
    design: scenes[index].design ? { ...scenes[index].design } : undefined,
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
  return updateScene(scenes, sceneId, {
    mediaId,
    mediaIds: mediaId ? [mediaId] : undefined,
  });
}

export function attachMediaToScene(
  scenes: WrappedScene[],
  sceneId: string,
  mediaId: string,
  assets: MediaAsset[],
  autoSuggest = true
): WrappedScene[] {
  return scenes.map(scene => {
    if (scene.id !== sceneId || scene.locked) return scene;
    const current = getSceneMediaIds(scene);
    if (current.includes(mediaId)) return scene;
    const nextIds = [...current, mediaId].slice(0, 6);
    return {
      ...scene,
      mediaId: nextIds[0],
      mediaIds: nextIds,
      composition: autoSuggest ? suggestComposition(nextIds, assets, scene.composition || 'full-photo') : scene.composition,
    };
  });
}

export function removeMediaFromScene(
  scenes: WrappedScene[],
  sceneId: string,
  mediaId: string,
  assets: MediaAsset[]
): WrappedScene[] {
  return scenes.map(scene => {
    if (scene.id !== sceneId || scene.locked) return scene;
    const nextIds = getSceneMediaIds(scene).filter(id => id !== mediaId);
    return {
      ...scene,
      mediaId: nextIds[0],
      mediaIds: nextIds.length > 0 ? nextIds : undefined,
      composition: nextIds.length <= 1 ? suggestComposition(nextIds, assets, 'full-photo') : scene.composition,
    };
  });
}

export function reorderSceneMedia(
  scenes: WrappedScene[],
  sceneId: string,
  fromIndex: number,
  toIndex: number
): WrappedScene[] {
  return scenes.map(scene => {
    if (scene.id !== sceneId || scene.locked) return scene;
    const ids = [...getSceneMediaIds(scene)];
    if (fromIndex < 0 || toIndex < 0 || fromIndex >= ids.length || toIndex >= ids.length || fromIndex === toIndex) {
      return scene;
    }
    const [moved] = ids.splice(fromIndex, 1);
    ids.splice(toIndex, 0, moved);
    return {
      ...scene,
      mediaId: ids[0],
      mediaIds: ids,
    };
  });
}

export function totalScenesDuration(scenes: WrappedScene[]): number {
  return scenes.filter(s => !s.hidden).reduce((sum, s) => sum + Math.max(1, s.durationSec || 4), 0);
}

export function getSceneTimelineRanges(scenes: WrappedScene[]): Array<{
  scene: WrappedScene;
  index: number;
  startSec: number;
  endSec: number;
  durationSec: number;
}> {
  let cursor = 0;
  return scenes
    .filter(s => !s.hidden)
    .map((scene, index) => {
      const dur = Math.max(1, scene.durationSec || 4);
      const item = { scene, index, startSec: cursor, endSec: cursor + dur, durationSec: dur };
      cursor += dur;
      return item;
    });
}
