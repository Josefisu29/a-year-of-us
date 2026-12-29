import type { AudioAsset, AudioCollection, SoundStudioState } from '../../types/soundStudio';
import type { WrappedProject } from '../../data/seed';
import type { AudioCategory } from '../../audio/contracts/audio.types';
import { deleteMediaBlob, saveMediaBlob } from '../mediaStore';
import { buildUserAudioLicence, createUserAudioAssetRecord, extractAudioMetadata, validateAudioUpload } from './audioMetadataService';
import { createAiImportedAudioAsset } from './aiMusicProvider';
import { createExtractedAudioAsset } from './localVideoAudioExtractor';
import { importLocalAudioAsset } from '../../audio/services/audio-import.service';
import { normalizeAudioTags } from '../../audio/services/audio-metadata.service';
import { deleteStoredAudioAssetRecord } from '../../audio/services/audio-storage.service';
import {
  buildAmbientSoundscapeBlob,
  buildProceduralSfxBlob,
  createProceduralSfxAudioAsset,
  type AmbientSoundscapeConfig,
  type ProceduralSfxConfig,
} from './proceduralSfxGenerator';

const DEFAULT_COLLECTION_SPECS: Array<{ id: string; name: string; description: string; starterItems: string[] }> = [
  { id: 'col-favourites', name: 'My Favourite Sounds', description: 'Quick access to your starred tracks and effects.', starterItems: [] },
  { id: 'col-family', name: 'Family Memories', description: 'Warm acoustics and gentle chimes for family stories.', starterItems: ['lic-sunday-veranda', 'lic-palm-wine-echoes', 'sfx-ambient-hearth'] },
  { id: 'col-friends', name: 'Friends', description: 'Sunlit, upbeat grooves for best friends and circles.', starterItems: ['lic-best-friends-roadtrip', 'lic-lagos-sunset', 'sfx-short-theme-lagos'] },
  { id: 'col-romantic', name: 'Romantic Moments', description: 'Intimate piano and soft blooms for partner stories.', starterItems: ['lic-candlelight-vows', 'sfx-emotional-riser'] },
  { id: 'col-celebration', name: 'Celebration', description: 'Festive chimes and uplifting beats for milestones.', starterItems: ['lic-midnight-confetti', 'sfx-celebration-sparkle', 'sfx-birthday-chime'] },
  { id: 'col-gratitude', name: 'Gratitude', description: 'Sincere accompaniment for thank-you notes and letters.', starterItems: ['lic-quiet-gratitude', 'lic-golden-december', 'sfx-gratitude-bloom'] },
  { id: 'col-new-year', name: 'New Year', description: 'Hopeful overtures and countdown swells.', starterItems: ['lic-first-light-toast', 'lic-new-chapter-overture', 'sfx-new-year-swell'] },
  { id: 'col-cinematic', name: 'Cinematic Stories', description: 'Widescreen strings and chapter transitions.', starterItems: ['lic-velvet-horizon', 'lic-letters-by-window', 'sfx-cinematic-whoosh'] },
  { id: 'col-nigeria', name: 'Nigerian Vibes', description: 'Afro-acoustic, highlife warmth, and Lagos studio grooves.', starterItems: ['lic-lagos-sunset', 'lic-palm-wine-echoes', 'lic-first-light-toast', 'sfx-short-theme-lagos'] },
  { id: 'col-international', name: 'International Sounds', description: 'Lo-fi keys, ambient strings, and editorial piano.', starterItems: ['lic-polaroid-morning', 'lic-still-waters', 'lic-golden-december'] },
];

export function createDefaultSoundStudioState(): SoundStudioState {
  const now = new Date().toISOString();
  return {
    favouriteIds: ['lic-golden-december', 'lic-lagos-sunset'],
    collections: DEFAULT_COLLECTION_SPECS.map(spec => ({
      id: spec.id,
      name: spec.name,
      description: spec.description,
      itemIds: [...spec.starterItems],
      isDefault: true,
      createdAt: now,
      updatedAt: now,
    })),
    userAudioAssets: [],
    recentPreviewVideoIds: [],
    preferredRegion: 'NG',
    rightsAuditLog: [],
  };
}

export function ensureSoundStudioState(existing?: SoundStudioState): SoundStudioState {
  if (!existing) return createDefaultSoundStudioState();
  const base = createDefaultSoundStudioState();
  const existingCols = existing.collections || [];
  const mergedCols: AudioCollection[] = existingCols.length > 0 ? existingCols : base.collections;
  return {
    favouriteIds: Array.isArray(existing.favouriteIds) ? existing.favouriteIds : [],
    collections: mergedCols,
    userAudioAssets: Array.isArray(existing.userAudioAssets)
      ? existing.userAudioAssets.map(asset => ({
          ...asset,
          licence: asset.licence || buildUserAudioLicence(asset.id, asset.title, Boolean(asset.userRightsConfirmed)),
        }))
      : [],
    recentPreviewVideoIds: Array.isArray(existing.recentPreviewVideoIds) ? existing.recentPreviewVideoIds : [],
    preferredRegion: existing.preferredRegion || 'NG',
    rightsAuditLog: Array.isArray(existing.rightsAuditLog) ? existing.rightsAuditLog.slice(0, 120) : [],
    ...(existing.onboarding ? { onboarding: existing.onboarding } : {}),
  };
}

export function toggleFavouriteItem(state: SoundStudioState, itemId: string): SoundStudioState {
  const exists = state.favouriteIds.includes(itemId);
  const favouriteIds = exists
    ? state.favouriteIds.filter(id => id !== itemId)
    : [itemId, ...state.favouriteIds];
  return { ...state, favouriteIds };
}

export function toggleItemInCollection(state: SoundStudioState, collectionId: string, itemId: string): SoundStudioState {
  const now = new Date().toISOString();
  return {
    ...state,
    collections: state.collections.map(col => {
      if (col.id !== collectionId) return col;
      const has = col.itemIds.includes(itemId);
      return {
        ...col,
        itemIds: has ? col.itemIds.filter(id => id !== itemId) : [...col.itemIds, itemId],
        updatedAt: now,
      };
    }),
  };
}

export function createCustomCollection(state: SoundStudioState, name: string, description = ''): SoundStudioState {
  const cleanName = name.trim().slice(0, 80);
  if (!cleanName) return state;
  const now = new Date().toISOString();
  const col: AudioCollection = {
    id: `col-${crypto.randomUUID().slice(0, 8)}`,
    name: cleanName,
    description: description.trim().slice(0, 220) || 'Personal audio collection',
    itemIds: [],
    isDefault: false,
    createdAt: now,
    updatedAt: now,
  };
  return { ...state, collections: [col, ...state.collections] };
}

export function deleteCustomCollection(state: SoundStudioState, collectionId: string): SoundStudioState {
  return {
    ...state,
    collections: state.collections.filter(col => col.isDefault || col.id !== collectionId),
  };
}

export function updateUserAudioRights(state: SoundStudioState, assetId: string, confirmed: boolean): SoundStudioState {
  const now = new Date().toISOString();
  return {
    ...state,
    userAudioAssets: state.userAudioAssets.map(asset => {
      if (asset.id !== assetId) return asset;
      return {
        ...asset,
        userRightsConfirmed: confirmed,
        userRightsConfirmedAt: confirmed ? now : undefined,
        licence: {
          ...(asset.licence || buildUserAudioLicence(asset.id, asset.title, confirmed)),
          rights: {
            ...(asset.licence || buildUserAudioLicence(asset.id, asset.title, confirmed)).rights,
            audiovisualSync: confirmed,
            socialSharing: confirmed,
            userGeneratedExport: confirmed,
            verificationStatus: confirmed ? 'user-declared' : 'pending',
            lifecycleState: confirmed ? 'approved' : 'pending',
          },
        },
      };
    }),
  };
}

export function updateUserAudioMetadata(
  state: SoundStudioState,
  assetId: string,
  updates: {
    title?: string;
    artist?: string;
    category?: AudioCategory | string;
    tags?: string[] | string;
    notes?: string;
  }
): SoundStudioState {
  return {
    ...state,
    userAudioAssets: state.userAudioAssets.map(asset => {
      if (asset.id !== assetId) return asset;
      const nextTitle = updates.title !== undefined ? updates.title.trim().slice(0, 120) || asset.title : asset.title;
      const nextArtist = updates.artist !== undefined ? updates.artist.trim().slice(0, 100) || asset.artist : asset.artist;
      const nextCategory = updates.category !== undefined ? String(updates.category).trim().slice(0, 48) || asset.category : asset.category;
      const nextTags = updates.tags !== undefined ? normalizeAudioTags(updates.tags) : asset.tags;
      const nextNotes = updates.notes !== undefined ? updates.notes.trim().slice(0, 300) : asset.notes;
      return {
        ...asset,
        title: nextTitle,
        artist: nextArtist,
        category: nextCategory,
        tags: nextTags,
        notes: nextNotes,
      };
    }),
  };
}

export async function importUserAudioFile(params: {
  file: File;
  title?: string;
  artist?: string;
  category?: AudioCategory;
  tags?: string[] | string;
  userRightsConfirmed: boolean;
  notes?: string;
  existingAssets?: AudioAsset[];
  allowDuplicate?: boolean;
}): Promise<AudioAsset> {
  const result = await importLocalAudioAsset({
    file: params.file,
    title: params.title,
    artist: params.artist,
    category: params.category,
    tags: params.tags,
    userRightsConfirmed: params.userRightsConfirmed,
    notes: params.notes,
    existingAssets: params.existingAssets,
    allowDuplicate: params.allowDuplicate,
  });
  return result.asset;
}

export async function importAiGeneratedAudioFile(params: {
  file: File;
  title?: string;
  generationModel?: string;
  generationDate?: string;
  generationProvider?: string;
  generationTermsUrl?: string;
  commercialAuthorised: boolean;
  userRightsConfirmed: boolean;
  notes?: string;
}): Promise<AudioAsset> {
  const check = await validateAudioUpload(params.file);
  if (!check.valid) {
    throw new Error(check.error || 'Could not validate this AI-generated audio file.');
  }
  const meta = await extractAudioMetadata(params.file);
  const id = `aiaudio-${crypto.randomUUID().slice(0, 10)}`;
  const mediaBlobId = `soundblob-${id}`;
  await saveMediaBlob(mediaBlobId, params.file);

  return createAiImportedAudioAsset({
    id,
    mediaBlobId,
    fileName: params.file.name,
    title: params.title,
    mimeType: check.mimeType,
    sizeBytes: params.file.size,
    durationSec: meta.durationSec,
    sampleRate: meta.sampleRate,
    channels: meta.channels,
    generationModel: params.generationModel,
    generationDate: params.generationDate,
    generationProvider: params.generationProvider,
    generationTermsUrl: params.generationTermsUrl,
    commercialAuthorised: params.commercialAuthorised,
    userRightsConfirmed: params.userRightsConfirmed,
    notes: params.notes,
  });
}

export async function saveExtractedVideoAudio(params: {
  blob: Blob;
  sourceVideoName: string;
  outputFileName: string;
  mimeType: string;
  durationSec: number;
  sampleRate?: number;
  channels?: number;
  engineUsed: 'browser-web-audio-worker' | 'local-ffmpeg';
  userRightsConfirmed: boolean;
}): Promise<AudioAsset> {
  const id = `extaudio-${crypto.randomUUID().slice(0, 10)}`;
  const mediaBlobId = `soundblob-${id}`;
  await saveMediaBlob(mediaBlobId, params.blob);

  return createExtractedAudioAsset({
    id,
    mediaBlobId,
    sourceVideoName: params.sourceVideoName,
    outputFileName: params.outputFileName,
    mimeType: params.mimeType,
    sizeBytes: params.blob.size,
    durationSec: params.durationSec,
    sampleRate: params.sampleRate,
    channels: params.channels,
    engineUsed: params.engineUsed,
    userRightsConfirmed: params.userRightsConfirmed,
  });
}

export async function saveProceduralSfxAsset(config: ProceduralSfxConfig): Promise<AudioAsset> {
  const { blob, durationSec } = buildProceduralSfxBlob(config);
  const id = `procsfx-${crypto.randomUUID().slice(0, 10)}`;
  const mediaBlobId = `soundblob-${id}`;
  await saveMediaBlob(mediaBlobId, blob);

  return createProceduralSfxAudioAsset({
    id,
    mediaBlobId,
    config: { ...config, durationSec },
    sizeBytes: blob.size,
  });
}

export async function saveAmbientSoundscapeAsset(config: AmbientSoundscapeConfig): Promise<AudioAsset> {
  const { blob, durationSec, sampleRate } = buildAmbientSoundscapeBlob(config);
  const id = `ambscape-${crypto.randomUUID().slice(0, 10)}`;
  const mediaBlobId = `soundblob-${id}`;
  await saveMediaBlob(mediaBlobId, blob);
  const base = createProceduralSfxAudioAsset({
    id,
    mediaBlobId,
    config: {
      kind: 'gentle-atmosphere',
      title: config.title || `Ambient Loop (${durationSec}s)`,
      durationSec: Math.min(12, durationSec),
      intensity: config.intensity,
      volume: config.volume,
    },
    sizeBytes: blob.size,
  });
  return {
    ...base,
    durationSec,
    sampleRate,
    originLabel: 'Seamless Ambient Soundscape',
    notes: `Ambient Loop: ${config.kind} · ${durationSec}s seamless circular crossfade`,
  };
}

export async function saveTrimmedAudioAsset(params: {
  blob: Blob;
  title: string;
  sourceLabel: string;
  durationSec: number;
  sampleRate?: number;
  channels?: number;
  userRightsConfirmed: boolean;
}): Promise<AudioAsset> {
  const id = `edited-${crypto.randomUUID().slice(0, 10)}`;
  const mediaBlobId = `soundblob-${id}`;
  await saveMediaBlob(mediaBlobId, params.blob);
  const safeSlug = params.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50) || 'edited-audio';
  return createUserAudioAssetRecord({
    id,
    mediaBlobId,
    fileName: `${safeSlug}.wav`,
    title: params.title,
    artist: `Audio Studio Edit · ${params.sourceLabel}`,
    mimeType: 'audio/wav',
    sizeBytes: params.blob.size,
    durationSec: params.durationSec,
    sampleRate: params.sampleRate ?? 44100,
    channels: params.channels ?? 2,
    userRightsConfirmed: params.userRightsConfirmed,
    notes: `Trimmed & exported in A Year of Us Audio Studio (${params.sourceLabel})`,
  });
}

export function findWrappedProjectsUsingAudio(assetId: string, projects: WrappedProject[]): WrappedProject[] {
  return projects.filter(p =>
    p.soundtrack?.trackId === assetId ||
    p.soundtrack?.narrationAssetId === assetId ||
    p.audioTrack?.soundtrackMediaId === assetId
  );
}

export async function removeUserAudioAsset(
  state: SoundStudioState,
  assetId: string,
  projects: WrappedProject[]
): Promise<{ nextState: SoundStudioState; blockedBy?: string[] }> {
  const inUse = findWrappedProjectsUsingAudio(assetId, projects);
  if (inUse.length > 0) {
    return {
      nextState: state,
      blockedBy: inUse.map(p => p.title || 'Untitled Wrapped'),
    };
  }
  const asset = state.userAudioAssets.find(a => a.id === assetId);
  if (asset?.mediaBlobId) {
    await deleteMediaBlob(asset.mediaBlobId).catch(() => {});
  }
  await deleteStoredAudioAssetRecord(assetId).catch(() => {});
  return {
    nextState: {
      ...state,
      favouriteIds: state.favouriteIds.filter(id => id !== assetId),
      collections: state.collections.map(col => ({
        ...col,
        itemIds: col.itemIds.filter(id => id !== assetId),
      })),
      userAudioAssets: state.userAudioAssets.filter(a => a.id !== assetId),
    },
  };
}

export function recordAcquiredAudioInState(
  state: SoundStudioState,
  asset: AudioAsset,
  auditRecord: NonNullable<SoundStudioState['rightsAuditLog']>[number]
): SoundStudioState {
  const alreadyPresent = state.userAudioAssets.some(a => a.id === asset.id);
  return {
    ...state,
    userAudioAssets: alreadyPresent ? state.userAudioAssets : [asset, ...state.userAudioAssets],
    rightsAuditLog: [auditRecord, ...(state.rightsAuditLog || [])].slice(0, 120),
  };
}

export function appendRightsAuditLog(
  state: SoundStudioState,
  auditRecord: NonNullable<SoundStudioState['rightsAuditLog']>[number]
): SoundStudioState {
  return {
    ...state,
    rightsAuditLog: [auditRecord, ...(state.rightsAuditLog || [])].slice(0, 120),
  };
}
