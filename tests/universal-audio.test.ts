import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApiApp } from '../server.ts';
import { HostedStore } from '../server/hostedStore.ts';
import {
  FreesoundAudioProvider,
  OpenverseAudioProvider,
  UniversalAudioService,
  WikimediaCommonsAudioProvider,
  hasValidAudioMagicBytes,
  validateAuthorisedDownloadUrl,
  validateExternalHttpsUrl,
} from '../server/universalAudioService.ts';
import { FfmpegAudioExtractor } from '../server/ffmpegAudioExtractor.ts';
import { validateServerAudioExportRequest } from '../server/musicDiscoveryService.ts';
import {
  buildAudioLicenceFromPolicy,
  evaluateLicencePolicy,
  normalizeLicenceCode,
} from '../src/lib/sound/licencePolicyEngine.ts';
import { buildAudioExportRequest, suggestEligibleExportAlternatives } from '../src/lib/sound/audioExportAdapter.ts';
import {
  MOOD_CINEMATIC_TAGS,
  buildMoodEnhancedSearchQuery,
  generateMiniWaveformBars,
  matchesMoodCinematicTags,
} from '../src/lib/sound/universalAudioEnhancements.ts';
import type { AudioAsset } from '../src/types/soundStudio.ts';

function makeValidWavBuffer(): Buffer {
  // Minimal valid 44-byte RIFF/WAVE header + 16 bytes of PCM silence
  const buf = Buffer.alloc(60);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(52, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(44100, 24);
  buf.writeUInt32LE(176400, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(16, 40);
  return buf;
}

test('Central Licence Policy Engine normalizes and enforces all 8 licence categories', () => {
  assert.equal(normalizeLicenceCode('cc0'), 'CC0');
  assert.equal(normalizeLicenceCode('pdm'), 'PD');
  assert.equal(normalizeLicenceCode('by'), 'CC-BY');
  assert.equal(normalizeLicenceCode('by-sa'), 'CC-BY-SA');
  assert.equal(normalizeLicenceCode('by-nc'), 'CC-BY-NC');
  assert.equal(normalizeLicenceCode('by-nd'), 'CC-BY-ND');
  assert.equal(normalizeLicenceCode('by-nc-nd'), 'CC-BY-ND');
  assert.equal(normalizeLicenceCode(''), 'UNKNOWN');

  // CC0 eligible after source verification
  const cc0 = evaluateLicencePolicy({
    rawLicence: 'cc0',
    title: 'Sunset Piano',
    creator: 'Ada',
    confirmations: { sourceVerified: true },
  });
  assert.equal(cc0.licenceCode, 'CC0');
  assert.equal(cc0.automaticExportEligible, true);
  assert.equal(cc0.commercialUsePermitted, true);
  assert.equal(cc0.requiresAttribution, false);

  // Public Domain requires confirming both composition and recording status
  const pdUnverified = evaluateLicencePolicy({
    rawLicence: 'pdm',
    title: 'Classical Sonata',
    creator: 'Archive',
  });
  assert.equal(pdUnverified.requiresCompositionAndRecordingCheck, true);
  assert.equal(pdUnverified.detailedRights.compositionRights, 'manual-review');
  assert.equal(pdUnverified.detailedRights.masterRecordingRights, 'manual-review');

  const pdVerified = evaluateLicencePolicy({
    rawLicence: 'pdm',
    title: 'Classical Sonata',
    creator: 'Archive',
    confirmations: { sourceVerified: true, compositionAndRecordingConfirmed: true },
  });
  assert.equal(pdVerified.detailedRights.compositionRights, 'permitted');
  assert.equal(pdVerified.detailedRights.masterRecordingRights, 'permitted');

  // CC BY eligible with attribution preserved
  const ccBy = evaluateLicencePolicy({
    rawLicence: 'CC BY 4.0',
    title: 'Lagos Acoustic',
    creator: 'Kola',
  });
  assert.equal(ccBy.licenceCode, 'CC-BY');
  assert.equal(ccBy.requiresAttribution, true);
  assert.equal(ccBy.automaticExportEligible, true);
  assert.ok(ccBy.detailedRights.attributionText?.includes('Kola'));

  // CC BY-SA requires manual review
  const ccBySaPending = evaluateLicencePolicy({
    rawLicence: 'CC BY-SA 4.0',
    title: 'Field Rain',
    creator: 'Tunde',
  });
  assert.equal(ccBySaPending.requiresManualReview, true);
  assert.equal(ccBySaPending.automaticExportEligible, false);

  // CC BY-NC blocked from commercial use
  const ccByNcCommercial = evaluateLicencePolicy({
    rawLicence: 'CC BY-NC 4.0',
    title: 'Personal Beat',
    creator: 'Sade',
    commercialIntent: true,
  });
  assert.equal(ccByNcCommercial.commercialUsePermitted, false);
  assert.equal(ccByNcCommercial.acquisitionPermitted, false);
  assert.equal(ccByNcCommercial.detailedRights.commercialUse, 'blocked');

  // CC BY-ND blocked from editing and adaptation workflows
  const ccByNd = evaluateLicencePolicy({
    rawLicence: 'CC BY-ND 4.0',
    title: 'Uneditable Track',
    creator: 'Demo',
  });
  assert.equal(ccByNd.modificationPermitted, false);
  assert.equal(ccByNd.acquisitionPermitted, false);
  assert.equal(ccByNd.detailedRights.editingAndModification, 'blocked');

  // UNKNOWN strictly blocked
  const unknown = evaluateLicencePolicy({
    rawLicence: 'Mystery Rights',
    title: 'Unknown File',
    creator: 'Anon',
  });
  assert.equal(unknown.licenceCode, 'UNKNOWN');
  assert.equal(unknown.acquisitionPermitted, false);
  assert.equal(unknown.automaticExportEligible, false);
});

test('SSRF & URL validation blocks private IPs, SaveFrom.net, YouTube download hosts, and non-allowlisted domains', () => {
  // Blocked URLs
  assert.equal(validateExternalHttpsUrl('http://upload.wikimedia.org/audio.ogg'), undefined);
  assert.equal(validateExternalHttpsUrl('javascript:alert(1)'), undefined);
  assert.equal(validateExternalHttpsUrl('https://127.0.0.1/secret'), undefined);
  assert.equal(validateExternalHttpsUrl('https://localhost:3000/api'), undefined);
  assert.equal(validateExternalHttpsUrl('https://169.254.169.254/latest/meta-data/'), undefined);
  assert.equal(validateExternalHttpsUrl('https://10.0.0.1/internal.mp3'), undefined);
  assert.equal(validateExternalHttpsUrl('https://en.savefrom.net/1-youtube-video-downloader/'), undefined);
  assert.equal(validateExternalHttpsUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), undefined);

  // Provider allowlist enforcement
  assert.equal(
    validateAuthorisedDownloadUrl('https://upload.wikimedia.org/wikipedia/commons/a/ab/Test.ogg', 'wikimedia').ok,
    true
  );
  assert.equal(
    validateAuthorisedDownloadUrl('https://evil-mirror.example.com/test.mp3', 'wikimedia').ok,
    false
  );
  assert.equal(
    validateAuthorisedDownloadUrl('https://unlisted-blog.example.org/song.mp3', 'openverse').ok,
    false
  );
});

test('Binary audio magic byte validation accepts real audio headers and rejects HTML/SVG/JSON', () => {
  assert.equal(hasValidAudioMagicBytes(makeValidWavBuffer()).valid, true);
  assert.equal(hasValidAudioMagicBytes(Buffer.from('OggS\x00\x02\x00\x00\x00\x00\x00\x00\x00\x00')).valid, true);
  assert.equal(hasValidAudioMagicBytes(Buffer.from('fLaC\x00\x00\x00\x22\x00\x00\x00\x00\x00')).valid, true);
  assert.equal(hasValidAudioMagicBytes(Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x10\x00\x00')).valid, true);

  assert.equal(hasValidAudioMagicBytes(Buffer.from('<!DOCTYPE html><html><body>Not audio</body></html>')).valid, false);
  assert.equal(hasValidAudioMagicBytes(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')).valid, false);
  assert.equal(hasValidAudioMagicBytes(Buffer.from('{"error":"not audio"}')).valid, false);
});

test('Freesound adapter stays disabled by default in commercial configuration even with an API key', async () => {
  const defaultDisabled = new FreesoundAudioProvider({
    apiKey: 'non-commercial-test-key',
    commercialApproved: false,
  });
  assert.equal(defaultDisabled.isEnabled(), false);
  const status = defaultDisabled.getStatus();
  assert.equal(status.enabled, false);
  assert.equal(status.commercialPermitted, false);

  const searchRes = await defaultDisabled.search({ query: 'rain', limit: 5 });
  assert.equal(searchRes.available, false);
  assert.equal(searchRes.items.length, 0);
});

test('Universal Audio API supports Openverse + Wikimedia search, metadata, authorised download, and blocks disallowed downloads', async () => {
  const wavBytes = makeValidWavBuffer();

  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);

    // Openverse search
    if (url.startsWith('https://api.openverse.org/v1/audio/?')) {
      return new Response(
        JSON.stringify({
          result_count: 3,
          results: [
            {
              id: 'ov-ccby-001',
              title: 'Warm Lagos Kalimba',
              creator: 'Tolu Studio',
              foreign_landing_url: 'https://commons.wikimedia.org/wiki/File:Warm_Lagos_Kalimba.wav',
              url: 'https://upload.wikimedia.org/wikipedia/commons/1/11/Warm_Lagos_Kalimba.wav',
              license: 'by',
              license_version: '4.0',
              license_url: 'https://creativecommons.org/licenses/by/4.0/',
              duration: 18500,
              filetype: 'wav',
              category: 'music',
              tags: [{ name: 'kalimba' }, { name: 'nigerian' }],
            },
            {
              id: 'ov-nd-002',
              title: 'Locked NoDeriv Track',
              creator: 'Strict Artist',
              foreign_landing_url: 'https://openverse.org/audio/ov-nd-002',
              url: 'https://upload.wikimedia.org/wikipedia/commons/2/22/Locked.wav',
              license: 'by-nd',
              license_version: '4.0',
              duration: 12000,
              filetype: 'wav',
            },
            {
              id: 'ov-unlisted-003',
              title: 'External Unlisted Host Track',
              creator: 'Indie Host',
              foreign_landing_url: 'https://external-music.example.org/track/3',
              url: 'https://external-music.example.org/files/track3.mp3',
              license: 'cc0',
              license_version: '1.0',
              duration: 15000,
              filetype: 'mp3',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Openverse detail metadata
    if (url.includes('https://api.openverse.org/v1/audio/ov-ccby-001/')) {
      return new Response(
        JSON.stringify({
          id: 'ov-ccby-001',
          title: 'Warm Lagos Kalimba',
          creator: 'Tolu Studio',
          foreign_landing_url: 'https://commons.wikimedia.org/wiki/File:Warm_Lagos_Kalimba.wav',
          url: 'https://upload.wikimedia.org/wikipedia/commons/1/11/Warm_Lagos_Kalimba.wav',
          license: 'by',
          license_version: '4.0',
          license_url: 'https://creativecommons.org/licenses/by/4.0/',
          duration: 18500,
          filetype: 'wav',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('https://api.openverse.org/v1/audio/ov-nd-002/')) {
      return new Response(
        JSON.stringify({
          id: 'ov-nd-002',
          title: 'Locked NoDeriv Track',
          creator: 'Strict Artist',
          foreign_landing_url: 'https://openverse.org/audio/ov-nd-002',
          url: 'https://upload.wikimedia.org/wikipedia/commons/2/22/Locked.wav',
          license: 'by-nd',
          license_version: '4.0',
          duration: 12000,
          filetype: 'wav',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('https://api.openverse.org/v1/audio/ov-unlisted-003/')) {
      return new Response(
        JSON.stringify({
          id: 'ov-unlisted-003',
          title: 'External Unlisted Host Track',
          creator: 'Indie Host',
          foreign_landing_url: 'https://external-music.example.org/track/3',
          url: 'https://external-music.example.org/files/track3.mp3',
          license: 'cc0',
          license_version: '1.0',
          duration: 15000,
          filetype: 'mp3',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Wikimedia Commons MediaWiki search
    if (url.startsWith('https://commons.wikimedia.org/w/api.php')) {
      return new Response(
        JSON.stringify({
          query: {
            pages: {
              '101': {
                index: 1,
                title: 'File:Celebration_Bell.wav',
                imageinfo: [
                  {
                    url: 'https://upload.wikimedia.org/wikipedia/commons/3/33/Celebration_Bell.wav',
                    descriptionurl: 'https://commons.wikimedia.org/wiki/File:Celebration_Bell.wav',
                    mediatype: 'AUDIO',
                    mime: 'audio/wav',
                    size: wavBytes.length,
                    duration: 4.2,
                    extmetadata: {
                      Artist: { value: '<a href="https://commons.wikimedia.org">Chime Maker</a>' },
                      LicenseShortName: { value: 'CC0' },
                      LicenseUrl: { value: 'https://creativecommons.org/publicdomain/zero/1.0/' },
                      ImageDescription: { value: '<b>Bright bell</b> for celebration reveals' },
                    },
                  },
                ],
              },
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Allowlisted Wikimedia binary download
    if (url.startsWith('https://upload.wikimedia.org/wikipedia/commons/')) {
      return new Response(wavBytes, {
        status: 200,
        headers: { 'Content-Type': 'audio/wav', 'Content-Length': String(wavBytes.length) },
      });
    }

    return new Response('Not Found', { status: 404 });
  };

  const universal = new UniversalAudioService({
    openverse: new OpenverseAudioProvider({ fetchImpl: mockFetch }),
    wikimedia: new WikimediaCommonsAudioProvider({ fetchImpl: mockFetch }),
    freesound: new FreesoundAudioProvider({ fetchImpl: mockFetch, commercialApproved: false }),
    fetchImpl: mockFetch,
  });

  const app = createApiApp(new HostedStore(), undefined, undefined, { universalAudioService: universal });
  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Status endpoint
    const statusRes = await fetch(`${base}/api/audio/universal/status`);
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as { providers: Array<{ id: string; enabled: boolean }> };
    assert.equal(statusJson.providers.find(p => p.id === 'openverse')?.enabled, true);
    assert.equal(statusJson.providers.find(p => p.id === 'wikimedia')?.enabled, true);
    assert.equal(statusJson.providers.find(p => p.id === 'freesound')?.enabled, false);

    // 2. Parallel Universal Search preserving source buckets & independent rankings
    const searchRes = await fetch(`${base}/api/audio/universal/search?q=kalimba&providers=openverse,wikimedia`);
    assert.equal(searchRes.status, 200);
    const searchJson = (await searchRes.json()) as {
      buckets: Array<{ provider: string; items: Array<{ title: string; creator: string; licenceCode: string }> }>;
    };
    assert.equal(searchJson.buckets.length, 2);
    const ovBucket = searchJson.buckets.find(b => b.provider === 'openverse');
    const wmBucket = searchJson.buckets.find(b => b.provider === 'wikimedia');
    assert.equal(ovBucket?.items.length, 3);
    assert.equal(wmBucket?.items[0].creator, 'Chime Maker'); // HTML stripped safely
    assert.equal(wmBucket?.items[0].licenceCode, 'CC0');

    // 3. Reject missing confirmation
    const noConfirm = await fetch(`${base}/api/audio/universal/acquire`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'openverse',
        providerItemId: 'ov-ccby-001',
        confirmedByUser: false,
      }),
    });
    assert.equal(noConfirm.status, 400);

    // 4. Reject CC BY-ND blocked download
    const ndBlocked = await fetch(`${base}/api/audio/universal/acquire`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'openverse',
        providerItemId: 'ov-nd-002',
        confirmedByUser: true,
        confirmedSourceVerified: true,
      }),
    });
    assert.equal(ndBlocked.status, 403);

    // 5. Return MANUAL_DOWNLOAD_REQUIRED for unlisted host instead of acting as a generic proxy
    const manualRes = await fetch(`${base}/api/audio/universal/acquire`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'openverse',
        providerItemId: 'ov-unlisted-003',
        confirmedByUser: true,
        confirmedSourceVerified: true,
      }),
    });
    assert.equal(manualRes.status, 422);
    const manualJson = (await manualRes.json()) as { code: string; sourcePageUrl: string };
    assert.equal(manualJson.code, 'MANUAL_DOWNLOAD_REQUIRED');
    assert.equal(manualJson.sourcePageUrl, 'https://external-music.example.org/track/3');

    // 6. Authorised CC BY download succeeds with audio bytes + provenance headers
    const okRes = await fetch(`${base}/api/audio/universal/acquire`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'openverse',
        providerItemId: 'ov-ccby-001',
        intendedUse: 'personal-wrapped',
        commercialIntent: false,
        confirmedByUser: true,
        confirmedSourceVerified: true,
        confirmedAttributionPreserved: true,
      }),
    });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers.get('x-audio-licence-code'), 'CC-BY');
    assert.ok(okRes.headers.get('x-audio-sha256'));
    assert.ok(decodeURIComponent(okRes.headers.get('x-audio-attribution') || '').includes('Tolu Studio'));
    const downloadedBuf = Buffer.from(await okRes.arrayBuffer());
    assert.equal(downloadedBuf.length, wavBytes.length);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

test('Wrapped export rights gate validates acquired-open-licence, blocks ND tracks, and suggests verified alternatives', () => {
  const ccByDecision = evaluateLicencePolicy({
    rawLicence: 'CC-BY',
    title: 'Warm Lagos Kalimba',
    creator: 'Tolu Studio',
    sourcePageUrl: 'https://commons.wikimedia.org/wiki/File:Warm_Lagos_Kalimba.wav',
    providerLabel: 'Openverse Audio',
    confirmations: { sourceVerified: true, attributionPreserved: true },
  });
  const ccByLicence = buildAudioLicenceFromPolicy({
    provider: 'openverse',
    providerLabel: 'Openverse Audio',
    providerItemId: 'ov-ccby-001',
    sourcePageUrl: 'https://commons.wikimedia.org/wiki/File:Warm_Lagos_Kalimba.wav',
    decision: ccByDecision,
    userConfirmed: true,
  });

  const acquiredAsset: AudioAsset = {
    id: 'acq-test-1',
    mediaBlobId: 'soundblob-acq-test-1',
    title: 'Warm Lagos Kalimba',
    artist: 'Tolu Studio',
    fileName: 'warm-lagos-kalimba.wav',
    mimeType: 'audio/wav',
    sizeBytes: 12000,
    durationSec: 18.5,
    createdAt: new Date().toISOString(),
    source: 'acquired-open-licence',
    privateLocalOnly: true,
    userRightsConfirmed: true,
    licence: ccByLicence,
    licenceCode: 'CC-BY',
  };

  const { request, clientValidation } = buildAudioExportRequest({
    project: {
      id: 'proj-1',
      year: 2026,
      title: 'My 2026 Wrapped',
      ownerName: 'Ada',
      recipient: '',
      experienceType: 'personal',
      templateId: 'editorial-year',
      outputFormat: 'vertical',
      theme: 'midnight',
      intro: '',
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
      soundtrack: {
        trackId: acquiredAsset.id,
        source: 'acquired-open-licence',
        title: acquiredAsset.title,
        artist: acquiredAsset.artist,
        mediaBlobId: acquiredAsset.mediaBlobId,
        durationSec: 18.5,
        trimStartSec: 0,
        trimEndSec: 18.5,
        volume: 0.7,
        fadeInSec: 1,
        fadeOutSec: 1,
        loop: true,
        narrationVolume: 0.9,
        musicDuckingVolume: 0.3,
        sceneCues: [],
        licenceSummary: ccByLicence.summary,
        attributionText: ccByLicence.rights.attributionText,
        rightsVerified: true,
      },
    },
    scenes: [{ id: 's1', kind: 'opening', label: 'Opening', title: '2026', body: 'Hello', durationSec: 5 }],
    userAudioAssets: [acquiredAsset],
    outputFormat: 'mp4',
  });

  assert.equal(clientValidation.allowed, true);
  assert.ok(clientValidation.attributions && clientValidation.attributions.length > 0);

  const serverVerdict = validateServerAudioExportRequest(request);
  assert.equal(serverVerdict.allowed, true);
  assert.ok(serverVerdict.attributions && serverVerdict.attributions.length > 0);

  // Tampered ND track blocked on server export gate
  const blockedVerdict = validateServerAudioExportRequest({
    ...request,
    mix: {
      ...request.mix,
      soundtrack: {
        ...request.mix.soundtrack!,
        rights: {
          ...request.mix.soundtrack!.rights,
          modificationPermitted: false,
        },
      },
    },
  });
  assert.equal(blockedVerdict.allowed, false);
  assert.ok(blockedVerdict.reasons.some(r => /NoDerivatives|modification/i.test(r)));

  const alts = suggestEligibleExportAlternatives('gratitude', 3);
  assert.equal(alts.length, 3);
});

test('Mood & cinematic tag quick-filters and deterministic mini waveform bars work reliably', () => {
  assert.ok(MOOD_CINEMATIC_TAGS.some(t => t.group === 'cinematic'));
  assert.ok(MOOD_CINEMATIC_TAGS.some(t => t.group === 'mood'));

  const cinematicTrack = {
    title: 'Epic Orchestral Strings',
    creator: 'Score Lab',
    description: 'Warm film score build for memory reveal',
    tags: ['cinematic', 'strings'],
    category: 'music' as const,
  };
  const rainTrack = {
    title: 'Gentle Evening Rain',
    creator: 'Nature Field',
    description: 'Peaceful ambient rain background',
    tags: ['ambient', 'calm'],
    category: 'ambient' as const,
  };

  assert.equal(matchesMoodCinematicTags(cinematicTrack, []), true);
  assert.equal(matchesMoodCinematicTags(cinematicTrack, ['cinematic']), true);
  assert.equal(matchesMoodCinematicTags(rainTrack, ['cinematic']), false);
  assert.equal(matchesMoodCinematicTags(rainTrack, ['peaceful']), true);
  assert.equal(matchesMoodCinematicTags(rainTrack, ['cinematic', 'peaceful']), true);

  assert.equal(buildMoodEnhancedSearchQuery('Warm piano', ['cinematic']), 'Warm piano');
  assert.match(buildMoodEnhancedSearchQuery('', ['cinematic']), /cinematic/i);
  assert.equal(buildMoodEnhancedSearchQuery('', []), '');

  const barsA1 = generateMiniWaveformBars('openverse:track-alpha', 28);
  const barsA2 = generateMiniWaveformBars('openverse:track-alpha', 28);
  const barsB = generateMiniWaveformBars('openverse:track-beta', 28);

  assert.equal(barsA1.length, 28);
  assert.deepEqual(barsA1, barsA2);
  assert.notDeepEqual(barsA1, barsB);
  for (const h of barsA1) {
    assert.ok(h >= 0.2 && h <= 1.0, `Expected bar height in [0.2, 1.0], got ${h}`);
  }
});

test('Openverse pagination & 429, Wikimedia busy & uncertain licence review, and /api/audio/providers/health work safely', async () => {
  let lastOpenversePage = '';
  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.startsWith('https://api.openverse.org/v1/audio/?')) {
      const parsed = new URL(url);
      lastOpenversePage = parsed.searchParams.get('page') || '1';
      if (parsed.searchParams.get('q') === 'ratelimited') {
        return new Response('Too Many Requests', { status: 429 });
      }
      return new Response(
        JSON.stringify({
          result_count: 25,
          page_count: 3,
          results: [
            {
              id: `ov-page-${lastOpenversePage}`,
              title: `Piano Page ${lastOpenversePage}`,
              creator: 'Open Creator',
              foreign_landing_url: 'https://openverse.org/audio/1',
              url: 'https://upload.wikimedia.org/wikipedia/commons/1/11/Test.wav',
              license: 'cc0',
              license_version: '1.0',
              duration: 10000,
              filetype: 'wav',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.startsWith('https://commons.wikimedia.org/w/api.php')) {
      if (url.includes('busystatus')) {
        return new Response(
          JSON.stringify({ error: { code: 'cirrussearch-too-busy-error', info: 'Search is temporarily busy.' } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          query: {
            pages: {
              '202': {
                index: 1,
                title: 'File:Uncertain_Licence_Clip.ogg',
                imageinfo: [
                  {
                    url: 'https://upload.wikimedia.org/wikipedia/commons/2/22/Uncertain.ogg',
                    descriptionurl: 'https://commons.wikimedia.org/wiki/File:Uncertain_Licence_Clip.ogg',
                    mediatype: 'AUDIO',
                    mime: 'audio/ogg',
                    duration: 7.5,
                    extmetadata: {
                      Artist: { value: 'Archive Contributor' },
                      // Intentionally missing LicenseShortName & LicenseUrl to verify manual review flag
                    },
                  },
                ],
              },
              '203': {
                index: 2,
                title: 'File:Incomplete_CcBy_Clip.ogg',
                imageinfo: [
                  {
                    url: 'https://upload.wikimedia.org/wikipedia/commons/2/22/Incomplete.ogg',
                    descriptionurl: 'https://commons.wikimedia.org/wiki/File:Incomplete_CcBy_Clip.ogg',
                    mediatype: 'AUDIO',
                    mime: 'audio/ogg',
                    duration: 9.0,
                    extmetadata: {
                      Artist: { value: 'Archive Contributor' },
                      LicenseShortName: { value: 'CC BY 4.0' },
                      // Intentionally missing LicenseUrl to verify manual-review-required flag
                    },
                  },
                ],
              },
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response('Not Found', { status: 404 });
  };

  const openverse = new OpenverseAudioProvider({ fetchImpl: mockFetch });
  const page2 = await openverse.search({ query: 'piano', limit: 10, page: 2 });
  assert.equal(lastOpenversePage, '2');
  assert.equal(page2.availabilityState, 'available');
  assert.equal(page2.page, 2);
  assert.equal(page2.pageCount, 3);
  assert.equal(page2.hasNextPage, true);
  assert.equal(page2.items[0].providerRank, 11);

  const rl = await openverse.search({ query: 'ratelimited', limit: 10, page: 1 });
  assert.equal(rl.available, false);
  assert.equal(rl.availabilityState, 'rate_limited');
  assert.equal(openverse.getStatus().availabilityState, 'rate_limited');

  const wikimedia = new WikimediaCommonsAudioProvider({ fetchImpl: mockFetch });
  const uncertain = await wikimedia.search({ query: 'clip', limit: 5 });
  assert.equal(uncertain.available, true);
  assert.equal(uncertain.items[0].rightsReviewStatus, 'unverified-blocked');
  assert.equal(uncertain.items[1].rightsReviewStatus, 'manual-review-required');

  const busy = await wikimedia.search({ query: 'busystatus', limit: 5 });
  assert.equal(busy.available, false);
  assert.equal(busy.availabilityState, 'temporarily_unavailable');

  // Health endpoint exposes safe statuses with zero secret values
  const universal = new UniversalAudioService({
    openverse: new OpenverseAudioProvider({ fetchImpl: mockFetch }),
    wikimedia: new WikimediaCommonsAudioProvider({ fetchImpl: mockFetch }),
    freesound: new FreesoundAudioProvider({ apiKey: 'fs-secret-123', commercialApproved: false }),
    fetchImpl: mockFetch,
  });
  const app = createApiApp(new HostedStore(), undefined, undefined, { universalAudioService: universal });
  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/audio/providers/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const raw = await res.text();
    assert.equal(raw.includes('fs-secret-123'), false);
    const json = JSON.parse(raw) as {
      overall: string;
      noKeyDiscoveryAvailable: boolean;
      youtubeConfigured: boolean;
      youtubeAvailabilityState: string;
      providers: Array<{ id: string; availabilityState: string }>;
    };
    assert.equal(json.overall, 'healthy');
    assert.equal(json.noKeyDiscoveryAvailable, true);
    assert.equal(json.youtubeConfigured, false);
    assert.equal(json.youtubeAvailabilityState, 'not_configured');
    assert.equal(json.providers.find(p => p.id === 'openverse')?.availabilityState, 'available');
    assert.equal(json.providers.find(p => p.id === 'wikimedia')?.availabilityState, 'available');
    assert.equal(json.providers.find(p => p.id === 'freesound')?.availabilityState, 'requires_authorization');
    assert.equal(json.providers.find(p => p.id === 'local-catalogue')?.availabilityState, 'available');

    // Page query param is forwarded through Express route
    const searchRes = await fetch(`http://127.0.0.1:${port}/api/audio/universal/search?q=piano&providers=openverse&limit=10&page=2`);
    assert.equal(searchRes.status, 200);
    const searchJson = (await searchRes.json()) as {
      buckets: Array<{ provider: string; page?: number; pageCount?: number; hasNextPage?: boolean; availabilityState: string }>;
      youtubeDiscovery: { availabilityState: string; directSearchUrl?: string };
    };
    const ov = searchJson.buckets.find(b => b.provider === 'openverse');
    assert.equal(ov?.page, 2);
    assert.equal(ov?.pageCount, 3);
    assert.equal(ov?.hasNextPage, true);
    assert.equal(ov?.availabilityState, 'available');
    assert.equal(searchJson.youtubeDiscovery.availabilityState, 'not_configured');
    assert.equal(searchJson.youtubeDiscovery.directSearchUrl, 'https://www.youtube.com/results?search_query=piano');
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

function makeToneWavBuffer(durationSec = 2, sampleRate = 44100): Buffer {
  const numSamples = Math.floor(durationSec * sampleRate);
  const dataSize = numSamples * 2; // mono 16-bit PCM
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i++) {
    const sample = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 10000);
    buf.writeInt16LE(sample, 44 + i * 2);
  }
  return buf;
}

test('Openverse normalizes mp32 format to MP3, and FFmpeg transforms + normalizes + trims audio for Wrapped', async () => {
  const toneWav = makeToneWavBuffer(5);

  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.startsWith('https://api.openverse.org/v1/audio/?')) {
      return new Response(
        JSON.stringify({
          result_count: 1,
          results: [
            {
              id: 'ov-mp32-1',
              title: 'Jamendo MP32 Track',
              creator: 'Open Artist',
              foreign_landing_url: 'https://www.jamendo.com/track/123',
              url: 'https://prod-1.storage.jamendo.com/?trackid=123&format=mp32',
              license: 'cc0',
              license_version: '1.0',
              duration: 12000,
              filetype: 'mp32',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('https://api.openverse.org/v1/audio/ov-wav-1/')) {
      return new Response(
        JSON.stringify({
          id: 'ov-wav-1',
          title: 'Raw Tone WAV',
          creator: 'Tone Creator',
          foreign_landing_url: 'https://commons.wikimedia.org/wiki/File:Tone.wav',
          url: 'https://upload.wikimedia.org/wikipedia/commons/4/44/Tone.wav',
          license: 'cc0',
          license_version: '1.0',
          duration: 5000,
          filetype: 'wav',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.startsWith('https://upload.wikimedia.org/wikipedia/commons/4/44/Tone.wav')) {
      return new Response(toneWav, { status: 200, headers: { 'Content-Type': 'audio/wav' } });
    }
    return new Response('Not Found', { status: 404 });
  };

  // 1. Openverse filetype mp32 normalizes to MP3
  const openverse = new OpenverseAudioProvider({ fetchImpl: mockFetch });
  const ovRes = await openverse.search({ query: 'jamendo', limit: 5 });
  assert.equal(ovRes.items[0].format, 'MP3');
  assert.equal(ovRes.items[0].mimeType, 'audio/mpeg');

  // 2. FfmpegAudioExtractor.transformAudioForWrap converts WAV -> MP3 stereo 44.1 kHz with trim & normalization
  const extractor = new FfmpegAudioExtractor();
  const caps = await extractor.getStatus();
  if (!caps.available) return;

  const transformed = await extractor.transformAudioForWrap({
    buffer: toneWav,
    fileName: 'tone.wav',
    mimeType: 'audio/wav',
    targetFormat: 'mp3',
    normalizeLoudness: true,
    trimDurationSec: 3,
  });
  assert.equal(transformed.fileExtension, 'mp3');
  assert.equal(transformed.mimeType, 'audio/mpeg');
  assert.equal(transformed.sampleRate, 44100);
  assert.equal(transformed.channels, 2);
  assert.equal(transformed.normalized, true);
  assert.equal(transformed.trimmed, true);
  assert.ok(transformed.durationSec > 0 && transformed.durationSec <= 3.3);
  assert.equal(hasValidAudioMagicBytes(transformed.buffer).valid, true);

  // Rejects HTML spoof input
  await assert.rejects(() =>
    extractor.transformAudioForWrap({
      buffer: Buffer.from('<html><body>not audio</body></html>'),
      fileName: 'evil.mp3',
      mimeType: 'audio/mpeg',
      targetFormat: 'mp3',
    })
  );

  // 3. UniversalAudioService.acquireAudio auto-transforms WAV -> MP3
  const universal = new UniversalAudioService({
    openverse: new OpenverseAudioProvider({ fetchImpl: mockFetch }),
    wikimedia: new WikimediaCommonsAudioProvider({ fetchImpl: mockFetch }),
    freesound: new FreesoundAudioProvider({ fetchImpl: mockFetch, commercialApproved: false }),
    fetchImpl: mockFetch,
    ffmpegExtractor: extractor,
  });
  const acquired = await universal.acquireAudio({
    provider: 'openverse',
    providerItemId: 'ov-wav-1',
    intendedUse: 'personal-wrapped',
    commercialIntent: false,
    confirmedByUser: true,
    confirmedSourceVerified: true,
    transformForWrap: true,
    targetFormat: 'mp3',
    normalizeLoudness: true,
    trimDurationSec: 3,
  });
  assert.equal(acquired.transformed, true);
  assert.equal(acquired.originalFormat, 'WAV');
  assert.equal(acquired.outputFormat, 'MP3');
  assert.equal(acquired.normalized, true);
  assert.equal(acquired.trimmed, true);

  // 4. Express POST /api/audio/transform-for-wrap endpoint
  const app = createApiApp(new HostedStore(), undefined, undefined, { universalAudioService: universal });
  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    const okRes = await fetch(`http://127.0.0.1:${port}/api/audio/transform-for-wrap`, {
      method: 'POST',
      headers: {
        'Content-Type': 'audio/wav',
        'X-Audio-Name': encodeURIComponent('sample.wav'),
        'X-Audio-Mime': 'audio/wav',
        'X-Output-Format': 'mp3',
        'X-Normalize-Loudness': 'true',
        'X-Trim-Duration-Sec': '3',
      },
      body: toneWav,
    });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.headers.get('x-audio-output-format'), 'MP3');
    assert.equal(okRes.headers.get('x-audio-normalized'), 'true');
    assert.equal(okRes.headers.get('x-audio-trimmed'), 'true');
    assert.equal(hasValidAudioMagicBytes(Buffer.from(await okRes.arrayBuffer())).valid, true);

    const badRes = await fetch(`http://127.0.0.1:${port}/api/audio/transform-for-wrap`, {
      method: 'POST',
      headers: {
        'Content-Type': 'audio/mpeg',
        'X-Audio-Name': 'fake.mp3',
      },
      body: Buffer.from('<!DOCTYPE html><html>fake</html>'),
    });
    assert.ok(badRes.status >= 400 && badRes.status < 500);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
