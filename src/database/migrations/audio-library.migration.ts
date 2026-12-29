/**
 * Additive, non-destructive IndexedDB migration for the A Year of Us Sound Studio
 * audio stores inside the existing `ayou-media` database.
 *
 * Existing store preserved untouched:
 * - `assets` (keyPath: `id`) — photos, videos, and local audio blobs
 *
 * Additive stores introduced at DB version 2:
 * - `audioAssets`            — structured My Audio & acquired audio metadata records
 * - `audioCollections`       — user audio collections
 * - `audioFavourites`        — starred audio IDs across providers
 * - `audioProjectReferences` — Wrapped project audio track references
 * - `audioAttributions`      — immutable provenance & licence snapshots
 * - `audioImportJobs`        — transactional import journal for rollback safety
 */

export const AUDIO_MEDIA_DB_NAME = 'ayou-media';
export const AUDIO_MEDIA_DB_VERSION = 2;

export const AUDIO_DB_STORES = {
  mediaAssets: 'assets',
  audioAssets: 'audioAssets',
  audioCollections: 'audioCollections',
  audioFavourites: 'audioFavourites',
  audioProjectReferences: 'audioProjectReferences',
  audioAttributions: 'audioAttributions',
  audioImportJobs: 'audioImportJobs',
} as const;

export type AudioDbStoreName = (typeof AUDIO_DB_STORES)[keyof typeof AUDIO_DB_STORES];

export function applyAudioLibraryMigration(db: IDBDatabase): void {
  // Always ensure legacy store remains intact without deleting or altering prior records
  if (!db.objectStoreNames.contains(AUDIO_DB_STORES.mediaAssets)) {
    db.createObjectStore(AUDIO_DB_STORES.mediaAssets, { keyPath: 'id' });
  }

  if (!db.objectStoreNames.contains(AUDIO_DB_STORES.audioAssets)) {
    const store = db.createObjectStore(AUDIO_DB_STORES.audioAssets, { keyPath: 'id' });
    store.createIndex('provider', 'provider', { unique: false });
    store.createIndex('category', 'category', { unique: false });
    store.createIndex('checksum', 'checksum', { unique: false });
    store.createIndex('importedAt', 'importedAt', { unique: false });
  }

  if (!db.objectStoreNames.contains(AUDIO_DB_STORES.audioCollections)) {
    const store = db.createObjectStore(AUDIO_DB_STORES.audioCollections, { keyPath: 'id' });
    store.createIndex('updatedAt', 'updatedAt', { unique: false });
  }

  if (!db.objectStoreNames.contains(AUDIO_DB_STORES.audioFavourites)) {
    const store = db.createObjectStore(AUDIO_DB_STORES.audioFavourites, { keyPath: 'id' });
    store.createIndex('provider', 'provider', { unique: false });
  }

  if (!db.objectStoreNames.contains(AUDIO_DB_STORES.audioProjectReferences)) {
    const store = db.createObjectStore(AUDIO_DB_STORES.audioProjectReferences, { keyPath: 'id' });
    store.createIndex('projectId', 'projectId', { unique: false });
    store.createIndex('assetId', 'assetId', { unique: false });
  }

  if (!db.objectStoreNames.contains(AUDIO_DB_STORES.audioAttributions)) {
    const store = db.createObjectStore(AUDIO_DB_STORES.audioAttributions, { keyPath: 'id' });
    store.createIndex('assetId', 'assetId', { unique: false });
  }

  if (!db.objectStoreNames.contains(AUDIO_DB_STORES.audioImportJobs)) {
    const store = db.createObjectStore(AUDIO_DB_STORES.audioImportJobs, { keyPath: 'id' });
    store.createIndex('status', 'status', { unique: false });
  }
}

export function listExpectedAudioStoreNames(): string[] {
  return Object.values(AUDIO_DB_STORES);
}
