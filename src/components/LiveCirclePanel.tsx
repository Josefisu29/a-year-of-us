import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Archive, Cloud, Copy, LogIn, Plus, Send, Trash2, UserPlus, UsersRound } from 'lucide-react';
import {
  addLiveCircleContribution,
  archiveLiveCircle,
  createLiveCircle,
  deleteLiveCircleContribution,
  getLiveCircle,
  joinLiveCircle,
  leaveLiveCircle,
  listOwnedLiveCircles,
  subscribeLiveCircleData,
  type LiveCircleContributionRecord,
  type LiveCircleMemberRecord,
  type LiveCircleRecord,
} from '../lib/cloudSync';
import { signInWithGoogle } from '../lib/firebase';
import { buildCanonicalShareUrl, copyTextSafely } from '../lib/shareEngine';

type Props = {
  user: User | null;
  savedCircleIds: string[];
  ownerDisplayName: string;
  initialJoinCircleId?: string;
  onSaveCircleId: (circleId: string) => void;
  onRemoveCircleId: (circleId: string) => void;
  onClearInitialJoin?: () => void;
  notify: (message: string) => void;
};

export default function LiveCirclePanel({
  user,
  savedCircleIds,
  ownerDisplayName,
  initialJoinCircleId,
  onSaveCircleId,
  onRemoveCircleId,
  onClearInitialJoin,
  notify,
}: Props) {
  const [circles, setCircles] = useState<LiveCircleRecord[]>([]);
  const [activeId, setActiveId] = useState('');
  const [members, setMembers] = useState<LiveCircleMemberRecord[]>([]);
  const [contributions, setContributions] = useState<LiveCircleContributionRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [theme, setTheme] = useState('evergreen');
  const [defaultRole, setDefaultRole] = useState<'contributor' | 'viewer'>('contributor');

  const [joinInput, setJoinInput] = useState(initialJoinCircleId || '');
  const [contribTitle, setContribTitle] = useState('');
  const [contribMessage, setContribMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (initialJoinCircleId) setJoinInput(initialJoinCircleId);
  }, [initialJoinCircleId]);

  const loadCircles = async () => {
    if (!user) {
      setCircles([]);
      return;
    }
    setLoading(true);
    try {
      const owned = await listOwnedLiveCircles(user.uid);
      const map = new Map<string, LiveCircleRecord>(owned.map(c => [c.id, c]));
      for (const id of savedCircleIds) {
        if (!map.has(id)) {
          try {
            const fetched = await getLiveCircle(id);
            if (fetched) map.set(fetched.id, fetched);
          } catch {
            // Skip inaccessible circles
          }
        }
      }
      const list = Array.from(map.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      setCircles(list);
      if (!activeId && list[0]) setActiveId(list[0].id);
    } catch {
      notify('Could not load Live Circles right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCircles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, savedCircleIds.join(',')]);

  const active = circles.find(c => c.id === activeId) || null;

  useEffect(() => {
    if (!user || !active) {
      setMembers([]);
      setContributions([]);
      return;
    }
    const unsub = subscribeLiveCircleData(
      active.id,
      setMembers,
      setContributions,
      () => notify('Live Circle updates paused. Ensure you are a member of this circle.')
    );
    return () => unsub();
  }, [user, active, notify]);

  const displayName = (ownerDisplayName || user?.displayName || user?.email?.split('@')[0] || 'Member').trim();

  const handleCreate = async () => {
    if (!user) return;
    if (!name.trim()) return notify('Enter a name for your Live Circle.');
    setBusy(true);
    try {
      const created = await createLiveCircle({
        uid: user.uid,
        ownerName: displayName,
        name: name.trim(),
        description: description.trim(),
        theme,
        defaultInviteRole: defaultRole,
      });
      onSaveCircleId(created.id);
      setCircles(prev => [created, ...prev.filter(c => c.id !== created.id)]);
      setActiveId(created.id);
      setCreating(false);
      setName('');
      setDescription('');
      notify('Live Circle created! Share the invite link so others can contribute in real time.');
    } catch {
      notify('Could not create Live Circle. Please verify your sign-in and try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (rawId?: string) => {
    if (!user) return;
    const raw = (rawId ?? joinInput).trim();
    const extracted = raw.includes('#live-circle=') ? raw.split('#live-circle=')[1].split('&')[0] : raw;
    if (!extracted || !/^[a-zA-Z0-9_-]{3,128}$/.test(extracted)) {
      return notify('Paste a valid Live Circle invite link or ID.');
    }
    setBusy(true);
    try {
      const circle = await joinLiveCircle(extracted, user.uid, displayName);
      onSaveCircleId(circle.id);
      setCircles(prev => [circle, ...prev.filter(c => c.id !== circle.id)]);
      setActiveId(circle.id);
      setJoinInput('');
      onClearInitialJoin?.();
      notify(`Joined Live Circle “${circle.name}”.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not join this Live Circle.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddContribution = async () => {
    if (!user || !active) return;
    if (!contribTitle.trim() || !contribMessage.trim()) return notify('Write both a title and a message.');
    setBusy(true);
    try {
      await addLiveCircleContribution({
        circleId: active.id,
        uid: user.uid,
        authorName: displayName,
        title: contribTitle.trim(),
        message: contribMessage.trim(),
      });
      setContribTitle('');
      setContribMessage('');
      notify('Contribution shared live with everyone in the Circle.');
    } catch {
      notify('Could not post contribution. Viewers cannot post and archived circles are read-only.');
    } finally {
      setBusy(false);
    }
  };

  const copyInviteLink = async (circleId: string) => {
    const link = buildCanonicalShareUrl({ type: 'circle', resourceId: circleId });
    const copied = await copyTextSafely(link);
    if (copied.ok) {
      notify('Live Circle invite link copied to clipboard.');
    } else {
      notify(copied.error || `Share this link: ${link}`);
    }
  };

  const handleArchive = async () => {
    if (!active) return;
    setBusy(true);
    try {
      await archiveLiveCircle(active.id);
      setCircles(prev => prev.map(c => (c.id === active.id ? { ...c, status: 'archived' } : c)));
      notify('Live Circle archived. Existing contributions remain readable.');
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    if (!user || !active) return;
    setBusy(true);
    try {
      await leaveLiveCircle(active.id, user.uid);
      onRemoveCircleId(active.id);
      setCircles(prev => prev.filter(c => c.id !== active.id));
      setActiveId('');
      notify(`Left Live Circle “${active.name}”.`);
    } finally {
      setBusy(false);
    }
  };

  if (!user) {
    return (
      <section className="health-card live-circle-gate">
        <div className="module-heading">
          <div>
            <span className="eyebrow-small">REAL-TIME SHARED CIRCLES</span>
            <h3>Live Collaborative Circles</h3>
            <p>
              Sign in with Google to host real-time Circles where family, friends, or teammates post tributes and memories together—no manual file exchange required.
            </p>
          </div>
          <button
            className="btn btn-dark"
            onClick={() => void signInWithGoogle().catch(() => notify('Google sign-in was cancelled.'))}
          >
            <LogIn size={15} /> Sign in with Google
          </button>
        </div>
        {initialJoinCircleId && (
          <p className="field-hint">
            You opened a Live Circle invite (<code>{initialJoinCircleId}</code>). Sign in above to join immediately.
          </p>
        )}
      </section>
    );
  }

  const myMembership = members.find(m => m.uid === user.uid);
  const canPost = active?.status === 'active' && (myMembership?.role === 'owner' || myMembership?.role === 'contributor' || active.ownerId === user.uid);

  return (
    <section className="health-card live-circle-panel">
      <div className="module-heading">
        <div>
          <span className="eyebrow-small">REAL-TIME FIRESTORE COLLABORATION</span>
          <h3>Live Collaborative Circles</h3>
          <p>Updates appear immediately for all members. Offline signed Circle packs remain available below.</p>
        </div>
        <button className="btn btn-dark" onClick={() => setCreating(v => !v)}>
          <Plus size={15} /> New Live Circle
        </button>
      </div>

      {creating && (
        <div className="feature-editor">
          <div className="form-grid">
            <label>
              Circle name
              <input value={name} onChange={e => setName(e.target.value)} placeholder="Mum's 60th Tribute Book" />
            </label>
            <label>
              Theme
              <select value={theme} onChange={e => setTheme(e.target.value)}>
                {['evergreen', 'champagne', 'cranberry', 'midnight', 'linen', 'terracotta'].map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Invited guests join as
              <select value={defaultRole} onChange={e => setDefaultRole(e.target.value as 'contributor' | 'viewer')}>
                <option value="contributor">Contributor (can add notes)</option>
                <option value="viewer">Viewer (read-only)</option>
              </select>
            </label>
          </div>
          <label>
            Description
            <textarea rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="Share a favourite memory, blessing, or note..." />
          </label>
          <div className="button-row">
            <button className="btn btn-dark" disabled={busy} onClick={() => void handleCreate()}>
              <Cloud size={14} /> {busy ? 'Creating…' : 'Create Live Circle'}
            </button>
            <button className="btn btn-outline" onClick={() => setCreating(false)}>Cancel</button>
          </div>
        </div>
      )}

      <div className="live-join-row">
        <input
          value={joinInput}
          onChange={e => setJoinInput(e.target.value)}
          placeholder="Paste a Live Circle invite link or ID to join..."
          aria-label="Live Circle invite link or ID"
        />
        <button className="btn btn-outline" disabled={busy || !joinInput.trim()} onClick={() => void handleJoin()}>
          <UserPlus size={14} /> Join Circle
        </button>
      </div>

      {loading ? (
        <p className="field-hint">Loading Live Circles…</p>
      ) : circles.length === 0 ? (
        <p className="field-hint">No Live Circles yet. Create one above or paste an invite link from a friend.</p>
      ) : (
        <div className="live-circle-layout">
          <aside className="live-circle-list">
            {circles.map(c => (
              <button
                key={c.id}
                className={`live-circle-choice ${active?.id === c.id ? 'selected' : ''}`}
                onClick={() => setActiveId(c.id)}
              >
                <strong>{c.name}</strong>
                <small>{c.status === 'archived' ? 'Archived' : 'Live'} · By {c.ownerName}</small>
              </button>
            ))}
          </aside>

          {active && (
            <div className="live-circle-detail">
              <div className="row-between">
                <div>
                  <span className="eyebrow-small">{active.status.toUpperCase()} · {members.length} MEMBER(S)</span>
                  <h4>{active.name}</h4>
                  {active.description && <p className="field-hint">{active.description}</p>}
                </div>
                <div className="button-row">
                  <button className="btn btn-outline" onClick={() => void copyInviteLink(active.id)}>
                    <Copy size={14} /> Copy invite link
                  </button>
                  {active.ownerId === user.uid && active.status === 'active' && (
                    <button className="btn btn-outline" disabled={busy} onClick={() => void handleArchive()}>
                      <Archive size={14} /> Archive
                    </button>
                  )}
                  {active.ownerId !== user.uid && (
                    <button className="btn btn-outline" disabled={busy} onClick={() => void handleLeave()}>
                      Leave
                    </button>
                  )}
                </div>
              </div>

              <div className="live-members-strip">
                <UsersRound size={14} />
                {members.map(m => (
                  <span key={m.uid} className="member-chip">
                    {m.displayName} <small>({m.role})</small>
                  </span>
                ))}
              </div>

              {canPost && (
                <div className="feature-editor live-contrib-form">
                  <input
                    value={contribTitle}
                    onChange={e => setContribTitle(e.target.value)}
                    placeholder="Contribution title (e.g. Our Sunday walks)"
                  />
                  <textarea
                    rows={3}
                    value={contribMessage}
                    onChange={e => setContribMessage(e.target.value)}
                    placeholder="Write your memory, toast, or appreciation note..."
                  />
                  <button className="btn btn-dark" disabled={busy} onClick={() => void handleAddContribution()}>
                    <Send size={14} /> Post to Live Circle
                  </button>
                </div>
              )}

              <div className="live-contributions-feed">
                {contributions.length ? (
                  contributions.map(item => (
                    <article key={item.id} className="live-contrib-card">
                      <div className="row-between">
                        <div>
                          <strong>{item.title}</strong>
                          <small>By {item.authorName} · {new Date(item.createdAt).toLocaleDateString()}</small>
                        </div>
                        {(item.authorId === user.uid || active.ownerId === user.uid) && (
                          <button
                            className="icon-button"
                            aria-label={`Delete ${item.title}`}
                            onClick={() => void deleteLiveCircleContribution(active.id, item.id)}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                      <p>{item.message}</p>
                    </article>
                  ))
                ) : (
                  <p className="field-hint">No contributions yet. Be the first to leave a note in this Live Circle.</p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
