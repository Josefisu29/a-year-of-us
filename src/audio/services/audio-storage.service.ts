import type {
  AudioCollectionRecord,
  AudioFavouriteRecord,
  AudioImportJob,
  AudioStorageQuotaStatus,
  StoredAudioAsset,
} from '../contracts/audio.types';
import type { AudioProjectReferenceRecord } from '../contracts/audio-project.types';
import type { AttributionReportEntry } from '../contracts/licence.types';
import {
  AUDIO_DB_STORES,
  AUDIO_MEDIA_DB_NAME,
  AUDIO_MEDIA_DB_VERSION,
  applyAudioLibraryMigration,
} from '../../database/migrations/audio-library.migration';
import { deleteMediaBlob, getMediaBlob, saveMediaBlob } from '../../lib/mediaStore';

const LOW_STORAGE_RATIO = 0.8;
const CRITICAL_STORAGE_RATIO = 0.92;
const MIN_FREE_HEADROOM_BYTES = 15 * 1024 * 1024; // 15 MB safety buffer

let audioDbPromise: Promise<IDBDatabase> | null = null;

function openAudioDatabase(): Promise<IDBDatabase> {
  if (audioDbPromise) return audioDbPromise;
  audioDbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      audioDbPromise = null;
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const request = indexedDB.open(AUDIO_MEDIA_DB_NAME, AUDIO_MEDIA_DB_VERSION);
    request.onupgradeneeded = () => {
      applyAudioLibraryMigration(request.result);
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => { audioDbPromise = null; };
      db.onversionchange = () => {
        try { db.close(); } catch { /* ignore */ }
        audioDbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      audioDbPromise = null;
      reject(request.error || new Error('Could not open the local audio database.'));
    };
    request.onblocked = () => {
      audioDbPromise = null;
      reject(new Error('Audio storage is being upgraded in another tab. Close other tabs and retry.'));
    };
  });
  return audioDbPromise;
}

async function runRead<T>(storeName: string, runner: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openAudioDatabase();
  return await new Promise<T>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = runner(tx.objectStore(storeName));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error(`Failed reading ${storeName}.`));
    tx.onabort = () => reject(tx.error || new Error(`Read transaction aborted on ${storeName}.`));
  });
}

async function runWrite(storeName: string, runner: (store: IDBObjectStore) => void): Promise<void> {
  const db = await openAudioDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    runner(tx.objectStore(storeName));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error(`Failed writing ${storeName}.`));
    tx.onabort = () => reject(tx.error || new Error(`Write transaction aborted on ${storeName}.`));
  });
}

export function isAudioIndexedDbAvailable(): boolean {
  return typeof window !== 'undefined' && 'indexedDB' in window;
}

export async function listStoredAudioAssets(): Promise<StoredAudioAsset[]> {
  if (!isAudioIndexedDbAvailable()) return [];
  try {
    const items = await runRead<StoredAudioAsset[]>(AUDIO_DB_STORES.audioAssets, store => store.getAll());
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

export async function getStoredAudioAsset(id: string): Promise<StoredAudioAsset | null> {
  if (!isAudioIndexedDbAvailable()) return null;
  try {
    const item = await runRead<StoredAudioAsset | undefined>(AUDIO_DB_STORES.audioAssets, store => store.get(id));
    return item ?? null;
  } catch {
    return null;
  }
}

export async function findStoredAudioByChecksum(checksum: string): Promise<StoredAudioAsset | null> {
  if (!checksum || !isAudioIndexedDbAvailable()) return null;
  try {
    const db = await openAudioDatabase();
    return await new Promise<StoredAudioAsset | null>((resolve, reject) => {
      const tx = db.transaction(AUDIO_DB_STORES.audioAssets, 'readonly');
      const index = tx.objectStore(AUDIO_DB_STORES.audioAssets).index('checksum');
      const req = index.get(checksum);
      req.onsuccess = () => resolve((req.result as StoredAudioAsset | undefined) ?? null);
      req.onerror = () => reject(req.error || new Error('Checksum lookup failed.'));
    });
  } catch {
    return null;
  }
}

/**
 * Transaction-safe import write with explicit rollback if saving the blob or
 * metadata record fails mid-operation so interrupted imports never leave
 * orphaned records or half-written entries.
 */
export async function saveStoredAudioWithRollback(
  asset: StoredAudioAsset,
  blob: Blob,
  attribution?: AttributionReportEntry
): Promise<AudioImportJob> {
  const job: AudioImportJob = {
    id: `imp-${crypto.randomUUID().slice(0, 10)}`,
    fileName: asset.fileName,
    fileSizeBytes: asset.sizeBytes,
    provider: asset.providerId,
    status: 'saving',
    assetId: asset.id,
    mediaBlobId: asset.mediaBlobId,
    startedAt: new Date().toISOString(),
  };

  if (isAudioIndexedDbAvailable()) {
    await runWrite(AUDIO_DB_STORES.audioImportJobs, store => store.put(job)).catch(() => {});
  }

  let blobSaved = false;
  try {
    await saveMediaBlob(asset.mediaBlobId, blob);
    blobSaved = true;

    if (isAudioIndexedDbAvailable()) {
      const metadataOnly: StoredAudioAsset = { ...asset, blob: undefined };
      const db = await openAudioDatabase();
      const storeNames: string[] = [AUDIO_DB_STORES.audioAssets, AUDIO_DB_STORES.audioImportJobs];
      if (attribution) storeNames.push(AUDIO_DB_STORES.audioAttributions);

      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(storeNames, 'readwrite');
        tx.objectStore(AUDIO_DB_STORES.audioAssets).put(metadataOnly);
        if (attribution) {
          tx.objectStore(AUDIO_DB_STORES.audioAttributions).put({
            id: `attr-${asset.id}`,
            ...attribution,
          });
        }
        job.status = 'completed';
        job.finishedAt = new Date().toISOString();
        tx.objectStore(AUDIO_DB_STORES.audioImportJobs).put(job);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('Could not commit audio metadata record.'));
        tx.onabort = () => reject(tx.error || new Error('Audio import transaction was aborted.'));
      });
    } else {
      job.status = 'completed';
      job.finishedAt = new Date().toISOString();
    }

    return job;
  } catch (error) {
    if (blobSaved) {
      await deleteMediaBlob(asset.mediaBlobId).catch(() => {});
    }
    job.status = 'rolled-back';
    job.error = error instanceof Error ? error.message : 'Audio import failed and was rolled back.';
    job.finishedAt = new Date().toISOString();
    if (isAudioIndexedDbAvailable()) {
      await runWrite(AUDIO_DB_STORES.audioImportJobs, store => store.put(job)).catch(() => {});
    }
    throw error;
  }
}

export async function updateStoredAudioAsset(asset: StoredAudioAsset): Promise<void> {
  if (!isAudioIndexedDbAvailable()) return;
  const metadataOnly: StoredAudioAsset = { ...asset, blob: undefined };
  await runWrite(AUDIO_DB_STORES.audioAssets, store => store.put(metadataOnly));
}

export async function deleteStoredAudioAsset(id: string, mediaBlobId?: string): Promise<void> {
  if (mediaBlobId) {
    await deleteMediaBlob(mediaBlobId).catch(() => {});
  }
  if (!isAudioIndexedDbAvailable()) return;
  const db = await openAudioDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      [AUDIO_DB_STORES.audioAssets, AUDIO_DB_STORES.audioFavourites, AUDIO_DB_STORES.audioAttributions],
      'readwrite'
    );
    tx.objectStore(AUDIO_DB_STORES.audioAssets).delete(id);
    tx.objectStore(AUDIO_DB_STORES.audioFavourites).delete(id);
    tx.objectStore(AUDIO_DB_STORES.audioAttributions).delete(`attr-${id}`);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed deleting audio metadata.'));
    tx.onabort = () => reject(tx.error || new Error('Delete transaction aborted.'));
  });
}

export const deleteStoredAudioAssetRecord = deleteStoredAudioAsset;

export async function verifyAudioBlobExists(mediaBlobId: string): Promise<boolean> {
  if (!mediaBlobId || !isAudioIndexedDbAvailable()) return false;
  try {
    const blob = await getMediaBlob(mediaBlobId);
    return Boolean(blob && blob.size > 0);
  } catch {
    return false;
  }
}

export async function syncAudioCollectionsToDb(collections: AudioCollectionRecord[]): Promise<void> {
  if (!isAudioIndexedDbAvailable()) return;
  await runWrite(AUDIO_DB_STORES.audioCollections, store => {
    store.clear();
    for (const col of collections) store.put(col);
  }).catch(() => {});
}

export async function syncAudioFavouritesToDb(favourites: AudioFavouriteRecord[]): Promise<void> {
  if (!isAudioIndexedDbAvailable()) return;
  await runWrite(AUDIO_DB_STORES.audioFavourites, store => {
    store.clear();
    for (const fav of favourites) store.put(fav);
  }).catch(() => {});
}

export async function syncProjectAudioReferences(
  projectId: string,
  references: AudioProjectReferenceRecord[]
): Promise<void> {
  if (!isAudioIndexedDbAvailable()) return;
  const db = await openAudioDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(AUDIO_DB_STORES.audioProjectReferences, 'readwrite');
    const store = tx.objectStore(AUDIO_DB_STORES.audioProjectReferences);
    const index = store.index('projectId');
    const cursorReq = index.openCursor(IDBKeyRange.only(projectId));
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      } else {
        for (const ref of references) {
          store.put(ref);
        }
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed syncing project audio references.'));
  }).catch(() => {});
}

export async function listAudioAttributions(): Promise<AttributionReportEntry[]> {
  if (!isAudioIndexedDbAvailable()) return [];
  try {
    const rows = await runRead<AttributionReportEntry[]>(AUDIO_DB_STORES.audioAttributions, store => store.getAll());
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

export async function estimateAudioStorageQuota(audioAssetsSizes: number[] = []): Promise<AudioStorageQuotaStatus> {
  const audioBytesUsed = audioAssetsSizes.reduce((sum, n) => sum + (Number.isFinite(n) && n > 0 ? n : 0), 0);
  const audioAssetCount = audioAssetsSizes.length;

  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return {
      supported: false,
      usageBytes: audioBytesUsed,
      quotaBytes: 0,
      availableBytes: 0,
      percentUsed: 0,
      audioBytesUsed,
      audioAssetCount,
      persisted: false,
      isLow: false,
      isCritical: false,
    };
  }

  try {
    const estimate = await navigator.storage.estimate();
    const persisted = navigator.storage.persisted ? await navigator.storage.persisted().catch(() => false) : false;
    const usageBytes = estimate.usage ?? 0;
    const quotaBytes = estimate.quota ?? 0;
    const availableBytes = Math.max(0, quotaBytes - usageBytes);
    const ratio = quotaBytes > 0 ? usageBytes / quotaBytes : 0;
    const percentUsed = Math.min(100, Math.round(ratio * 100));

    return {
      supported: true,
      usageBytes,
      quotaBytes,
      availableBytes,
      percentUsed,
      audioBytesUsed,
      audioAssetCount,
      persisted,
      isLow: quotaBytes > 0 && (ratio >= LOW_STORAGE_RATIO || availableBytes < MIN_FREE_HEADROOM_BYTES * 2),
      isCritical: quotaBytes > 0 && (ratio >= CRITICAL_STORAGE_RATIO || availableBytes < MIN_FREE_HEADROOM_BYTES),
    };
  } catch {
    return {
      supported: false,
      usageBytes: audioBytesUsed,
      quotaBytes: 0,
      availableBytes: 0,
      percentUsed: 0,
      audioBytesUsed,
      audioAssetCount,
      persisted: false,
      isLow: false,
      isCritical: false,
    };
  }
}

export async function checkStorageHeadroomForImport(fileSizeBytes: number): Promise<{
  ok: boolean;
  reason?: string;
  warning?: string;
}> {
  const quota = await estimateAudioStorageQuota();
  if (!quota.supported || quota.quotaBytes <= 0) {
    return { ok: true };
  }
  if (fileSizeBytes + MIN_FREE_HEADROOM_BYTES > quota.availableBytes) {
    const availMb = Math.max(0, Math.floor(quota.availableBytes / (1024 * 1024)));
    const neededMb = Math.ceil(fileSizeBytes / (1024 * 1024));
    return {
      ok: false,
      reason: `Not enough browser storage available for this ${neededMb} MB file (about ${availMb} MB free). Delete unused local audio or export a backup first.`,
    };
  }
  if (quota.isLow) {
    return {
      ok: true,
      warning: `Browser storage is ${quota.percentUsed}% full. Consider exporting a backup or cleaning unused media soon.`,
    };
  }
  return { ok: true };
}
