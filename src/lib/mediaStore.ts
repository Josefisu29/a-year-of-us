const DB_NAME = 'ayou-media';
const STORE = 'assets';
const DB_VERSION = 1;
const objectUrls = new Map<string, { url: string; references: number }>();
const pendingObjectUrls = new Map<string, Promise<string | null>>();

function openMediaDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('This browser does not support local media storage.'));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open media storage.'));
    request.onblocked = () => reject(new Error('Media storage is being upgraded in another tab.'));
  });
}

export async function saveMediaBlob(id: string, blob: Blob): Promise<void> {
  const db = await openMediaDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ id, blob, savedAt: new Date().toISOString() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Could not save this media file.'));
      tx.onabort = () => reject(tx.error || new Error('Media saving was interrupted.'));
    });
  } finally { db.close(); }
}

export async function getMediaBlob(id: string): Promise<Blob | null> {
  const db = await openMediaDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).get(id);
      request.onsuccess = () => resolve(request.result?.blob instanceof Blob ? request.result.blob : null);
      request.onerror = () => reject(request.error || new Error('Could not read this media file.'));
      tx.onabort = () => reject(tx.error || new Error('Media read was interrupted.'));
    });
  } finally { db.close(); }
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
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Could not delete this media file.'));
      tx.onabort = () => reject(tx.error || new Error('Media deletion was interrupted.'));
    });
  } finally { db.close(); }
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
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Could not clear local media.'));
    });
  } finally { db.close(); }
}

export async function listAllMediaBlobIds(): Promise<string[]> {
  if (!('indexedDB' in window)) return [];
  const db = await openMediaDatabase();
  try {
    return await new Promise<string[]>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).getAllKeys();
      request.onsuccess = () => resolve((request.result || []).map(String));
      request.onerror = () => reject(request.error || new Error('Could not list local media files.'));
      tx.onabort = () => reject(tx.error || new Error('Media listing was interrupted.'));
    });
  } finally { db.close(); }
}
