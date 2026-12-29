import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import {
  ACE_STEP_FREE_PROVIDER,
  ACE_STEP_PROMPT_TEMPLATES,
  SELF_HOSTED_OPENSOURCE_PROVIDER,
  createAiImportedAudioAsset,
} from '../src/lib/sound/aiMusicProvider';
import {
  PROCEDURAL_SFX_TEMPLATES,
  synthesizeProceduralSfxWav,
  createProceduralSfxAudioAsset,
} from '../src/lib/sound/proceduralSfxGenerator';
import {
  checkAudioRights,
  resolveLicenceLifecycleState,
} from '../src/lib/sound/audioRightsService';
import {
  clampSoundtrackPatch,
  createSoundtrackFromUserAudio,
} from '../src/lib/sound/soundtrackEditorService';
import { LICENSED_MUSIC_CATALOGUE } from '../src/lib/sound/licensedAudioService';
import {
  FfmpegAudioExtractor,
  hasExpectedVideoMagicBytes,
} from '../server/ffmpegAudioExtractor';
import {
  YouTubeDataApiProvider,
  validateServerAudioExportRequest,
} from '../server/musicDiscoveryService';

const execFileAsync = promisify(execFile);

test('Free-First AI Music Import: ACE-Step 1.5 provider, 10 prompt templates, disabled self-hosted slot', () => {
  assert.equal(ACE_STEP_FREE_PROVIDER.requiresPaidApi, false);
  assert.equal(ACE_STEP_FREE_PROVIDER.mode, 'external-free-web');
  assert.equal(ACE_STEP_FREE_PROVIDER.enabledByDefault, true);
  assert.equal(ACE_STEP_FREE_PROVIDER.externalUrl, 'https://acemusic.ai');

  assert.equal(SELF_HOSTED_OPENSOURCE_PROVIDER.enabledByDefault, false);
  assert.equal(SELF_HOSTED_OPENSOURCE_PROVIDER.requiresPaidApi, false);
  assert.ok((SELF_HOSTED_OPENSOURCE_PROVIDER.prerequisites || []).length >= 3);

  assert.equal(ACE_STEP_PROMPT_TEMPLATES.length, 10);
  const labels = ACE_STEP_PROMPT_TEMPLATES.map(t => t.label.toLowerCase());
  assert.ok(labels.some(l => l.includes('family')));
  assert.ok(labels.some(l => l.includes('friendship')));
  assert.ok(labels.some(l => l.includes('love')));
  assert.ok(labels.some(l => l.includes('gratitude')));
  assert.ok(labels.some(l => l.includes('celebration')));
  assert.ok(labels.some(l => l.includes('new year')));
  assert.ok(labels.some(l => l.includes('emotional')));
  assert.ok(labels.some(l => l.includes('nostalgic')));
  assert.ok(labels.some(l => l.includes('nigerian')));
  assert.ok(labels.some(l => l.includes('cinematic')));

  const aiAsset = createAiImportedAudioAsset({
    id: 'aiaudio-test1',
    mediaBlobId: 'soundblob-aiaudio-test1',
    fileName: 'lagos-memories.mp3',
    title: 'Lagos Memories Theme',
    mimeType: 'audio/mpeg',
    sizeBytes: 245000,
    durationSec: 42.5,
    generationModel: 'ACE-Step 1.5',
    generationDate: '2026-12-20',
    commercialAuthorised: true,
    userRightsConfirmed: true,
  });

  assert.equal(aiAsset.source, 'ai-imported');
  assert.equal(aiAsset.generationModel, 'ACE-Step 1.5');
  assert.equal(aiAsset.generationDate, '2026-12-20');
  assert.equal(aiAsset.commercialAuthorised, true);
  assert.equal(aiAsset.licence.rights.lifecycleState, 'approved');
  assert.match(aiAsset.licence.summary, /does not guarantee copyright/i);
  assert.equal(checkAudioRights(aiAsset, 'userGeneratedExport').allowed, true);
});

test('YouTubeDataApiProvider prefers YOUTUBE_DATA_API_KEY and falls back gracefully when unset', async () => {
  const prevPrimary = process.env.YOUTUBE_DATA_API_KEY;
  const prevLegacy = process.env.YOUTUBE_API_KEY;
  try {
    delete process.env.YOUTUBE_DATA_API_KEY;
    delete process.env.YOUTUBE_API_KEY;

    const unconfigured = new YouTubeDataApiProvider();
    assert.equal(unconfigured.isConfigured(), false);
    const chart = await unconfigured.getPopularChart('NG', 10);
    assert.equal(chart.available, false);
    assert.equal(chart.tracks.length, 0);

    process.env.YOUTUBE_DATA_API_KEY = 'test-primary-key-never-called';
    const configured = new YouTubeDataApiProvider();
    assert.equal(configured.isConfigured(), true);
  } finally {
    if (prevPrimary === undefined) delete process.env.YOUTUBE_DATA_API_KEY;
    else process.env.YOUTUBE_DATA_API_KEY = prevPrimary;
    if (prevLegacy === undefined) delete process.env.YOUTUBE_API_KEY;
    else process.env.YOUTUBE_API_KEY = prevLegacy;
  }
});

test('Procedural Web Audio SFX Generator synthesizes valid stereo WAV across all 24 effect types', () => {
  assert.equal(PROCEDURAL_SFX_TEMPLATES.length, 24);
  for (const tpl of PROCEDURAL_SFX_TEMPLATES) {
    const out = synthesizeProceduralSfxWav({
      kind: tpl.id,
      durationSec: tpl.defaultDurationSec,
      intensity: tpl.defaultIntensity,
      volume: tpl.defaultVolume,
    });
    assert.equal(out.sampleRate, 44100);
    assert.equal(out.channels, 2);
    assert.ok(out.wavBytes.byteLength > 44000, `${tpl.id} produced unexpected tiny WAV`);
    // Verify RIFF / WAVE header
    const riff = String.fromCharCode(out.wavBytes[0], out.wavBytes[1], out.wavBytes[2], out.wavBytes[3]);
    const wave = String.fromCharCode(out.wavBytes[8], out.wavBytes[9], out.wavBytes[10], out.wavBytes[11]);
    assert.equal(riff, 'RIFF');
    assert.equal(wave, 'WAVE');
    // Verify non-silent PCM energy
    const view = new DataView(out.wavBytes.buffer, out.wavBytes.byteOffset, out.wavBytes.byteLength);
    let peak = 0;
    for (let offset = 44; offset + 2 < out.wavBytes.byteLength; offset += 64) {
      const sample = Math.abs(view.getInt16(offset, true));
      if (sample > peak) peak = sample;
    }
    assert.ok(peak > 300, `${tpl.id} synthesized silence (peak=${peak})`);
  }

  const asset = createProceduralSfxAudioAsset({
    id: 'procsfx-1234',
    mediaBlobId: 'soundblob-procsfx-1234',
    config: { kind: 'celebration-tone', title: 'Birthday Sparkle', durationSec: 2.0, intensity: 0.8, volume: 0.85 },
    sizeBytes: 352844,
  });
  assert.equal(asset.source, 'original-sound');
  assert.equal(asset.licence.rights.lifecycleState, 'approved');
  assert.equal(checkAudioRights(asset, 'userGeneratedExport').allowed, true);
});

test('Open-source FFmpeg extractor: extracts real MP3 & WAV from synthetic MP4, rejects silent MP4 & invalid signatures', async () => {
  const extractor = new FfmpegAudioExtractor();
  const status = await extractor.getStatus();
  assert.equal(status.available, true, 'FFmpeg must be installed on this server');
  assert.equal(status.maxVideoMb, 60);

  // Spoofed signature check
  const fakeMp4 = Buffer.from('not a real mp4 file at all', 'utf8');
  assert.equal(hasExpectedVideoMagicBytes(fakeMp4, 'video/mp4'), false);
  await assert.rejects(
    () =>
      extractor.extractAudioFromVideo({
        buffer: fakeMp4,
        fileName: 'spoof.mp4',
        mimeType: 'video/mp4',
        outputFormat: 'mp3',
        rightsConfirmed: true,
      }),
    (err: Error & { code?: string; statusCode?: number }) => err.code === 'INVALID_VIDEO_SIGNATURE' && err.statusCode === 400
  );

  // Missing rights confirmation check
  await assert.rejects(
    () =>
      extractor.extractAudioFromVideo({
        buffer: fakeMp4,
        fileName: 'clip.mp4',
        mimeType: 'video/mp4',
        outputFormat: 'mp3',
        rightsConfirmed: false,
      }),
    (err: Error & { code?: string; statusCode?: number }) => err.code === 'RIGHTS_CONFIRMATION_REQUIRED' && err.statusCode === 400
  );

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ayou-test-vid-'));
  try {
    const withAudioPath = path.join(tmpDir, 'sample-with-audio.mp4');
    const silentPath = path.join(tmpDir, 'sample-silent.mp4');

    // Generate genuine 1.2s MP4 with 440Hz sine audio
    await execFileAsync('ffmpeg', [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi', '-i', 'color=c=black:s=160x120:d=1.2:r=10',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1.2:sample_rate=44100',
      '-c:v', 'mpeg4', '-c:a', 'aac', '-shortest',
      withAudioPath,
    ]);

    // Generate genuine 1.0s silent MP4 (video only, no audio stream)
    await execFileAsync('ffmpeg', [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi', '-i', 'color=c=black:s=160x120:d=1.0:r=10',
      '-an', '-c:v', 'mpeg4',
      silentPath,
    ]);

    const videoWithAudio = await fs.readFile(withAudioPath);
    assert.equal(hasExpectedVideoMagicBytes(videoWithAudio, 'video/mp4'), true);

    const mp3Result = await extractor.extractAudioFromVideo({
      buffer: videoWithAudio,
      fileName: 'family-dinner.mp4',
      mimeType: 'video/mp4',
      outputFormat: 'mp3',
      rightsConfirmed: true,
    });
    assert.equal(mp3Result.mimeType, 'audio/mpeg');
    assert.ok(mp3Result.buffer.length > 2000);
    assert.ok(mp3Result.durationSec >= 0.8);
    assert.equal(mp3Result.sampleRate, 44100);
    assert.equal(mp3Result.channels, 2);

    const wavResult = await extractor.extractAudioFromVideo({
      buffer: videoWithAudio,
      fileName: 'family-dinner.mp4',
      mimeType: 'video/mp4',
      outputFormat: 'wav',
      rightsConfirmed: true,
    });
    assert.equal(wavResult.mimeType, 'audio/wav');
    assert.equal(wavResult.buffer.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(wavResult.buffer.subarray(8, 12).toString('ascii'), 'WAVE');

    // Silent MP4 must be rejected with 422 NO_AUDIO_STREAM
    const silentVideo = await fs.readFile(silentPath);
    await assert.rejects(
      () =>
        extractor.extractAudioFromVideo({
          buffer: silentVideo,
          fileName: 'silent.mp4',
          mimeType: 'video/mp4',
          outputFormat: 'mp3',
          rightsConfirmed: true,
        }),
      (err: Error & { code?: string; statusCode?: number }) => err.code === 'NO_AUDIO_STREAM' && err.statusCode === 422
    );
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});

test('Section 9 5-state licence lifecycle & server export rights gate enforce strict attribution and revocation', () => {
  const baseTrack = LICENSED_MUSIC_CATALOGUE[0];
  assert.equal(resolveLicenceLifecycleState(baseTrack), 'approved');
  assert.equal(checkAudioRights(baseTrack, 'userGeneratedExport').allowed, true);

  const revokedTrack = {
    ...baseTrack,
    licence: {
      ...baseTrack.licence,
      rights: { ...baseTrack.licence.rights, lifecycleState: 'revoked' as const },
    },
  };
  assert.equal(resolveLicenceLifecycleState(revokedTrack), 'revoked');
  assert.equal(checkAudioRights(revokedTrack, 'userGeneratedExport').allowed, false);

  const expiredTrack = {
    ...baseTrack,
    licence: {
      ...baseTrack.licence,
      expiresAt: '2020-01-01',
    },
  };
  assert.equal(resolveLicenceLifecycleState(expiredTrack), 'expired');
  assert.equal(checkAudioRights(expiredTrack, 'userGeneratedExport').allowed, false);

  // Server export gate allows AI-imported & extracted-local when rightsConfirmed + approved
  const okAi = validateServerAudioExportRequest({
    projectId: 'wrapped-1',
    regionCode: 'NG',
    outputFormat: 'mp4',
    mix: {
      soundtrack: {
        trackId: 'aiaudio-1',
        source: 'ai-imported',
        title: 'My ACE-Step Theme',
        trimStartSec: 0,
        trimEndSec: 20,
        startOffsetSec: 1.5,
        volume: 0.7,
        fadeInSec: 1,
        fadeOutSec: 1.5,
        loop: true,
        rights: {
          websitePlayback: true,
          audiovisualSync: true,
          download: true,
          socialSharing: true,
          userGeneratedExport: true,
          attributionRequired: true,
          attributionText: 'Generated with ACE-Step 1.5 via ACE Music Free Web Generator',
          commercialRestrictions: 'Subject to ACE-Step 1.5 free terms',
          explicitContent: false,
          verificationStatus: 'user-declared',
          lifecycleState: 'approved',
        },
        permittedTerritories: ['GLOBAL'],
      },
      sceneCues: [],
    },
  });
  assert.equal(okAi.allowed, true);
  assert.ok(okAi.attributions?.some(a => a.includes('ACE-Step 1.5')));

  // Server export gate blocks revoked lifecycle state
  const blockedRevoked = validateServerAudioExportRequest({
    projectId: 'wrapped-1',
    regionCode: 'NG',
    outputFormat: 'mp4',
    mix: {
      soundtrack: {
        trackId: 'lic-1',
        source: 'licensed-catalogue',
        title: 'Revoked Track',
        trimStartSec: 0,
        trimEndSec: 15,
        volume: 0.7,
        fadeInSec: 1,
        fadeOutSec: 1,
        loop: true,
        rights: {
          websitePlayback: true,
          audiovisualSync: true,
          download: false,
          socialSharing: true,
          userGeneratedExport: true,
          attributionRequired: false,
          commercialRestrictions: 'Revoked',
          explicitContent: false,
          verificationStatus: 'verified',
          lifecycleState: 'revoked',
        },
        permittedTerritories: ['GLOBAL'],
      },
      sceneCues: [],
    },
  });
  assert.equal(blockedRevoked.allowed, false);
  assert.ok(blockedRevoked.reasons.some(r => r.toLowerCase().includes('revoked')));

  // Soundtrack editor startOffsetSec clamping
  const aiAsset = createAiImportedAudioAsset({
    id: 'aiaudio-2',
    mediaBlobId: 'soundblob-aiaudio-2',
    fileName: 'theme.wav',
    mimeType: 'audio/wav',
    sizeBytes: 120000,
    durationSec: 24,
    commercialAuthorised: false,
    userRightsConfirmed: true,
  });
  const selection = createSoundtrackFromUserAudio(aiAsset);
  const clamped = clampSoundtrackPatch(selection, { startOffsetSec: 99, trimStartSec: 5, trimEndSec: 18 });
  assert.equal(clamped.source, 'ai-imported');
  assert.equal(clamped.startOffsetSec, 60);
  assert.equal(clamped.trimStartSec, 5);
  assert.equal(clamped.trimEndSec, 18);
});
