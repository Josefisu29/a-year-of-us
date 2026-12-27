import { useState } from 'react';
import type { User } from 'firebase/auth';
import { Cloud, CloudDownload, CloudUpload, LogIn, LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import type { Workspace } from '../data/seed';
import { signInWithGoogle, signOutUser } from '../lib/firebase';

type Props = {
  user: User | null;
  workspace: Workspace;
  syncing: boolean;
  onPushNow: () => Promise<void>;
  onPullNow: () => Promise<void>;
  onToggleAutoSync: (enabled: boolean) => void;
  notify: (message: string) => void;
};

export default function CloudSyncPanel({
  user,
  workspace,
  syncing,
  onPushNow,
  onPullNow,
  onToggleAutoSync,
  notify,
}: Props) {
  const [authBusy, setAuthBusy] = useState(false);

  const handleSignIn = async () => {
    setAuthBusy(true);
    try {
      const signedIn = await signInWithGoogle();
      notify(`Signed in as ${signedIn.displayName || signedIn.email}. Optional cloud sync is ready.`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Sign-in was cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        notify('Could not complete Google sign-in. Please allow pop-ups and try again.');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    try {
      await signOutUser();
      notify('Signed out. Your workspace remains fully available offline on this device.');
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <section className="health-card cloud-sync-card">
      <div className="module-heading">
        <div>
          <span className="eyebrow-small">OPTIONAL CLOUD SYNC & LIVE COLLABORATION</span>
          <h3>Cross-device cloud backup & live links</h3>
          <p>
            A Year of Us always works 100% locally first. Sign in with Google only if you want private multi-device sync,
            real-time Live Circles, or hosted Celebration RSVP links.
          </p>
        </div>
        <span className={`sync-pill ${user ? 'connected' : ''}`}>
          <Cloud size={14} /> {user ? 'Connected' : 'Local-only'}
        </span>
      </div>

      {!user ? (
        <div className="cloud-signed-out-box">
          <div className="cloud-benefits">
            <div><ShieldCheck size={15} /> Private owner-only workspace sync in Firestore</div>
            <div><RefreshCw size={15} /> Real-time collaborative Live Circles with friends & family</div>
            <div><CloudUpload size={15} /> Hosted Celebration RSVP links with live guest responses</div>
          </div>
          <button className="btn btn-dark" disabled={authBusy} onClick={() => void handleSignIn()}>
            <LogIn size={15} /> {authBusy ? 'Connecting…' : 'Sign in with Google'}
          </button>
        </div>
      ) : (
        <div className="cloud-signed-in-box">
          <div className="cloud-account-row">
            <div className="cloud-account-meta">
              {user.photoURL ? (
                <img className="cloud-avatar" src={user.photoURL} alt={user.displayName || 'Account'} referrerPolicy="no-referrer" />
              ) : (
                <span className="avatar" style={{ background: '#21483d' }}>
                  {(user.displayName || user.email || 'U').slice(0, 2).toUpperCase()}
                </span>
              )}
              <div>
                <strong>{user.displayName || 'Signed-in account'}</strong>
                <small>{user.email} · {workspace.lastCloudSyncAt ? `Last synced ${new Date(workspace.lastCloudSyncAt).toLocaleString()}` : 'Not synced yet'}</small>
              </div>
            </div>
            <button className="btn btn-outline" disabled={authBusy} onClick={() => void handleSignOut()}>
              <LogOut size={14} /> Sign out
            </button>
          </div>

          <label className="check-row">
            <input
              type="checkbox"
              checked={Boolean(workspace.cloudSyncEnabled)}
              onChange={e => onToggleAutoSync(e.target.checked)}
            />
            Automatically sync workspace text & records when changes are saved (large photos & videos remain local-only in IndexedDB for privacy and speed)
          </label>

          <div className="button-row">
            <button className="btn btn-dark" disabled={syncing} onClick={() => void onPushNow()}>
              <CloudUpload size={15} /> {syncing ? 'Syncing…' : 'Sync to cloud now'}
            </button>
            <button className="btn btn-outline" disabled={syncing} onClick={() => void onPullNow()}>
              <CloudDownload size={15} /> Pull from cloud
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
