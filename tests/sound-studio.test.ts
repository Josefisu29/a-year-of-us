import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApiApp } from '../server.ts';
import { HostedStore } from '../server/hostedStore.ts';
import {
  MusicDiscoveryService,
  SlidingWindowRateLimiter,
  isValidYouTubeVideoId,
  normalizeRegionCode,
  parseIso8601Duration,
  sanitizeMusicQuery,
  validateServerAudioExportRequest,
} from '../server/musicDiscoveryService.ts';
import { checkAudioRights, canUseInWrappedStory, formatRightsSummaryLine } from '../src/lib/sound/audioRightsService.ts';
import {
  LICENSED_MUSIC_CATALOGUE,
  STORY_MOODS,
  filterLicensedTracks,
  getLicensedTrackById,
  recommendSoundtracksForStory,
} from '../src/lib/sound/licensedAudioService.ts';
import { ORIGINAL_SOUND_EFFECTS, SOUND_EFFECT_CATEGORIES, filterSoundEffects } from '../src/lib/sound/originalSoundService.ts';
import { encodeStereoWav, synthesizePresetWavBuffer, hasSynthPreset } from '../src/lib/sound/audioSynthEngine.ts';
import { hasExpectedAudioSignature } from '../src/lib/mediaStore.ts';
import { createUserAudioAssetRecord, formatDurationTime, sanitizeAudioFileName } from '../src/lib/sound/audioMetadataService.ts';
import {
  createCustomCollection,
  createDefaultSoundStudioState,
  deleteCustomCollection,
  toggleFavouriteItem,
  toggleItemInCollection,
  updateUserAudioRights,
} from '../src/lib/sound/audioLibraryService.ts';
import {
  clampSoundtrackPatch,
  createSoundtrackFromLicensedTrack,
  createSoundtrackFromUserAudio,
  upsertSceneSoundCue,
} from '../src/lib/sound/soundtrackEditorService.ts';
import { buildAudioExportRequest } from '../src/lib/sound/audioExportAdapter.ts';
import { buildOfficialYouTubeEmbedUrl, extractYouTubeVideoId } from '../src/lib/sound/musicDiscoveryService.ts';
import { createEmptyWorkspace, type WrappedProject, type WrappedScene } from '../src/data/seed.ts';
import { migrateWorkspace } from '../src/lib/localStore.ts';
import {
  SOUND_STUDIO_ONBOARDING_STEPS,
  TOTAL_SOUND_ONBOARDING_STEPS,
  computeSoundStudioChecklist,
  sanitizeSoundStudioOnboarding,
} from '../src/lib/sound/soundStudioOnboarding.ts';

async function withTestServer(
  musicService: MusicDiscoveryService,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const store = new HostedStore({ storageDir: `/tmp/ayou-sound-test-${Date.now()}` });
  await store.init();
  const app = createApiApp(store, musicService);
  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

test('MusicDiscoveryService helpers validate regions, YouTube IDs, durations, and queries', () => {
  assert.equal(normalizeRegionCode('ng'), 'NG');
  assert.equal(normalizeRegionCode('GB'), 'GB');
  assert.equal(normalizeRegionCode('XX-INVALID'), 'NG');
  assert.equal(isValidYouTubeVideoId('dQw4w9WgXcQ'), true);
  assert.equal(isValidYouTubeVideoId('bad<script>'), false);
  assert.equal(parseIso8601Duration('PT3M42S'), 222);
  assert.equal(parseIso8601Duration('PT1H2M3S'), 3723);
  assert.equal(parseIso8601Duration('INVALID'), 0);
  assert.equal(sanitizeMusicQuery('  Afrobeats\u0000\n  2026  '), 'Afrobeats 2026');
  assert.equal(extractYouTubeVideoId('https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RD'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://evil.example.com/watch?v=dQw4w9WgXcQ'), null);
  assert.ok(buildOfficialYouTubeEmbedUrl('dQw4w9WgXcQ').startsWith('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'));
});

test('MusicDiscoveryService reports honest unconfigured state without fabricating rankings', async () => {
  const mockFetch = (async (url: string | URL) => {
    const target = String(url);
    if (target.includes('rss.marketingtools.apple.com')) {
      return new Response(JSON.stringify({
        feed: {
          title: 'Top Songs',
          results: [
            { id: '101', name: 'Lagos Night', artistName: 'Test Artist', genres: [{ name: 'Afrobeats' }], url: 'https://music.apple.com/ng/song/101' },
          ],
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response('{}', { status: 404 });
  }) as typeof fetch;

  const service = new MusicDiscoveryService({ youtubeApiKey: '', fetchImpl: mockFetch });
  const status = service.getStatus();
  assert.equal(status.defaultRegion, 'NG');
  assert.equal(status.providers.find(p => p.id === 'youtube-data-v3')?.configured, false);

  const chartsRes = await service.getCharts({ region: 'NG', provider: 'all', limit: 10 });
  const ytChart = chartsRes.charts.find(c => c.providerId === 'youtube-data-v3');
  const rssChart = chartsRes.charts.find(c => c.providerId === 'apple-rss-charts');
  assert.equal(ytChart?.available, false);
  assert.equal(ytChart?.tracks.length, 0);
  assert.equal(rssChart?.available, true);
  assert.equal(rssChart?.tracks.length, 1);
  assert.equal(rssChart?.tracks[0].licence.rights.userGeneratedExport, false);

  // Second request hits TTL cache
  const cachedRes = await service.getCharts({ region: 'NG', provider: 'apple', limit: 10 });
  assert.equal(cachedRes.charts[0].cached, true);
});

test('YouTube Data API v3 provider filters out non-embeddable videos and handles quota exceeded', async () => {
  let callCount = 0;
  const mockFetch = (async () => {
    callCount += 1;
    if (callCount === 1) {
      return new Response(JSON.stringify({
        items: [
          {
            id: 'abcDEF12345',
            snippet: { title: 'Embeddable Song', channelTitle: 'Artist A - Topic', channelId: 'ch1', thumbnails: { medium: { url: 'https://i.ytimg.com/vi/abcDEF12345/mqdefault.jpg' } } },
            contentDetails: { duration: 'PT3M15S' },
            status: { embeddable: true },
            statistics: { viewCount: '125000' },
          },
          {
            id: 'zzzYYY98765',
            snippet: { title: 'Blocked Embed', channelTitle: 'Artist B' },
            contentDetails: { duration: 'PT2M10S' },
            status: { embeddable: false },
          },
        ],
      }), { status: 200 });
    }
    return new Response(JSON.stringify({
      error: { message: 'Quota exceeded', errors: [{ reason: 'quotaExceeded' }] },
    }), { status: 403 });
  }) as typeof fetch;

  const service = new MusicDiscoveryService({ youtubeApiKey: 'test-server-only-key', fetchImpl: mockFetch });
  const chart = await service.getCharts({ region: 'NG', provider: 'youtube', limit: 10 });
  assert.equal(chart.charts[0].available, true);
  assert.equal(chart.charts[0].attributionLabel, 'YouTube Most Popular Music Videos');
  assert.equal(chart.charts[0].tracks.length, 1);
  assert.equal(chart.charts[0].tracks[0].youtubeVideoId, 'abcDEF12345');
  assert.equal(chart.charts[0].tracks[0].durationSec, 195);

  const search = await service.searchYouTube({ query: 'afrobeats', region: 'NG' });
  assert.equal(search.available, false);
  assert.match(search.unavailableReason || '', /quota/i);
});

test('Express /api/music/* endpoints enforce rate limits, videoId validation, and export rights checks', async () => {
  const mockFetch = (async () => new Response('{"feed":{"results":[]}}', { status: 200 })) as typeof fetch;
  const service = new MusicDiscoveryService({
    youtubeApiKey: '',
    fetchImpl: mockFetch,
    rateLimiter: new SlidingWindowRateLimiter(3, 60_000),
  });

  await withTestServer(service, async baseUrl => {
    const statusRes = await fetch(`${baseUrl}/api/music/status`);
    assert.equal(statusRes.status, 200);
    const statusBody = await statusRes.json() as { defaultRegion: string };
    assert.equal(statusBody.defaultRegion, 'NG');

    // Invalid YouTube ID rejected with 400
    const badVid = await fetch(`${baseUrl}/api/music/video/not-valid-id!!`);
    assert.equal(badVid.status, 400);

    // Server-side export validation blocks YouTube discovery items with 403
    const blockedRes = await fetch(`${baseUrl}/api/music/validate-export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: 'p1',
        projectTitle: 'My 2026',
        regionCode: 'NG',
        outputFormat: 'mp4',
        mix: {
          totalDurationSec: 12,
          sampleRate: 48000,
          channels: 2,
          soundtrack: {
            trackId: 'yt-abcDEF12345',
            source: 'youtube-discovery',
            title: 'YouTube Track',
            trimStartSec: 0,
            trimEndSec: 12,
            volume: 0.7,
            fadeInSec: 1,
            fadeOutSec: 1,
            loop: true,
            licenceId: 'disc-1',
            permittedTerritories: ['DISCOVERY_PREVIEW_ONLY'],
            rights: {
              websitePlayback: false,
              audiovisualSync: false,
              download: false,
              socialSharing: false,
              userGeneratedExport: false,
              attributionRequired: true,
              commercialRestrictions: 'Preview only',
              explicitContent: false,
              verificationStatus: 'unlicensed-discovery',
            },
          },
          sceneCues: [],
        },
      }),
    });
    assert.equal(blockedRes.status, 403);
    const blockedJson = await blockedRes.json() as { allowed: boolean; reasons: string[] };
    assert.equal(blockedJson.allowed, false);
    assert.ok(blockedJson.reasons.length > 0);
  });
});

test('Audio rights enforcement strictly separates licensed/original/confirmed audio from discovery items', () => {
  const lic = LICENSED_MUSIC_CATALOGUE[0];
  assert.equal(checkAudioRights(lic, 'websitePlayback').allowed, true);
  assert.equal(checkAudioRights(lic, 'userGeneratedExport').allowed, true);
  assert.equal(checkAudioRights(lic, 'download').allowed, false);
  assert.match(formatRightsSummaryLine(lic), /The TechSpace Original Sound Library/);

  // Expired licence must be rejected
  const expiredTrack = {
    ...lic,
    licence: { ...lic.licence, expiresAt: '2020-01-01T00:00:00.000Z' },
  };
  assert.equal(checkAudioRights(expiredTrack, 'userGeneratedExport').allowed, false);

  // Unconfirmed user audio cannot sync or export until confirmed
  const unconfirmedUser = createUserAudioAssetRecord({
    id: 'ua-1',
    mediaBlobId: 'blob-1',
    fileName: 'voice-note.wav',
    mimeType: 'audio/wav',
    sizeBytes: 2048,
    durationSec: 15,
    userRightsConfirmed: false,
  });
  assert.equal(checkAudioRights(unconfirmedUser, 'websitePlayback').allowed, true);
  assert.equal(canUseInWrappedStory(unconfirmedUser).allowed, false);

  const confirmedUser = createUserAudioAssetRecord({
    id: 'ua-2',
    mediaBlobId: 'blob-2',
    fileName: 'voice-note.wav',
    mimeType: 'audio/wav',
    sizeBytes: 2048,
    durationSec: 15,
    userRightsConfirmed: true,
  });
  assert.equal(canUseInWrappedStory(confirmedUser).allowed, true);
});

test('Licensed catalogue, Original SFX catalogue, and procedural WAV synthesis produce real audio headers', async () => {
  assert.ok(LICENSED_MUSIC_CATALOGUE.length >= 12);
  assert.equal(STORY_MOODS.length, 12);
  assert.equal(SOUND_EFFECT_CATEGORIES.length, 13);
  assert.ok(ORIGINAL_SOUND_EFFECTS.length >= 15);

  const lagosTracks = filterLicensedTracks({ query: 'lagos' });
  assert.ok(lagosTracks.some(t => t.id === 'lic-lagos-sunset'));
  const familyRecs = recommendSoundtracksForStory({ mood: 'family', experienceType: 'family', theme: 'warm', limit: 3 });
  assert.equal(familyRecs.length, 3);
  assert.ok(familyRecs[0].reason.includes('family'));

  const shutterSfx = filterSoundEffects({ category: 'camera-shutter' });
  assert.equal(shutterSfx.length, 1);

  // Synthesize a real stereo WAV buffer and verify RIFF/WAVE magic bytes
  assert.equal(hasSynthPreset('track-golden-december'), true);
  const wavBuffer = synthesizePresetWavBuffer('sfx-camera-shutter');
  const wavBlob = new Blob([wavBuffer], { type: 'audio/wav' });
  assert.equal(await hasExpectedAudioSignature(wavBlob, 'audio/wav'), true);

  // Spoofed script file claiming to be MP3 must fail signature check
  const spoofed = new Blob(['<script>alert(1)</script>'], { type: 'audio/mpeg' });
  assert.equal(await hasExpectedAudioSignature(spoofed, 'audio/mpeg'), false);

  // Valid ID3 MP3 header passes signature check
  const mp3Header = new Blob([new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00])], { type: 'audio/mpeg' });
  assert.equal(await hasExpectedAudioSignature(mp3Header, 'audio/mpeg'), true);

  // Valid stereo WAV encoder test
  const tinyWav = encodeStereoWav(new Float32Array(100), new Float32Array(100), 44100);
  assert.equal(tinyWav.byteLength, 44 + 100 * 4);
  assert.equal(sanitizeAudioFileName('../../evil:track?.mp3'), '.. .. evil track .mp3');
  assert.equal(formatDurationTime(125), '2:05');
});

test('Collections, soundtrack editor, export adapter, and workspace migration preserve data cleanly', () => {
  let studio = createDefaultSoundStudioState();
  assert.ok(studio.collections.length >= 10);
  studio = toggleFavouriteItem(studio, 'lic-midnight-confetti');
  assert.ok(studio.favouriteIds.includes('lic-midnight-confetti'));
  studio = createCustomCollection(studio, 'Detty December 2026', 'Party soundtrack');
  const customCol = studio.collections.find(c => c.name === 'Detty December 2026');
  assert.ok(customCol);
  studio = toggleItemInCollection(studio, customCol.id, 'lic-lagos-sunset');
  assert.ok(studio.collections.find(c => c.id === customCol.id)?.itemIds.includes('lic-lagos-sunset'));
  studio = deleteCustomCollection(studio, customCol.id);
  assert.equal(studio.collections.some(c => c.id === customCol.id), false);

  // Soundtrack creation & clamping
  const track = getLicensedTrackById('lic-golden-december')!;
  const st = clampSoundtrackPatch(createSoundtrackFromLicensedTrack(track), {
    trimStartSec: 2,
    trimEndSec: 18,
    fadeInSec: 1.5,
    fadeOutSec: 2.0,
    volume: 0.75,
  });
  const cues = upsertSceneSoundCue([], 'scene-1', 'sfx-intro-stinger', 0.8);
  const project: WrappedProject = {
    id: 'wrap-1',
    year: 2026,
    title: 'My 2026',
    ownerName: 'Ada',
    recipient: 'Friends',
    experienceType: 'friends',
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
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    soundtrack: { ...st, sceneCues: cues },
  };
  const scenes: WrappedScene[] = [
    { id: 'scene-1', kind: 'opening', label: 'Opening', title: '2026', body: 'Start', durationSec: 4, soundEffectId: 'sfx-intro-stinger' },
    { id: 'scene-2', kind: 'closing', label: 'Closing', title: 'Thank You', body: 'End', durationSec: 4 },
  ];

  const { request, clientValidation } = buildAudioExportRequest({
    project,
    scenes,
    userAudioAssets: [],
    regionCode: 'NG',
    outputFormat: 'mp4',
  });
  assert.equal(clientValidation.allowed, true);
  assert.equal(request.mix.soundtrack?.trackId, 'lic-golden-december');
  assert.equal(request.mix.sceneCues.length, 1);
  assert.equal(validateServerAudioExportRequest(request).allowed, true);

  // Unconfirmed user audio fails soundtrack creation
  const userAsset = createUserAudioAssetRecord({
    id: 'ua-test',
    mediaBlobId: 'sb-1',
    fileName: 'memo.wav',
    mimeType: 'audio/wav',
    sizeBytes: 512,
    durationSec: 10,
    userRightsConfirmed: false,
  });
  assert.throws(() => createSoundtrackFromUserAudio(userAsset));

  studio = { ...studio, userAudioAssets: [userAsset] };
  studio = updateUserAudioRights(studio, 'ua-test', true);
  assert.equal(studio.userAudioAssets[0].userRightsConfirmed, true);

  // Workspace migration preserves soundStudio cleanly
  const ws = { ...createEmptyWorkspace(), soundStudio: studio };
  const migrated = migrateWorkspace(ws);
  assert.ok(migrated);
  assert.equal(migrated.soundStudio?.preferredRegion, 'NG');
  assert.equal(migrated.soundStudio?.userAudioAssets.length, 1);
});

test('YouTube Data API v3 uses x-goog-api-key header, scrubs secrets, and classifies all availability states', async () => {
  const secretKey = 'AIzaSyTEST_SECRET_NEVER_LEAK_999';
  let capturedUrl = '';
  let capturedHeader = '';

  const okFetch = (async (input: string | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    const headers = new Headers(init?.headers);
    capturedHeader = headers.get('x-goog-api-key') || '';
    return new Response(
      JSON.stringify({
        items: [{ id: { videoId: 'dQw4w9WgXcQ' }, snippet: { title: 'Test Video', channelTitle: 'Artist' } }],
      }),
      { status: 200 }
    );
  }) as typeof fetch;

  // Missing key -> not_configured + directSearchUrl
  const unconf = new MusicDiscoveryService({ youtubeApiKey: '', fetchImpl: okFetch });
  const unconfSearch = await unconf.searchYouTube({ query: 'lagos acoustic', region: 'NG' });
  assert.equal(unconfSearch.available, false);
  assert.equal(unconfSearch.availabilityState, 'not_configured');
  assert.equal(unconfSearch.directSearchUrl, 'https://www.youtube.com/results?search_query=lagos%20acoustic');

  // Configured key -> sent ONLY in x-goog-api-key header, never in URL
  const okService = new MusicDiscoveryService({ youtubeApiKey: secretKey, fetchImpl: okFetch });
  const okSearch = await okService.searchYouTube({ query: 'lagos acoustic', region: 'NG' });
  assert.equal(capturedHeader, secretKey);
  assert.equal(capturedUrl.includes(secretKey), false);
  assert.equal(capturedUrl.includes('key='), false);
  assert.equal(okSearch.directSearchUrl, 'https://www.youtube.com/results?search_query=lagos%20acoustic');

  // Invalid credentials -> requires_authorization, secret scrubbed from message
  const invalidFetch = (async () =>
    new Response(
      JSON.stringify({
        error: {
          message: `API key not valid: ${secretKey}`,
          errors: [{ reason: 'keyInvalid' }],
        },
      }),
      { status: 400 }
    )) as typeof fetch;
  const invalidService = new MusicDiscoveryService({ youtubeApiKey: secretKey, fetchImpl: invalidFetch });
  const invalidRes = await invalidService.searchYouTube({ query: 'test', region: 'NG' });
  assert.equal(invalidRes.availabilityState, 'requires_authorization');
  assert.equal((invalidRes.unavailableReason || '').includes(secretKey), false);

  // Disabled API -> disabled
  const disabledFetch = (async () =>
    new Response(
      JSON.stringify({
        error: {
          message: 'YouTube Data API v3 has not been used in project before or it is disabled.',
          errors: [{ reason: 'accessNotConfigured' }],
        },
      }),
      { status: 403 }
    )) as typeof fetch;
  const disabledService = new MusicDiscoveryService({ youtubeApiKey: secretKey, fetchImpl: disabledFetch });
  const disabledRes = await disabledService.searchYouTube({ query: 'test', region: 'NG' });
  assert.equal(disabledRes.availabilityState, 'disabled');

  // Quota exhausted -> rate_limited
  const quotaFetch = (async () =>
    new Response(
      JSON.stringify({
        error: {
          message: 'The request cannot be completed because you have exceeded your quota.',
          errors: [{ reason: 'quotaExceeded' }],
        },
      }),
      { status: 403 }
    )) as typeof fetch;
  const quotaService = new MusicDiscoveryService({ youtubeApiKey: secretKey, fetchImpl: quotaFetch });
  const quotaRes = await quotaService.searchYouTube({ query: 'test', region: 'NG' });
  assert.equal(quotaRes.availabilityState, 'rate_limited');
  assert.equal(quotaService.youtubeProvider.getStatus().availabilityState, 'rate_limited');

  // Network error -> temporarily_unavailable, secret scrubbed
  const netFetch = (async () => {
    throw new Error(`network failure contacting host with ${secretKey}`);
  }) as typeof fetch;
  const netService = new MusicDiscoveryService({ youtubeApiKey: secretKey, fetchImpl: netFetch });
  const netRes = await netService.searchYouTube({ query: 'test', region: 'NG' });
  assert.equal(netRes.availabilityState, 'temporarily_unavailable');
  assert.equal((netRes.unavailableReason || '').includes(secretKey), false);
});

test('Sound Studio onboarding defines 5 steps, sanitizes safely, and computes checklist from real state', () => {
  assert.equal(SOUND_STUDIO_ONBOARDING_STEPS.length, 5);
  assert.equal(TOTAL_SOUND_ONBOARDING_STEPS, 5);

  const sanitized = sanitizeSoundStudioOnboarding({
    currentStep: 99,
    goal: 'sound-effects',
    hasSearched: true,
  });
  assert.equal(sanitized.currentStep, 4);
  assert.equal(sanitized.goal, 'sound-effects');
  assert.equal(sanitized.hasSearched, true);
  assert.equal(sanitized.completed, false);

  const invalidGoal = sanitizeSoundStudioOnboarding({
    currentStep: -5,
    goal: 'unknown' as 'wrapped-music',
  });
  assert.equal(invalidGoal.currentStep, 0);
  assert.equal(invalidGoal.goal, 'wrapped-music');

  const emptyState = createDefaultSoundStudioState();
  const emptyChecklist = computeSoundStudioChecklist(emptyState, []);
  assert.equal(emptyChecklist.completedCount, 0);
  assert.equal(emptyChecklist.totalCount, 4);
  assert.equal(emptyChecklist.percent, 0);

  const progressedState = {
    ...toggleFavouriteItem(emptyState, 'lic-midnight-confetti'),
    onboarding: {
      ...sanitized,
      hasSearched: true,
      hasPreviewed: true,
      hasAttachedToWrapped: true,
    },
  };
  const fullChecklist = computeSoundStudioChecklist(progressedState, []);
  assert.equal(fullChecklist.completedCount, 4);
  assert.equal(fullChecklist.percent, 100);
});
