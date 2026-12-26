import type { AudioAsset, AudioCollection, SoundStudioState } from '../../types/soundStudio';
import type { WrappedProject } from '../../data/seed';
import { deleteMediaBlob, saveMediaBlob } from '../mediaStore';
import { buildUserAudioLicence, createUserAudioAssetRecord, extractAudioMetadata, validateAudioUpload } from './audioMetadataService';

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
        licence: buildUserAudioLicence(asset.id, asset.title, confirmed),
      };
    }),
  };
}

export async function importUserAudioFile(params: {
  file: File;
  title?: string;
  artist?: string;
  userRightsConfirmed: boolean;
  notes?: string;
}): Promise<AudioAsset> {
  const check = await validateAudioUpload(params.file);
  if (!check.valid) {
    throw new Error(check.error || 'Could not validate this audio file.');
  }
  const meta = await extractAudioMetadata(params.file);
  const id = `uaudio-${crypto.randomUUID().slice(0, 10)}`;
  const mediaBlobId = `soundblob-${id}`;
  await saveMediaBlob(mediaBlobId, params.file);

  return createUserAudioAssetRecord({
    id,
    mediaBlobId,
    fileName: params.file.name,
    title: params.title,
    artist: params.artist,
    mimeType: check.mimeType,
    sizeBytes: params.file.size,
    durationSec: meta.durationSec,
    sampleRate: meta.sampleRate,
    channels: meta.channels,
    userRightsConfirmed: params.userRightsConfirmed,
    notes: params.notes,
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
