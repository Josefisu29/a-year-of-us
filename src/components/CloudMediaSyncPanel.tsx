import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, Cloud, CloudDownload, CloudUpload, HardDrive, RefreshCw, RotateCcw, Square
} from 'lucide-react';
import type { MediaAsset, SyncConflictEntry, WrappedProject } from '../data/seed';
import { getMediaBlob, saveMediaBlob } from '../lib/mediaStore';
import {
  CloudApiStorageProvider, deriveProjectSyncState, ensureCloudSyncSecret,
  formatSyncStateLabel, LocalIndexedDbProvider, type CloudUsageSummary, type UploadQueueItem
} from '../lib/storageProvider';

type Props = {
  isRegistered: boolean;
  ownerId: string;
  cloudMediaSecret?: string;
  projects: WrappedProject[];
  mediaAssets: MediaAsset[];
  conflicts: SyncConflictEntry[];
  onEnsureSecret: (secret: string) => void;
  onProjectsChange: (projects: WrappedProject[]) => void;
  onMediaChange: (assets: MediaAsset[]) => void;
  onConflictsChange: (conflicts: SyncConflictEntry[]) => void;
  notify: (message: string) => void;
};

export default function CloudMediaSyncPanel({
  isRegistered, ownerId, cloudMediaSecret, projects, mediaAssets, conflicts,
  onEnsureSecret, onProjectsChange, onMediaChange, onConflictsChange, notify
}: Props) {
  const [usage, setUsage] = useState<CloudUsageSummary | null>(null);
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const abortRef = useRef<AbortController | null>(null);
  const localProvider = new LocalIndexedDbProvider();

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const getProvider = (): CloudApiStorageProvider | null => {
    if (!isRegistered || !ownerId) return null;
    const secret = ensureCloudSyncSecret(cloudMediaSecret);
    if (secret !== cloudMediaSecret) onEnsureSecret(secret);
    return new CloudApiStorageProvider(ownerId, secret);
  };

  const refreshUsage = async () => {
    const provider = getProvider();
    if (!provider) return;
    try {
      const data = await provider.getUsage();
      setUsage(data);
    } catch {
      // ignore if offline
    }
  };

  useEffect(() => {
    if (isRegistered && ownerId && cloudMediaSecret) {
      void refreshUsage();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRegistered, ownerId]);

  const syncAllMediaAndProjects = async () => {
    const provider = getProvider();
    if (!provider) return notify('Sign in with your account first to enable cross-device cloud media sync.');
    if (!online) {
      onProjectsChange(projects.map(p => ({ ...p, syncState: 'offline-pending' })));
      return notify('You are currently offline. Changes are safely saved locally and marked as pending sync.');
    }

    setSyncing(true);
    const controller = new AbortController();
    abortRef.current = controller;

    // 1. Upload unsynced media assets with real progress & SHA-256 verification
    const assetsToUpload = mediaAssets.filter(a => a.syncState !== 'synced');
    const initialQueue: UploadQueueItem[] = assetsToUpload.map(a => ({
      id: `q-${a.id}`,
      mediaId: a.id,
      name: a.name,
      size: a.size,
      progress: 0,
      status: 'waiting-to-upload',
    }));
    setQueue(initialQueue);

    let updatedAssets = [...mediaAssets];
    for (const asset of assetsToUpload) {
      if (controller.signal.aborted) break;
      const blob = await getMediaBlob(asset.id);
      if (!blob) {
        setQueue(prev => prev.map(q => (q.mediaId === asset.id ? { ...q, status: 'failed', error: 'Missing local blob' } : q)));
        continue;
      }
      setQueue(prev => prev.map(q => (q.mediaId === asset.id ? { ...q, status: 'uploading', progress: 5 } : q)));
      try {
        const res = await provider.saveMedia(
          asset,
          blob,
          pct => setQueue(prev => prev.map(q => (q.mediaId === asset.id ? { ...q, progress: pct } : q))),
          controller.signal
        );
        updatedAssets = updatedAssets.map(a =>
          a.id === asset.id
            ? { ...a, checksum: res.checksum || a.checksum, syncState: 'synced', cloudVersion: res.version, lastSyncedAt: new Date().toISOString() }
            : a
        );
        setQueue(prev =>
          prev.map(q =>
            q.mediaId === asset.id ? { ...q, progress: 100, status: 'synced', deduplicated: res.deduplicated } : q
          )
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Upload interrupted';
        updatedAssets = updatedAssets.map(a => (a.id === asset.id ? { ...a, syncState: 'retry-required' } : a));
        setQueue(prev => prev.map(q => (q.mediaId === asset.id ? { ...q, status: 'retry-required', error: msg } : q)));
      }
    }
    onMediaChange(updatedAssets);

    // 2. Synchronize Wrapped projects with version-based conflict detection
    let updatedProjects = [...projects];
    const nextConflicts = [...conflicts];
    for (const project of projects) {
      if (controller.signal.aborted) break;
      const outcome = await provider.syncProject(project);
      if (outcome.status === 'synced') {
        const derived = deriveProjectSyncState(
          { ...project, syncVersion: outcome.version, lastSyncedAt: outcome.updatedAt, syncState: 'synced' },
          updatedAssets
        );
        updatedProjects = updatedProjects.map(p =>
          p.id === project.id ? { ...p, syncVersion: outcome.version, lastSyncedAt: outcome.updatedAt, syncState: derived } : p
        );
      } else if (outcome.status === 'conflict') {
        updatedProjects = updatedProjects.map(p => (p.id === project.id ? { ...p, syncState: 'conflict' } : p));
        if (!nextConflicts.some(c => c.conflictId === outcome.conflict.conflictId)) {
          nextConflicts.unshift(outcome.conflict);
        }
      } else if (outcome.status === 'offline-pending') {
        updatedProjects = updatedProjects.map(p => (p.id === project.id ? { ...p, syncState: 'offline-pending' } : p));
      } else {
        updatedProjects = updatedProjects.map(p => (p.id === project.id ? { ...p, syncState: 'failed' } : p));
      }
    }

    onProjectsChange(updatedProjects);
    onConflictsChange(nextConflicts);
    await refreshUsage();
    setSyncing(false);
    abortRef.current = null;
    notify(nextConflicts.length > conflicts.length ? 'Sync completed with a version conflict — review preserved copies below.' : 'Cloud media and project sync completed.');
  };

  const pullFromCloud = async () => {
    const provider = getProvider();
    if (!provider) return notify('Sign in first to pull synced cloud projects and media.');
    setSyncing(true);
    try {
      const [{ projects: remoteProjects, conflicts: remoteConflicts }, cloudUsage] = await Promise.all([
        provider.pullProjects(),
        provider.getUsage(),
      ]);
      setUsage(cloudUsage);

      // Download any cloud media missing locally into IndexedDB
      let downloaded = 0;
      const mergedAssets = [...mediaAssets];
      for (const remoteMedia of cloudUsage.media) {
        const localBlob = await localProvider.loadMedia(remoteMedia.id);
        if (!localBlob) {
          const blob = await provider.loadMedia(remoteMedia.id);
          if (blob) {
            await saveMediaBlob(remoteMedia.id, blob);
            downloaded += 1;
          }
        }
        if (!mergedAssets.some(a => a.id === remoteMedia.id)) {
          mergedAssets.push({
            id: remoteMedia.id,
            name: remoteMedia.name,
            mimeType: remoteMedia.mimeType,
            size: remoteMedia.size,
            createdAt: new Date().toISOString(),
            kind: remoteMedia.kind === 'video' ? 'video' : remoteMedia.kind === 'image' ? 'image' : 'file',
            caption: '',
            tags: ['cloud-synced'],
            people: [],
            checksum: remoteMedia.checksum,
            syncState: 'synced',
            cloudVersion: remoteMedia.version,
            lastSyncedAt: new Date().toISOString(),
          });
        }
      }
      onMediaChange(mergedAssets);

      const mergedProjects = [...projects];
      for (const rp of remoteProjects) {
        const existingIdx = mergedProjects.findIndex(p => p.id === rp.id);
        const syncedCopy: WrappedProject = {
          ...rp.data,
          syncVersion: rp.version,
          lastSyncedAt: rp.updatedAt,
          syncState: 'synced',
        };
        if (existingIdx < 0) mergedProjects.unshift(syncedCopy);
        else if ((mergedProjects[existingIdx].syncVersion || 0) < rp.version) {
          mergedProjects[existingIdx] = syncedCopy;
        }
      }
      onProjectsChange(mergedProjects);
      onConflictsChange(remoteConflicts);
      notify(`Pulled ${remoteProjects.length} cloud project(s) and downloaded ${downloaded} missing media file(s).`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not pull cloud data.');
    } finally {
      setSyncing(false);
    }
  };

  const resolveConflict = async (conflict: SyncConflictEntry, choice: 'local' | 'server' | 'both') => {
    const provider = getProvider();
    if (!provider) return;
    if (choice === 'local') {
      const res = await provider.syncProject(conflict.localSnapshot, true);
      if (res.status === 'synced') {
        onProjectsChange(projects.map(p => (p.id === conflict.projectId ? { ...conflict.localSnapshot, syncVersion: res.version, lastSyncedAt: res.updatedAt, syncState: 'synced' as const } : p)));
      }
    } else if (choice === 'server') {
      onProjectsChange(projects.map(p => (p.id === conflict.projectId ? { ...conflict.serverSnapshot, syncVersion: conflict.serverVersion, syncState: 'synced' as const } : p)));
    } else {
      const duplicate: WrappedProject = {
        ...conflict.localSnapshot,
        id: `wrapped-${crypto.randomUUID()}`,
        title: `${conflict.localSnapshot.title} (Conflict Copy)`,
        syncVersion: 0,
        syncState: 'local-only',
      };
      onProjectsChange([
        duplicate,
        ...projects.map(p => (p.id === conflict.projectId ? { ...conflict.serverSnapshot, syncVersion: conflict.serverVersion, syncState: 'synced' as const } : p)),
      ]);
    }
    await provider.dismissConflict(conflict.conflictId);
    onConflictsChange(conflicts.filter(c => c.conflictId !== conflict.conflictId));
    notify('Conflict resolved while preserving your chosen version.');
  };

  const pctUsed = usage ? Math.min(100, Math.round((usage.usedBytes / Math.max(1, usage.quotaBytes)) * 100)) : 0;

  return (
    <div className="cloud-media-sync-panel">
      <div className="cloud-media-head">
        <div>
          <span className="eyebrow-small">STORAGE PROVIDER & MULTI-DEVICE MEDIA SYNC</span>
          <h3><Cloud size={17} /> Cloud Media Synchronisation</h3>
          <p>Pluggable storage layer pairing Local IndexedDB with authenticated Cloud Media Sync (chunked resumable uploads, SHA-256 duplicate & integrity checks, and recoverable version conflicts).</p>
        </div>
        <div className="cloud-provider-pills">
          <span><HardDrive size={13} /> {localProvider.label}</span>
          <span className={online ? 'online' : 'offline'}>{online ? 'Online' : 'Offline · Queueing locally'}</span>
        </div>
      </div>

      {!isRegistered ? (
        <div className="cloud-guest-callout">
          <p><strong>Guest Mode active:</strong> Media stays local in IndexedDB unless you explicitly publish a temporary Guest Cloud share link. Sign in with your account above to unlock full cross-device Cloud Media Sync.</p>
        </div>
      ) : (
        <>
          <div className="cloud-usage-bar-card">
            <div className="row-between">
              <strong>Cloud Media Usage</strong>
              <span>{usage ? `${(usage.usedBytes / 1024 / 1024).toFixed(1)} MB / ${Math.round(usage.quotaBytes / 1024 / 1024)} MB (${usage.mediaCount} files)` : 'Not checked yet'}</span>
            </div>
            <div className="mp4-progress-track">
              <div className="mp4-progress-fill" style={{ width: `${pctUsed}%` }} />
            </div>
            <div className="button-row">
              {!syncing ? (
                <>
                  <button type="button" className="btn btn-dark" onClick={() => void syncAllMediaAndProjects()}>
                    <CloudUpload size={14} /> Sync media & Wrapped projects
                  </button>
                  <button type="button" className="btn btn-outline" onClick={() => void pullFromCloud()}>
                    <CloudDownload size={14} /> Pull from cloud
                  </button>
                  <button type="button" className="btn btn-outline" onClick={() => void refreshUsage()}>
                    <RefreshCw size={14} /> Refresh quota
                  </button>
                </>
              ) : (
                <button type="button" className="btn btn-outline" onClick={() => abortRef.current?.abort()}>
                  <Square size={14} /> Cancel upload queue
                </button>
              )}
            </div>
          </div>

          {queue.length > 0 && (
            <div className="upload-queue-list">
              <strong>Upload Queue ({queue.length})</strong>
              {queue.map(item => (
                <div key={item.id} className="upload-queue-row">
                  <div>
                    <strong>{item.name}</strong>
                    <small>{(item.size / 1024 / 1024).toFixed(2)} MB · {formatSyncStateLabel(item.status)}{item.deduplicated ? ' (deduplicated via SHA-256)' : ''}</small>
                    {item.error && <small className="queue-err">{item.error}</small>}
                  </div>
                  <div className="upload-queue-bar">
                    <div className="mp4-progress-track"><div className="mp4-progress-fill" style={{ width: `${item.progress}%` }} /></div>
                    <span>{item.progress}%</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {projects.length > 0 && (
            <div className="project-sync-matrix">
              <strong>Wrapped Project Sync Status</strong>
              {projects.map(p => {
                const state = deriveProjectSyncState(p, mediaAssets);
                return (
                  <div key={p.id} className="project-sync-row">
                    <span>{p.title}</span>
                    <span className={`sync-state-pill state-${state}`}>
                      {state === 'synced' ? <CheckCircle2 size={12} /> : state === 'conflict' ? <AlertTriangle size={12} /> : <RotateCcw size={12} />}
                      {formatSyncStateLabel(state)} {p.syncVersion ? `· v${p.syncVersion}` : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {conflicts.length > 0 && (
            <div className="sync-conflicts-box">
              <h4><AlertTriangle size={15} /> Version Conflicts Detected ({conflicts.length})</h4>
              <p>Newer remote changes were detected. Neither version was overwritten — choose how to resolve each conflict:</p>
              {conflicts.map(c => (
                <article key={c.conflictId} className="conflict-card">
                  <strong>{c.projectTitle}</strong>
                  <small>Your base version: v{c.clientBaseVersion} · Cloud version: v{c.serverVersion} · Detected {new Date(c.detectedAt).toLocaleString()}</small>
                  <div className="button-row">
                    <button type="button" className="btn btn-dark" onClick={() => void resolveConflict(c, 'local')}>Keep my local version</button>
                    <button type="button" className="btn btn-outline" onClick={() => void resolveConflict(c, 'server')}>Restore cloud version</button>
                    <button type="button" className="btn btn-outline" onClick={() => void resolveConflict(c, 'both')}>Keep both (duplicate)</button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
