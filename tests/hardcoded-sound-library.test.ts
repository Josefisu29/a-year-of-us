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
import {
  applyExperienceBgTrack,
  applyExperienceOnlineBgTrack,
  buildExperienceBgTrackValue,
  clampAudioVolume,
  getExperienceBgTrackOptions,
  updateExperienceBgAudioSettings,
} from '../src/lib/sound/experienceBackgroundAudio';
import {
  isSafePublicAudioUrl,
  isValidPublicExperience,
} from '../src/lib/sharing';
import { buildStandaloneExperienceHtml } from '../src/lib/sound/experienceHtmlExport';
import type { AudioSearchResult } from '../src/audio/contracts/audio.types';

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

test('experienceBackgroundAudio builds grouped options and updates/clears per-card background tracks', () => {
  const userAssets = [
    {
      id: 'ua-1',
      mediaBlobId: 'user-audio-ua-1',
      title: 'My Guitar Loop',
      artist: 'Me',
      fileName: 'guitar.wav',
      mimeType: 'audio/wav',
      sizeBytes: 12000,
      durationSec: 12,
      source: 'user-local' as const,
      privateLocalOnly: true,
      userRightsConfirmed: true,
      createdAt: new Date().toISOString(),
      licence: {
        licenceId: 'user-local',
        provider: 'My Audio',
        reference: 'local',
        permittedTerritories: ['GLOBAL'],
        summary: 'Local user audio',
        rights: {
          websitePlayback: true,
          audiovisualSync: true,
          download: true,
          socialSharing: true,
          userGeneratedExport: true,
          attributionRequired: false,
          commercialRestrictions: 'Personal use',
          explicitContent: false,
          verificationStatus: 'user-confirmed' as const,
        },
      },
    },
  ];
  const opts = getExperienceBgTrackOptions(userAssets);
  assert.equal(opts.music.length, 14);
  assert.equal(opts.ambient.length, 6);
  assert.equal(opts.user.length, 1);

  const baseExp = {
    id: 'exp-1',
    type: 'appreciation',
    title: 'Thank you',
    recipient: 'Ada',
    message: 'Warm note',
    date: '2026-12-29',
    status: 'Draft',
    theme: 'evergreen',
    favorite: false,
    demo: false,
  };

  const withMusic = applyExperienceBgTrack(baseExp, opts.music[0].value, userAssets);
  assert.equal(withMusic.backgroundTrackId, opts.music[0].id);
  assert.equal(withMusic.backgroundTrackSource, 'hardcoded');
  assert.equal(withMusic.backgroundTrackTitle, opts.music[0].title);
  assert.equal(buildExperienceBgTrackValue(withMusic.backgroundTrackSource, withMusic.backgroundTrackId), opts.music[0].value);

  const withUser = applyExperienceBgTrack(withMusic, opts.user[0].value, userAssets);
  assert.equal(withUser.backgroundTrackId, 'ua-1');
  assert.equal(withUser.backgroundTrackSource, 'user-audio');
  assert.equal(withUser.backgroundTrackTitle, 'My Guitar Loop');

  const cleared = applyExperienceBgTrack(withUser, '', userAssets);
  assert.equal(cleared.backgroundTrackId, undefined);
  assert.equal(cleared.backgroundTrackSource, undefined);
  assert.equal(cleared.backgroundTrackTitle, undefined);
});

test('applyExperienceOnlineBgTrack attaches verified HTTPS online tracks and rejects unsafe URLs', () => {
  const baseExp = {
    id: 'exp-online-1',
    type: 'appreciation',
    title: 'Golden Evening',
    recipient: 'Chidi',
    message: 'Grateful for everything this year.',
    date: '2026-12-29',
    status: 'Draft',
    theme: 'evergreen',
    favorite: false,
    demo: false,
  };

  const validOnlineTrack: AudioSearchResult = {
    id: 'ov-999',
    providerId: 'openverse',
    providerLabel: 'Openverse',
    category: 'music',
    title: 'Warm Acoustic Dawn',
    creator: 'Kolawole',
    durationSec: 42,
    streamUrl: 'https://cdn.example.org/audio/warm-acoustic-dawn.ogg',
    previewUrl: 'https://cdn.example.org/audio/warm-acoustic-dawn.ogg',
    sourcePageUrl: 'https://openverse.org/audio/ov-999',
    tags: ['acoustic', 'warm'],
    licence: {
      code: 'CC-BY-4.0',
      name: 'CC BY 4.0',
      attributionRequired: true,
      attributionText: '“Warm Acoustic Dawn” by Kolawole (CC BY 4.0) via Openverse',
      commercialUseAllowed: true,
      derivativesAllowed: true,
      shareAlike: false,
      verificationStatus: 'verified',
    },
    rights: {
      canPreview: true,
      canDownload: true,
      canAttachToWrapped: true,
      canExportStandalone: true,
      requiresAttribution: true,
      reason: 'Open licence verified',
    },
  };

  const attached = applyExperienceOnlineBgTrack(baseExp, validOnlineTrack);
  assert.equal(attached.backgroundTrackSource, 'online');
  assert.equal(attached.backgroundTrackProvider, 'openverse');
  assert.equal(attached.backgroundTrackId, 'openverse-ov-999');
  assert.equal(attached.backgroundTrackTitle, 'Warm Acoustic Dawn');
  assert.equal(attached.backgroundTrackUrl, 'https://cdn.example.org/audio/warm-acoustic-dawn.ogg');
  assert.equal(attached.backgroundTrackVolume, 0.48);
  assert.equal(attached.backgroundTrackFade, true);
  assert.equal(attached.backgroundTrackAutoplay, false);
  assert.ok(attached.backgroundTrackAttribution?.includes('Kolawole'));

  // Preserving existing online selection when re-selected via dropdown
  const kept = applyExperienceBgTrack(attached, 'online:openverse-ov-999', []);
  assert.equal(kept.backgroundTrackSource, 'online');
  assert.equal(kept.backgroundTrackUrl, 'https://cdn.example.org/audio/warm-acoustic-dawn.ogg');

  // Reject unsafe protocols and private/loopback URLs
  for (const badUrl of [
    'javascript:alert(1)',
    'http://cdn.example.org/track.mp3',
    'https://localhost/track.mp3',
    'https://127.0.0.1/track.mp3',
    'https://192.168.1.5/track.mp3',
    'https://10.0.0.8/track.mp3',
    'https://169.254.169.254/latest/meta-data',
  ]) {
    assert.equal(isSafePublicAudioUrl(badUrl), false, `Expected unsafe URL rejected: ${badUrl}`);
    assert.throws(() =>
      applyExperienceOnlineBgTrack(baseExp, {
        ...validOnlineTrack,
        streamUrl: badUrl,
        previewUrl: badUrl,
      })
    );
  }
});

test('updateExperienceBgAudioSettings clamps volume and updates fade and autoplay flags', () => {
  const baseExp = {
    id: 'exp-vol-1',
    type: 'birthday',
    title: 'Birthday Note',
    recipient: 'Tomi',
    message: 'Wishing you joy!',
    date: '2026-12-29',
    status: 'Draft',
    theme: 'champagne',
    favorite: false,
    demo: false,
  };

  assert.equal(clampAudioVolume(0.01), 0.1);
  assert.equal(clampAudioVolume(1.8), 1);
  assert.equal(clampAudioVolume(Number.NaN, 0.5), 0.5);

  const updated = updateExperienceBgAudioSettings(baseExp, {
    volume: 0.76,
    fade: false,
    autoplay: true,
  });
  assert.equal(updated.backgroundTrackVolume, 0.76);
  assert.equal(updated.backgroundTrackFade, false);
  assert.equal(updated.backgroundTrackAutoplay, true);

  const clampedLow = updateExperienceBgAudioSettings(updated, { volume: 0 });
  assert.equal(clampedLow.backgroundTrackVolume, 0.1);
  assert.equal(clampedLow.backgroundTrackFade, false);
  assert.equal(clampedLow.backgroundTrackAutoplay, true);
});

test('isValidPublicExperience validates optional audio payload fields and blocks unsafe URLs', () => {
  const validPayload = {
    kind: 'public-experience',
    version: 1,
    title: 'Thank You',
    recipient: 'Amara',
    message: 'Forever grateful.',
    experienceType: 'appreciation',
    theme: 'evergreen',
    publishedAt: '2026-12-29T12:00:00.000Z',
    backgroundTrackId: 'openverse-123',
    backgroundTrackSource: 'online',
    backgroundTrackTitle: 'Soft Piano',
    backgroundTrackUrl: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Piano.ogg',
    backgroundTrackProvider: 'wikimedia',
    backgroundTrackAttribution: '“Soft Piano” by Artist (CC0) via Wikimedia Commons',
    backgroundTrackVolume: 0.65,
    backgroundTrackFade: true,
    backgroundTrackAutoplay: true,
    soundEffectId: 'sfx-warm-chime',
    soundEffectTitle: 'Warm Chime',
    soundEffectVolume: 0.8,
  };
  assert.equal(isValidPublicExperience(validPayload), true);

  // Reject private/local source or javascript URL or out-of-range volume
  assert.equal(
    isValidPublicExperience({ ...validPayload, backgroundTrackSource: 'user-audio' }),
    false
  );
  assert.equal(
    isValidPublicExperience({ ...validPayload, backgroundTrackUrl: 'javascript:alert(1)' }),
    false
  );
  assert.equal(
    isValidPublicExperience({ ...validPayload, backgroundTrackUrl: 'https://127.0.0.1/a.mp3' }),
    false
  );
  assert.equal(
    isValidPublicExperience({ ...validPayload, backgroundTrackVolume: 2.5 }),
    false
  );
  assert.equal(
    isValidPublicExperience({ ...validPayload, backgroundTrackAutoplay: 'yes' }),
    false
  );
});

test('buildStandaloneExperienceHtml embeds audio controls, volume/fade/autoplay settings, and escapes HTML', () => {
  const exp = {
    id: 'exp-html-1',
    type: 'appreciation',
    title: 'For <script>alert(1)</script> Ada',
    recipient: 'Ada & Friends',
    message: 'You made this year bright.',
    date: '2026-12-29',
    status: 'Draft',
    theme: 'evergreen',
    favorite: false,
    demo: false,
  };

  const html = buildStandaloneExperienceHtml(exp, 'Appreciation', {
    bgAudioSrc: 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=',
    bgAudioTitle: 'Golden Hour <b>Mix</b>',
    bgAudioAttribution: '“Golden Hour” by <img src=x onerror=alert(1)>',
    bgAudioVolume: 0.62,
    bgAudioFade: true,
    bgAudioAutoplay: true,
    sfxAudioSrc: 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=',
    sfxAudioTitle: 'Warm Chime',
    sfxAudioVolume: 0.75,
  });

  assert.ok(html.includes('<audio id="bg-audio"'));
  assert.ok(html.includes('<audio id="sfx-audio"'));
  assert.ok(html.includes('id="bg-vol"'));
  assert.ok(html.includes('value="62"'));
  assert.ok(html.includes('var useFade=true'));
  assert.ok(html.includes('if(true){'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.equal(html.includes('<script>alert(1)</script>'), false);

  // Unsafe audio src is omitted rather than injected
  const unsafeHtml = buildStandaloneExperienceHtml(exp, 'Appreciation', {
    bgAudioSrc: 'javascript:alert(1)',
    bgAudioTitle: 'Bad',
    bgAudioVolume: 0.5,
    bgAudioFade: true,
    bgAudioAutoplay: false,
    sfxAudioVolume: 0.7,
  });
  assert.equal(unsafeHtml.includes('<audio id="bg-audio"'), false);
});


