/**
 * Hardware-adaptive media processing pipeline, thumbnail/proxy generator,
 * IndexedDB storage monitor, draft recovery manager, and ISO-BMFF MP4 container validator.
 */

export type HardwareExportProfile = {
  recommendedQuality: '1080p' | '720p';
  recommendedFps: 30 | 24;
  deviceMemoryGb: number | null;
  hardwareConcurrency: number;
  supportsOffscreenCanvas: boolean;
  supportsCreateImageBitmap: boolean;
  supportsWebCodecs: boolean;
  supportsMediaCapabilities: boolean;
  isLowResourceDevice: boolean;
  advisory: string;
};

export type StorageQuotaSnapshot = {
  usedBytes: number;
  quotaBytes: number;
  percentUsed: number;
  warning: boolean;
};

export type Mp4ValidationReport = {
  valid: boolean;
  sizeBytes: number;
  hasFtyp: boolean;
  hasMoov: boolean;
  hasMdat: boolean;
  majorBrand: string;
  reason?: string;
};

const THUMB_DB_NAME = 'ayou-media-proxies';
const THUMB_STORE = 'thumbnails';
const DRAFT_RECOVERY_PREFIX = 'ayou-draft-recovery-v47:';

let thumbDbPromise: Promise<IDBDatabase> | null = null;

function openThumbDb(): Promise<IDBDatabase> {
  if (thumbDbPromise) return thumbDbPromise;
  thumbDbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      thumbDbPromise = null;
      return reject(new Error('IndexedDB unavailable'));
    }
    const req = indexedDB.open(THUMB_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(THUMB_STORE)) {
        db.createObjectStore(THUMB_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      thumbDbPromise = null;
      reject(req.error || new Error('Could not open thumbnail cache'));
    };
  });
  return thumbDbPromise;
}

/**
 * Generates a lightweight WebP/JPEG preview thumbnail using createImageBitmap +
 * OffscreenCanvas (with HTMLCanvas fallback), keeping original media untouched.
 */
export async function generateThumbnailProxy(blob: Blob, maxEdge = 480): Promise<Blob | null> {
  if (typeof window === 'undefined') return null;
  if (!blob.type.startsWith('image/')) return null;

  try {
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(blob);
      try {
        const scale = Math.min(1, maxEdge / Math.max(1, bitmap.width, bitmap.height));
        const w = Math.max(1, Math.round(bitmap.width * scale));
        const h = Math.max(1, Math.round(bitmap.height * scale));
        if (typeof OffscreenCanvas !== 'undefined') {
          const off = new OffscreenCanvas(w, h);
          const ctx = off.getContext('2d');
          if (ctx) {
            ctx.drawImage(bitmap, 0, 0, w, h);
            return await off.convertToBlob({ type: 'image/webp', quality: 0.78 }).catch(() =>
              off.convertToBlob({ type: 'image/jpeg', quality: 0.8 })
            );
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.drawImage(bitmap, 0, 0, w, h);
        const out = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/jpeg', 0.8));
        canvas.width = 0;
        canvas.height = 0;
        return out;
      } finally {
        bitmap.close();
      }
    }
  } catch {
    return null;
  }
  return null;
}

export async function saveThumbnailProxy(mediaId: string, blob: Blob): Promise<void> {
  try {
    const db = await openThumbDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(THUMB_STORE, 'readwrite');
      tx.objectStore(THUMB_STORE).put({ id: mediaId, blob, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-critical optimization cache
  }
}

export async function getThumbnailProxy(mediaId: string): Promise<Blob | null> {
  try {
    const db = await openThumbDb();
    return await new Promise<Blob | null>(resolve => {
      const tx = db.transaction(THUMB_STORE, 'readonly');
      const req = tx.objectStore(THUMB_STORE).get(mediaId);
      req.onsuccess = () => resolve(req.result?.blob instanceof Blob ? req.result.blob : null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

/**
 * Assesses browser hardware & codec capability to pick a safe default export preset
 * (prioritising 1080p 30fps on capable desktops and 720p on constrained/mobile devices).
 */
export function assessHardwareExportProfile(overrides?: {
  deviceMemoryGb?: number | null;
  hardwareConcurrency?: number;
  isMobileViewport?: boolean;
  supportsWebCodecs?: boolean;
  supportsOffscreenCanvas?: boolean;
  supportsCreateImageBitmap?: boolean;
  supportsMediaCapabilities?: boolean;
}): HardwareExportProfile {
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }) : undefined;
  const deviceMemoryGb =
    overrides?.deviceMemoryGb !== undefined
      ? overrides.deviceMemoryGb
      : typeof nav?.deviceMemory === 'number'
        ? nav.deviceMemory
        : null;
  const hardwareConcurrency =
    overrides?.hardwareConcurrency ?? (typeof nav?.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 4);
  const isMobileViewport =
    overrides?.isMobileViewport ?? (typeof window !== 'undefined' ? window.innerWidth < 768 : false);
  const supportsOffscreenCanvas = overrides?.supportsOffscreenCanvas ?? typeof OffscreenCanvas !== 'undefined';
  const supportsCreateImageBitmap = overrides?.supportsCreateImageBitmap ?? typeof createImageBitmap === 'function';
  const supportsWebCodecs = overrides?.supportsWebCodecs ?? typeof VideoEncoder !== 'undefined';
  const supportsMediaCapabilities =
    overrides?.supportsMediaCapabilities ?? Boolean(typeof navigator !== 'undefined' && navigator.mediaCapabilities);

  const lowMem = deviceMemoryGb !== null && deviceMemoryGb <= 4;
  const lowCores = hardwareConcurrency <= 2;
  const isLowResourceDevice = lowMem || lowCores || isMobileViewport;

  const recommendedQuality: '1080p' | '720p' = isLowResourceDevice ? '720p' : '1080p';
  const recommendedFps: 30 | 24 = isLowResourceDevice ? 24 : 30;

  const advisory = isLowResourceDevice
    ? '720p 24fps recommended for smoother rendering and lower memory usage on this device. 1080p 30fps remains selectable.'
    : '1080p 30fps recommended based on available CPU cores and memory. Switch to 720p for faster drafts.';

  return {
    recommendedQuality,
    recommendedFps,
    deviceMemoryGb,
    hardwareConcurrency,
    supportsOffscreenCanvas,
    supportsCreateImageBitmap,
    supportsWebCodecs,
    supportsMediaCapabilities,
    isLowResourceDevice,
    advisory,
  };
}

/**
 * Monitors local IndexedDB storage usage via StorageManager API.
 */
export async function readStorageQuota(): Promise<StorageQuotaSnapshot | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
  try {
    const est = await navigator.storage.estimate();
    const usedBytes = est.usage || 0;
    const quotaBytes = est.quota || 0;
    const percentUsed = quotaBytes > 0 ? Math.min(100, Math.round((usedBytes / quotaBytes) * 100)) : 0;
    return {
      usedBytes,
      quotaBytes,
      percentUsed,
      warning: percentUsed >= 80,
    };
  } catch {
    return null;
  }
}

/**
 * Validates raw MP4 ISO-BMFF container bytes by walking top-level atoms (`ftyp`, `moov`, `mdat`).
 * Guarantees an exported `.mp4` is a structurally sound ISO-BMFF video container before download.
 */
export function validateMp4Buffer(buffer: ArrayBuffer | Uint8Array): Mp4ValidationReport {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const sizeBytes = bytes.byteLength;
  if (sizeBytes < 32) {
    return {
      valid: false,
      sizeBytes,
      hasFtyp: false,
      hasMoov: false,
      hasMdat: false,
      majorBrand: '',
      reason: 'Exported file is too small to be a valid MP4 container.',
    };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const readFourCC = (offset: number) =>
    String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);

  let hasFtyp = false;
  let hasMoov = false;
  let hasMdat = false;
  let majorBrand = '';

  let offset = 0;
  let guard = 0;
  while (offset + 8 <= sizeBytes && guard < 256) {
    guard += 1;
    let boxSize = view.getUint32(offset, false);
    const boxType = readFourCC(offset + 4);
    let headerSize = 8;

    if (boxSize === 1 && offset + 16 <= sizeBytes) {
      // 64-bit extended size box
      const hi = view.getUint32(offset + 8, false);
      const lo = view.getUint32(offset + 12, false);
      boxSize = hi * 4294967296 + lo;
      headerSize = 16;
    } else if (boxSize === 0) {
      boxSize = sizeBytes - offset;
    }

    if (boxSize < headerSize || offset + boxSize > sizeBytes) {
      break;
    }

    if (boxType === 'ftyp') {
      hasFtyp = true;
      if (offset + 12 <= sizeBytes) {
        majorBrand = readFourCC(offset + 8).trim();
      }
    } else if (boxType === 'moov') {
      hasMoov = true;
    } else if (boxType === 'mdat') {
      hasMdat = true;
    }

    offset += boxSize;
  }

  const valid = hasFtyp && hasMoov && hasMdat;
  return {
    valid,
    sizeBytes,
    hasFtyp,
    hasMoov,
    hasMdat,
    majorBrand,
    reason: valid
      ? undefined
      : `MP4 container verification failed (ftyp=${hasFtyp}, moov=${hasMoov}, mdat=${hasMdat}).`,
  };
}

export async function validateMp4Blob(blob: Blob): Promise<Mp4ValidationReport> {
  const buf = await blob.arrayBuffer();
  return validateMp4Buffer(buf);
}

/**
 * Saves an interrupted-edit recovery snapshot for a Wrapped project in localStorage.
 */
export function saveDraftRecoverySnapshot<T>(projectId: string, snapshot: T): void {
  if (typeof window === 'undefined' || !projectId) return;
  try {
    window.localStorage.setItem(
      `${DRAFT_RECOVERY_PREFIX}${projectId}`,
      JSON.stringify({ savedAt: new Date().toISOString(), snapshot })
    );
  } catch {
    // Ignore quota errors on draft recovery
  }
}

export function loadDraftRecoverySnapshot<T>(projectId: string): { savedAt: string; snapshot: T } | null {
  if (typeof window === 'undefined' || !projectId) return null;
  try {
    const raw = window.localStorage.getItem(`${DRAFT_RECOVERY_PREFIX}${projectId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.savedAt === 'string' && parsed.snapshot) {
      return parsed as { savedAt: string; snapshot: T };
    }
  } catch {
    // ignore corrupt recovery item
  }
  return null;
}

export function clearDraftRecoverySnapshot(projectId: string): void {
  if (typeof window === 'undefined' || !projectId) return;
  try {
    window.localStorage.removeItem(`${DRAFT_RECOVERY_PREFIX}${projectId}`);
  } catch {
    // ignore
  }
}
