import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ALL_HARDCODED_SOUNDS,
  EXPERIENCE_SOUND_EFFECTS,
  filterHardcodedSounds,
  findHardcodedSoundById,
  getHardcodedSoundSummary,
  groupHardcodedSoundsByShelf,
  recommendExperienceSfx,
} from '../src/lib/sound/hardcodedSoundLibrary';

test('hardcoded sound library arranges all 60 built-in sounds across 4 shelves with unique IDs', () => {
  const summary = getHardcodedSoundSummary();
  assert.equal(summary.music, 14);
  assert.equal(summary.studioSfx, 16);
  assert.equal(summary.proceduralSfx, 24);
  assert.equal(summary.ambientLoops, 6);
  assert.equal(summary.total, 60);
  assert.equal(ALL_HARDCODED_SOUNDS.length, 60);
  assert.equal(new Set(ALL_HARDCODED_SOUNDS.map(e => e.id)).size, 60);
  assert.equal(EXPERIENCE_SOUND_EFFECTS.length, 46);

  const shelves = groupHardcodedSoundsByShelf();
  assert.deepEqual(shelves.map(s => s.shelf), ['music', 'studio-sfx', 'procedural-sfx', 'ambient-loop']);
  for (const shelf of shelves) {
    assert.ok(shelf.categories.length >= 1, `Shelf ${shelf.shelf} must have categories`);
  }
});

test('filterHardcodedSounds and findHardcodedSoundById return accurate matches', () => {
  const nigeria = filterHardcodedSounds({ shelf: 'music', query: 'lagos' });
  assert.ok(nigeria.length >= 1);
  assert.ok(nigeria.every(e => e.shelf === 'music'));

  const rain = findHardcodedSoundById('amb-gentle-rain-window');
  assert.ok(rain);
  assert.equal(rain?.previewKind, 'ambient-loop');

  const sfxOnly = filterHardcodedSounds({ experienceOnly: true });
  assert.equal(sfxOnly.length, 46);
  assert.ok(sfxOnly.every(e => e.shelf !== 'music'));
});

test('recommendExperienceSfx returns valid built-in sound entries for every experience type', () => {
  for (const type of ['birthday', 'new-year', 'christmas', 'appreciation', 'thank-you', 'milestone', 'business', 'other']) {
    const recs = recommendExperienceSfx(type);
    assert.ok(recs.length >= 2, `Expected recommendations for ${type}`);
    for (const entry of recs) {
      assert.ok(findHardcodedSoundById(entry.id), `Invalid recommended sound ID: ${entry.id}`);
    }
  }
});
