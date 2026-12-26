import type { MediaAsset, SyncConflictEntry, SyncState, WrappedProject } from '../data/seed';
import { deleteMediaBlob, getMediaBlob, saveMediaBlob } from './mediaStore';

export type CloudUsageSummary = {
  usedBytes: number;
  quotaBytes: number;
  mediaCount: number;
  projectCount: number;
  conflictCount: number;
};

export type UploadQueueItem = {
  id: string;
  mediaId: string;
  name: string;
  size: number;
  progress: number; // 0..100
  status: SyncState;
  error?: string;
  deduplicated?: boolean;
};

export type ProjectSyncOutcome =
  | { status: 'synced'; version: number; updatedAt: string }
  | { status: 'conflict'; conflict: SyncConflictEntry }
  | { status: 'offline-pending'; message: string }
  | { status: 'failed'; message: string };

/**
 * Storage provider abstraction so Wrapped Studio and Media Library never hardcode
 * a single cloud vendor. LocalIndexedDbProvider handles local persistence while
 * CloudApiStorageProvider handles authenticated server-side cloud sync.
 */
export interface MediaStorageProvider {
  readonly id: string;
  readonly label: string;
  readonly isCloud: boolean;
  saveMedia(asset: MediaAsset, blob: Blob, onProgress?: (pct: number) => void, signal?: AbortSignal): Promise<{ checksum?: string; version: number; deduplicated?: boolean }>;
  loadMedia(mediaId: string): Promise<Blob | null>;
  deleteMedia(mediaId: string): Promise<void>;
}

export class LocalIndexedDbProvider implements MediaStorageProvider {
  public readonly id = 'local-indexeddb';
  public readonly label = 'Local Browser Storage (IndexedDB)';
  public readonly isCloud = false;

  async saveMedia(asset: MediaAsset, blob: Blob, onProgress?: (pct: number) => void): Promise<{ checksum?: string; version: number }> {
    onProgress?.(20);
    await saveMediaBlob(asset.id, blob);
    onProgress?.(100);
    return { checksum: asset.checksum, version: 1 };
  }

  async loadMedia(mediaId: string): Promise<Blob | null> {
    return getMediaBlob(mediaId);
  }

  async deleteMedia(mediaId: string): Promise<void> {
    await deleteMediaBlob(mediaId);
  }
}

export async function computeBlobSha256(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

const CHUNK_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB resumable chunks for larger files

export class CloudApiStorageProvider implements MediaStorageProvider {
  public readonly id = 'cloud-api';
  public readonly label = 'A Year of Us Cloud Media Sync';
  public readonly isCloud = true;
  private readonly ownerId: string;
  private readonly secret: string;

  constructor(ownerId: string, secret: string) {
    this.ownerId = ownerId;
    this.secret = secret;
  }

  private headers(extra?: Record<string, string>): Record<string, string> {
    return {
      'X-Cloud-Owner-Id': this.ownerId,
      'X-Cloud-Sync-Secret': this.secret,
      ...(extra || {}),
    };
  }

  async saveMedia(
    asset: MediaAsset,
    blob: Blob,
    onProgress?: (pct: number) => void,
    signal?: AbortSignal
  ): Promise<{ checksum?: string; version: number; deduplicated?: boolean }> {
    const checksum = asset.checksum || (blob.size <= 30 * 1024 * 1024 ? await computeBlobSha256(blob) : undefined);

    if (blob.size > CHUNK_SIZE_BYTES) {
      return this.uploadResumable(asset, blob, checksum, onProgress, signal);
    }

    onProgress?.(15);
    const res = await fetch(`/api/cloud/media/${encodeURIComponent(asset.id)}`, {
      method: 'PUT',
      headers: this.headers({
        'Content-Type': asset.mimeType || blob.type || 'application/octet-stream',
        'X-Media-Mime': asset.mimeType || blob.type || 'application/octet-stream',
        'X-Media-Name': encodeURIComponent(asset.name),
        ...(checksum ? { 'X-Media-Checksum': checksum } : {}),
      }),
      body: blob,
      signal,
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || `Cloud upload failed (${res.status})`);
    }
    onProgress?.(100);
    const data = (await res.json()) as { record: { checksum: string; version: number }; deduplicated: boolean };
    return { checksum: data.record.checksum, version: data.record.version, deduplicated: data.deduplicated };
  }

  private async uploadResumable(
    asset: MediaAsset,
    blob: Blob,
    checksum: string | undefined,
    onProgress?: (pct: number) => void,
    signal?: AbortSignal
  ): Promise<{ checksum?: string; version: number; deduplicated?: boolean }> {
    const initRes = await fetch('/api/cloud/uploads/init', {
      method: 'POST',
      headers: this.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        mediaId: asset.id,
        name: asset.name,
        mimeType: asset.mimeType || blob.type || 'application/octet-stream',
        expectedSize: blob.size,
        expectedChecksum: checksum,
      }),
      signal,
    });
    if (!initRes.ok) {
      const err = (await initRes.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || 'Could not start resumable upload.');
    }
    const { session } = (await initRes.json()) as { session: { uploadId: string } };
    let offset = 0;
    while (offset < blob.size) {
      const chunk = blob.slice(offset, Math.min(blob.size, offset + CHUNK_SIZE_BYTES));
      const patchRes = await fetch(`/api/cloud/uploads/${encodeURIComponent(session.uploadId)}`, {
        method: 'PATCH',
        headers: this.headers({
          'Content-Type': 'application/octet-stream',
          'X-Upload-Offset': String(offset),
        }),
        body: chunk,
        signal,
      });
      if (!patchRes.ok) {
        const err = (await patchRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Interrupted chunk upload. Retry to resume.');
      }
      offset += chunk.size;
      onProgress?.(Math.min(95, Math.round((offset / blob.size) * 95)));
    }
    const completeRes = await fetch(`/api/cloud/uploads/${encodeURIComponent(session.uploadId)}/complete`, {
      method: 'POST',
      headers: this.headers(),
      signal,
    });
    if (!completeRes.ok) {
      const err = (await completeRes.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || 'Could not finalize resumable upload.');
    }
    onProgress?.(100);
    const data = (await completeRes.json()) as { record: { checksum: string; version: number }; deduplicated: boolean };
    return { checksum: data.record.checksum, version: data.record.version, deduplicated: data.deduplicated };
  }

  async loadMedia(mediaId: string): Promise<Blob | null> {
    const res = await fetch(`/api/cloud/media/${encodeURIComponent(mediaId)}`, {
      headers: this.headers(),
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Could not download media (${res.status})`);
    return res.blob();
  }

  async deleteMedia(mediaId: string): Promise<void> {
    await fetch(`/api/cloud/media/${encodeURIComponent(mediaId)}`, {
      method: 'DELETE',
      headers: this.headers(),
    });
  }

  async getUsage(): Promise<CloudUsageSummary & { media: Array<{ id: string; name: string; size: number; checksum: string; version: number; mimeType: string; kind: string }> }> {
    const res = await fetch('/api/cloud/usage', { headers: this.headers() });
    if (!res.ok) throw new Error('Could not read cloud storage usage.');
    return res.json();
  }

  async syncProject(project: WrappedProject, forceOverwrite = false): Promise<ProjectSyncOutcome> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { status: 'offline-pending', message: 'Offline — project queued for sync once connection returns.' };
    }
    try {
      const res = await fetch(`/api/cloud/projects/${encodeURIComponent(project.id)}`, {
        method: 'PUT',
        headers: this.headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          baseVersion: project.syncVersion || 0,
          data: project,
          forceOverwrite,
        }),
      });
      if (res.status === 409) {
        const body = (await res.json()) as {
          conflict: {
            conflictId: string;
            projectId: string;
            detectedAt: string;
            clientBaseVersion: number;
            serverVersion: number;
            clientData: WrappedProject;
            serverData: WrappedProject;
          };
        };
        return {
          status: 'conflict',
          conflict: {
            conflictId: body.conflict.conflictId,
            projectId: body.conflict.projectId,
            projectTitle: project.title,
            detectedAt: body.conflict.detectedAt,
            clientBaseVersion: body.conflict.clientBaseVersion,
            serverVersion: body.conflict.serverVersion,
            localSnapshot: body.conflict.clientData,
            serverSnapshot: body.conflict.serverData,
          },
        };
      }
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        return { status: 'failed', message: err.error || `Sync failed (${res.status})` };
      }
      const body = (await res.json()) as { record: { version: number; updatedAt: string } };
      return { status: 'synced', version: body.record.version, updatedAt: body.record.updatedAt };
    } catch (error) {
      return { status: 'failed', message: error instanceof Error ? error.message : 'Network error during sync.' };
    }
  }

  async pullProjects(): Promise<{ projects: Array<{ id: string; version: number; updatedAt: string; data: WrappedProject }>; conflicts: SyncConflictEntry[] }> {
    const res = await fetch('/api/cloud/projects', { headers: this.headers() });
    if (!res.ok) throw new Error('Could not fetch cloud projects.');
    const body = (await res.json()) as {
      projects: Array<{ id: string; version: number; updatedAt: string; data: WrappedProject }>;
      conflicts: Array<{
        conflictId: string;
        projectId: string;
        detectedAt: string;
        clientBaseVersion: number;
        serverVersion: number;
        clientData: WrappedProject;
        serverData: WrappedProject;
      }>;
    };
    return {
      projects: body.projects,
      conflicts: body.conflicts.map(c => ({
        conflictId: c.conflictId,
        projectId: c.projectId,
        projectTitle: c.serverData?.title || c.clientData?.title || 'Wrapped project',
        detectedAt: c.detectedAt,
        clientBaseVersion: c.clientBaseVersion,
        serverVersion: c.serverVersion,
        localSnapshot: c.clientData,
        serverSnapshot: c.serverData,
      })),
    };
  }

  async dismissConflict(conflictId: string): Promise<void> {
    await fetch(`/api/cloud/conflicts/${encodeURIComponent(conflictId)}`, {
      method: 'DELETE',
      headers: this.headers(),
    });
  }
}

export function deriveProjectSyncState(project: WrappedProject, assets: MediaAsset[]): SyncState {
  if (project.syncState === 'conflict') return 'conflict';
  if (project.syncState === 'uploading' || project.syncState === 'downloading') return project.syncState;
  if (project.syncState === 'failed' || project.syncState === 'retry-required') return project.syncState;
  if (project.syncState === 'offline-pending') return 'offline-pending';
  if (!project.lastSyncedAt && !project.syncVersion) return 'local-only';

  // Never show a project as synced if any attached media is not synced yet
  const projectAssets = project.mediaIds
    .map(id => assets.find(a => a.id === id))
    .filter((a): a is MediaAsset => Boolean(a));
  if (projectAssets.some(a => a.syncState === 'failed' || a.syncState === 'retry-required')) return 'retry-required';
  if (projectAssets.some(a => a.syncState === 'uploading')) return 'uploading';
  if (projectAssets.some(a => a.syncState !== 'synced')) return 'waiting-to-upload';
  return 'synced';
}

export function formatSyncStateLabel(state: SyncState): string {
  switch (state) {
    case 'local-only': return 'Local only';
    case 'waiting-to-upload': return 'Waiting to upload';
    case 'uploading': return 'Uploading';
    case 'synced': return 'Synced';
    case 'downloading': return 'Downloading';
    case 'offline-pending': return 'Offline changes pending';
    case 'conflict': return 'Conflict detected';
    case 'failed': return 'Sync failed';
    case 'retry-required': return 'Retry required';
  }
}

export function ensureCloudSyncSecret(existing?: string): string {
  if (existing && existing.length >= 24) return existing;
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}
