import { extractAudioMetadata } from '../../lib/sound/audioMetadataService';

export interface ProbedAudioMetadata {
  durationSec: number;
  sampleRate?: number;
  channels?: number;
}

/**
 * Parses standard RIFF/WAVE headers directly from the first 4 KB without
 * decoding full PCM data into RAM. Works in both browser and Node runtimes.
 */
export async function parseWavHeaderMetadata(blob: Blob): Promise<ProbedAudioMetadata | null> {
  if (!blob || blob.size < 44) return null;
  const headerSlice = await blob.slice(0, Math.min(blob.size, 4096)).arrayBuffer();
  const view = new DataView(headerSlice);
  const ascii = (offset: number, len: number) => {
    let out = '';
    for (let i = 0; i < len && offset + i < view.byteLength; i += 1) {
      out += String.fromCharCode(view.getUint8(offset + i));
    }
    return out;
  };
  if (ascii(0, 4) !== 'RIFF' || ascii(8, 4) !== 'WAVE') return null;

  let offset = 12;
  let channels: number | undefined;
  let sampleRate: number | undefined;
  let byteRate: number | undefined;
  let dataChunkSize: number | undefined;

  while (offset + 8 <= view.byteLength) {
    const chunkId = ascii(offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    if (chunkId === 'fmt ' && offset + 24 <= view.byteLength) {
      channels = view.getUint16(offset + 10, true);
      sampleRate = view.getUint32(offset + 12, true);
      byteRate = view.getUint32(offset + 16, true);
    } else if (chunkId === 'data') {
      dataChunkSize = chunkSize;
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  if (byteRate && byteRate > 0) {
    const effectiveBytes = dataChunkSize && dataChunkSize > 0 ? dataChunkSize : Math.max(0, blob.size - 44);
    const durationSec = Math.max(0.1, Math.round((effectiveBytes / byteRate) * 10) / 10);
    return { durationSec, sampleRate, channels };
  }
  return null;
}

export async function probeAudioFileMetadata(file: Blob, mimeType?: string): Promise<ProbedAudioMetadata> {
  const normalized = (mimeType || file.type || '').toLowerCase();
  if (normalized.includes('wav')) {
    const wavMeta = await parseWavHeaderMetadata(file).catch(() => null);
    if (wavMeta && wavMeta.durationSec > 0) {
      return wavMeta;
    }
  }
  return extractAudioMetadata(file);
}

export function normalizeAudioTags(raw: string | string[] | undefined): string[] {
  const parts = Array.isArray(raw) ? raw : String(raw || '').split(',');
  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const clean = part.trim().toLowerCase().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, ' ').slice(0, 32);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      deduped.push(clean);
    }
    if (deduped.length >= 12) break;
  }
  return deduped;
}
