import { useEffect, useMemo, useState } from 'react';
import {
  BookHeart, CalendarDays, Gift, Heart, Mail,
  Pencil, Plus, Trash2, X
} from 'lucide-react';
import type { Person, Workspace } from '../data/seed';
import { getPersonTimeline } from '../lib/workspaceAnalytics';

type Props = {
  person: Person | null;
  workspace: Workspace;
  onClose: () => void;
  onSavePerson: (updated: Person) => void;
  onDeletePerson: (id: string) => void;
  onQuickCreate: (action: 'appreciation' | 'greeting' | 'memory' | 'letter' | 'occasion', person: Person) => void;
  onJumpTo: (page: 'memories' | 'appreciation' | 'greetings' | 'calendar' | 'celebrations' | 'letters', id?: string) => void;
};

const PERSON_COLORS = ['#21483d', '#8a3540', '#9f6a47', '#3f5a74', '#6d5c7c', '#7c6540', '#2b5d52'];

export default function PersonDetailModal({
  person,
  workspace,
  onClose,
  onSavePerson,
  onDeletePerson,
  onQuickCreate,
  onJumpTo,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [group, setGroup] = useState('Family');
  const [email, setEmail] = useState('');
  const [birthday, setBirthday] = useState('');
  const [note, setNote] = useState('');
  const [color, setColor] = useState('#21483d');

  useEffect(() => {
    if (!person) return;
    setEditing(false);
    setConfirmDelete(false);
    setName(person.name);
    setRole(person.role);
    setGroup(person.group);
    setEmail(person.email);
    setBirthday(person.birthday);
    setNote(person.note);
    setColor(person.color || '#21483d');
  }, [person]);

  useEffect(() => {
    if (!person) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [person, onClose]);

  const timeline = useMemo(() => (person ? getPersonTimeline(workspace, person) : null), [workspace, person]);

  if (!person || !timeline) return null;

  const saveEdit = () => {
    if (!name.trim()) return;
    const initials = name
      .trim()
      .split(/\s+/)
      .map(s => s[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    onSavePerson({
      ...person,
      name: name.trim().slice(0, 100),
      role: role.trim().slice(0, 80),
      group,
      email: email.trim().slice(0, 160),
      birthday,
      note: note.trim().slice(0, 1000),
      initials: initials || person.initials,
      color,
    });
    setEditing(false);
  };

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label={`${person.name} profile`} onClick={onClose}>
      <div className="modal-card person-detail-modal" onClick={e => e.stopPropagation()}>
        <div className="person-detail-header">
          <div className="person-detail-identity">
            <span
              className={`avatar avatar-lg ${person.color && !person.color.startsWith('#') ? `avatar-${person.color}` : ''}`}
              style={person.color && person.color.startsWith('#') ? { background: person.color, color: '#fffdf7' } : !person.color ? { background: '#21483d', color: '#fffdf7' } : undefined}
            >
              {person.initials}
            </span>
            <div>
              <span className="eyebrow-small">{person.group.toUpperCase()}</span>
              <h2>{person.name}</h2>
              <p className="person-detail-sub">
                {person.role || 'Someone who matters'}
                {person.email ? ` · ${person.email}` : ''}
              </p>
            </div>
          </div>
          <div className="person-detail-header-actions">
            <button className="btn btn-outline" onClick={() => setEditing(v => !v)}>
              <Pencil size={14} /> {editing ? 'Done editing' : 'Edit'}
            </button>
            <button className="icon-button" onClick={onClose} aria-label="Close profile">
              <X size={18} />
            </button>
          </div>
        </div>

        {editing ? (
          <div className="feature-editor person-edit-form">
            <div className="form-grid">
              <label>
                Full name
                <input value={name} onChange={e => setName(e.target.value)} />
              </label>
              <label>
                Relationship / role
                <input value={role} onChange={e => setRole(e.target.value)} placeholder="Sister, mentor, close friend..." />
              </label>
              <label>
                Group
                <select value={group} onChange={e => setGroup(e.target.value)}>
                  {['Family', 'Friends', 'Work', 'Community', 'Mentors', 'Other'].map(g => (
                    <option key={g}>{g}</option>
                  ))}
                </select>
              </label>
              <label>
                Email (optional)
                <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@example.com" />
              </label>
              <label>
                Birthday
                <input type="date" value={birthday} onChange={e => setBirthday(e.target.value)} />
              </label>
              <label>
                Avatar colour
                <div className="color-dot-row">
                  {PERSON_COLORS.map(c => (
                    <button
                      key={c}
                      type="button"
                      className={`color-swatch-btn ${color === c ? 'selected' : ''}`}
                      style={{ background: c }}
                      aria-label={`Select colour ${c}`}
                      onClick={() => setColor(c)}
                    />
                  ))}
                </div>
              </label>
            </div>
            <label>
              Personal notes
              <textarea rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="Favourite tea, gift ideas, shared milestones..." />
            </label>
            <div className="row-between">
              <div className="button-row">
                <button className="btn btn-dark" onClick={saveEdit}>Save changes</button>
                <button className="btn btn-outline" onClick={() => setEditing(false)}>Cancel</button>
              </div>
              {confirmDelete ? (
                <div className="button-row">
                  <span className="field-hint">Remove from My People?</span>
                  <button className="btn btn-danger" onClick={() => { onDeletePerson(person.id); onClose(); }}>
                    Confirm delete
                  </button>
                  <button className="btn btn-outline" onClick={() => setConfirmDelete(false)}>Keep</button>
                </div>
              ) : (
                <button className="text-button danger-text" onClick={() => setConfirmDelete(true)}>
                  <Trash2 size={14} /> Remove person
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {person.note && (
              <div className="person-note-banner">
                <strong>Personal note:</strong> {person.note}
              </div>
            )}

            <div className="person-summary-strip">
              <div className="person-stat-tile">
                <span>Birthday</span>
                <strong>
                  {timeline.nextBirthday
                    ? timeline.nextBirthday.daysAway === 0
                      ? 'Today!'
                      : `In ${timeline.nextBirthday.daysAway} day${timeline.nextBirthday.daysAway === 1 ? '' : 's'}`
                    : 'Not recorded'}
                </strong>
                {person.birthday && <small>{person.birthday}</small>}
              </div>
              <div className="person-stat-tile">
                <span>Memories</span>
                <strong>{timeline.memories.length}</strong>
                <small>Shared moments</small>
              </div>
              <div className="person-stat-tile">
                <span>Appreciations</span>
                <strong>{timeline.experiences.length}</strong>
                <small>Notes & greetings</small>
              </div>
              <div className="person-stat-tile">
                <span>Total touchpoints</span>
                <strong>{timeline.totalTouchpoints}</strong>
                <small>Across your space</small>
              </div>
            </div>

            <div className="person-quick-actions">
              <span className="eyebrow-small">QUICK CREATE FOR {person.name.toUpperCase()}</span>
              <div className="button-row">
                <button className="btn btn-dark" onClick={() => { onClose(); onQuickCreate('appreciation', person); }}>
                  <Heart size={14} /> Write appreciation
                </button>
                <button className="btn btn-outline" onClick={() => { onClose(); onQuickCreate('greeting', person); }}>
                  <Gift size={14} /> Create greeting
                </button>
                <button className="btn btn-outline" onClick={() => { onClose(); onQuickCreate('memory', person); }}>
                  <Plus size={14} /> Log memory
                </button>
                <button className="btn btn-outline" onClick={() => { onClose(); onQuickCreate('occasion', person); }}>
                  <CalendarDays size={14} /> Add occasion
                </button>
                <button className="btn btn-outline" onClick={() => { onClose(); onQuickCreate('letter', person); }}>
                  <Mail size={14} /> Write letter
                </button>
              </div>
            </div>

            <div className="person-timeline-grid">
              <section className="person-timeline-section">
                <h4><BookHeart size={15} /> Linked Memories ({timeline.memories.length})</h4>
                {timeline.memories.length ? (
                  timeline.memories.map(m => (
                    <button
                      key={m.id}
                      className="timeline-item-row"
                      onClick={() => { onClose(); onJumpTo('memories', m.id); }}
                    >
                      <div>
                        <strong>{m.title}</strong>
                        <small>{m.date} · {m.category}</small>
                      </div>
                      <span>View</span>
                    </button>
                  ))
                ) : (
                  <p className="field-hint">No memories tagged with {person.name} yet.</p>
                )}
              </section>

              <section className="person-timeline-section">
                <h4><Heart size={15} /> Appreciations & Greetings ({timeline.experiences.length})</h4>
                {timeline.experiences.length ? (
                  timeline.experiences.map(e => (
                    <button
                      key={e.id}
                      className="timeline-item-row"
                      onClick={() => { onClose(); onJumpTo(e.type === 'greeting' ? 'greetings' : 'appreciation', e.id); }}
                    >
                      <div>
                        <strong>{e.title}</strong>
                        <small>{e.date} · {e.type}</small>
                      </div>
                      <span>Open</span>
                    </button>
                  ))
                ) : (
                  <p className="field-hint">No appreciations or greetings addressed to {person.name} yet.</p>
                )}
              </section>

              <section className="person-timeline-section">
                <h4><CalendarDays size={15} /> Occasions & Celebrations ({timeline.occasions.length + timeline.celebrations.length})</h4>
                {timeline.occasions.map(o => (
                  <button
                    key={o.id}
                    className="timeline-item-row"
                    onClick={() => { onClose(); onJumpTo('calendar', o.id); }}
                  >
                    <div>
                      <strong>{o.title}</strong>
                      <small>{o.date} · {o.type}</small>
                    </div>
                    <span>Calendar</span>
                  </button>
                ))}
                {timeline.celebrations.map(c => (
                  <button
                    key={c.id}
                    className="timeline-item-row"
                    onClick={() => { onClose(); onJumpTo('celebrations', c.id); }}
                  >
                    <div>
                      <strong>{c.title}</strong>
                      <small>{c.date} · {c.type}</small>
                    </div>
                    <span>Celebration</span>
                  </button>
                ))}
                {!timeline.occasions.length && !timeline.celebrations.length && (
                  <p className="field-hint">No linked occasions or celebrations yet.</p>
                )}
              </section>

              <section className="person-timeline-section">
                <h4><Mail size={15} /> Letters ({timeline.letters.length})</h4>
                {timeline.letters.length ? (
                  timeline.letters.map(l => (
                    <button
                      key={l.id}
                      className="timeline-item-row"
                      onClick={() => { onClose(); onJumpTo('letters', l.id); }}
                    >
                      <div>
                        <strong>{l.title}</strong>
                        <small>Scheduled {l.scheduled} · {l.sealedUntilDate && !l.unsealedAt ? 'Sealed' : l.status}</small>
                      </div>
                      <span>Letters</span>
                    </button>
                  ))
                ) : (
                  <p className="field-hint">No letters addressed to {person.name} yet.</p>
                )}
              </section>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
