import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addLayerToScene,
  applyEasing,
  buildCanonicalTimeline,
  composeColourFilterCss,
  DEFAULT_TIMELINE_TRACKS,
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
} from '../src/lib/wrapped/timelineEngine';
import { assessHardwareExportProfile, validateMp4Buffer } from '../src/lib/mediaPipeline';
import { getTemplateCreativeProfile, WRAPPED_TEMPLATES } from '../src/data/wrappedTemplates';
import { migrateWorkspace } from '../src/lib/localStore';
import { createEmptyWorkspace, type SceneLayer, type WrappedProject, type WrappedScene } from '../src/data/seed';

function makeBaseScene(overrides: Partial<WrappedScene> = {}): WrappedScene {
  return {
    id: 'scene-1',
    kind: 'highlights',
    label: 'Highlight',
    title: 'Summer evening',
    subtitle: 'Golden hour',
    body: 'A memory worth keeping.',
    mediaIds: [],
    composition: 'full-photo',
    durationSec: 6,
    transition: 'fade',
    hidden: false,
    layers: [],
    ...overrides,
  };
}

function makeBaseProject(overrides: Partial<WrappedProject> = {}): WrappedProject {
  const now = new Date().toISOString();
  return {
    id: 'proj-1',
    year: 2026,
    title: 'Our 2026 Story',
    ownerName: 'Ada',
    recipient: 'Friends',
    experienceType: 'personal',
    templateId: 'my-year-in-chapters',
    outputFormat: 'vertical',
    theme: 'midnight',
    intro: 'Hello',
    highlights: '',
    achievements: '',
    lessons: '',
    gratitude: '',
    wishes: '',
    people: [],
    mediaIds: [],
    status: 'draft',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeSyntheticMp4(boxes: Array<{ type: string; payload?: Uint8Array }>): Uint8Array {
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (const box of boxes) {
    const payload = box.payload ?? new Uint8Array(4);
    const size = 8 + payload.byteLength;
    const buf = new Uint8Array(size);
    const view = new DataView(buf.buffer);
    view.setUint32(0, size, false);
    for (let i = 0; i < 4; i += 1) buf[4 + i] = box.type.charCodeAt(i);
    buf.set(payload, 8);
    chunks.push(buf);
    total += size;
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

test('Canonical timeline manifest computes sequential start/end ranges and skips hidden scenes', () => {
  const s1 = makeBaseScene({ id: 's1', durationSec: 4 });
  const s2 = makeBaseScene({ id: 's2', durationSec: 5, hidden: true });
  const s3 = makeBaseScene({ id: 's3', durationSec: 6 });
  const manifest = buildCanonicalTimeline(makeBaseProject(), [s1, s2, s3]);

  assert.equal(manifest.scenes.length, 2);
  assert.equal(manifest.totalDurationSec, 10);
  assert.equal(manifest.scenes[0].startSec, 0);
  assert.equal(manifest.scenes[0].endSec, 4);
  assert.equal(manifest.scenes[1].startSec, 4);
  assert.equal(manifest.scenes[1].endSec, 10);
  assert.equal(manifest.tracks.length, DEFAULT_TIMELINE_TRACKS.length);
  assert.equal(findSceneAtTime(manifest, 5.2)?.entry.scene.id, 's3');
});

test('Scene split at playhead splits duration and preserves both halves without losing media', () => {
  const s1 = makeBaseScene({ id: 's1', durationSec: 6, mediaIds: ['m1'] });
  const res = splitSceneAtPlayhead([s1], 2.5, 's2');
  assert.equal(res.newSceneId, 's2');
  assert.equal(res.scenes.length, 2);
  assert.equal(res.scenes[0].durationSec, 2.5);
  assert.equal(res.scenes[1].durationSec, 3.5);
  assert.deepEqual(res.scenes[1].mediaIds, ['m1']);
});

test('Keyframe easing and layer interpolation evaluate exact transforms at playhead', () => {
  assert.equal(applyEasing(0, 'linear'), 0);
  assert.equal(applyEasing(1, 'ease-in-out'), 1);
  assert.ok(applyEasing(0.5, 'ease-in') < 0.5);
  assert.ok(applyEasing(0.5, 'ease-out') > 0.5);

  const layer: SceneLayer = {
    id: 'l1',
    kind: 'text',
    name: 'Title',
    text: 'Hello',
    x: 20,
    y: 30,
    width: 60,
    height: 20,
    scale: 1,
    rotation: 0,
    opacity: 1,
    zIndex: 2,
    visible: true,
    locked: false,
    keyframes: [
      { timeSec: 0, x: 20, y: 30, scale: 1, rotation: 0, opacity: 0, easing: 'linear' },
      { timeSec: 2, x: 60, y: 50, scale: 1.5, rotation: 20, opacity: 1, easing: 'linear' },
    ],
  };

  const mid = evaluateLayerAtTime(layer, 1);
  assert.equal(mid.x, 40);
  assert.equal(mid.y, 40);
  assert.equal(mid.scale, 1.25);
  assert.equal(mid.rotation, 10);
  assert.equal(mid.opacity, 0.5);

  const clampedEnd = evaluateLayerAtTime(layer, 5);
  assert.equal(clampedEnd.x, 60);
  assert.equal(clampedEnd.opacity, 1);
});

test('Layer CRUD & keyframe upsert/remove respect locked layers', () => {
  let scenes: WrappedScene[] = [makeBaseScene()];
  const layer: Omit<SceneLayer, 'zIndex'> = {
    id: 'layer-a',
    kind: 'shape',
    name: 'Frame',
    x: 50,
    y: 50,
    width: 40,
    height: 30,
    scale: 1,
    rotation: 0,
    opacity: 0.9,
    visible: true,
    locked: false,
    keyframes: [],
  };

  scenes = addLayerToScene(scenes, 'scene-1', layer);
  assert.equal(scenes[0].layers?.length, 1);

  scenes = upsertLayerKeyframe(scenes, 'scene-1', 'layer-a', {
    timeSec: 1,
    x: 55,
    y: 45,
    scale: 1.2,
    rotation: 5,
    opacity: 1,
    easing: 'spring',
  });
  assert.equal(scenes[0].layers?.[0].keyframes?.length, 1);

  scenes = removeLayerKeyframe(scenes, 'scene-1', 'layer-a', 1);
  assert.equal(scenes[0].layers?.[0].keyframes?.length, 0);

  scenes = updateLayerInScene(scenes, 'scene-1', 'layer-a', { locked: true });
  // Locked layer ignores coordinate edits
  const blocked = updateLayerInScene(scenes, 'scene-1', 'layer-a', { x: 80 });
  assert.equal(blocked[0].layers?.[0].x, 50);

  // Unlock then remove
  scenes = updateLayerInScene(scenes, 'scene-1', 'layer-a', { locked: false });
  scenes = removeLayerFromScene(scenes, 'scene-1', 'layer-a');
  assert.equal(scenes[0].layers?.length, 0);
});

test('Colour adjustments CSS composition, snapping, track normalisation, and transitions work deterministically', () => {
  const css = composeColourFilterCss('contrast(1.1)', { brightness: 120, contrast: 110, saturation: 130, warmth: 50 });
  assert.match(css, /brightness\(1\.20\)/);
  assert.match(css, /saturate\(1\.30\)/);
  assert.match(css, /sepia\(/);

  assert.equal(snapTime(1.37, 0.25), 1.25);
  assert.equal(snapTime(1.38, 0.25), 1.5);
  assert.equal(normalizeTrackStates(undefined).length, 7);

  const trStart = evaluateSceneTransition('fade', 0.04, 1080);
  assert.ok(trStart.alpha < 1);
  const trMid = evaluateSceneTransition('fade', 0.5, 1080);
  assert.equal(trMid.alpha, 1);
});

test('All 36 built-in templates provide complete TemplateCreativeProfile metadata and preserve original 18 IDs', () => {
  assert.equal(WRAPPED_TEMPLATES.length, 36);
  const original18 = [
    'numbers-of-my-year', 'my-year-in-chapters', 'my-year-in-motion', 'the-year-in-frames',
    'moments-on-repeat', 'the-creators-year', 'my-life-my-highlights', 'the-milestone-edition',
    'our-family-album', 'the-day-ones-edition', 'our-story', 'the-people-around-me',
    'a-thousand-thank-yous', 'a-letter-to-my-people', 'you-made-a-difference', 'the-gratitude-wall',
    'hello-2027', 'the-next-chapter',
  ];
  const ids = new Set(WRAPPED_TEMPLATES.map(t => t.id));
  for (const id of original18) {
    assert.ok(ids.has(id), `Original template ID missing: ${id}`);
  }
  for (const tpl of WRAPPED_TEMPLATES) {
    const profile = getTemplateCreativeProfile(tpl);
    assert.ok(profile.artDirection.length > 0);
    assert.ok(profile.recommendedDurationSec >= 12);
    assert.ok(profile.supportedRatios.length >= 2);
    assert.ok(profile.mediaStates.empty.length > 0);
    assert.ok(profile.mediaStates.partial.length > 0);
    assert.ok(profile.mediaStates.populated.length > 0);
  }
});

test('ISO-BMFF MP4 container validator accepts valid ftyp/moov/mdat and rejects invalid/WebM/HTML payloads', () => {
  const ftypPayload = new Uint8Array([0x69, 0x73, 0x6f, 0x6d, 0, 0, 2, 0]); // 'isom'
  const validMp4 = makeSyntheticMp4([
    { type: 'ftyp', payload: ftypPayload },
    { type: 'moov', payload: new Uint8Array(24) },
    { type: 'mdat', payload: new Uint8Array(128) },
  ]);
  const ok = validateMp4Buffer(validMp4);
  assert.equal(ok.valid, true);
  assert.equal(ok.hasFtyp, true);
  assert.equal(ok.hasMoov, true);
  assert.equal(ok.hasMdat, true);
  assert.equal(ok.majorBrand, 'isom');

  const htmlBytes = new TextEncoder().encode('<!doctype html><html><body>Not a video</body></html>');
  const badHtml = validateMp4Buffer(htmlBytes);
  assert.equal(badHtml.valid, false);
  assert.ok(badHtml.reason && badHtml.reason.length > 0);

  const webmBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const badWebm = validateMp4Buffer(webmBytes);
  assert.equal(badWebm.valid, false);

  const hw = assessHardwareExportProfile();
  assert.ok(hw.recommendedQuality === '1080p' || hw.recommendedQuality === '720p');
  assert.ok(hw.recommendedFps === 30 || hw.recommendedFps === 24);
});

test('Workspace migration preserves v4.7 editorMode and archived fields without breaking legacy data', () => {
  const ws = createEmptyWorkspace();
  ws.wrappedProjects = [makeBaseProject({ editorMode: 'pro-timeline', archived: true })];
  const migrated = migrateWorkspace(ws);
  assert.ok(migrated);
  assert.equal(migrated.wrappedProjects?.[0].editorMode, 'pro-timeline');
  assert.equal(migrated.wrappedProjects?.[0].archived, true);
});
