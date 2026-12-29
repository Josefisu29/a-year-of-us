import type { AudioAsset } from '../../types/soundStudio';
import type { AudioCategory, StoredAudioAsset } from '../contracts/audio.types';
import { createUserAudioAssetRecord } from '../../lib/sound/audioMetadataService';
import { saveMediaBlob } from '../../lib/mediaStore';
import {
  checkStorageHeadroomForImport,
  findStoredAudioByChecksum,
  saveStoredAudioWithRollback,
} from './audio-storage.service';
import { computeBlobSha256Hex, validateLocalAudioFile } from './audio-validation.service';
import { normalizeAudioTags, probeAudioFileMetadata } from './audio-metadata.service';

export interface LocalAudioImportOptions {
  file: File;
  title?: string;
  artist?: string;
  category?: AudioCategory;
  tags?: string[] | string;
  userRightsConfirmed: boolean;
  notes?: string;
  existingAssets?: AudioAsset[];
  allowDuplicate?: boolean;
  maxBytes?: number;
}

export interface LocalAudioImportResult {
  asset: AudioAsset;
  storedRecord?: StoredAudioAsset;
  warning?: string;
  duplicateOfId?: string;
}

function toStoredAudioAsset(asset: AudioAsset, checksum: string, category: AudioCategory, tags: string[]): StoredAudioAsset {
  const now = new Date().toISOString();
  return {
    id: asset.id,
    mediaBlobId: asset.mediaBlobId,
    title: asset.title,
    creator: asset.artist,
    fileName: asset.fileName,
    mimeType: asset.mimeType,
    sizeBytes: asset.sizeBytes,
    durationSeconds: asset.durationSec,
    sampleRate: asset.sampleRate,
    channels: asset.channels,
    checksumSha256: checksum,
    category,
    tags,
    sourceType: asset.source === 'acquired-open-licence' ? 'acquired-open-licence' : 'user-local',
    providerId: 'local',
    licence: {
      identifier: asset.userRightsConfirmed ? 'user-declared' : 'unknown',
      name: asset.licence.licenceName || 'User Personal Audio',
      category: asset.userRightsConfirmed ? 'user-declared' : 'unknown',
      summary: asset.licence.summary,
      attributionRequired: false,
      compositionRights: {
        status: asset.userRightsConfirmed ? 'user-declared' : 'pending-review',
        note: 'User-declared permission for personal storytelling use.',
      },
      recordingRights: {
        status: asset.userRightsConfirmed ? 'user-declared' : 'pending-review',
        note: 'User-declared permission for personal storytelling use.',
      },
    },
    rightsStatus: asset.userRightsConfirmed ? 'user-declared' : 'pending-review',
    userRightsConfirmed: asset.userRightsConfirmed,
    userRightsConfirmedAt: asset.userRightsConfirmedAt,
    privateLocalOnly: true,
    notes: asset.notes,
    createdAt: asset.createdAt || now,
    updatedAt: now,
  };
}

export async function importLocalAudioAsset(
  options: LocalAudioImportOptions
): Promise<LocalAudioImportResult> {
  const validation = await validateLocalAudioFile(options.file, { maxBytes: options.maxBytes });
  if (!validation.valid) {
    throw new Error(validation.error || 'Could not validate this audio file.');
  }

  const headroom = await checkStorageHeadroomForImport(options.file.size);
  if (!headroom.ok) {
    throw new Error(headroom.reason || 'Insufficient browser storage available for this audio file.');
  }

  const checksum = await computeBlobSha256Hex(options.file);

  if (!options.allowDuplicate) {
    const existingInState = options.existingAssets?.find(
      item => item.fileSha256 && item.fileSha256 === checksum
    );
    if (existingInState) {
      throw new Error(
        `This exact audio file is already in My Audio as "${existingInState.title}".`
      );
    }
    const existingInDb = await findStoredAudioByChecksum(checksum).catch(() => null);
    if (existingInDb && (!options.existingAssets || options.existingAssets.some(a => a.id === existingInDb.id))) {
      throw new Error(
        `This exact audio file is already stored locally as "${existingInDb.title}".`
      );
    }
  }

  const meta = await probeAudioFileMetadata(options.file, validation.mimeType);
  const id = `uaudio-${crypto.randomUUID().slice(0, 10)}`;
  const mediaBlobId = `soundblob-${id}`;
  const category: AudioCategory = options.category || 'my-audio';
  const tags = normalizeAudioTags(options.tags);

  const asset = createUserAudioAssetRecord({
    id,
    mediaBlobId,
    fileName: options.file.name,
    title: options.title,
    artist: options.artist,
    mimeType: validation.mimeType,
    sizeBytes: options.file.size,
    durationSec: meta.durationSec,
    sampleRate: meta.sampleRate,
    channels: meta.channels,
    userRightsConfirmed: options.userRightsConfirmed,
    fileSha256: checksum,
    category,
    tags,
    notes: options.notes,
  });

  const storedRecord = toStoredAudioAsset(asset, checksum, category, tags);

  if (typeof window !== 'undefined' && 'indexedDB' in window) {
    await saveStoredAudioWithRollback(storedRecord, options.file);
  } else {
    await saveMediaBlob(mediaBlobId, options.file);
  }

  return {
    asset,
    storedRecord,
    warning: validation.warning,
  };
}
