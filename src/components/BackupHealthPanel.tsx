import { useEffect, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, Database, Download, HardDrive,
  RefreshCw, ShieldCheck, Trash2, Wrench
} from 'lucide-react';
import type { Workspace } from '../data/seed';
import { deleteMediaBlob, listAllMediaBlobIds } from '../lib/mediaStore';
import { auditWorkspaceIntegrity, buildWorkspaceSummaryCsv, countWorkspaceRecords, type IntegrityReport } from '../lib/workspaceAnalytics';

type Props = {
  workspace: Workspace;
  onUpdateProfile: (patch: { workspaceName: string; ownerDisplayName: string }) => void;
  onExportBackup: (encrypted: boolean) => void;
  onResetWorkspace: () => Promise<void>;
  notify: (message: string) => void;
};

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export default function BackupHealthPanel({
  workspace,
  onUpdateProfile,
  onExportBackup,
  onResetWorkspace,
  notify,
}: Props) {
  const [usage, setUsage] = useState<{ used: number; quota: number; supported: boolean }>({ used: 0, quota: 0, supported: false });
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [report, setReport] = useState<IntegrityReport | null>(null);
  const [checking, setChecking] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [wsName, setWsName] = useState(workspace.workspaceName);
  const [ownerName, setOwnerName] = useState(workspace.ownerDisplayName || '');
  const [resetPhrase, setResetPhrase] = useState('');
  const [showResetBox, setShowResetBox] = useState(false);
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    setWsName(workspace.workspaceName);
    setOwnerName(workspace.ownerDisplayName || '');
  }, [workspace.workspaceName, workspace.ownerDisplayName]);

  const refreshStorage = async () => {
    try {
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        setUsage({ used: est.usage || 0, quota: est.quota || 0, supported: true });
      }
      if (navigator.storage?.persisted) {
        setPersisted(await navigator.storage.persisted());
      }
    } catch {
      setUsage({ used: 0, quota: 0, supported: false });
    }
  };

  useEffect(() => {
    void refreshStorage();
  }, [workspace.mediaAssets.length, workspace.memories.length]);

  const runIntegrityAudit = async () => {
    setChecking(true);
    try {
      const storedIds = await listAllMediaBlobIds();
      const result = auditWorkspaceIntegrity(workspace, storedIds);
      setReport(result);
      await refreshStorage();
      if (!result.missingMediaIds.length && !result.orphanedBlobIds.length) {
        notify(`Media integrity verified: all ${result.healthyMediaCount} attachment(s) are healthy.`);
      } else {
        notify(`Integrity check finished: ${result.missingMediaIds.length} missing, ${result.orphanedBlobIds.length} orphaned file(s).`);
      }
    } catch {
      notify('Could not inspect local media storage in this browser.');
    } finally {
      setChecking(false);
    }
  };

  const cleanOrphans = async () => {
    if (!report || !report.orphanedBlobIds.length) return;
    setCleaning(true);
    try {
      for (const id of report.orphanedBlobIds) {
        await deleteMediaBlob(id);
      }
      notify(`Cleaned ${report.orphanedBlobIds.length} orphaned media file(s) from browser storage.`);
      await runIntegrityAudit();
    } catch {
      notify('Could not clean orphaned files.');
    } finally {
      setCleaning(false);
    }
  };

  const totalRecords = countWorkspaceRecords(workspace);
  const daysSinceBackup = workspace.lastBackupAt
    ? Math.floor((Date.now() - new Date(workspace.lastBackupAt).getTime()) / 86_400_000)
    : null;
  const recordsSinceBackup =
    typeof workspace.lastBackupRecordCount === 'number'
      ? Math.max(0, totalRecords - workspace.lastBackupRecordCount)
      : totalRecords;
  const needsBackupNudge = totalRecords > 0 && (daysSinceBackup === null || daysSinceBackup >= 14 || recordsSinceBackup >= 10);
  const pct = usage.quota > 0 ? Math.min(100, Math.max(1, Math.round((usage.used / usage.quota) * 100))) : 0;

  const saveProfile = () => {
    const cleanWorkspaceName = wsName.trim().slice(0, 120) || 'My Year of Us';
    const cleanOwnerName = ownerName.trim().slice(0, 100);
    onUpdateProfile({ workspaceName: cleanWorkspaceName, ownerDisplayName: cleanOwnerName });
    notify('Workspace profile updated.');
  };

  const exportCsvSummary = () => {
    const csv = buildWorkspaceSummaryCsv(workspace);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `a-year-of-us-summary-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    notify('CSV summary exported (private journal entries and sealed letters excluded).');
  };

  const confirmReset = async () => {
    if (resetPhrase.trim().toUpperCase() !== 'ERASE') return notify('Type ERASE to confirm resetting this device.');
    setResetting(true);
    try {
      await onResetWorkspace();
      setShowResetBox(false);
      setResetPhrase('');
      setReport(null);
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="backup-health-stack">
      <section className="health-card">
        <div className="module-heading">
          <div>
            <span className="eyebrow-small">YOUR WORKSPACE IDENTITY</span>
            <h3>Profile & personalisation</h3>
            <p>Customise how your workspace is titled on exports, yearbooks, and collaborative circles.</p>
          </div>
        </div>
        <div className="form-grid">
          <label>
            Workspace title
            <input value={wsName} onChange={e => setWsName(e.target.value)} placeholder="My Year of Us" />
          </label>
          <label>
            Your display name (for Circles & celebrations)
            <input value={ownerName} onChange={e => setOwnerName(e.target.value)} placeholder="e.g. Jordan" />
          </label>
        </div>
        <div className="button-row">
          <button className="btn btn-dark" onClick={saveProfile}>Save profile</button>
        </div>
      </section>

      <section className="health-card">
        <div className="module-heading">
          <div>
            <span className="eyebrow-small">BACKUP HEALTH & STORAGE</span>
            <h3>Storage & media integrity</h3>
            <p>Monitor browser storage usage, track when you last exported a backup, and verify every attached photo and video.</p>
          </div>
          <div className="button-row">
            <button className="btn btn-outline" disabled={totalRecords === 0} onClick={exportCsvSummary}>
              <Download size={14} /> Export CSV
            </button>
            <button className="btn btn-outline" disabled={checking} onClick={() => void runIntegrityAudit()}>
              <Wrench size={14} /> {checking ? 'Checking…' : 'Run integrity check'}
            </button>
          </div>
        </div>

        <div className="health-metrics-grid">
          <div className="health-metric-tile">
            <span><HardDrive size={15} /> Browser storage</span>
            <strong>{usage.supported ? formatBytes(usage.used) : 'Unavailable'}</strong>
            <small>{usage.supported && usage.quota ? `of ${formatBytes(usage.quota)} quota (${pct}%)` : 'Estimate unsupported'}</small>
            {usage.supported && usage.quota > 0 && (
              <div className="storage-meter">
                <div className="storage-meter-fill" style={{ width: `${pct}%` }} />
              </div>
            )}
          </div>

          <div className="health-metric-tile">
            <span><ShieldCheck size={15} /> Storage durability</span>
            <strong>{persisted === null ? 'Standard' : persisted ? 'Persistent' : 'Best-effort'}</strong>
            <small>{persisted ? 'Browser granted persistent storage' : 'Export periodic backups for safety'}</small>
          </div>

          <div className="health-metric-tile">
            <span><Database size={15} /> Last backup</span>
            <strong>
              {workspace.lastBackupAt
                ? daysSinceBackup === 0
                  ? 'Today'
                  : `${daysSinceBackup}d ago`
                : 'Not yet backed up'}
            </strong>
            <small>
              {workspace.lastBackupAt
                ? new Date(workspace.lastBackupAt).toLocaleDateString()
                : `${totalRecords} record(s) currently local-only`}
            </small>
          </div>
        </div>

        {needsBackupNudge && (
          <div className="health-nudge-banner">
            <AlertTriangle size={17} />
            <div>
              <strong>Recommended: export a fresh backup</strong>
              <p>
                {workspace.lastBackupAt
                  ? `You have added ${recordsSinceBackup} record(s) since your last backup on ${new Date(workspace.lastBackupAt).toLocaleDateString()}.`
                  : `You have ${totalRecords} saved record(s) on this device with no backup exported yet.`}
              </p>
            </div>
            <div className="button-row">
              <button className="btn btn-dark" onClick={() => onExportBackup(true)}>
                <Download size={14} /> Encrypted backup
              </button>
              <button className="btn btn-outline" onClick={() => onExportBackup(false)}>
                JSON backup
              </button>
            </div>
          </div>
        )}

        {report && (
          <div className={`integrity-report ${report.missingMediaIds.length ? 'has-warning' : 'is-healthy'}`}>
            <div className="integrity-report-head">
              {report.missingMediaIds.length === 0 ? <CheckCircle2 size={17} /> : <AlertTriangle size={17} />}
              <div>
                <strong>
                  {report.missingMediaIds.length === 0
                    ? `All ${report.healthyMediaCount} referenced media file(s) are intact`
                    : `${report.missingMediaIds.length} referenced file(s) missing from local storage`}
                </strong>
                <small>
                  {report.totalRecords} total records · {report.storedBlobIds.length} file(s) in IndexedDB · {report.orphanedBlobIds.length} orphaned blob(s)
                </small>
              </div>
              {report.orphanedBlobIds.length > 0 && (
                <button className="btn btn-outline" disabled={cleaning} onClick={() => void cleanOrphans()}>
                  <RefreshCw size={14} /> {cleaning ? 'Cleaning…' : `Clean ${report.orphanedBlobIds.length} orphan(s)`}
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      <section className="health-card danger-card">
        <div className="row-between">
          <div>
            <span className="eyebrow-small">DEVICE DATA RESET</span>
            <h3>Reset local workspace</h3>
            <p>Clears all local records and stored media files on this browser. Cloud backups (if enabled) are not deleted.</p>
          </div>
          <button className="btn btn-outline" onClick={() => setShowResetBox(v => !v)}>
            <Trash2 size={14} /> {showResetBox ? 'Cancel' : 'Reset device'}
          </button>
        </div>
        {showResetBox && (
          <div className="reset-confirm-box">
            <label>
              Type <code>ERASE</code> to permanently clear local records and media on this device:
              <input value={resetPhrase} onChange={e => setResetPhrase(e.target.value)} placeholder="ERASE" />
            </label>
            <div className="button-row">
              <button className="btn btn-danger" disabled={resetting || resetPhrase.trim().toUpperCase() !== 'ERASE'} onClick={() => void confirmReset()}>
                {resetting ? 'Erasing…' : 'Confirm erase local workspace'}
              </button>
              <button className="btn btn-outline" onClick={() => { setShowResetBox(false); setResetPhrase(''); }}>
                Keep my data
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
