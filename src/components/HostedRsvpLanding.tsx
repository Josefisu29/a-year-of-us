import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { CalendarDays, CheckCircle2, Clock3, LogIn, MapPin, Sprout } from 'lucide-react';
import {
  getMyHostedRsvp,
  submitHostedRsvp,
  subscribeHostedCelebration,
  type HostedCelebrationRecord,
} from '../lib/cloudSync';
import { signInWithGoogle } from '../lib/firebase';

type Props = {
  celebrationId: string;
  user: User | null;
  onExit: () => void;
};

export default function HostedRsvpLanding({ celebrationId, user, onExit }: Props) {
  const [celebration, setCelebration] = useState<HostedCelebrationRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [guestName, setGuestName] = useState('');
  const [status, setStatus] = useState<'attending' | 'maybe' | 'declined'>('attending');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError('');
    const unsub = subscribeHostedCelebration(
      celebrationId,
      data => {
        if (!data) {
          setError('This celebration invitation could not be found.');
          setCelebration(null);
        } else {
          setError('');
          setCelebration(data);
        }
        setLoading(false);
      },
      () => {
        setError('Could not load this celebration invitation.');
        setLoading(false);
      }
    );
    return () => unsub();
  }, [celebrationId]);

  const userUid = user?.uid;
  const userDisplayName = user?.displayName;
  const celebrationDocId = celebration?.id;

  useEffect(() => {
    if (!userUid || !celebrationDocId) return;
    let active = true;
    setGuestName(prev => prev || userDisplayName || '');
    getMyHostedRsvp(celebrationDocId, userUid)
      .then(existing => {
        if (!active || !existing) return;
        setGuestName(existing.guestName);
        setStatus(existing.status);
        setNote(existing.note);
        setSaved(true);
      })
      .catch(() => {
        // First time responding
      });
    return () => { active = false; };
  }, [userUid, userDisplayName, celebrationDocId]);

  const handleSubmit = async () => {
    if (!user || !celebration) return;
    if (!guestName.trim()) return;
    setSaving(true);
    setError('');
    try {
      await submitHostedRsvp({
        celebrationId: celebration.id,
        uid: user.uid,
        guestName: guestName.trim(),
        status,
        note: note.trim(),
      });
      setSaved(true);
    } catch {
      setError('Could not save your RSVP. This celebration may have closed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="public-shell">
      <div className={`public-card hosted-rsvp-card theme-${celebration?.theme || 'evergreen'}`}>
        <div className="public-brand">
          <Sprout size={18} /> A Year of Us · Celebration Invitation
        </div>

        {loading ? (
          <p>Loading celebration invitation…</p>
        ) : error && !celebration ? (
          <>
            <h1>Invitation unavailable</h1>
            <p>{error}</p>
            <button className="btn btn-dark" onClick={onExit}>Open A Year of Us</button>
          </>
        ) : celebration ? (
          <>
            <span className="eyebrow-small">{celebration.type.toUpperCase()} · HOSTED BY {celebration.host.toUpperCase()}</span>
            <h1>{celebration.title}</h1>
            <div className="rsvp-meta-strip">
              <span><CalendarDays size={15} /> {celebration.date}{celebration.endDate && celebration.endDate > celebration.date ? ` – ${celebration.endDate}` : ''}</span>
              {celebration.time && <span><Clock3 size={15} /> {celebration.time}</span>}
              {celebration.location && <span><MapPin size={15} /> {celebration.location}</span>}
            </div>
            {celebration.description && <p className="public-message">{celebration.description}</p>}

            <div className="rsvp-response-box">
              {celebration.status === 'completed' ? (
                <p>This celebration has already taken place and RSVPs are now closed.</p>
              ) : !user ? (
                <div className="rsvp-auth-prompt">
                  <p>Sign in with Google to send your verified RSVP directly to {celebration.host}.</p>
                  <button
                    className="btn btn-dark"
                    onClick={() => void signInWithGoogle().catch(() => setError('Sign-in was cancelled.'))}
                  >
                    <LogIn size={15} /> Sign in with Google to RSVP
                  </button>
                </div>
              ) : (
                <div className="rsvp-form">
                  {saved && (
                    <div className="rsvp-confirmed-banner">
                      <CheckCircle2 size={16} /> Your RSVP ({status}) has been recorded! You can update it anytime below.
                    </div>
                  )}
                  <label>
                    Your name
                    <input value={guestName} onChange={e => setGuestName(e.target.value)} placeholder="Your full name" />
                  </label>
                  <div className="rsvp-status-choices">
                    {(['attending', 'maybe', 'declined'] as const).map(choice => (
                      <button
                        key={choice}
                        type="button"
                        className={`rsvp-choice-btn ${status === choice ? 'selected' : ''}`}
                        onClick={() => setStatus(choice)}
                      >
                        {choice === 'attending' ? 'Attending' : choice === 'maybe' ? 'Maybe' : 'Unable to attend'}
                      </button>
                    ))}
                  </div>
                  <label>
                    Note for {celebration.host} (optional)
                    <textarea rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="Dietary notes, song requests, or a warm wish..." />
                  </label>
                  {error && <p className="field-hint">{error}</p>}
                  <button className="btn btn-dark" disabled={saving || !guestName.trim()} onClick={() => void handleSubmit()}>
                    {saving ? 'Saving RSVP…' : saved ? 'Update my RSVP' : 'Send RSVP'}
                  </button>
                </div>
              )}
            </div>

            <div className="public-footer-actions">
              <button className="btn btn-outline" onClick={onExit}>Open my own A Year of Us workspace</button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
