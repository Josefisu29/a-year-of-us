import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApiApp } from '../server.ts';
import { OpenverseAuthService } from '../server/services/openverse-auth.service.ts';
import { OpenverseServerProvider, normalizeOpenverseItem } from '../server/providers/openverse.server.ts';
import { WikimediaServerProvider, normalizeWikimediaPage } from '../server/providers/wikimedia.server.ts';
import {
  isSafePublicHttpsUrl,
  redactSensitiveValues,
  stripHtmlToPlainText,
} from '../server/middleware/audio-security.middleware.ts';
import {
  buildStandardAudioLicence,
  canPerformAction,
  classifyLicenceCategory,
  evaluateAudioRights,
} from '../src/audio/services/audio-rights.service.ts';
import { TechSpaceLibraryProvider, VERIFIED_TECHSPACE_CATALOGUE } from '../src/audio/providers/techspace-library.provider.ts';
import { computeBlobSha256Hex, validateLocalAudioFile } from '../src/audio/services/audio-validation.service.ts';
import { parseWavHeaderMetadata } from '../src/audio/services/audio-metadata.service.ts';
import { validateAudioBackupPayloads } from '../src/audio/services/audio-backup.service.ts';
import { generateProjectAttributionReport, formatAttributionReportAsText } from '../src/audio/services/audio-attribution.service.ts';
import { applyNarrationDucking, computeTrackGainAtTime } from '../src/audio/engine/audio-mixer.ts';
import { updateUserAudioMetadata, createDefaultSoundStudioState } from '../src/lib/sound/audioLibraryService.ts';
import { createUserAudioAssetRecord } from '../src/lib/sound/audioMetadataService.ts';
import { hasExpectedAudioSignature } from '../src/lib/mediaStore.ts';
import type { WrappedProject } from '../src/data/seed.ts';

function buildMinimalWavBuffer(durationSec = 1, sampleRate = 44100, channels = 2): Uint8Array {
  const numSamples = Math.floor(durationSec * sampleRate);
  const dataSize = numSamples * channels * 2;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);
  const writeStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);
  return new Uint8Array(buf);
}

test('TechSpace manifest contains 30 verified first-party audio presets with zero broken refs', async () => {
  assert.equal(VERIFIED_TECHSPACE_CATALOGUE.length, 30);
  const provider = new TechSpaceLibraryProvider();
  const res = await provider.search({ query: 'lagos' });
  assert.equal(res.status, 'available');
  assert.ok(res.results.length >= 2);
  assert.ok(res.results.every(r => r.rightsStatus === 'verified' && r.exportEligible));
});

test('Rights & Licence Engine handles all licence categories conservatively and never coerces unknown to true', () => {
  assert.equal(classifyLicenceCategory('cc0'), 'cc0');
  assert.equal(classifyLicenceCategory('pdm'), 'public-domain');
  assert.equal(classifyLicenceCategory('by'), 'cc-by');
  assert.equal(classifyLicenceCategory('by-sa'), 'cc-by-sa');
  assert.equal(classifyLicenceCategory('by-nc'), 'cc-by-nc');
  assert.equal(classifyLicenceCategory('by-nd'), 'cc-by-nd');
  assert.equal(classifyLicenceCategory('owner-created'), 'owner-created');
  assert.equal(classifyLicenceCategory('user-declared'), 'user-declared');
  assert.equal(classifyLicenceCategory('free art licence'), 'custom');
  assert.equal(classifyLicenceCategory(''), 'unknown');

  // Unknown licence MUST block download, sync, export, and commercial
  const unknownLic = buildStandardAudioLicence({ identifier: '', title: 'Mystery' });
  const unknownDecision = evaluateAudioRights(unknownLic);
  assert.equal(unknownDecision.rightsStatus, 'pending-review');
  assert.equal(unknownDecision.rights.download, 'unknown');
  assert.equal(canPerformAction(unknownDecision, 'download'), false);
  assert.equal(canPerformAction(unknownDecision, 'sync'), false);
  assert.equal(canPerformAction(unknownDecision, 'export'), false);
  assert.equal(canPerformAction(unknownDecision, 'commercial'), false);

  // CC BY-ND blocks modification, sync, and export
  const ndDecision = evaluateAudioRights(buildStandardAudioLicence({ identifier: 'by-nd', title: 'NoDerivs' }));
  assert.equal(canPerformAction(ndDecision, 'export'), false);
  assert.equal(canPerformAction(ndDecision, 'sync'), false);
  assert.equal(canPerformAction(ndDecision, 'preview'), true);

  // CC BY-SA requires manual review before export
  const saDecision = evaluateAudioRights(buildStandardAudioLicence({ identifier: 'by-sa', title: 'ShareAlike' }));
  assert.equal(saDecision.requiresManualReview, true);
  assert.equal(canPerformAction(saDecision, 'export'), false);

  // CC BY-NC allows personal export, blocks commercial export
  const ncPersonal = evaluateAudioRights(buildStandardAudioLicence({ identifier: 'by-nc', title: 'Personal' }), { commercialIntent: false });
  assert.equal(canPerformAction(ncPersonal, 'export'), true);
  assert.equal(canPerformAction(ncPersonal, 'commercial'), false);
  const ncCommercial = evaluateAudioRights(buildStandardAudioLicence({ identifier: 'by-nc', title: 'Commercial' }), { commercialIntent: true });
  assert.equal(canPerformAction(ncCommercial, 'export'), false);

  // CC BY allows export with mandatory attribution and separates composition vs recording rights
  const ccByLic = buildStandardAudioLicence({ identifier: 'by', version: '4.0', creator: 'Ada', title: 'Warm Dawn' });
  assert.ok(ccByLic.compositionRights.note.includes('composition'));
  assert.ok(ccByLic.recordingRights.note.includes('Recording'));
  const ccByDecision = evaluateAudioRights(ccByLic);
  assert.equal(canPerformAction(ccByDecision, 'export'), true);
  assert.equal(ccByDecision.rights.attributionRequired, true);
});

test('My Audio file validation accepts valid containers, rejects spoofed/MIDI/oversized files, and parses WAV headers', async () => {
  const wavBytes = buildMinimalWavBuffer(2.5, 44100, 2);
  const wavFile = new File([wavBytes], 'birthday-note.wav', { type: 'audio/wav' });
  const wavCheck = await validateLocalAudioFile(wavFile);
  assert.equal(wavCheck.valid, true);
  assert.equal(wavCheck.mimeType, 'audio/wav');

  const meta = await parseWavHeaderMetadata(wavFile);
  assert.ok(meta);
  assert.equal(meta.durationSec, 2.5);
  assert.equal(meta.sampleRate, 44100);
  assert.equal(meta.channels, 2);

  const hash1 = await computeBlobSha256Hex(wavFile);
  const hash2 = await computeBlobSha256Hex(new Blob([wavBytes]));
  assert.equal(hash1.length, 64);
  assert.equal(hash1, hash2);

  // Valid OPUS signature (OggS)
  const opusBlob = new Blob([new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0x00, 0x02, 0x00, 0x00])], { type: 'audio/opus' });
  assert.equal(await hasExpectedAudioSignature(opusBlob, 'audio/opus'), true);

  // Spoofed MP3 containing HTML/script
  const spoofedMp3 = new File([new TextEncoder().encode('<script>alert(1)</script>')], 'fake.mp3', { type: 'audio/mpeg' });
  const spoofedCheck = await validateLocalAudioFile(spoofedMp3);
  assert.equal(spoofedCheck.valid, false);
  assert.match(spoofedCheck.error || '', /header/i);

  // MIDI file rejected
  const midiFile = new File([new TextEncoder().encode('MThd\x00\x00\x00\x06')], 'song.mid', { type: 'audio/midi' });
  const midiCheck = await validateLocalAudioFile(midiFile);
  assert.equal(midiCheck.valid, false);
  assert.match(midiCheck.error || '', /MIDI/i);

  // Oversized rejected
  const oversizedCheck = await validateLocalAudioFile(wavFile, { maxBytes: 100 });
  assert.equal(oversizedCheck.valid, false);
  assert.match(oversizedCheck.error || '', /smaller/i);
});

test('My Audio metadata editing updates title, artist, category, and normalized tags', () => {
  const base = createDefaultSoundStudioState();
  const asset = createUserAudioAssetRecord({
    id: 'uaudio-test1',
    mediaBlobId: 'soundblob-uaudio-test1',
    fileName: 'memo.wav',
    mimeType: 'audio/wav',
    sizeBytes: 1024,
    durationSec: 12,
    userRightsConfirmed: true,
  });
  const withAsset = { ...base, userAudioAssets: [asset] };
  const updated = updateUserAudioMetadata(withAsset, asset.id, {
    title: 'New Year Toast',
    artist: 'Tunde',
    category: 'celebration',
    tags: 'Lagos, New Year, lagos,  Toast! ',
  });
  assert.equal(updated.userAudioAssets[0].title, 'New Year Toast');
  assert.equal(updated.userAudioAssets[0].artist, 'Tunde');
  assert.equal(updated.userAudioAssets[0].category, 'celebration');
  assert.deepEqual(updated.userAudioAssets[0].tags, ['lagos', 'new year', 'toast']);
});

test('Backup v4 audio payload validation restores valid WAV and rejects spoofed audio payloads', async () => {
  const wavBytes = buildMinimalWavBuffer(1, 44100, 1);
  const wavB64 = Buffer.from(wavBytes).toString('base64');
  const asset = createUserAudioAssetRecord({
    id: 'uaudio-b1',
    mediaBlobId: 'soundblob-uaudio-b1',
    fileName: 'voice.wav',
    mimeType: 'audio/wav',
    sizeBytes: wavBytes.byteLength,
    durationSec: 1,
    userRightsConfirmed: true,
  });

  const validRes = await validateAudioBackupPayloads(
    [
      {
        assetId: asset.id,
        mediaBlobId: asset.mediaBlobId,
        fileName: 'voice.wav',
        mimeType: 'audio/wav',
        dataUrl: `data:audio/wav;base64,${wavB64}`,
      },
    ],
    [asset]
  );
  assert.equal(validRes.entries.length, 1);
  assert.equal(validRes.entries[0].mediaBlobId, asset.mediaBlobId);

  const spoofedB64 = Buffer.from('NOT_A_WAV_FILE_AT_ALL').toString('base64');
  await assert.rejects(
    () =>
      validateAudioBackupPayloads(
        [
          {
            assetId: asset.id,
            mediaBlobId: asset.mediaBlobId,
            fileName: 'voice.wav',
            mimeType: 'audio/wav',
            dataUrl: `data:audio/wav;base64,${spoofedB64}`,
          },
        ],
        [asset]
      ),
    /audio header verification/i
  );
});

test('Security helpers block SSRF/private URLs, sanitize HTML metadata, and redact secrets', () => {
  assert.equal(isSafePublicHttpsUrl('https://api.openverse.org/v1/audio/'), true);
  assert.equal(isSafePublicHttpsUrl('http://api.openverse.org/v1/audio/'), false);
  assert.equal(isSafePublicHttpsUrl('https://127.0.0.1/secret'), false);
  assert.equal(isSafePublicHttpsUrl('https://localhost:3000/api'), false);
  assert.equal(isSafePublicHttpsUrl('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(isSafePublicHttpsUrl('https://10.0.0.8/internal'), false);
  assert.equal(isSafePublicHttpsUrl('https://192.168.1.1/admin'), false);

  const clean = stripHtmlToPlainText('<a href="x">Jane &amp; Co</a><script>evil()</script>');
  assert.equal(clean, 'Jane & Co');

  const redacted = redactSensitiveValues('Failed with Bearer abcdef123456 and secret my-super-secret-val', ['my-super-secret-val']);
  assert.ok(!redacted.includes('abcdef123456'));
  assert.ok(!redacted.includes('my-super-secret-val'));
});

test('OpenverseAuthService stays anonymous by default, caches OAuth token when enabled, and never exposes secrets', async () => {
  const anon = new OpenverseAuthService({ authEnabled: false });
  assert.equal(anon.getStatus().mode, 'anonymous');
  assert.equal((await anon.getAccessToken()).token, null);

  let tokenRequests = 0;
  const oauth = new OpenverseAuthService({
    authEnabled: true,
    clientId: 'ov-client-id',
    clientSecret: 'super-secret-value-xyz',
    fetchImpl: (async () => {
      tokenRequests += 1;
      return new Response(JSON.stringify({ access_token: 'ov-token-999', expires_in: 3600 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch,
  });

  const t1 = await oauth.getAccessToken();
  const t2 = await oauth.getAccessToken();
  assert.equal(t1.token, 'ov-token-999');
  assert.equal(t2.token, 'ov-token-999');
  assert.equal(tokenRequests, 1);

  const statusJson = JSON.stringify(oauth.getStatus());
  assert.ok(!statusJson.includes('super-secret-value-xyz'));
  assert.ok(!statusJson.includes('ov-token-999'));
});

test('Openverse & Wikimedia server adapters normalize items, send filter_dead=true / maxlag=5, and exclude MIDI', async () => {
  let capturedOvUrl = '';
  const ov = new OpenverseServerProvider({
    fetchImpl: (async (url: string | URL) => {
      capturedOvUrl = String(url);
      return new Response(
        JSON.stringify({
          result_count: 2,
          results: [
            {
              id: 'ov-123456',
              title: 'Rain on Tin Roof',
              creator: 'Field Recorder',
              url: 'https://cdn.example.org/rain.mp3',
              foreign_landing_url: 'https://freesound.org/s/1',
              license: 'by',
              license_version: '4.0',
              license_url: 'https://creativecommons.org/licenses/by/4.0/',
              duration: 15000,
              filetype: 'mp3',
            },
            {
              id: 'ov-midi-skip',
              title: 'Should Skip Midi',
              url: 'https://cdn.example.org/song.mid',
              license: 'cc0',
              filetype: 'mid',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch,
  });

  const ovRes = await ov.search({ query: 'rain' });
  assert.ok(capturedOvUrl.includes('filter_dead=true'));
  assert.equal(ovRes.status, 'available');
  assert.equal(ovRes.results.length, 1);
  assert.equal(ovRes.results[0].durationSeconds, 15);
  assert.equal(ovRes.results[0].licence.category, 'cc-by');

  // Verify HTTP 429 maps to rate-limited
  const ovLimited = new OpenverseServerProvider({
    fetchImpl: (async () => new Response('Rate limited', { status: 429, headers: { 'retry-after': '30' } })) as typeof fetch,
  });
  const limitedRes = await ovLimited.search({ query: 'piano' });
  assert.equal(limitedRes.status, 'rate-limited');

  // Verify Wikimedia adapter sends gsrnamespace=6, formatversion=2, maxlag=5, User-Agent, strips HTML, skips MIDI, flags missing licence
  let capturedWmUrl = '';
  let capturedWmUa = '';
  const wm = new WikimediaServerProvider({
    userAgent: 'AYearOfUsSoundStudio/5.0 (test)',
    fetchImpl: (async (url: string | URL, init?: RequestInit) => {
      capturedWmUrl = String(url);
      capturedWmUa = String((init?.headers as Record<string, string>)?.['User-Agent'] || '');
      return new Response(
        JSON.stringify({
          query: {
            searchinfo: { totalhits: 3 },
            pages: [
              {
                pageid: 101,
                title: 'File:Acoustic_Piano_Loop.ogg',
                imageinfo: [
                  {
                    url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Acoustic_Piano_Loop.ogg',
                    descriptionurl: 'https://commons.wikimedia.org/wiki/File:Acoustic_Piano_Loop.ogg',
                    mime: 'audio/ogg',
                    mediatype: 'AUDIO',
                    duration: 18.4,
                    extmetadata: {
                      Artist: { value: '<a href="https://example.org">Chidi Okonkwo</a><script>x()</script>' },
                      LicenseShortName: { value: 'CC BY 4.0' },
                      LicenseUrl: { value: 'https://creativecommons.org/licenses/by/4.0/' },
                    },
                  },
                ],
              },
              {
                pageid: 102,
                title: 'File:Ambiguous_Sample.wav',
                imageinfo: [
                  {
                    url: 'https://upload.wikimedia.org/wikipedia/commons/b/bc/Ambiguous_Sample.wav',
                    mime: 'audio/wav',
                    mediatype: 'AUDIO',
                    extmetadata: {},
                  },
                ],
              },
              {
                pageid: 103,
                title: 'File:Skip_This.mid',
                imageinfo: [
                  {
                    url: 'https://upload.wikimedia.org/wikipedia/commons/c/cd/Skip_This.mid',
                    mime: 'audio/midi',
                    mediatype: 'AUDIO',
                  },
                ],
              },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch,
  });

  const wmRes = await wm.search({ query: 'piano' });
  assert.ok(capturedWmUrl.includes('gsrnamespace=6'));
  assert.ok(capturedWmUrl.includes('formatversion=2'));
  assert.ok(capturedWmUrl.includes('maxlag=5'));
  assert.equal(capturedWmUa, 'AYearOfUsSoundStudio/5.0 (test)');
  assert.equal(wmRes.results.length, 2);
  assert.equal(wmRes.results[0].creator, 'Chidi Okonkwo');
  assert.equal(wmRes.results[0].rightsStatus, 'verified');
  assert.equal(wmRes.results[1].rightsStatus, 'pending-review');
  assert.equal(wmRes.results[1].exportEligible, false);

  assert.equal(normalizeOpenverseItem({ id: '', title: 'bad' }), null);
  assert.equal(normalizeWikimediaPage({ pageid: 9, title: 'File:Photo.png', imageinfo: [{ mime: 'image/png', url: 'https://upload.wikimedia.org/a.png' }] }), null);
});

test('Express /api/audio/* routes isolate failing providers, enforce allowlist, and return Openverse disclosure', async () => {
  const failingOv = new OpenverseServerProvider({
    fetchImpl: (async () => new Response('Unavailable', { status: 503 })) as typeof fetch,
  });
  const okWm = new WikimediaServerProvider({
    fetchImpl: (async () =>
      new Response(
        JSON.stringify({
          query: {
            pages: [
              {
                pageid: 555,
                title: 'File:Warm_Chime.ogg',
                imageinfo: [
                  {
                    url: 'https://upload.wikimedia.org/wikipedia/commons/5/55/Warm_Chime.ogg',
                    mime: 'audio/ogg',
                    mediatype: 'AUDIO',
                    duration: 4.2,
                    extmetadata: {
                      Artist: { value: 'Studio Contributor' },
                      LicenseShortName: { value: 'CC0' },
                    },
                  },
                ],
              },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch,
  });

  const app = createApiApp(undefined, undefined, undefined, {
    audioDiscovery: { openverseProvider: failingOv, wikimediaProvider: okWm },
  });
  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. /api/audio/providers
    const provRes = await fetch(`${baseUrl}/api/audio/providers`);
    assert.equal(provRes.status, 200);
    const provJson = (await provRes.json()) as { providers: Array<{ providerId: string }>; attribution: { openverse: string } };
    assert.equal(provJson.providers.length, 4);
    assert.match(provJson.attribution.openverse, /not endorsed or certified by Openverse/i);

    // 2. /api/audio/search isolates failing Openverse while returning Wikimedia results
    const searchRes = await fetch(`${baseUrl}/api/audio/search?q=chime&providers=openverse,wikimedia`);
    assert.equal(searchRes.status, 200);
    const searchJson = (await searchRes.json()) as {
      results: Array<{ providerId: string; title: string }>;
      providers: Array<{ providerId: string; status: string }>;
    };
    assert.equal(searchJson.results.length, 1);
    assert.equal(searchJson.results[0].providerId, 'wikimedia');
    assert.equal(searchJson.providers.find(p => p.providerId === 'openverse')?.status, 'unavailable');
    assert.equal(searchJson.providers.find(p => p.providerId === 'wikimedia')?.status, 'available');

    // 3. Rejects unauthorized provider
    const badProvRes = await fetch(`${baseUrl}/api/audio/search?q=chime&providers=savefrom`);
    assert.equal(badProvRes.status, 400);

    // 4. Rejects empty query
    const emptyRes = await fetch(`${baseUrl}/api/audio/search?q=`);
    assert.equal(emptyRes.status, 400);

    // 5. Wikimedia detail endpoint works
    const detailRes = await fetch(`${baseUrl}/api/audio/wikimedia/555`);
    assert.equal(detailRes.status, 200);
    const detailJson = (await detailRes.json()) as { item: { id: string; title: string } };
    assert.equal(detailJson.item.id, '555');
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

test('Attribution report and audio mixer envelopes compute accurately', () => {
  const project: WrappedProject = {
    id: 'wrap-attr-1',
    title: '2026 Family Highlights',
    year: 2026,
    recipient: 'Family',
    theme: 'warm',
    experienceType: 'family',
    scenes: [],
    soundtrack: {
      trackId: 'lic-golden-december',
      source: 'licensed-catalogue',
      title: 'Golden December',
      artist: 'The TechSpace Studio',
      durationSec: 20,
      trimStartSec: 1,
      trimEndSec: 18,
      volume: 0.75,
      fadeInSec: 1.5,
      fadeOutSec: 2,
      loop: true,
      narrationVolume: 0.9,
      musicDuckingVolume: 0.35,
      sceneCues: [{ sceneId: 'sc-1', soundEffectId: 'sfx-camera-shutter', volume: 0.7 }],
      licenceSummary: 'Verified',
      rightsVerified: true,
    },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const report = generateProjectAttributionReport(project, []);
  assert.equal(report.hasUnverifiedRights, false);
  assert.equal(report.entries.length, 2);
  const creditsText = formatAttributionReportAsText(report);
  assert.match(creditsText, /Golden December/);
  assert.match(creditsText, /Vintage Film Shutter/);

  assert.equal(
    computeTrackGainAtTime({
      currentTimeSec: 0.5,
      clipStartSec: 0,
      clipEndSec: 10,
      baseVolume: 0.8,
      fadeInSec: 1,
      fadeOutSec: 2,
    }),
    0.4
  );
  assert.equal(applyNarrationDucking(0.8, true, 0.5), 0.4);
  assert.equal(applyNarrationDucking(0.8, false, 0.5), 0.8);
});
