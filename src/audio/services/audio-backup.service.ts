import type { AudioAsset } from '../../types/soundStudio';
import { hasExpectedAudioSignature } from '../../lib/mediaStore';

export interface AudioBackupPayloadEntry {
  assetId: string;
  mediaBlobId: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
}

export const ALLOWED_AUDIO_BACKUP_DATA_URL_REGEX =
  /^data:(audio\/(?:mpeg|mp3|wav|wave|x-wav|ogg|opus|mp4|x-m4a|m4a|webm|flac|x-flac|aac|x-aac));base64,([A-Za-z0-9+/]+=*)$/;

export const MAX_TOTAL_BACKUP_BYTES = 350 * 1024 * 1024;

export function decodeBase64DataUrlToBlob(dataUrl: string): { blob: Blob; mimeType: string; approxBytes: number } | null {
  const match = ALLOWED_AUDIO_BACKUP_DATA_URL_REGEX.exec(dataUrl);
  if (!match) return null;
  const mimeType = match[1].toLowerCase();
  const base64 = match[2];
  const approxBytes = Math.floor(base64.length * 0.75);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return {
    blob: new Blob([bytes], { type: mimeType }),
    mimeType,
    approxBytes,
  };
}

/**
 * Validates and prepares audio payloads from a v4 workspace backup before
 * writing to IndexedDB. Rejects invalid MIME types, spoofed audio headers,
 * duplicate IDs, unknown references, and oversized packages.
 */
export async function validateAudioBackupPayloads(
  rawPayloads: unknown,
  knownUserAssets: AudioAsset[],
  existingBytesUsed = 0
): Promise<{
  entries: Array<{ mediaBlobId: string; blob: Blob; mimeType: string }>;
  totalBytes: number;
}> {
  if (!Array.isArray(rawPayloads) || rawPayloads.length === 0) {
    return { entries: [], totalBytes: existingBytesUsed };
  }
  if (rawPayloads.length > 500) {
    throw new Error('This backup contains too many audio records.');
  }

  const knownBlobIds = new Set(knownUserAssets.map(a => a.mediaBlobId).filter(Boolean));
  const seenBlobIds = new Set<string>();
  const entries: Array<{ mediaBlobId: string; blob: Blob; mimeType: string }> = [];
  let totalBytes = existingBytesUsed;

  for (const item of rawPayloads) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<AudioBackupPayloadEntry>;
    if (typeof rec.mediaBlobId !== 'string' || !knownBlobIds.has(rec.mediaBlobId)) continue;
    if (typeof rec.dataUrl !== 'string') {
      throw new Error('An audio backup entry is missing its encoded payload.');
    }
    if (seenBlobIds.has(rec.mediaBlobId)) {
      throw new Error('This backup contains duplicate audio identifiers.');
    }
    const decoded = decodeBase64DataUrlToBlob(rec.dataUrl);
    if (!decoded) {
      throw new Error('An audio record in this backup has an unsupported MIME format.');
    }
    totalBytes += decoded.approxBytes;
    if (totalBytes > MAX_TOTAL_BACKUP_BYTES) {
      throw new Error('The restored workspace media and audio exceed the 350 MB safety limit.');
    }
    const validSignature = await hasExpectedAudioSignature(decoded.blob, decoded.mimeType);
    if (!validSignature) {
      throw new Error(`Backup audio file "${rec.fileName || rec.mediaBlobId}" failed audio header verification.`);
    }
    seenBlobIds.add(rec.mediaBlobId);
    entries.push({
      mediaBlobId: rec.mediaBlobId,
      blob: decoded.blob,
      mimeType: decoded.mimeType,
    });
  }

  return { entries, totalBytes };
}
