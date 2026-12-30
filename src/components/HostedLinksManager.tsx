import { useEffect, useRef, useState } from 'react';
import {
  Check, Copy, ExternalLink, KeyRound, LockKeyhole, QrCode, RefreshCw, RotateCcw, ShieldOff, Trash2
} from 'lucide-react';
import type { HostedLinkEntry, HostedLinkStatus } from '../data/seed';
import {
  buildHostedLinkUrl, deleteHostedLinkApi, refreshHostedStatuses, republishHostedLinkApi,
  revokeHostedLinkApi, updateHostedLinkPasswordApi
} from '../lib/hostedLinksClient';
import { subscribeHostedRealtime } from '../lib/countdowns/countdownRealtime';
import { copyTextSafely } from '../lib/shareEngine';
import QrCodeModal from './QrCodeModal';

type Props = {
  links: HostedLinkEntry[];
  onLinksChange: (links: HostedLinkEntry[]) => void;
  notify: (message: string) => void;
};

export default function HostedLinksManager({ links, onLinksChange, notify }: Props) {
  const [busyId, setBusyId] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [passwordTargetId, setPasswordTargetId] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const [qrTarget, setQrTarget] = useState<HostedLinkEntry | null>(null);
  const [copiedId, setCopiedId] = useState('');
  const linksRef = useRef(links);
  const onLinksChangeRef = useRef(onLinksChange);
  linksRef.current = links;
  onLinksChangeRef.current = onLinksChange;

  const shareIdsKey = links.map(l => l.shareId).sort().join(',');

  useEffect(() => {
    const shareIds = shareIdsKey ? shareIdsKey.split(',').filter(Boolean) : [];
    if (shareIds.length === 0) return;

    const silentResync = async () => {
      try {
        const map = await refreshHostedStatuses(linksRef.current.map(l => l.shareId));
        onLinksChangeRef.current(
          linksRef.current.map(item => {
            const remote = map[item.shareId];
            if (!remote) return item;
            return {
              ...item,
              status: remote.status,
              version: remote.version ?? item.version,
              passwordProtected: remote.passwordProtected ?? item.passwordProtected,
              expiresAt: remote.expiresAt ?? item.expiresAt,
              revokedAt: remote.revokedAt ?? (remote.status === 'active' || remote.status === 'password-protected' ? undefined : item.revokedAt),
              updatedAt: remote.updatedAt ?? item.updatedAt,
            };
          })
        );
      } catch {
        // Ignore transient offline errors during background resync
      }
    };

    return subscribeHostedRealtime(
      shareIds,
      msg => {
        if (msg.type !== 'hosted:updated' || !msg.shareId || !msg.hosted) return;
        const update = msg.hosted;
        const current = linksRef.current;
        if (!current.some(l => l.shareId === update.shareId)) return;

        if (update.deleted || update.action === 'deleted') {
          onLinksChangeRef.current(current.filter(l => l.shareId !== update.shareId));
          return;
        }
        onLinksChangeRef.current(
          current.map(item => {
            if (item.shareId !== update.shareId) return item;
            const nextStatus = (update.status || item.status) as HostedLinkStatus;
            return {
              ...item,
              status: nextStatus,
              version: update.version ?? item.version,
              passwordProtected: update.passwordProtected ?? item.passwordProtected,
              expiresAt: update.expiresAt ?? item.expiresAt,
              revokedAt:
                update.action === 'republished'
                  ? undefined
                  : (update.revokedAt ?? item.revokedAt),
              updatedAt: update.updatedAt ?? item.updatedAt,
            };
          })
        );
      },
      () => {
        void silentResync();
      }
    );
  }, [shareIdsKey]);

  const syncStatuses = async () => {
    if (!links.length) return;
    setRefreshing(true);
    try {
      const map = await refreshHostedStatuses(links.map(l => l.shareId));
      onLinksChange(
        links.map(item => {
          const remote = map[item.shareId];
          if (!remote) return item;
          return {
            ...item,
            status: remote.status,
            passwordProtected: remote.passwordProtected ?? item.passwordProtected,
            expiresAt: remote.expiresAt ?? item.expiresAt,
            revokedAt: remote.revokedAt ?? item.revokedAt,
          };
        })
      );
      notify('Hosted link statuses refreshed from server.');
    } catch {
      notify('Could not refresh hosted link statuses.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleRevoke = async (entry: HostedLinkEntry) => {
    setBusyId(entry.shareId);
    try {
      const meta = await revokeHostedLinkApi(entry.shareId, entry.ownerToken);
      onLinksChange(links.map(l => (l.shareId === entry.shareId ? { ...l, status: meta.status, revokedAt: meta.revokedAt } : l)));
      notify(`Revoked “${entry.title}”. Both the story and its hosted media are now blocked server-side.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not revoke hosted link.');
    } finally {
      setBusyId('');
    }
  };

  const handleRepublish = async (entry: HostedLinkEntry) => {
    setBusyId(entry.shareId);
    try {
      const meta = await republishHostedLinkApi(entry.shareId, entry.ownerToken, undefined, entry.storageMode === 'guest-cloud' ? 14 : undefined);
      onLinksChange(
        links.map(l =>
          l.shareId === entry.shareId
            ? { ...l, status: meta.status, version: meta.version, expiresAt: meta.expiresAt, revokedAt: undefined, updatedAt: meta.updatedAt }
            : l
        )
      );
      notify(`Republished “${entry.title}” (v${meta.version}).`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not republish link.');
    } finally {
      setBusyId('');
    }
  };

  const handlePasswordSave = async (entry: HostedLinkEntry, remove = false) => {
    if (!remove && newPassword.trim().length < 6) {
      return notify('Choose a password with at least 6 characters.');
    }
    setBusyId(entry.shareId);
    try {
      const meta = await updateHostedLinkPasswordApi(entry.shareId, entry.ownerToken, remove ? null : newPassword.trim());
      onLinksChange(
        links.map(l =>
          l.shareId === entry.shareId
            ? { ...l, status: meta.status, passwordProtected: meta.passwordProtected, updatedAt: meta.updatedAt }
            : l
        )
      );
      setPasswordTargetId('');
      setNewPassword('');
      notify(remove ? 'Password protection removed. Existing access tokens rotated.' : 'Server-side password updated. Previous unlock sessions were invalidated.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update password.');
    } finally {
      setBusyId('');
    }
  };

  const handleDelete = async (entry: HostedLinkEntry) => {
    setBusyId(entry.shareId);
    try {
      await deleteHostedLinkApi(entry.shareId, entry.ownerToken);
      onLinksChange(links.filter(l => l.shareId !== entry.shareId));
      setConfirmDeleteId('');
      notify(`Permanently deleted hosted link and media for “${entry.title}”.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete hosted link.');
    } finally {
      setBusyId('');
    }
  };

  const copyLink = async (entry: HostedLinkEntry) => {
    const url = buildHostedLinkUrl(entry.shareId);
    const res = await copyTextSafely(url);
    if (res.ok) {
      setCopiedId(entry.shareId);
      notify('Hosted link copied.');
      window.setTimeout(() => setCopiedId(''), 1800);
    } else {
      notify(res.error || 'Could not copy link automatically.');
    }
  };

  return (
    <div className="hosted-links-manager">
      <div className="hosted-manager-head">
        <div>
          <span className="eyebrow-small">HOSTED LINK CONTROL & REVOCATION</span>
          <h3>Published Hosted Links ({links.length})</h3>
          <p>Revoke access, change passwords, extend temporary guest retention, or generate scannable QR codes. Server-side enforcement immediately blocks revoked links and their media.</p>
        </div>
        <button type="button" className="wrapped-outline compact" onClick={() => void syncStatuses()} disabled={refreshing || !links.length}>
          <RefreshCw size={14} /> {refreshing ? 'Refreshing…' : 'Verify live status'}
        </button>
      </div>

      <div className="hosted-honesty-note">
        <strong>Revocation boundary:</strong> Hosted links (<code>#hosted=…</code>) are enforced on the server and can be revoked or password-locked at any time. Static text-only URL-fragment links (<code>#share=…</code>) carry their text directly in the URL and cannot be remotely revoked once forwarded.
      </div>

      {links.length ? (
        <div className="hosted-link-list">
          {links.map(entry => {
            const url = buildHostedLinkUrl(entry.shareId);
            const isBusy = busyId === entry.shareId;
            return (
              <article key={entry.shareId} className={`hosted-link-card status-${entry.status}`}>
                <div className="hosted-link-main">
                  <div className="hosted-link-badges">
                    <span className={`hosted-status-badge badge-${entry.status}`}>{entry.status.replace('-', ' ')}</span>
                    <span className="hosted-mode-pill">{entry.storageMode === 'guest-cloud' ? 'Guest Cloud' : 'Registered Cloud'}</span>
                    {entry.passwordProtected && <span className="hosted-lock-pill"><LockKeyhole size={12} /> Password</span>}
                    <span className="hosted-ver-pill">v{entry.version} · {entry.mediaCount} media</span>
                  </div>
                  <strong>{entry.title}</strong>
                  <small>
                    {entry.recipient ? `For ${entry.recipient} · ` : ''}
                    Created {new Date(entry.createdAt).toLocaleDateString()}
                    {entry.expiresAt ? ` · Expires ${new Date(entry.expiresAt).toLocaleDateString()}` : ''}
                    {entry.revokedAt ? ` · Revoked ${new Date(entry.revokedAt).toLocaleDateString()}` : ''}
                  </small>
                </div>

                <div className="hosted-link-actions">
                  <button type="button" className="wrapped-outline compact" onClick={() => void copyLink(entry)}>
                    {copiedId === entry.shareId ? <Check size={13} /> : <Copy size={13} />} {copiedId === entry.shareId ? 'Copied' : 'Copy'}
                  </button>
                  <button type="button" className="wrapped-outline compact" onClick={() => setQrTarget(entry)}>
                    <QrCode size={13} /> QR
                  </button>
                  <a className="wrapped-outline compact" href={url}>
                    <ExternalLink size={13} /> Open
                  </a>
                  <button
                    type="button"
                    className="wrapped-outline compact"
                    disabled={isBusy || entry.status === 'deleted'}
                    onClick={() => {
                      setPasswordTargetId(passwordTargetId === entry.shareId ? '' : entry.shareId);
                      setNewPassword('');
                    }}
                  >
                    <KeyRound size={13} /> Password
                  </button>
                  {entry.status === 'revoked' || entry.status === 'expired' ? (
                    <button type="button" className="wrapped-primary compact" disabled={isBusy} onClick={() => void handleRepublish(entry)}>
                      <RotateCcw size={13} /> Republish
                    </button>
                  ) : (
                    <button type="button" className="wrapped-outline compact danger-btn" disabled={isBusy} onClick={() => void handleRevoke(entry)}>
                      <ShieldOff size={13} /> Revoke
                    </button>
                  )}
                  {confirmDeleteId === entry.shareId ? (
                    <button type="button" className="wrapped-primary compact danger-btn" disabled={isBusy} onClick={() => void handleDelete(entry)}>
                      Confirm delete
                    </button>
                  ) : (
                    <button type="button" className="wrapped-icon-btn" aria-label={`Delete hosted link ${entry.title}`} onClick={() => setConfirmDeleteId(entry.shareId)}>
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>

                {passwordTargetId === entry.shareId && (
                  <div className="hosted-password-editor">
                    <input
                      type="password"
                      value={newPassword}
                      onChange={e => setNewPassword(e.target.value)}
                      placeholder="New password (min 6 characters)"
                      aria-label="New hosted link password"
                    />
                    <button type="button" className="wrapped-primary compact" disabled={isBusy} onClick={() => void handlePasswordSave(entry, false)}>
                      Save password
                    </button>
                    {entry.passwordProtected && (
                      <button type="button" className="wrapped-outline compact" disabled={isBusy} onClick={() => void handlePasswordSave(entry, true)}>
                        Remove password
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <p className="field-hint">No hosted links published yet. Publish a Guest Cloud or Registered Cloud link from Wrapped Studio or Appreciation Campaigns to manage it here.</p>
      )}

      <QrCodeModal
        open={Boolean(qrTarget)}
        title={qrTarget?.title || 'Hosted Keepsake'}
        recipient={qrTarget?.recipient}
        url={qrTarget ? buildHostedLinkUrl(qrTarget.shareId) : ''}
        onClose={() => setQrTarget(null)}
        notify={notify}
      />
    </div>
  );
}
