import { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CalendarDays, CheckSquare, Cloud, Copy, Download, Gift, ImagePlus, Mail, MessageCircle, Plus, RefreshCw, Trash2, Users
} from 'lucide-react';
import type { Celebration, CelebrationGuest, ChecklistItem, GuestbookEntry, MediaAsset, Person } from '../data/seed';
import { createIcs, parseLocalDate } from '../lib/calendar';
import { signPayload, verifySignedPayload } from '../lib/cryptoIdentity';
import { saveMediaBlob } from '../lib/mediaStore';
import { publishHostedCelebration, subscribeHostedRsvps, type HostedRsvpRecord } from '../lib/cloudSync';
import { buildCanonicalShareUrl, copyTextSafely } from '../lib/shareEngine';
import { MediaPreview } from './MediaPreview';

type Props = {
  celebrations: Celebration[];
  people: Person[];
  mediaAssets: MediaAsset[];
  user: User | null;
  onChange: (items: Celebration[]) => void;
  onMediaChange: (assets: MediaAsset[]) => void;
  notify: (message: string) => void;
  workspaceName: string;
  focusCelebrationId?: string;
};

const CELEBRATION_TYPES = [
  'Birthday', 'Graduation', 'Wedding', 'Anniversary', 'Reunion', 'Achievement',
  'Promotion', 'Baby shower', 'Housewarming', 'Holiday', 'Appreciation', 'Custom'
];

const id = (kind: string) => `${kind}-${crypto.randomUUID()}`;
const dateToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const textSafe = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
const saveFile = (name: string, content: string, mime: string) => {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
};

export default function CelebrationEngine({
  celebrations, people, mediaAssets, user, onChange, onMediaChange, notify, workspaceName, focusCelebrationId
}: Props) {
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [activeId, setActiveId] = useState('');
  const [title, setTitle] = useState('');
  const [type, setType] = useState('Birthday');
  const [date, setDate] = useState(dateToday());
  const [endDate, setEndDate] = useState('');
  const [time, setTime] = useState('15:00');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [newTaskText, setNewTaskText] = useState('');
  const [rsvpStatus, setRsvpStatus] = useState<CelebrationGuest['status']>('attending');
  const [rsvpName, setRsvpName] = useState('');
  const [rsvpEmail, setRsvpEmail] = useState('');
  const [rsvpNote, setRsvpNote] = useState('');
  const [guestbookName, setGuestbookName] = useState('');
  const [guestbookMessage, setGuestbookMessage] = useState('');
  const [activeFilter, setActiveFilter] = useState('All');
  const [publishingHosted, setPublishingHosted] = useState(false);
  const [liveRsvps, setLiveRsvps] = useState<HostedRsvpRecord[]>([]);
  const importRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusCelebrationId && celebrations.some(c => c.id === focusCelebrationId)) {
      setActiveId(focusCelebrationId);
    }
  }, [focusCelebrationId, celebrations]);

  const activeSource = celebrations.find(item => item.id === activeId) || celebrations[0] || null;
  const active = activeSource
    ? {
        ...activeSource,
        guests: Array.isArray(activeSource.guests) ? activeSource.guests : [],
        guestbook: Array.isArray(activeSource.guestbook) ? activeSource.guestbook : [],
        checklist: Array.isArray(activeSource.checklist) ? activeSource.checklist : [],
      }
    : null;

  const filtered = useMemo(
    () =>
      [...celebrations]
        .filter(item => activeFilter === 'All' || item.type === activeFilter)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [celebrations, activeFilter]
  );

  // Subscribe to live Firestore RSVPs when the active celebration is published and the host is signed in
  useEffect(() => {
    if (!user || !active?.hostedId) {
      setLiveRsvps([]);
      return;
    }
    const unsub = subscribeHostedRsvps(
      active.hostedId,
      setLiveRsvps,
      () => setLiveRsvps([])
    );
    return () => unsub();
  }, [user, active?.hostedId]);

  const create = () => {
    if (!title.trim()) return notify('Add a celebration title.');
    if (!parseLocalDate(date)) return notify('Choose a valid calendar date.');
    if (endDate && !parseLocalDate(endDate)) return notify('Choose a valid end date.');
    if (endDate && endDate < date) return notify('The end date cannot be earlier than the start date.');
    const now = new Date().toISOString();
    const existing = celebrations.find(item => item.id === editingId);
    const item: Celebration = {
      id: existing?.id || id('celebration'),
      title: title.trim().slice(0, 160),
      type,
      date,
      endDate: endDate || undefined,
      time,
      location: location.trim().slice(0, 200),
      description: description.trim().slice(0, 3000),
      host: existing?.host || workspaceName || 'Host',
      theme: existing?.theme || 'evergreen',
      visibility: existing?.visibility || 'invitation',
      guests: existing?.guests || [],
      guestbook: existing?.guestbook || [],
      checklist: existing?.checklist || [],
      coverAssetId: existing?.coverAssetId,
      hostedId: existing?.hostedId,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      status: existing?.status || 'planning',
    };
    onChange(existing ? celebrations.map(value => (value.id === existing.id ? item : value)) : [item, ...celebrations]);
    setActiveId(item.id);
    setCreating(false);
    setEditingId('');
    setTitle('');
    setDescription('');
    setLocation('');
    setEndDate('');
    notify(existing ? 'Celebration details updated.' : 'Celebration created. Add guests, a cover photo, and checklist items.');
  };

  const editCelebration = (item: Celebration) => {
    setEditingId(item.id);
    setTitle(item.title);
    setType(item.type);
    setDate(item.date);
    setEndDate(item.endDate || '');
    setTime(item.time || '15:00');
    setLocation(item.location || '');
    setDescription(item.description);
    setCreating(true);
  };

  const cancelEditor = () => {
    setCreating(false);
    setEditingId('');
    setTitle('');
    setDate(dateToday());
    setEndDate('');
    setTime('15:00');
    setLocation('');
    setDescription('');
  };

  const updateActive = (patch: Partial<Celebration>) => {
    if (!active) return;
    const updated = { ...active, ...patch, updatedAt: new Date().toISOString() };
    onChange(celebrations.map(item => (item.id === active.id ? updated : item)));
  };

  const uploadCover = async (file?: File) => {
    if (!file || !active) return;
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(file.type)) {
      return notify('Use a JPG, PNG, WebP, GIF or AVIF image for the cover photo.');
    }
    if (file.size > 20 * 1024 * 1024) return notify('Cover image must be under 20 MB.');
    try {
      const assetId = id('cel-cover');
      await saveMediaBlob(assetId, file);
      onMediaChange([
        {
          id: assetId,
          name: file.name.slice(0, 180),
          mimeType: file.type,
          size: file.size,
          createdAt: new Date().toISOString(),
          kind: 'image',
          caption: active.title,
          tags: ['celebration'],
          people: [],
        },
        ...mediaAssets,
      ]);
      updateActive({ coverAssetId: assetId });
      notify('Celebration cover photo saved.');
    } catch {
      notify('Could not save cover photo.');
    } finally {
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  const addGuest = () => {
    if (!active || !guestName.trim()) return notify('Enter the guest name.');
    if (guestEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail)) return notify('Check the guest email address.');
    if (active.guests.some(guest => guest.email && guestEmail && guest.email.toLowerCase() === guestEmail.toLowerCase())) {
      return notify('This email is already on the guest list.');
    }
    const guest: CelebrationGuest = {
      id: id('guest'),
      name: guestName.trim().slice(0, 100),
      email: guestEmail.trim().slice(0, 160) || undefined,
      status: 'pending',
    };
    updateActive({ guests: [...active.guests, guest] });
    setGuestName('');
    setGuestEmail('');
    notify('Guest added to the invitation list.');
  };

  const addGuestFromPerson = (person: Person) => {
    if (!active) return;
    const already = active.guests.some(
      g => g.personId === person.id || g.name.trim().toLowerCase() === person.name.trim().toLowerCase()
    );
    if (already) return notify(`${person.name} is already on the guest list.`);
    const guest: CelebrationGuest = {
      id: id('guest'),
      personId: person.id,
      name: person.name,
      email: person.email || undefined,
      status: 'pending',
    };
    updateActive({ guests: [...active.guests, guest] });
    notify(`Added ${person.name} from My People.`);
  };

  const removeGuest = (guestId: string) => {
    if (!active) return;
    updateActive({ guests: active.guests.filter(guest => guest.id !== guestId) });
  };

  const addChecklistItem = () => {
    if (!active || !newTaskText.trim()) return;
    const item: ChecklistItem = { id: id('task'), text: newTaskText.trim().slice(0, 160), done: false };
    updateActive({ checklist: [...active.checklist, item] });
    setNewTaskText('');
  };

  const toggleChecklistItem = (taskId: string) => {
    if (!active) return;
    updateActive({
      checklist: active.checklist.map(t => (t.id === taskId ? { ...t, done: !t.done } : t)),
    });
  };

  const deleteChecklistItem = (taskId: string) => {
    if (!active) return;
    updateActive({ checklist: active.checklist.filter(t => t.id !== taskId) });
  };

  const publishLiveRsvp = async () => {
    if (!user || !active) return notify('Sign in with Google in Settings to publish a live RSVP link.');
    setPublishingHosted(true);
    try {
      const hostedId = await publishHostedCelebration(user.uid, active);
      updateActive({ hostedId });
      const link = buildCanonicalShareUrl({ type: 'rsvp', resourceId: hostedId });
      const copied = await copyTextSafely(link);
      if (copied.ok) {
        notify('Hosted RSVP invitation published and link copied to clipboard!');
      } else {
        notify(`Hosted RSVP link ready: ${link}`);
      }
    } catch {
      notify('Could not publish live RSVP link. Verify your sign-in and try again.');
    } finally {
      setPublishingHosted(false);
    }
  };

  const copyLiveRsvpLink = async () => {
    if (!active?.hostedId) return;
    const link = buildCanonicalShareUrl({ type: 'rsvp', resourceId: active.hostedId });
    const copied = await copyTextSafely(link);
    if (copied.ok) {
      notify('Live RSVP link copied to clipboard.');
    } else {
      notify(copied.error || `Share this link: ${link}`);
    }
  };

  const syncLiveRsvpsIntoGuests = () => {
    if (!active || !liveRsvps.length) return;
    const merged = [...active.guests];
    for (const rsvp of liveRsvps) {
      const idx = merged.findIndex(g => g.id === `live-${rsvp.respondentUid}` || g.name.toLowerCase() === rsvp.guestName.toLowerCase());
      const entry: CelebrationGuest = {
        id: idx >= 0 ? merged[idx].id : `live-${rsvp.respondentUid}`,
        name: rsvp.guestName,
        email: idx >= 0 ? merged[idx].email : undefined,
        status: rsvp.status,
        note: rsvp.note,
        respondedAt: rsvp.updatedAt,
      };
      if (idx >= 0) merged[idx] = entry;
      else merged.push(entry);
    }
    updateActive({ guests: merged });
    notify(`Synced ${liveRsvps.length} live RSVP response(s) into your guest list.`);
  };

  const exportGuestbook = () => {
    if (!active) return;
    if (!active.guestbook.length) return notify('There are no guestbook entries to export yet.');
    const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${textSafe(active.title)} · Guestbook</title><style>body{background:#f4f1e8;color:#293c31;font:16px/1.7 system-ui;padding:28px}main{max-width:760px;margin:auto}article{background:#fffefa;padding:24px;border:1px solid #e6e1d5;border-radius:12px;margin:14px 0}h1{font:500 42px Georgia}</style><main><p>A YEAR OF US · GUESTBOOK</p><h1>${textSafe(active.title)}</h1>${active.guestbook.map(entry => `<article><strong>${textSafe(entry.author)}</strong><p>${textSafe(entry.message)}</p><small>${textSafe(new Date(entry.createdAt).toLocaleString())}</small></article>`).join('')}</main></html>`;
    saveFile(`${slug(active.title)}-guestbook.html`, html, 'text/html;charset=utf-8');
    notify('Guestbook exported as a standalone HTML keepsake.');
  };

  const setGuestResponse = (guestId: string, status: CelebrationGuest['status'], note = '') => {
    if (!active) return;
    updateActive({
      guests: active.guests.map(guest => (guest.id === guestId ? { ...guest, status, note, respondedAt: new Date().toISOString() } : guest)),
    });
  };

  const addGuestbook = () => {
    if (!active || !guestbookName.trim() || !guestbookMessage.trim()) return notify('Add a name and a guestbook message.');
    const entry: GuestbookEntry = {
      id: id('guestbook'),
      author: guestbookName.trim().slice(0, 80),
      message: guestbookMessage.trim().slice(0, 2000),
      createdAt: new Date().toISOString(),
    };
    updateActive({ guestbook: [entry, ...active.guestbook] });
    setGuestbookName('');
    setGuestbookMessage('');
    notify('Guestbook entry saved on this device.');
  };

  const inviteHtml = (item: Celebration) => {
    const dateRange = item.endDate && item.endDate > item.date ? `${item.date} – ${item.endDate}` : item.date;
    const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${textSafe(item.title)} · A Year of Us</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#f3f0e8;color:#293c31;font:16px/1.7 system-ui}.card{box-sizing:border-box;max-width:680px;width:100%;padding:clamp(28px,7vw,70px);background:#fffefa;border:1px solid #e1ddcf;border-radius:16px;box-shadow:0 24px 70px #26392a16;text-align:center}.kicker{letter-spacing:.2em;font-size:11px;color:#a38b5c}.card h1{font:500 clamp(34px,7vw,58px)/1.1 Georgia,serif}.details{display:flex;flex-wrap:wrap;justify-content:center;gap:10px}.details span{padding:9px 13px;border-radius:30px;background:#eef1e9;font-size:13px}.message{white-space:pre-wrap;text-align:left;color:#697368;margin:26px 0}.footer{margin-top:48px;color:#a38b5c;font-size:12px;letter-spacing:.12em}</style><main class="card"><div class="kicker">YOU ARE INVITED</div><h1>${textSafe(item.title)}</h1><p>Hosted by ${textSafe(item.host)}</p><div class="details"><span>${textSafe(dateRange)}${item.time ? ` · ${textSafe(item.time)}` : ''}</span>${item.location ? `<span>${textSafe(item.location)}</span>` : ''}<span>${textSafe(item.type)}</span></div><p class="message">${textSafe(item.description || 'We would love to celebrate this moment with you.')}</p><p>Please reply to your host directly or return an RSVP response file from A Year of Us.</p><div class="footer">A YEAR OF US · EVERY MOMENT, EVERY PERSON</div></main></html>`;
    saveFile(`${slug(item.title)}-invitation.html`, html, 'text/html;charset=utf-8');
  };

  const exportRsvpTemplate = (item: Celebration) => {
    const pack = {
      format: 'a-year-of-us-rsvp',
      version: 1,
      celebrationId: item.id,
      celebrationTitle: item.title,
      guest: { name: '', email: '', status: 'attending', note: '' },
      exportedAt: new Date().toISOString(),
    };
    saveFile(`${slug(item.title)}-rsvp-template.json`, JSON.stringify(pack, null, 2), 'application/json');
  };

  const exportMyRsvp = async (item: Celebration) => {
    if (!rsvpName.trim()) return notify('Enter your name before creating your RSVP response.');
    if (rsvpEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rsvpEmail)) return notify('Enter a valid email address or leave it blank.');
    const payload = {
      format: 'a-year-of-us-rsvp',
      version: 1,
      celebrationId: item.id,
      celebrationTitle: item.title,
      guest: { name: rsvpName.trim().slice(0, 100), email: rsvpEmail.trim().slice(0, 160), status: rsvpStatus, note: rsvpNote.trim().slice(0, 500) },
      exportedAt: new Date().toISOString(),
    };
    try {
      const signed = await signPayload(payload);
      saveFile(`${slug(item.title)}-rsvp-${slug(rsvpName)}.json`, JSON.stringify(signed, null, 2), 'application/json');
      notify('Signed RSVP response exported. Send the file to the event host.');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not sign this RSVP response.');
    }
  };

  const importRsvp = async (file?: File) => {
    if (!file || !active) return;
    if (file.size > 100_000) return notify('This RSVP response file is too large.');
    try {
      const parsed = JSON.parse(await file.text());
      if (
        parsed.format !== 'a-year-of-us-rsvp' ||
        parsed.version !== 1 ||
        parsed.celebrationId !== active.id ||
        !parsed.guest ||
        typeof parsed.guest.name !== 'string' ||
        !['attending', 'declined', 'maybe'].includes(parsed.guest.status)
      ) {
        throw new Error('This RSVP file does not match the selected celebration or has an invalid format.');
      }
      if (parsed.signature) {
        const verified = await verifySignedPayload(parsed);
        if (!verified.valid) throw new Error(verified.reason || 'The RSVP signature is invalid.');
      }
      const guest: CelebrationGuest = {
        id: id('guest'),
        name: parsed.guest.name.slice(0, 100),
        email: typeof parsed.guest.email === 'string' ? parsed.guest.email.slice(0, 160) : undefined,
        status: parsed.guest.status,
        note: typeof parsed.guest.note === 'string' ? parsed.guest.note.slice(0, 500) : '',
        respondedAt: new Date().toISOString(),
      };
      const existing = active.guests.find(item => guest.email && item.email?.toLowerCase() === guest.email?.toLowerCase());
      const guests = existing ? active.guests.map(item => (item.id === existing.id ? { ...item, ...guest, id: item.id } : item)) : [...active.guests, guest];
      updateActive({ guests });
      notify('RSVP response imported and merged.');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not import this RSVP response.');
    } finally {
      if (importRef.current) importRef.current.value = '';
    }
  };

  const coverAsset = active?.coverAssetId ? mediaAssets.find(a => a.id === active.coverAssetId) : undefined;
  const completedTasks = active ? active.checklist.filter(t => t.done).length : 0;

  return (
    <section className="feature-module celebration-module">
      <div className="module-heading">
        <div>
          <span className="eyebrow-small">MAKE THE MOMENT HAPPEN</span>
          <h2>Celebration Engine</h2>
          <p>Plan gatherings, pick guests from My People, check off planning tasks, and share offline or hosted live RSVP invitations.</p>
        </div>
        <button
          className="btn btn-dark"
          onClick={() => {
            if (creating) cancelEditor();
            else {
              setEditingId('');
              setCreating(true);
            }
          }}
        >
          <Plus size={15} /> {creating ? 'Close editor' : 'Create celebration'}
        </button>
      </div>

      {creating && (
        <div className="feature-editor">
          <h3>{editingId ? 'Edit celebration' : 'Create celebration'}</h3>
          <div className="form-grid">
            <label>
              Celebration title
              <input value={title} onChange={event => setTitle(event.target.value)} maxLength={160} placeholder="A day worth celebrating" />
            </label>
            <label>
              Type
              <select value={type} onChange={event => setType(event.target.value)}>
                {CELEBRATION_TYPES.map(value => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label>
              Start date
              <input type="date" value={date} onChange={event => setDate(event.target.value)} />
            </label>
            <label>
              End date (optional)
              <input type="date" value={endDate} min={date} onChange={event => setEndDate(event.target.value)} />
            </label>
            <label>
              Start time
              <input type="time" value={time} onChange={event => setTime(event.target.value)} />
            </label>
            <label>
              Location
              <input value={location} onChange={event => setLocation(event.target.value)} placeholder="Venue or online meeting details" />
            </label>
          </div>
          <label>
            Invitation message
            <textarea rows={3} value={description} onChange={event => setDescription(event.target.value)} placeholder="Tell your guests what makes this occasion special." />
          </label>
          <div className="button-row">
            <button className="btn btn-dark" onClick={create}>{editingId ? 'Save changes' : 'Save celebration'}</button>
            <button className="btn btn-outline" onClick={cancelEditor}>Cancel</button>
          </div>
        </div>
      )}

      <div className="filter-row">
        {['All', ...CELEBRATION_TYPES].map(item => (
          <button key={item} className={`filter-chip ${activeFilter === item ? 'selected' : ''}`} onClick={() => setActiveFilter(item)}>
            {item}
          </button>
        ))}
      </div>

      <div className="celebration-layout">
        <div className="celebration-list">
          {filtered.map(item => (
            <button
              key={item.id}
              className={`celebration-list-card ${item.id === active?.id ? 'selected' : ''}`}
              onClick={() => setActiveId(item.id)}
            >
              <span className="celebration-icon"><Gift size={18} /></span>
              <span>
                <strong>{item.title}</strong>
                <small>{item.type} · {item.date}{item.endDate && item.endDate > item.date ? ` – ${item.endDate}` : ''}</small>
                <small>{item.guests.length} guests · {item.guestbook.length} messages</small>
              </span>
            </button>
          ))}
          {!filtered.length && (
            <div className="module-empty">
              <Gift size={28} />
              <h3>No celebrations yet</h3>
              <p>Create birthdays, milestones and gatherings here.</p>
            </div>
          )}
        </div>

        {active && (
          <div className="celebration-detail">
            {coverAsset && (
              <div className="celebration-cover-banner">
                <MediaPreview asset={coverAsset} className="celebration-cover-img" />
              </div>
            )}
            <div className="celebration-detail-top">
              <div>
                <span className="eyebrow-small">{active.type.toUpperCase()} · {active.status.toUpperCase()}</span>
                <h3>{active.title}</h3>
                <p>
                  {active.date}
                  {active.endDate && active.endDate > active.date ? ` – ${active.endDate}` : ''}
                  {active.time ? ` · ${active.time}` : ''}
                  {active.location ? ` · ${active.location}` : ''}
                </p>
              </div>
              <button
                className="icon-button"
                aria-label="Delete celebration"
                onClick={() => {
                  onChange(celebrations.filter(item => item.id !== active.id));
                  setActiveId('');
                  notify(`Deleted celebration “${active.title}”.`);
                }}
              >
                <Trash2 size={16} />
              </button>
            </div>

            <p className="celebration-description">{active.description || 'No invitation message yet.'}</p>

            <div className="button-row">
              <button className="btn btn-outline" onClick={() => editCelebration(active)}>Edit details</button>
              <input ref={coverInputRef} type="file" accept="image/*" hidden onChange={e => void uploadCover(e.target.files?.[0])} />
              <button className="btn btn-outline" onClick={() => coverInputRef.current?.click()}>
                <ImagePlus size={14} /> {coverAsset ? 'Change cover' : 'Add cover photo'}
              </button>
              <button
                className="btn btn-outline"
                onClick={() =>
                  updateActive({
                    status: active.status === 'planning' ? 'ready' : active.status === 'ready' ? 'completed' : 'planning',
                  })
                }
              >
                {active.status === 'planning' ? 'Mark ready' : active.status === 'ready' ? 'Mark completed' : 'Reopen planning'}
              </button>
            </div>

            <div className="button-row">
              <button className="btn btn-dark" onClick={() => inviteHtml(active)}>
                <Mail size={14} /> Download invitation
              </button>
              <button
                className="btn btn-outline"
                onClick={() =>
                  saveFile(
                    `${slug(active.title)}.ics`,
                    createIcs([{ id: active.id, title: active.title, date: active.date, endDate: active.endDate, type: active.type, description: active.description }]),
                    'text/calendar'
                  )
                }
              >
                <CalendarDays size={14} /> Calendar file
              </button>
              <button className="btn btn-outline" onClick={() => exportRsvpTemplate(active)}>
                <Download size={14} /> Offline RSVP template
              </button>
            </div>

            <div className="celebration-subsection hosted-rsvp-subsection">
              <div className="row-between">
                <h4><Cloud size={15} /> Hosted Live RSVP Link</h4>
                {active.hostedId && <span className="pill-soft">{liveRsvps.length} live reply(s)</span>}
              </div>
              <p className="field-hint">
                {user
                  ? 'Publish a hosted RSVP page so invited guests can respond online with one link.'
                  : 'Sign in with Google in Settings if you want a live online RSVP link. Offline invitation files always work without sign-in.'}
              </p>
              <div className="button-row">
                <button className="btn btn-dark" disabled={!user || publishingHosted} onClick={() => void publishLiveRsvp()}>
                  <Cloud size={14} /> {publishingHosted ? 'Publishing…' : active.hostedId ? 'Update hosted invitation' : 'Publish live RSVP link'}
                </button>
                {active.hostedId && (
                  <button className="btn btn-outline" onClick={() => void copyLiveRsvpLink()}>
                    <Copy size={14} /> Copy RSVP link
                  </button>
                )}
                {liveRsvps.length > 0 && (
                  <button className="btn btn-gold" onClick={syncLiveRsvpsIntoGuests}>
                    <RefreshCw size={14} /> Sync {liveRsvps.length} live reply(s)
                  </button>
                )}
              </div>
              {liveRsvps.length > 0 && (
                <div className="live-rsvp-preview-list">
                  {liveRsvps.map(r => (
                    <div key={r.id} className="live-rsvp-row">
                      <strong>{r.guestName}</strong>
                      <span className={`rsvp-badge status-${r.status}`}>{r.status}</span>
                      {r.note && <small>{r.note}</small>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="celebration-subsection">
              <div className="row-between">
                <h4><CheckSquare size={15} /> Planning checklist</h4>
                <span>{completedTasks}/{active.checklist.length} done</span>
              </div>
              <div className="checklist-add-row">
                <input
                  value={newTaskText}
                  onChange={e => setNewTaskText(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addChecklistItem(); } }}
                  placeholder="Order cake, confirm playlist, send directions..."
                  aria-label="New checklist task"
                />
                <button className="btn btn-outline" onClick={addChecklistItem}><Plus size={14} /> Add</button>
              </div>
              <div className="checklist-items">
                {active.checklist.map(task => (
                  <div key={task.id} className={`checklist-row ${task.done ? 'done' : ''}`}>
                    <label>
                      <input type="checkbox" checked={task.done} onChange={() => toggleChecklistItem(task.id)} />
                      <span>{task.text}</span>
                    </label>
                    <button className="icon-button" aria-label={`Remove task ${task.text}`} onClick={() => deleteChecklistItem(task.id)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
                {!active.checklist.length && <p className="field-hint">Add simple planning tasks to stay organised.</p>}
              </div>
            </div>

            <div className="celebration-subsection">
              <div className="row-between">
                <h4><Users size={15} /> Guest list</h4>
                <span>
                  {active.guests.filter(guest => guest.status === 'attending').length} attending ·{' '}
                  {active.guests.filter(guest => guest.status === 'pending').length} pending
                </span>
              </div>
              {people.length > 0 && (
                <div className="people-quick-invite">
                  <span className="field-label">Quick-add from My People</span>
                  <div className="chip-select-row">
                    {people.map(person => {
                      const invited = active.guests.some(
                        g => g.personId === person.id || g.name.toLowerCase() === person.name.toLowerCase()
                      );
                      return (
                        <button
                          key={person.id}
                          type="button"
                          disabled={invited}
                          className={`person-toggle-chip ${invited ? 'selected' : ''}`}
                          onClick={() => addGuestFromPerson(person)}
                        >
                          <span className="chip-dot" style={{ background: person.color || '#21483d' }} />
                          {person.name} {invited ? '✓' : '+'}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="form-grid">
                <label>
                  Guest name
                  <input value={guestName} onChange={event => setGuestName(event.target.value)} placeholder="Name" />
                </label>
                <label>
                  Email (optional)
                  <input type="email" value={guestEmail} onChange={event => setGuestEmail(event.target.value)} placeholder="name@example.com" />
                </label>
              </div>
              <button className="btn btn-outline" onClick={addGuest}><Plus size={14} /> Add guest</button>
              <div className="guest-list">
                {active.guests.map(guest => (
                  <div key={guest.id}>
                    <span>
                      <strong>{guest.name}</strong>
                      <small>{guest.email || guest.note || 'No email saved'}</small>
                    </span>
                    <select value={guest.status} onChange={event => setGuestResponse(guest.id, event.target.value as CelebrationGuest['status'], guest.note || '')}>
                      <option value="pending">Pending</option>
                      <option value="attending">Attending</option>
                      <option value="declined">Declined</option>
                      <option value="maybe">Maybe</option>
                    </select>
                    <button className="icon-button" aria-label={`Remove ${guest.name}`} onClick={() => removeGuest(guest.id)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
              <input ref={importRef} type="file" accept="application/json,.json" hidden onChange={event => void importRsvp(event.target.files?.[0])} />
              <button className="btn btn-outline" onClick={() => importRef.current?.click()}>Import offline RSVP file</button>
            </div>

            <div className="celebration-subsection">
              <div className="row-between">
                <h4>Guestbook</h4>
                <button className="btn btn-outline" onClick={exportGuestbook}><Download size={13} /> Export guestbook</button>
              </div>
              <label>
                Your name
                <input value={guestbookName} onChange={event => setGuestbookName(event.target.value)} placeholder="Name" />
              </label>
              <label>
                Message
                <textarea rows={2} value={guestbookMessage} onChange={event => setGuestbookMessage(event.target.value)} placeholder="Leave a wish or memory." />
              </label>
              <button className="btn btn-outline" onClick={addGuestbook}><MessageCircle size={14} /> Save guestbook entry</button>
              <div className="guestbook-list">
                {active.guestbook.map(entry => (
                  <article key={entry.id}>
                    <strong>{entry.author}</strong>
                    <p>{entry.message}</p>
                    <small>{new Date(entry.createdAt).toLocaleDateString()}</small>
                  </article>
                ))}
              </div>
            </div>

            <div className="celebration-subsection">
              <h4>Offline guest self-response</h4>
              <p className="field-hint">Guests without an account can export a signed RSVP file and send it back to you.</p>
              <div className="form-grid">
                <label>Your name<input value={rsvpName} onChange={event => setRsvpName(event.target.value)} placeholder="Your full name" /></label>
                <label>Email (optional)<input type="email" value={rsvpEmail} onChange={event => setRsvpEmail(event.target.value)} placeholder="name@example.com" /></label>
                <label>
                  Response
                  <select value={rsvpStatus} onChange={event => setRsvpStatus(event.target.value as CelebrationGuest['status'])}>
                    <option value="attending">Attending</option>
                    <option value="maybe">Maybe</option>
                    <option value="declined">Unable to attend</option>
                  </select>
                </label>
                <label>Note<input value={rsvpNote} onChange={event => setRsvpNote(event.target.value)} placeholder="Dietary note or message" /></label>
              </div>
              <button className="btn btn-gold" onClick={() => void exportMyRsvp(active)}><Download size={14} /> Export my RSVP response</button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function slug(value: string): string {
  return value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) || 'celebration';
}
