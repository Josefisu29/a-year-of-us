import type { WrappedProject, WrappedScene } from '../../data/seed';
import type {
  AudioAsset,
  AudioExportRequest,
  AudioExportValidationResult,
  AudioMixConfiguration,
} from '../../types/soundStudio';
import { getMediaBlob } from '../mediaStore';
import { checkAudioRights } from './audioRightsService';
import { getSynthesizedAudioBlob, hasSynthPreset } from './audioSynthEngine';
import { LICENSED_MUSIC_CATALOGUE, getLicensedTrackById } from './licensedAudioService';
import { verifyExportRightsOnServer } from './musicDiscoveryService';
import { getSoundEffectById } from './originalSoundService';
import {
  AMBIENT_SOUNDSCAPE_TEMPLATES,
  PROCEDURAL_SFX_TEMPLATES,
  buildAmbientSoundscapeBlob,
  buildProceduralSfxBlob,
} from './proceduralSfxGenerator';

function resolveBuiltInSfxBlob(id: string): Blob | null {
  const orig = getSoundEffectById(id);
  if (orig && hasSynthPreset(orig.synthPresetId)) {
    return getSynthesizedAudioBlob(orig.synthPresetId);
  }
  const proc = PROCEDURAL_SFX_TEMPLATES.find(p => p.id === id);
  if (proc) {
    return buildProceduralSfxBlob({
      kind: proc.id,
      durationSec: Math.min(8, proc.defaultDurationSec),
      intensity: proc.defaultIntensity,
      volume: proc.defaultVolume,
    }).blob;
  }
  const amb = AMBIENT_SOUNDSCAPE_TEMPLATES.find(a => a.id === id);
  if (amb) {
    return buildAmbientSoundscapeBlob({
      kind: amb.id,
      durationSec: Math.min(45, amb.defaultDurationSec),
      intensity: amb.defaultIntensity,
      volume: 0.7,
    }).blob;
  }
  return null;
}

function isFirstPartyBuiltInSound(id: string): boolean {
  return Boolean(
    getSoundEffectById(id) ||
    PROCEDURAL_SFX_TEMPLATES.some(p => p.id === id) ||
    AMBIENT_SOUNDSCAPE_TEMPLATES.some(a => a.id === id)
  );
}

export function suggestEligibleExportAlternatives(mood?: string, limit = 3) {
  const targetMood = (mood || '').toLowerCase();
  const ranked = LICENSED_MUSIC_CATALOGUE.filter(t => checkAudioRights(t, 'userGeneratedExport').allowed).sort((a, b) => {
    const aMatch = targetMood && a.moods.some(m => m === targetMood) ? 1 : 0;
    const bMatch = targetMood && b.moods.some(m => m === targetMood) ? 1 : 0;
    return bMatch - aMatch;
  });
  return ranked.slice(0, limit).map(t => ({
    id: t.id,
    title: t.title,
    artist: t.artist,
    genre: t.genre,
    licenceName: t.licence.provider,
  }));
}

export function buildAudioExportRequest(params: {
  project: WrappedProject;
  scenes: WrappedScene[];
  userAudioAssets: AudioAsset[];
  regionCode?: string;
  outputFormat: 'mp4' | 'webm';
}): {
  request: AudioExportRequest;
  clientValidation: AudioExportValidationResult;
} {
  const visibleScenes = params.scenes.filter(s => !s.hidden);
  const totalDurationSec = Math.max(1, visibleScenes.reduce((sum, s) => sum + Math.max(1, s.durationSec || 4), 0));
  const regionCode = (params.regionCode || 'NG').toUpperCase();
  const reasons: string[] = [];
  const warnings: string[] = [];
  const attributions: string[] = [];
  const verifiedAssetIds: string[] = [];

  const mix: AudioMixConfiguration = {
    totalDurationSec,
    sampleRate: 48000,
    channels: 2,
    sceneCues: [],
  };

  const st = params.project.soundtrack;
  if (st) {
    if (st.source === 'licensed-catalogue') {
      const track = getLicensedTrackById(st.trackId);
      if (!track) {
        reasons.push(`Selected licensed track "${st.title}" was not found in the verified catalogue.`);
      } else {
        const syncCheck = checkAudioRights(track, 'audiovisualSync', { regionCode });
        const exportCheck = checkAudioRights(track, 'userGeneratedExport', { regionCode });
        if (!syncCheck.allowed) reasons.push(syncCheck.reason || 'Track cannot be synced.');
        if (!exportCheck.allowed) reasons.push(exportCheck.reason || 'Track cannot be exported.');
        if (exportCheck.attributionNotice) attributions.push(exportCheck.attributionNotice);
        mix.soundtrack = {
          trackId: track.id,
          source: 'licensed-catalogue',
          title: track.title,
          trimStartSec: st.trimStartSec,
          trimEndSec: st.trimEndSec,
          startOffsetSec: st.startOffsetSec || 0,
          volume: st.volume,
          fadeInSec: st.fadeInSec,
          fadeOutSec: st.fadeOutSec,
          loop: st.loop,
          rights: track.licence.rights,
          licenceId: track.licence.licenceId,
          licenceExpiresAt: track.licence.expiresAt,
          permittedTerritories: track.licence.permittedTerritories,
        };
        if (syncCheck.allowed && exportCheck.allowed) verifiedAssetIds.push(track.id);
      }
    } else if (
      st.source === 'user-local' ||
      st.source === 'ai-imported' ||
      st.source === 'extracted-local' ||
      st.source === 'original-sound' ||
      st.source === 'acquired-open-licence'
    ) {
      const asset = params.userAudioAssets.find(a => a.id === st.trackId);
      if (!asset) {
        reasons.push(`Selected local audio "${st.title}" is missing from your local audio library.`);
      } else {
        const check = checkAudioRights(asset, 'userGeneratedExport', { regionCode });
        if (!check.allowed) reasons.push(check.reason || 'Rights confirmation required before export.');
        if (asset.licence.rights.modificationPermitted === false) {
          reasons.push(`"${asset.title}" carries a NoDerivatives restriction and cannot be modified or synced into an exported Wrapped video.`);
        }
        if (check.disclaimer) warnings.push(check.disclaimer);
        if (check.attributionNotice) attributions.push(check.attributionNotice);
        mix.soundtrack = {
          trackId: asset.id,
          source: asset.source,
          title: asset.title,
          trimStartSec: st.trimStartSec,
          trimEndSec: st.trimEndSec,
          startOffsetSec: st.startOffsetSec || 0,
          volume: st.volume,
          fadeInSec: st.fadeInSec,
          fadeOutSec: st.fadeOutSec,
          loop: st.loop,
          rights: asset.licence.rights,
          licenceId: asset.licence.licenceId,
          licenceExpiresAt: asset.licence.expiresAt,
          permittedTerritories: asset.licence.permittedTerritories,
        };
        if (check.allowed && asset.licence.rights.modificationPermitted !== false) verifiedAssetIds.push(asset.id);
      }
    } else {
      reasons.push('Discovery-only tracks (including YouTube previews) are not licensed for video export.');
    }

    if (st.narrationAssetId) {
      const narr = params.userAudioAssets.find(a => a.id === st.narrationAssetId);
      if (!narr) {
        reasons.push('Attached narration audio file could not be found in My Audio.');
      } else {
        const narrCheck = checkAudioRights(narr, 'userGeneratedExport', { regionCode });
        if (!narrCheck.allowed) reasons.push(narrCheck.reason || 'Narration audio requires rights confirmation.');
        mix.narration = {
          assetId: narr.id,
          title: narr.title,
          volume: st.narrationVolume,
          rights: narr.licence.rights,
        };
        if (narrCheck.allowed) verifiedAssetIds.push(narr.id);
      }
    }
  }

  // Collect scene sound cues from either scene.soundEffectId or soundtrack.sceneCues
  let cursorSec = 0;
  for (const scene of visibleScenes) {
    const cueFromSt = st?.sceneCues?.find(c => c.sceneId === scene.id);
    const sfxId = scene.soundEffectId || cueFromSt?.soundEffectId;
    if (sfxId) {
      const sfx = getSoundEffectById(sfxId);
      const userSfx = !sfx ? params.userAudioAssets.find(a => a.id === sfxId) : undefined;
      if (sfx) {
        const check = checkAudioRights(sfx, 'userGeneratedExport', { regionCode });
        if (!check.allowed) reasons.push(check.reason || 'Sound effect is not licensed for export.');
        mix.sceneCues.push({
          sceneId: scene.id,
          soundEffectId: sfx.id,
          startAtSec: cursorSec + (cueFromSt?.offsetSec || 0),
          volume: scene.soundEffectVolume ?? cueFromSt?.volume ?? 0.72,
          rights: sfx.licence.rights,
        });
        if (check.allowed) verifiedAssetIds.push(sfx.id);
      } else if (isFirstPartyBuiltInSound(sfxId)) {
        mix.sceneCues.push({
          sceneId: scene.id,
          soundEffectId: sfxId,
          startAtSec: cursorSec + (cueFromSt?.offsetSec || 0),
          volume: scene.soundEffectVolume ?? cueFromSt?.volume ?? 0.72,
          rights: {
            websitePlayback: true,
            audiovisualSync: true,
            download: true,
            socialSharing: true,
            userGeneratedExport: true,
            commercialUse: true,
            modificationPermitted: true,
            attributionRequired: false,
            commercialRestrictions: 'First-party procedurally generated audio owned locally in this workspace.',
            explicitContent: false,
            verificationStatus: 'verified',
            lifecycleState: 'approved',
          },
        });
        verifiedAssetIds.push(sfxId);
      } else if (userSfx) {
        const check = checkAudioRights(userSfx, 'userGeneratedExport', { regionCode });
        if (!check.allowed) reasons.push(check.reason || 'Custom sound effect requires rights confirmation.');
        mix.sceneCues.push({
          sceneId: scene.id,
          soundEffectId: userSfx.id,
          startAtSec: cursorSec + (cueFromSt?.offsetSec || 0),
          volume: scene.soundEffectVolume ?? cueFromSt?.volume ?? 0.72,
          rights: userSfx.licence.rights,
        });
        if (check.allowed) verifiedAssetIds.push(userSfx.id);
      } else {
        reasons.push(`Sound effect "${sfxId}" on scene "${scene.title}" is unavailable.`);
      }
    }
    cursorSec += Math.max(1, scene.durationSec || 4);
  }

  const request: AudioExportRequest = {
    projectId: params.project.id,
    projectTitle: params.project.title || 'Untitled Wrapped',
    regionCode,
    outputFormat: params.outputFormat,
    mix,
  };

  return {
    request,
    clientValidation: {
      allowed: reasons.length === 0,
      reasons,
      warnings,
      attributions: Array.from(new Set(attributions)),
      verifiedAssetIds: Array.from(new Set(verifiedAssetIds)),
    },
  };
}

export async function validateAudioExport(params: {
  project: WrappedProject;
  scenes: WrappedScene[];
  userAudioAssets: AudioAsset[];
  regionCode?: string;
  outputFormat: 'mp4' | 'webm';
  verifyWithServer?: boolean;
}): Promise<{ request: AudioExportRequest; validation: AudioExportValidationResult }> {
  const { request, clientValidation } = buildAudioExportRequest(params);
  if (!clientValidation.allowed) {
    return { request, validation: clientValidation };
  }
  if (params.verifyWithServer && typeof fetch !== 'undefined') {
    const serverVerdict = await verifyExportRightsOnServer(request);
    if (serverVerdict && !serverVerdict.allowed) {
      return { request, validation: serverVerdict };
    }
  }
  return { request, validation: clientValidation };
}

async function loadSoundtrackBlob(project: WrappedProject, userAudioAssets: AudioAsset[]): Promise<Blob | null> {
  const st = project.soundtrack;
  if (st) {
    if (st.source === 'licensed-catalogue') {
      const track = getLicensedTrackById(st.trackId);
      const preset = st.synthPresetId || track?.synthPresetId;
      if (preset && hasSynthPreset(preset)) {
        return getSynthesizedAudioBlob(preset);
      }
    }
    if (
      st.source === 'user-local' ||
      st.source === 'ai-imported' ||
      st.source === 'extracted-local' ||
      st.source === 'original-sound' ||
      st.source === 'acquired-open-licence'
    ) {
      const asset = userAudioAssets.find(a => a.id === st.trackId);
      const blobId = st.mediaBlobId || asset?.mediaBlobId;
      if (blobId) return await getMediaBlob(blobId);
    }
  }
  // Legacy v3.2.0 audioTrack fallback
  if (project.audioTrack && project.audioTrack.mode !== 'muted' && project.audioTrack.soundtrackMediaId) {
    return await getMediaBlob(project.audioTrack.soundtrackMediaId);
  }
  return null;
}

/**
 * Renders the verified soundtrack + optional narration + scene sound effects
 * into a single stereo 48 kHz AudioBuffer ready for AAC muxing inside mp4Renderer.ts.
 */
export async function renderVerifiedAudioMixBuffer(params: {
  project: WrappedProject;
  scenes: WrappedScene[];
  userAudioAssets: AudioAsset[];
  regionCode?: string;
  outputFormat: 'mp4' | 'webm';
}): Promise<AudioBuffer | null> {
  const { request, validation } = await validateAudioExport({
    ...params,
    verifyWithServer: true,
  });
  if (!validation.allowed) {
    throw new Error(validation.reasons[0] || 'Audio rights verification blocked this export.');
  }

  const extraLayers = params.project.audioLayers || [];
  const trackStates = params.project.timelineTracks || [];
  const isTrackMuted = (id: string) => trackStates.some(t => t.id === id && t.muted);

  const hasAnySound =
    (!isTrackMuted('music') && Boolean(request.mix.soundtrack)) ||
    (!isTrackMuted('narration') && Boolean(request.mix.narration)) ||
    (!isTrackMuted('sfx') && request.mix.sceneCues.length > 0) ||
    extraLayers.length > 0 ||
    (!isTrackMuted('music') && Boolean(params.project.audioTrack?.soundtrackMediaId && params.project.audioTrack.mode !== 'muted'));
  if (!hasAnySound) return null;

  const sampleRate = 48000;
  const totalDurationSec = request.mix.totalDurationSec;
  const totalSamples = Math.max(sampleRate, Math.ceil(totalDurationSec * sampleRate));
  const offline = new OfflineAudioContext(2, totalSamples, sampleRate);

  let scheduledAnything = false;
  const hasNarration = !isTrackMuted('narration') && (Boolean(request.mix.narration) || extraLayers.some(l => l.kind === 'narration'));

  // 1. Background Soundtrack (with start/end trim, loop, volume, fade-in/out, narration ducking)
  const stBlob = isTrackMuted('music') ? null : await loadSoundtrackBlob(params.project, params.userAudioAssets);
  if (stBlob) {
    try {
      const decoded = await offline.decodeAudioData(await stBlob.arrayBuffer());
      const st = params.project.soundtrack;
      const legacy = params.project.audioTrack;
      const rawStart = st ? Math.max(0, Math.min(decoded.duration - 0.2, st.trimStartSec || 0)) : 0;
      const rawEnd = st && st.trimEndSec > rawStart ? Math.min(decoded.duration, st.trimEndSec) : decoded.duration;
      const clipDuration = Math.max(0.25, rawEnd - rawStart);
      const shouldLoop = st ? st.loop !== false : true;
      const baseVol = st
        ? (hasNarration ? Math.min(st.volume, st.musicDuckingVolume) : st.volume)
        : (legacy?.soundtrackVolume ?? 0.65);
      const fadeIn = Math.max(0, Math.min(totalDurationSec / 2, st?.fadeInSec ?? legacy?.fadeInSec ?? 0));
      const fadeOut = Math.max(0, Math.min(totalDurationSec / 2, st?.fadeOutSec ?? legacy?.fadeOutSec ?? 0));

      const startOffsetSec = Math.max(0, Math.min(totalDurationSec - 0.5, st?.startOffsetSec || 0));
      const gain = offline.createGain();
      const clampedVol = Math.max(0.001, Math.min(1, baseVol));
      if (fadeIn > 0) {
        gain.gain.setValueAtTime(0.0001, startOffsetSec);
        gain.gain.linearRampToValueAtTime(clampedVol, Math.min(totalDurationSec, startOffsetSec + fadeIn));
      } else {
        gain.gain.setValueAtTime(clampedVol, startOffsetSec);
      }
      if (fadeOut > 0) {
        const fadeStart = Math.max(startOffsetSec + fadeIn, totalDurationSec - fadeOut);
        gain.gain.setValueAtTime(clampedVol, fadeStart);
        gain.gain.linearRampToValueAtTime(0.0001, totalDurationSec);
      }
      gain.connect(offline.destination);

      const maxLoopCount = Math.min(200, Math.ceil((totalDurationSec - startOffsetSec) / clipDuration));
      let offset = startOffsetSec;
      let loops = 0;
      while (offset < totalDurationSec && loops < maxLoopCount) {
        const src = offline.createBufferSource();
        src.buffer = decoded;
        src.connect(gain);
        const playLen = Math.min(clipDuration, totalDurationSec - offset);
        src.start(offset, rawStart, playLen);
        offset += clipDuration;
        loops += 1;
        if (!shouldLoop) break;
      }
      scheduledAnything = true;
    } catch {
      // If soundtrack fails to decode, continue cleanly so other layers or video still succeed
    }
  }

  // 2. Narration track (if attached & verified)
  if (!isTrackMuted('narration') && request.mix.narration) {
    const narrAsset = params.userAudioAssets.find(a => a.id === request.mix.narration?.assetId);
    if (narrAsset?.mediaBlobId) {
      const narrBlob = await getMediaBlob(narrAsset.mediaBlobId);
      if (narrBlob) {
        try {
          const decoded = await offline.decodeAudioData(await narrBlob.arrayBuffer());
          const src = offline.createBufferSource();
          src.buffer = decoded;
          const gain = offline.createGain();
          gain.gain.setValueAtTime(Math.max(0, Math.min(1, request.mix.narration.volume)), 0);
          src.connect(gain);
          gain.connect(offline.destination);
          src.start(0, 0, Math.min(decoded.duration, totalDurationSec));
          scheduledAnything = true;
        } catch {
          // ignore narration decode error
        }
      }
    }
  }

  // 3. Scene-specific sound effects (built-in original, procedural, ambient, or user-saved SFX)
  const decodedSfxCache = new Map<string, AudioBuffer>();
  if (!isTrackMuted('sfx')) {
    for (const cue of request.mix.sceneCues) {
      try {
        let decoded = decodedSfxCache.get(cue.soundEffectId);
        if (!decoded) {
          let blob = resolveBuiltInSfxBlob(cue.soundEffectId);
          if (!blob) {
            const userSfx = params.userAudioAssets.find(a => a.id === cue.soundEffectId);
            if (userSfx?.mediaBlobId) blob = await getMediaBlob(userSfx.mediaBlobId);
          }
          if (!blob) continue;
          decoded = await offline.decodeAudioData(await blob.arrayBuffer());
          decodedSfxCache.set(cue.soundEffectId, decoded);
        }
        const src = offline.createBufferSource();
        src.buffer = decoded;
        const gain = offline.createGain();
        gain.gain.setValueAtTime(Math.max(0, Math.min(1, cue.volume)), 0);
        src.connect(gain);
        gain.connect(offline.destination);
        src.start(Math.max(0, cue.startAtSec), 0, Math.min(decoded.duration, Math.max(0.1, totalDurationSec - cue.startAtSec)));
        scheduledAnything = true;
      } catch {
        // continue
      }
    }
  }

  // 4. Multitrack Audio Layers (ambient soundbeds, extra SFX, extra narration/voice-over)
  for (const layer of extraLayers) {
    if (layer.kind === 'music' && isTrackMuted('music')) continue;
    if ((layer.kind === 'sfx' || layer.kind === 'ambient') && isTrackMuted('sfx')) continue;
    if (layer.kind === 'narration' && isTrackMuted('narration')) continue;

    let blob: Blob | null = null;
    if (hasSynthPreset(layer.assetId)) {
      blob = getSynthesizedAudioBlob(layer.assetId);
    } else {
      blob = resolveBuiltInSfxBlob(layer.assetId);
      if (!blob) {
        const userAsset = params.userAudioAssets.find(a => a.id === layer.assetId);
        if (userAsset?.mediaBlobId) {
          blob = await getMediaBlob(userAsset.mediaBlobId);
        } else {
          blob = await getMediaBlob(layer.assetId);
        }
      }
    }
    if (!blob) continue;

    try {
      const decoded = await offline.decodeAudioData(await blob.arrayBuffer());
      const layerStart = Math.max(0, Math.min(totalDurationSec - 0.1, layer.startAtSec || 0));
      const clipDur = Math.max(0.2, Math.min(decoded.duration, layer.durationSec || decoded.duration));
      const shouldLoop = layer.kind === 'ambient' || layer.kind === 'music';
      const gain = offline.createGain();
      const targetVol = Math.max(0.001, Math.min(1, layer.volume));
      const fadeIn = Math.max(0, Math.min(clipDur / 2, layer.fadeInSec || 0));
      const fadeOut = Math.max(0, Math.min(clipDur / 2, layer.fadeOutSec || 0));
      if (fadeIn > 0) {
        gain.gain.setValueAtTime(0.0001, layerStart);
        gain.gain.linearRampToValueAtTime(targetVol, Math.min(totalDurationSec, layerStart + fadeIn));
      } else {
        gain.gain.setValueAtTime(targetVol, layerStart);
      }
      if (fadeOut > 0) {
        const endAt = shouldLoop ? totalDurationSec : Math.min(totalDurationSec, layerStart + clipDur);
        const fadeStart = Math.max(layerStart + fadeIn, endAt - fadeOut);
        gain.gain.setValueAtTime(targetVol, fadeStart);
        gain.gain.linearRampToValueAtTime(0.0001, endAt);
      }
      gain.connect(offline.destination);

      let cursor = layerStart;
      let loops = 0;
      while (cursor < totalDurationSec && loops < 120) {
        const src = offline.createBufferSource();
        src.buffer = decoded;
        src.connect(gain);
        src.start(cursor, 0, Math.min(clipDur, totalDurationSec - cursor));
        cursor += clipDur;
        loops += 1;
        if (!shouldLoop) break;
      }
      scheduledAnything = true;
    } catch {
      // continue cleanly
    }
  }

  if (!scheduledAnything) return null;
  return await offline.startRendering();
}
