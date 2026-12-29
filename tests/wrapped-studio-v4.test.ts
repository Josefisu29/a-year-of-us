import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MEDIA_COMPOSITIONS,
  SCENE_ARCHETYPES,
  WRAPPED_COLLECTIONS,
  WRAPPED_TEMPLATES,
  getWrappedTemplate,
} from '../src/data/wrappedTemplates';
import {
  createEmptyWorkspace,
  type MediaAsset,
  type WrappedProject,
  type WrappedScene,
} from '../src/data/seed';
import {
  attachMediaToScene,
  buildDefaultScenes,
  getSceneMediaIds,
  reorderSceneMedia,
  removeMediaFromScene,
  suggestComposition,
} from '../src/lib/sceneHistory';
import {
  createCustomTemplateFromProject,
  deleteCustomTemplate,
  duplicateTemplateAsCustom,
  renameCustomTemplate,
  restoreOriginalBuiltInDesign,
  sanitizeCustomTemplates,
} from '../src/lib/wrapped/customTemplates';
import { migrateWorkspace } from '../src/lib/localStore';
import {
  AMBIENT_SOUNDSCAPE_TEMPLATES,
  PROCEDURAL_SFX_TEMPLATES,
  normalizeSfxKind,
  synthesizeAmbientSoundscapeWav,
  synthesizeProceduralSfxWav,
} from '../src/lib/sound/proceduralSfxGenerator';

const ORIGINAL_18_IDS = [
  'numbers-of-my-year',
  'my-year-in-chapters',
  'my-year-in-motion',
  'the-year-in-frames',
  'moments-on-repeat',
  'the-creators-year',
  'my-life-my-highlights',
  'the-milestone-edition',
  'our-family-album',
  'the-day-ones-edition',
  'our-story',
  'the-people-around-me',
  'a-thousand-thank-yous',
  'a-letter-to-my-people',
  'you-made-a-difference',
  'the-gratitude-wall',
  'hello-2027',
  'the-next-chapter',
];

function makeSampleProject(overrides: Partial<WrappedProject> = {}): WrappedProject {
  const now = new Date().toISOString();
  return {
    id: 'wrap-v4-test',
    year: 2026,
    title: 'Our 2026 Story',
    ownerName: 'Jordan',
    recipient: 'My People',
    experienceType: 'personal',
    templateId: 'my-year-in-chapters',
    outputFormat: 'vertical',
    theme: 'midnight',
    intro: 'A look back.',
    highlights: 'Road trips and late dinners.',
    achievements: 'Launched our studio.',
    lessons: 'Keep showing up.',
    gratitude: 'Thank you for everything.',
    wishes: 'Here is to 2027.',
    people: ['Sam', 'Tunde'],
    mediaIds: ['img-1', 'img-2', 'vid-1'],
    status: 'draft',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

const SAMPLE_ASSETS: MediaAsset[] = [
  { id: 'img-1', name: 'sunset.jpg', kind: 'image', mimeType: 'image/jpeg', size: 12000, createdAt: '2026-06-01T10:00:00Z' },
  { id: 'img-2', name: 'dinner.jpg', kind: 'image', mimeType: 'image/jpeg', size: 15000, createdAt: '2026-08-12T18:00:00Z' },
  { id: 'vid-1', name: 'toast.mp4', kind: 'video', mimeType: 'video/mp4', size: 80000, createdAt: '2026-11-20T20:00:00Z' },
];

test('Wrapped Studio 4.0 ships 36 unique built-in templates preserving all 18 original IDs', () => {
  assert.equal(WRAPPED_TEMPLATES.length, 36);
  assert.equal(new Set(WRAPPED_TEMPLATES.map(t => t.id)).size, 36);
  for (const id of ORIGINAL_18_IDS) {
    assert.ok(WRAPPED_TEMPLATES.some(t => t.id === id), `Original template ID missing: ${id}`);
  }
  assert.equal(WRAPPED_COLLECTIONS.length, 8);
  assert.equal(SCENE_ARCHETYPES.length, 20);
  assert.equal(MEDIA_COMPOSITIONS.length, 12);
});

test('templates have distinct data-driven sceneRecipes across collections', () => {
  const signatures = new Set(
    WRAPPED_TEMPLATES.map(t => t.sceneRecipe.map(step => step.archetype).join('>'))
  );
  assert.ok(signatures.size >= 20, `Expected diverse sceneRecipes, got ${signatures.size}`);
  for (const t of WRAPPED_TEMPLATES) {
    assert.ok(t.sceneRecipe.length >= 4, `${t.id} should have at least 4 sceneRecipe steps`);
    assert.ok(t.design?.backgroundColor && t.design?.fontPairing, `${t.id} missing default design`);
  }
});

test('buildDefaultScenes uses template sceneRecipe and places every selected media asset', () => {
  const project = makeSampleProject({ templateId: 'the-family-tapes' });
  const scenes = buildDefaultScenes(project, SAMPLE_ASSETS);
  assert.ok(scenes.length >= 4);

  const placedIds = new Set(scenes.flatMap(s => getSceneMediaIds(s)));
  for (const id of project.mediaIds) {
    assert.ok(placedIds.has(id), `Expected media ${id} to be placed in generated scenes`);
  }
});

test('mixed-media helpers suggest compositions and manage media layer order', () => {
  assert.equal(suggestComposition(['img-1', 'vid-1'], SAMPLE_ASSETS), 'photo-with-video-pip');
  assert.equal(suggestComposition(['img-1', 'img-2', 'vid-1'], SAMPLE_ASSETS), 'video-with-photo-strip');
  assert.equal(suggestComposition(['img-1'], SAMPLE_ASSETS), 'full-photo');
  assert.equal(suggestComposition(['vid-1'], SAMPLE_ASSETS), 'full-video');
  assert.equal(suggestComposition(['img-1', 'img-2'], SAMPLE_ASSETS), 'split-screen');

  const scene: WrappedScene = {
    id: 'sc-1',
    kind: 'photo',
    label: 'Memory',
    title: 'Summer',
    body: '',
    durationSec: 5,
    mediaId: 'img-1',
    mediaIds: ['img-1'],
  };
  const scenesList: WrappedScene[] = [scene];
  const addedList = attachMediaToScene(scenesList, 'sc-1', 'vid-1', SAMPLE_ASSETS);
  assert.deepEqual(getSceneMediaIds(addedList[0]), ['img-1', 'vid-1']);
  assert.equal(addedList[0].composition, 'photo-with-video-pip');

  const reorderedList = reorderSceneMedia(addedList, 'sc-1', 1, 0);
  assert.deepEqual(getSceneMediaIds(reorderedList[0]), ['vid-1', 'img-1']);
  assert.equal(reorderedList[0].mediaId, 'vid-1');

  const removedList = removeMediaFromScene(reorderedList, 'sc-1', 'vid-1', SAMPLE_ASSETS);
  assert.deepEqual(getSceneMediaIds(removedList[0]), ['img-1']);
});

test('custom templates CRUD, restore built-in, and sanitization work cleanly', () => {
  const project = makeSampleProject({
    design: {
      backgroundColor: '#121826',
      foregroundColor: '#f5f1e8',
      accentColor: '#d9a45b',
      fontPairing: 'editorial-serif',
      headingWeight: 600,
      headingScale: 1.05,
      bodyScale: 1,
      letterSpacing: 0,
      lineHeight: 1.45,
      textAlign: 'center',
      textPlacement: 'center',
      overlayOpacity: 0.35,
      photoFilter: 'film-warm',
      frameStyle: 'polaroid',
      borderRadius: 10,
      entranceAnim: 'fade',
      motionPreset: 'slow-zoom-in',
      motionIntensity: 0.4,
      colourGrade: 'warm-gold',
      vignette: 0.25,
      grain: 0.15,
      lightLeak: 0.1,
      blur: 0,
    },
  });
  const scenes = buildDefaultScenes(project, SAMPLE_ASSETS);
  const created = createCustomTemplateFromProject({
    project,
    scenes,
    name: 'Golden Family Style',
    collection: 'Family & Relationships',
    existingCustomTemplates: [],
  });
  assert.ok(created.id.startsWith('custom-tpl-'));
  assert.equal(getWrappedTemplate(created.id, [created]).name, 'Golden Family Style');

  const dup = duplicateTemplateAsCustom(getWrappedTemplate('our-story'));
  assert.ok(dup.id.startsWith('custom-tpl-'));

  const renamed = renameCustomTemplate([created, dup], created.id, 'Updated Gold Style');
  assert.equal(renamed.find(t => t.id === created.id)?.name, 'Updated Gold Style');

  const deleted = deleteCustomTemplate(renamed, dup.id);
  assert.equal(deleted.length, 1);

  const restored = restoreOriginalBuiltInDesign({ ...project, templateId: created.id, customTemplateId: created.id }, [created]);
  assert.equal(restored.templateId, 'my-year-in-chapters');

  const sanitized = sanitizeCustomTemplates([
    created,
    { bad: true },
    { id: 'custom-tpl-x', name: 'Bad Color', baseTemplateId: 'our-story', design: { backgroundColor: 'javascript:alert(1)' } },
  ]);
  assert.equal(sanitized.length, 2);
  assert.match(sanitized[1].design.backgroundColor, /^#[0-9a-f]{6}$/i);
});

test('migrateWorkspace preserves custom templates, real audio sources, and Sound Studio onboarding', () => {
  const empty = createEmptyWorkspace('Owner');
  const legacy = {
    ...empty,
    customWrappedTemplates: [
      {
        id: 'custom-tpl-legacy',
        name: 'Saved Theme',
        collection: 'Wrapped & Personal',
        baseTemplateId: 'my-year-in-chapters',
        format: 'vertical',
        accent: '#c6a66e',
        background: '#0f172a',
        foreground: '#f8fafc',
        createdAt: '2026-10-01T00:00:00Z',
        updatedAt: '2026-10-01T00:00:00Z',
      },
    ],
    soundStudio: {
      ...empty.soundStudio,
      onboarding: { completed: true, dismissed: true, preferredGoal: 'music' as const, updatedAt: '2026-10-01T00:00:00Z' },
      userAudioAssets: [
        {
          id: 'aud-openverse-1',
          source: 'acquired-open-licence' as const,
          title: 'Warm Piano Loop',
          creator: 'CC Artist',
          category: 'music',
          durationSec: 42,
          mimeType: 'audio/wav',
          sizeBytes: 123456,
          licence: {
            licenceType: 'cc-by' as const,
            licenceName: 'CC BY 4.0',
            usageScope: 'wrapped-and-export' as const,
            verified: true,
            attributionRequired: true,
            attributionText: 'Warm Piano Loop by CC Artist',
          },
          createdAt: '2026-10-01T00:00:00Z',
        },
      ],
    },
  };

  const migrated = migrateWorkspace(legacy);
  assert.ok(migrated);
  assert.equal(migrated.customWrappedTemplates?.length, 1);
  assert.equal(migrated.soundStudio?.onboarding?.completed, true);
  assert.equal(migrated.soundStudio?.userAudioAssets[0]?.source, 'acquired-open-licence');
});

test('all 24 procedural SFX profiles synthesize deterministic RIFF/WAVE audio and preserve legacy aliases', () => {
  assert.equal(PROCEDURAL_SFX_TEMPLATES.length, 24);
  for (const profile of PROCEDURAL_SFX_TEMPLATES) {
    const first = synthesizeProceduralSfxWav({
      kind: profile.id,
      durationSec: Math.min(1.5, profile.defaultDurationSec),
      intensity: profile.defaultIntensity,
      volume: profile.defaultVolume,
    });
    const second = synthesizeProceduralSfxWav({
      kind: profile.id,
      durationSec: Math.min(1.5, profile.defaultDurationSec),
      intensity: profile.defaultIntensity,
      volume: profile.defaultVolume,
    });
    const header = String.fromCharCode(...first.wavBytes.slice(0, 4));
    assert.equal(header, 'RIFF', `${profile.id} must emit RIFF WAV header`);
    assert.ok(first.wavBytes.byteLength > 1000, `${profile.id} WAV too small`);
    assert.equal(first.wavBytes.byteLength, second.wavBytes.byteLength, `${profile.id} should be deterministic`);
  }
  assert.equal(normalizeSfxKind('soft-chime'), 'soft-opening-chime');
  assert.equal(normalizeSfxKind('short-whoosh'), 'smooth-whoosh');
  assert.equal(normalizeSfxKind('celebration-tone'), 'celebration-sparkle');
});

test('ambient soundscape generator produces valid 30s stereo loop with smooth circular crossfade', () => {
  assert.ok(AMBIENT_SOUNDSCAPE_TEMPLATES.length >= 6);
  const loop = synthesizeAmbientSoundscapeWav({
    kind: 'warm-evening-pad',
    durationSec: 30,
    intensity: 0.6,
    volume: 0.7,
    crossfadeSec: 2.5,
  });
  const header = String.fromCharCode(...loop.wavBytes.slice(0, 4));
  assert.equal(header, 'RIFF');
  assert.equal(loop.durationSec, 30);
  assert.ok(loop.wavBytes.byteLength > 1_000_000, '30s stereo 22.05kHz WAV should exceed 1 MB');
  assert.ok(loop.boundaryDelta < 0.08, `Expected smooth loop seam, got boundaryDelta=${loop.boundaryDelta}`);
});
