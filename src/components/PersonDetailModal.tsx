import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  ArrowUpRight, BookHeart, CalendarDays, Gift, Heart, Lock, Mail,
  Pencil, Plus, Printer, Sparkles, Trash2, X
} from 'lucide-react';
import type { Person, Workspace } from '../data/seed';
import { printHtmlDocument } from '../lib/printHtml';
import { getPersonTimeline } from '../lib/workspaceAnalytics';
import {
  TIMELINE_FILTERS,
  buildPersonKeepsakeHtml,
  buildUnifiedPersonTimeline,
  filterTimelineEntries,
  getTimelineFilterCounts,
  type TimelineFilter,
  type UnifiedTimelineEntry,
} from '../lib/personTimeline';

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

const FILTER_ICONS: Record<TimelineFilter, typeof Sparkles> = {
  all: Sparkles,
  memories: BookHeart,
  appreciations: Heart,
  moments: CalendarDays,
  letters: Mail,
};

function renderEntryIcon(entry: UnifiedTimelineEntry) {
  if (entry.category === 'memories') return <BookHeart size={15} />;
  if (entry.category === 'appreciations') {
    return entry.targetPage === 'greetings' ? <Gift size={15} /> : <Heart size={15} />;
  }
  if (entry.category === 'moments') return <CalendarDays size={15} />;
  return entry.isSealed ? <Lock size={15} /> : <Mail size={15} />;
}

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
  const [activeFilter, setActiveFilter] = useState<TimelineFilter>('all');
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
    setActiveFilter('all');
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
  const counts = useMemo(() => (timeline ? getTimelineFilterCounts(timeline) : null), [timeline]);
  const unifiedEntries = useMemo(() => (timeline ? buildUnifiedPersonTimeline(timeline) : []), [timeline]);
  const filteredEntries = useMemo(
    () => filterTimelineEntries(unifiedEntries, activeFilter),
    [unifiedEntries, activeFilter]
  );

  if (!person || !timeline || !counts) return null;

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

  const emptyMeta: Record<TimelineFilter, { message: string; ctaLabel: string; action: 'memory' | 'appreciation' | 'occasion' | 'letter' }> = {
    all: {
      message: `No memories, appreciations, occasions, or letters linked to ${person.name} yet.`,
      ctaLabel: 'Write appreciation',
      action: 'appreciation',
    },
    memories: {
      message: `No memories tagged with ${person.name} yet.`,
      ctaLabel: 'Log memory',
      action: 'memory',
    },
    appreciations: {
      message: `No appreciations or greetings addressed to ${person.name} yet.`,
      ctaLabel: 'Write appreciation',
      action: 'appreciation',
    },
    moments: {
      message: `No occasions or celebrations linked to ${person.name} yet.`,
      ctaLabel: 'Add occasion',
      action: 'occasion',
    },
    letters: {
      message: `No letters addressed to ${person.name} yet.`,
      ctaLabel: 'Write letter',
      action: 'letter',
    },
  };

  const activeEmpty = emptyMeta[activeFilter];

  return (
    <div
      className="modal-overlay person-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`${person.name} profile`}
      onClick={onClose}
    >
      <div className="modal-card person-detail-modal" onClick={e => e.stopPropagation()}>
        <div className="person-detail-header person-enter" style={{ '--enter-delay': '0ms' } as CSSProperties}>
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
            <button
              className="btn btn-outline"
              onClick={() => printHtmlDocument(buildPersonKeepsakeHtml(person, timeline))}
              title={`Print keepsake for ${person.name}`}
            >
              <Printer size={14} /> Print
            </button>
            <button className="btn btn-outline" onClick={() => setEditing(v => !v)}>
              <Pencil size={14} /> {editing ? 'Done editing' : 'Edit'}
            </button>
            <button className="icon-button" onClick={onClose} aria-label="Close profile">
              <X size={18} />
            </button>
          </div>
        </div>

        {editing ? (
          <div className="feature-editor person-edit-form person-enter" style={{ '--enter-delay': '40ms' } as CSSProperties}>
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
              <div className="person-note-banner person-enter" style={{ '--enter-delay': '40ms' } as CSSProperties}>
                <strong>Personal note:</strong> {person.note}
              </div>
            )}

            <div className="person-summary-strip person-enter" style={{ '--enter-delay': '70ms' } as CSSProperties}>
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
              <button
                type="button"
                className={`person-stat-tile person-stat-filter-btn ${activeFilter === 'memories' ? 'active' : ''}`}
                onClick={() => setActiveFilter(curr => (curr === 'memories' ? 'all' : 'memories'))}
              >
                <span>Memories</span>
                <strong>{counts.memories}</strong>
                <small>{activeFilter === 'memories' ? 'Showing filter' : 'Filter timeline'}</small>
              </button>
              <button
                type="button"
                className={`person-stat-tile person-stat-filter-btn ${activeFilter === 'appreciations' ? 'active' : ''}`}
                onClick={() => setActiveFilter(curr => (curr === 'appreciations' ? 'all' : 'appreciations'))}
              >
                <span>Appreciations</span>
                <strong>{counts.appreciations}</strong>
                <small>{activeFilter === 'appreciations' ? 'Showing filter' : 'Filter timeline'}</small>
              </button>
              <button
                type="button"
                className={`person-stat-tile person-stat-filter-btn ${activeFilter === 'all' ? 'active' : ''}`}
                onClick={() => setActiveFilter('all')}
              >
                <span>Total touchpoints</span>
                <strong>{timeline.totalTouchpoints}</strong>
                <small>Across your space</small>
              </button>
            </div>

            <div className="person-quick-actions person-enter" style={{ '--enter-delay': '105ms' } as CSSProperties}>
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

            <section
              className="person-timeline-panel person-enter"
              style={{ '--enter-delay': '140ms' } as CSSProperties}
              aria-label={`Relationship timeline for ${person.name}`}
            >
              <div className="person-timeline-panel-head">
                <div>
                  <span className="eyebrow-small">RELATIONSHIP TIMELINE</span>
                  <h3>Shared history with {person.name}</h3>
                </div>
                <div className="timeline-filter-bar" role="tablist" aria-label="Filter relationship timeline">
                  {TIMELINE_FILTERS.map(item => {
                    const Icon = FILTER_ICONS[item.id];
                    const selected = activeFilter === item.id;
                    const count = counts[item.id];
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        className={`timeline-filter-btn timeline-filter-${item.id} ${selected ? 'active' : ''}`}
                        onClick={() => setActiveFilter(item.id)}
                      >
                        <Icon size={13} aria-hidden="true" />
                        <span>{item.label}</span>
                        <em className="timeline-filter-count" aria-label={`${count} items`}>{count}</em>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div key={`${person.id}-${activeFilter}`} className="person-timeline-stream">
                {filteredEntries.length ? (
                  filteredEntries.map((entry, index) => {
                    const delay = `${Math.min(index, 8) * 38}ms`;
                    return (
                      <button
                        key={entry.key}
                        type="button"
                        className={`timeline-item-row timeline-entry timeline-cat-${entry.category}`}
                        style={{ '--entry-delay': delay } as CSSProperties}
                        onClick={() => { onClose(); onJumpTo(entry.targetPage, entry.id); }}
                      >
                        <span className={`timeline-entry-node cat-${entry.category}`} aria-hidden="true">
                          {renderEntryIcon(entry)}
                        </span>
                        <span className="timeline-entry-body">
                          <span className="timeline-entry-topline">
                            <strong>{entry.title}</strong>
                            <em className={`timeline-kind-tag cat-${entry.category}`}>{entry.kindLabel}</em>
                          </span>
                          <small>{entry.subtitle}</small>
                        </span>
                        <span className="timeline-entry-action">
                          {entry.actionLabel} <ArrowUpRight size={13} aria-hidden="true" />
                        </span>
                      </button>
                    );
                  })
                ) : (
                  <div className="timeline-empty-state">
                    <p>{activeEmpty.message}</p>
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => { onClose(); onQuickCreate(activeEmpty.action, person); }}
                    >
                      <Plus size={14} /> {activeEmpty.ctaLabel}
                    </button>
                  </div>
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
