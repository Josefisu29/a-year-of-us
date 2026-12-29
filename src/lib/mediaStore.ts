const DB_NAME = 'ayou-media';
const STORE = 'assets';
const DB_VERSION = 2;
const objectUrls = new Map<string, { url: string; references: number }>();
const pendingObjectUrls = new Map<string, Promise<string | null>>();

let sharedDbPromise: Promise<IDBDatabase> | null = null;

function applyInlineAudioLibraryMigration(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains('assets')) {
    db.createObjectStore('assets', { keyPath: 'id' });
  }
  if (!db.objectStoreNames.contains('audioAssets')) {
    const store = db.createObjectStore('audioAssets', { keyPath: 'id' });
    store.createIndex('provider', 'providerId', { unique: false });
    store.createIndex('category', 'category', { unique: false });
    store.createIndex('rightsStatus', 'rightsStatus', { unique: false });
    store.createIndex('checksum', 'checksumSha256', { unique: false });
    store.createIndex('mediaBlobId', 'mediaBlobId', { unique: false });
  }
  if (!db.objectStoreNames.contains('audioCollections')) {
    db.createObjectStore('audioCollections', { keyPath: 'id' });
  }
  if (!db.objectStoreNames.contains('audioFavourites')) {
    db.createObjectStore('audioFavourites', { keyPath: 'id' });
  }
  if (!db.objectStoreNames.contains('audioProjectReferences')) {
    const refStore = db.createObjectStore('audioProjectReferences', { keyPath: 'id' });
    refStore.createIndex('projectId', 'projectId', { unique: false });
    refStore.createIndex('assetId', 'audioAssetId', { unique: false });
  }
  if (!db.objectStoreNames.contains('audioAttributions')) {
    db.createObjectStore('audioAttributions', { keyPath: 'id' });
  }
  if (!db.objectStoreNames.contains('audioImportJobs')) {
    const jobStore = db.createObjectStore('audioImportJobs', { keyPath: 'id' });
    jobStore.createIndex('status', 'status', { unique: false });
  }
}

function openMediaDatabase(): Promise<IDBDatabase> {
  if (sharedDbPromise) return sharedDbPromise;
  sharedDbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      sharedDbPromise = null;
      return reject(new Error('This browser does not support local media storage.'));
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      applyInlineAudioLibraryMigration(request.result);
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => { sharedDbPromise = null; };
      db.onversionchange = () => {
        try { db.close(); } catch { /* ignore */ }
        sharedDbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      sharedDbPromise = null;
      reject(request.error || new Error('Could not open media storage.'));
    };
    request.onblocked = () => {
      sharedDbPromise = null;
      reject(new Error('Media storage is being upgraded in another tab.'));
    };
  });
  return sharedDbPromise;
}



/**
 * Lightweight client-side magic-byte validation for the media types accepted by
 * Wrapped Studio. This is a format sanity check, not antivirus scanning or a
 * substitute for server-side validation if cloud uploads are added later.
 */
export async function hasExpectedMediaSignature(blob: Blob, mimeType: string): Promise<boolean> {
  const mime = mimeType.toLowerCase().split(';', 1)[0].trim();
  const bytes = new Uint8Array(await blob.slice(0, 32).arrayBuffer());
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
  const startsWith = (...values: number[]) => values.every((value, index) => bytes[index] === value);
  if (mime === 'image/jpeg') return bytes.length >= 3 && startsWith(0xff, 0xd8, 0xff);
  if (mime === 'image/png') return bytes.length >= 8 && startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  if (mime === 'image/webp') return bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP';
  if (mime === 'image/gif') return bytes.length >= 6 && ['GIF87a', 'GIF89a'].includes(ascii(0, 6));
  if (mime === 'image/avif') return bytes.length >= 12 && ascii(4, 8) === 'ftyp' && ['avif', 'avis', 'mif1', 'msf1'].includes(ascii(8, 12));
  if (mime === 'video/mp4') return bytes.length >= 12 && ascii(4, 8) === 'ftyp';
  if (mime === 'video/quicktime') return bytes.length >= 12 && ascii(4, 8) === 'ftyp' && ascii(8, 12) === 'qt  ';
  if (mime === 'video/webm') return bytes.length >= 4 && startsWith(0x1a, 0x45, 0xdf, 0xa3);
  if (mime === 'video/ogg') return bytes.length >= 4 && ascii(0, 4) === 'OggS';
  return false;
}

/**
 * Removes common JPEG metadata segments (EXIF/XMP APP1, Photoshop/IPTC APP13,
 * and comment segments) while preserving the compressed image stream and ICC
 * APP2 colour profiles. Other MIME types are returned unchanged; callers must
 * not claim universal metadata stripping for PNG, WebP, GIF or video files.
 */
export async function stripJpegMetadata(blob: Blob): Promise<Blob> {
  if (blob.type.toLowerCase() !== 'image/jpeg') return blob;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return blob;

  const retained: Uint8Array[] = [bytes.subarray(0, 2)];
  let offset = 2;
  while (offset < bytes.length) {
    const markerStart = offset;
    if (bytes[offset] !== 0xff) return blob;
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) return blob;
    const marker = bytes[offset];
    offset += 1;

    // Start of scan: the remaining bytes are entropy-coded image data.
    if (marker === 0xda || marker === 0xd9) {
      retained.push(bytes.subarray(markerStart));
      offset = bytes.length;
      break;
    }

    // Standalone markers have no length field.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      retained.push(bytes.subarray(markerStart, offset));
      continue;
    }

    if (offset + 2 > bytes.length) return blob;
    const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
    if (segmentLength < 2) return blob;
    const segmentEnd = offset + segmentLength;
    if (segmentEnd > bytes.length) return blob;

    // APP1 (EXIF/XMP), APP13 (IPTC/Photoshop) and COM can carry personal metadata.
    if (marker !== 0xe1 && marker !== 0xed && marker !== 0xfe) {
      retained.push(bytes.subarray(markerStart, segmentEnd));
    }
    offset = segmentEnd;
  }

  const size = retained.reduce((total, part) => total + part.byteLength, 0);
  const output = new Uint8Array(size);
  let cursor = 0;
  retained.forEach(part => { output.set(part, cursor); cursor += part.byteLength; });
  return new Blob([output], { type: 'image/jpeg' });
}

export async function saveMediaBlob(id: string, blob: Blob): Promise<void> {
  const db = await openMediaDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({ id, blob, savedAt: new Date().toISOString() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Could not save this media file.'));
    tx.onabort = () => reject(tx.error || new Error('Media saving was interrupted.'));
  });
}

export async function getMediaBlob(id: string): Promise<Blob | null> {
  const db = await openMediaDatabase();
  return await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const request = tx.objectStore(STORE).get(id);
    request.onsuccess = () => resolve(request.result?.blob instanceof Blob ? request.result.blob : null);
    request.onerror = () => reject(request.error || new Error('Could not read this media file.'));
    tx.onabort = () => reject(tx.error || new Error('Media read was interrupted.'));
  });
}

export async function getMediaObjectUrl(id: string): Promise<string | null> {
  const cached = objectUrls.get(id);
  if (cached) { cached.references += 1; return cached.url; }

  // React StrictMode and multiple previews can request the same asset before
  // the first IndexedDB read completes. Share one pending read/object URL so
  // concurrent callers cannot create competing URLs or revoke each other's.
  let pending = pendingObjectUrls.get(id);
  if (!pending) {
    pending = (async () => {
      const blob = await getMediaBlob(id);
      if (!blob) return null;
      const url = URL.createObjectURL(blob);
      objectUrls.set(id, { url, references: 0 });
      return url;
    })();
    pendingObjectUrls.set(id, pending);
  }

  try {
    const url = await pending;
    if (!url) return null;
    const current = objectUrls.get(id);
    if (current?.url === url) current.references += 1;
    return url;
  } finally {
    if (pendingObjectUrls.get(id) === pending) pendingObjectUrls.delete(id);
  }
}

export function releaseMediaObjectUrl(id: string): void {
  const cached = objectUrls.get(id);
  if (!cached) return;
  cached.references -= 1;
  if (cached.references <= 0) { URL.revokeObjectURL(cached.url); objectUrls.delete(id); }
}

export async function deleteMediaBlob(id: string): Promise<void> {
  pendingObjectUrls.delete(id);
  const cached = objectUrls.get(id);
  if (cached) { URL.revokeObjectURL(cached.url); objectUrls.delete(id); }
  const db = await openMediaDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Could not delete this media file.'));
    tx.onabort = () => reject(tx.error || new Error('Media deletion was interrupted.'));
  });
}

export async function readFileAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not encode media file.'));
    reader.onerror = () => reject(reader.error || new Error('Could not read media file.'));
    reader.readAsDataURL(blob);
  });
}

export async function restoreMediaBlob(id: string, dataUrl: string): Promise<void> {
  const response = await fetch(dataUrl);
  if (!response.ok) throw new Error('Backup media payload could not be decoded.');
  const blob = await response.blob();
  await saveMediaBlob(id, blob);
}

export async function clearAllMedia(): Promise<void> {
  for (const item of objectUrls.values()) URL.revokeObjectURL(item.url);
  objectUrls.clear();
  pendingObjectUrls.clear();
  const db = await openMediaDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Could not clear local media.'));
  });
}

export async function listAllMediaBlobIds(): Promise<string[]> {
  if (!('indexedDB' in window)) return [];
  const db = await openMediaDatabase();
  return await new Promise<string[]>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const request = tx.objectStore(STORE).getAllKeys();
    request.onsuccess = () => resolve((request.result || []).map(String));
    request.onerror = () => reject(request.error || new Error('Could not list local media files.'));
    tx.onabort = () => reject(tx.error || new Error('Media listing was interrupted.'));
  });
}

export async function hasExpectedAudioSignature(blob: Blob, mimeType: string): Promise<boolean> {
  if (!blob || blob.size < 4) return false;
  const bytes = new Uint8Array(await blob.slice(0, 24).arrayBuffer());
  const ascii = (start: number, len: number) =>
    String.fromCharCode(...bytes.slice(start, start + len));
  const normalized = (mimeType || '').toLowerCase().trim();

  if (normalized === 'audio/mpeg' || normalized === 'audio/mp3') {
    const isId3 = ascii(0, 3) === 'ID3';
    const isMpegSync = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
    return isId3 || isMpegSync;
  }
  if (normalized === 'audio/wav' || normalized === 'audio/wave' || normalized === 'audio/x-wav') {
    return ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WAVE';
  }
  if (normalized === 'audio/ogg' || normalized === 'application/ogg' || normalized === 'audio/opus') {
    return ascii(0, 4) === 'OggS' || ascii(0, 4) === '\x1aE\xdf\xa3';
  }
  if (normalized === 'audio/mp4' || normalized === 'audio/x-m4a' || normalized === 'audio/m4a') {
    return ascii(4, 4) === 'ftyp';
  }
  if (normalized === 'audio/webm') {
    return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  }
  if (normalized === 'audio/flac' || normalized === 'audio/x-flac') {
    return ascii(0, 4) === 'fLaC';
  }
  if (normalized === 'audio/aac' || normalized === 'audio/x-aac') {
    const isAdts = bytes[0] === 0xff && (bytes[1] & 0xf0) === 0xf0;
    const isId3 = ascii(0, 3) === 'ID3';
    const isFtyp = ascii(4, 4) === 'ftyp';
    return isAdts || isId3 || isFtyp;
  }
  return false;
}

export function checkBrowserAudioPlaybackSupport(
  mimeType: string,
  fileName?: string
): { playable: boolean; confidence: 'probably' | 'maybe' | 'none'; note?: string } {
  const normalized = (mimeType || '').toLowerCase().split(';', 1)[0].trim();
  const ext = (fileName || '').toLowerCase().split('.').pop() || '';
  if (normalized === 'audio/midi' || normalized === 'audio/x-midi' || ext === 'mid' || ext === 'midi') {
    return {
      playable: false,
      confidence: 'none',
      note: 'MIDI files are musical instructions rather than recorded audio and cannot play in standard browser audio elements.',
    };
  }
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return { playable: true, confidence: 'maybe' };
  }
  const probe = document.createElement('audio');
  if (!probe || typeof probe.canPlayType !== 'function') {
    return { playable: true, confidence: 'maybe' };
  }
  const candidates = new Set<string>([normalized]);
  if (normalized === 'audio/mp3') candidates.add('audio/mpeg');
  if (normalized === 'audio/x-m4a' || normalized === 'audio/m4a') candidates.add('audio/mp4');
  if (normalized === 'audio/x-wav' || normalized === 'audio/wave') candidates.add('audio/wav');
  if (normalized === 'audio/x-flac') candidates.add('audio/flac');
  if (normalized === 'audio/opus') {
    candidates.add('audio/ogg; codecs="opus"');
    candidates.add('audio/webm; codecs="opus"');
  }
  let best: 'probably' | 'maybe' | 'none' = 'none';
  for (const candidate of candidates) {
    if (!candidate) continue;
    const res = probe.canPlayType(candidate);
    if (res === 'probably') return { playable: true, confidence: 'probably' };
    if (res === 'maybe') best = 'maybe';
  }
  if (best === 'maybe') return { playable: true, confidence: 'maybe' };
  return {
    playable: false,
    confidence: 'none',
    note: `Your current browser reports that it cannot natively decode ${normalized || ext || 'this audio format'}. Convert to MP3, WAV, or M4A for reliable playback.`,
  };
}

