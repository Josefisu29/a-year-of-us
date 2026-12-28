import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, BellOff, ChevronLeft, ChevronRight, Download, Plus, Trash2, Upload } from 'lucide-react';
import type { Celebration, Occasion, Person } from '../data/seed';
import { createIcs, expandRecurringEvent, parseIcs, parseLocalDate, toLocalDateKey, type CalendarEvent, type Recurrence } from '../lib/calendar';

type Props = {
  occasions: Occasion[];
  people: Person[];
  celebrations: Celebration[];
  onOccasionsChange: (items: Occasion[]) => void;
  notify: (message: string) => void;
  focusOccasionId?: string;
};

const uid = () => `occasion-${crypto.randomUUID()}`;
const localToday = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
};
const dateAt = (year: number, month: number, day: number) => new Date(year, month, day, 12);
const formatKey = (date: Date) => toLocalDateKey(date);

export default function MomentsCalendar({ occasions, people, celebrations, onOccasionsChange, notify, focusOccasionId }: Props) {
  const [view, setView] = useState<'month' | 'week' | 'agenda'>('month');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'birthday' | 'occasion' | 'celebration'>('all');
  const [cursor, setCursor] = useState(() => localToday());
  const [selectedDate, setSelectedDate] = useState(() => formatKey(localToday()));
  const [editingId, setEditingId] = useState('');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(formatKey(localToday()));
  const [person, setPerson] = useState('');
  const [type, setType] = useState('Personal');
  const [recurrence, setRecurrence] = useState<Recurrence>('none');
  const [description, setDescription] = useState('');
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [showEditor, setShowEditor] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!focusOccasionId) return;
    const target = occasions.find(o => o.id === focusOccasionId);
    if (!target) return;
    const parsed = parseLocalDate(target.date);
    if (parsed) {
      setCursor(parsed);
      setSelectedDate(target.date);
    }
  }, [focusOccasionId, occasions]);

  const monthStart = dateAt(cursor.getFullYear(), cursor.getMonth(), 1);
  const events = useMemo(() => {
    const all: CalendarEvent[] = [];
    occasions.forEach(item =>
      all.push({
        id: item.id,
        title: item.title,
        date: item.date,
        type: item.type,
        person: item.person,
        description: item.description,
        recurrence: item.recurrence || 'none',
        source: 'occasion',
      })
    );
    people
      .filter(item => item.birthday)
      .forEach(item =>
        all.push({
          id: `birthday-${item.id}`,
          title: `${item.name}'s birthday`,
          date: item.birthday,
          type: 'Birthday',
          person: item.name,
          recurrence: 'yearly',
          source: 'birthday',
        })
      );
    celebrations.forEach(item =>
      all.push({
        id: `celebration-${item.id}`,
        title: item.title,
        date: item.date,
        endDate: item.endDate,
        type: item.type,
        person: item.host,
        description: item.description,
        recurrence: 'none',
        source: 'celebration',
      })
    );
    const visibleMonthStart = dateAt(cursor.getFullYear(), cursor.getMonth(), 1);
    const visibleGridStart = new Date(visibleMonthStart);
    visibleGridStart.setDate(visibleGridStart.getDate() - visibleGridStart.getDay());
    const visibleGridEnd = new Date(visibleGridStart);
    visibleGridEnd.setDate(visibleGridEnd.getDate() + 41);
    const from = view === 'week' ? dateAt(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - cursor.getDay()) : visibleGridStart;
    const to = view === 'week' ? dateAt(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - cursor.getDay() + 6) : visibleGridEnd;
    return all.flatMap(event => expandRecurringEvent(event, from, to)).sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  }, [occasions, people, celebrations, cursor, view]);

  const filteredEvents = useMemo(
    () => (sourceFilter === 'all' ? events : events.filter(event => event.source === sourceFilter)),
    [events, sourceFilter]
  );

  const selectedEvents = filteredEvents.filter(event => event.date === selectedDate);
  const move = (direction: number) => {
    const next = new Date(cursor);
    if (view === 'week') next.setDate(next.getDate() + 7 * direction);
    else if (view === 'agenda') next.setFullYear(next.getFullYear() + direction);
    else next.setMonth(next.getMonth() + direction);
    setCursor(next);
    setSelectedDate(formatKey(next));
  };

  const openEditor = (item?: Occasion) => {
    setEditingId(item?.id || '');
    setTitle(item?.title || '');
    setDate(item?.date || selectedDate);
    setPerson(item?.person || '');
    setType(item?.type || 'Personal');
    setRecurrence(item?.recurrence || 'none');
    setDescription(item?.description || '');
    setReminderEnabled(item ? item.reminderEnabled !== false : true);
    setShowEditor(true);
  };

  const saveOccasion = () => {
    if (!title.trim()) return notify('Enter an occasion title.');
    if (!parseLocalDate(date)) return notify('Choose a valid date.');
    const existing = occasions.find(item => item.id === editingId);
    const now = new Date();
    const target = new Date(`${date}T12:00:00`);
    const daysAway = Math.max(0, Math.ceil((target.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).getTime()) / 86400000));
    const item: Occasion = {
      id: existing?.id || uid(),
      title: title.trim().slice(0, 160),
      date,
      person: person.trim().slice(0, 100) || 'Personal',
      type,
      daysAway,
      demo: false,
      recurrence,
      description: description.trim().slice(0, 2000),
      reminderEnabled,
    };
    onOccasionsChange([item, ...occasions.filter(occasion => occasion.id !== item.id)]);
    setShowEditor(false);
    setEditingId('');
    notify('Occasion saved in your local calendar.');
  };

  const deleteOccasion = (id: string) => {
    const found = occasions.find(o => o.id === id);
    if (!found) return;
    onOccasionsChange(occasions.filter(o => o.id !== id));
    if (editingId === id) {
      setShowEditor(false);
      setEditingId('');
    }
    notify(`Removed occasion “${found.title}”.`);
  };

  const toggleOccasionReminder = (id: string) => {
    onOccasionsChange(
      occasions.map(o => (o.id === id ? { ...o, reminderEnabled: o.reminderEnabled === false ? true : false } : o))
    );
  };

  const exportCalendar = () => {
    const from = dateAt(cursor.getFullYear(), view === 'agenda' ? 0 : cursor.getMonth(), 1);
    const to = dateAt(from.getFullYear(), view === 'agenda' ? 12 : from.getMonth() + 1, 0);
    const source: CalendarEvent[] = [
      ...occasions.map(item => ({
        id: item.id,
        title: item.title,
        date: item.date,
        type: item.type,
        person: item.person,
        description: item.description,
        recurrence: (item.recurrence || 'none') as Recurrence,
      })),
      ...people
        .filter(item => item.birthday)
        .map(item => ({
          id: `birthday-${item.id}`,
          title: `${item.name}'s birthday`,
          date: item.birthday,
          type: 'Birthday',
          person: item.name,
          recurrence: 'yearly' as Recurrence,
        })),
      ...celebrations.map(item => ({
        id: `celebration-${item.id}`,
        title: item.title,
        date: item.date,
        endDate: item.endDate,
        type: item.type,
        description: item.description,
        recurrence: 'none' as Recurrence,
      })),
    ];
    const expanded = source.flatMap(event => expandRecurringEvent(event, from, to));
    const ics = createIcs(expanded, `A Year of Us · ${from.getFullYear()}`);
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `a-year-of-us-${from.getFullYear()}-${view === 'agenda' ? 'year' : String(cursor.getMonth() + 1).padStart(2, '0')}.ics`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
    notify('Calendar exported as an ICS file.');
  };

  const importCalendar = async (file?: File) => {
    if (!file) return;
    if (file.size > 2_000_000) return notify('Calendar file exceeds the 2 MB import limit.');
    try {
      const parsed = parseIcs(await file.text());
      if (!parsed.length) throw new Error('No valid calendar events were found in this file.');
      const existing = new Set(occasions.map(item => `${item.title.trim().toLowerCase()}|${item.date}`));
      const additions = parsed
        .filter(item => {
          const key = `${item.title.trim().toLowerCase()}|${item.date}`;
          if (existing.has(key)) return false;
          existing.add(key);
          return true;
        })
        .map(item => ({
          id: uid(),
          title: item.title,
          date: item.date,
          person: 'Imported',
          type: 'Imported',
          daysAway: 0,
          demo: false,
          recurrence: 'none' as const,
          description: item.description,
          reminderEnabled: false,
        }));
      onOccasionsChange([...additions, ...occasions]);
      notify(`${additions.length} calendar event(s) imported. Duplicates were skipped.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not import this calendar file.');
    } finally {
      if (importRef.current) importRef.current.value = '';
    }
  };

  const days = useMemo(() => {
    if (view === 'week') {
      const start = new Date(cursor);
      start.setDate(start.getDate() - start.getDay());
      return Array.from({ length: 7 }, (_, index) => {
        const d = new Date(start);
        d.setDate(d.getDate() + index);
        return d;
      });
    }
    const start = new Date(monthStart);
    start.setDate(start.getDate() - start.getDay());
    return Array.from({ length: 42 }, (_, index) => {
      const d = new Date(start);
      d.setDate(d.getDate() + index);
      return d;
    });
  }, [cursor, monthStart, view]);

  const agendaEvents = useMemo(() => {
    const end = dateAt(cursor.getFullYear(), cursor.getMonth() + 1, 0);
    const from = dateAt(cursor.getFullYear(), view === 'agenda' ? 0 : cursor.getMonth(), 1);
    const to = view === 'agenda' ? dateAt(cursor.getFullYear(), 11, 31) : end;
    const all: CalendarEvent[] = [
      ...occasions.map(item => ({
        id: item.id,
        title: item.title,
        date: item.date,
        type: item.type,
        person: item.person,
        description: item.description,
        recurrence: (item.recurrence || 'none') as Recurrence,
        source: 'occasion' as const,
      })),
      ...people
        .filter(item => item.birthday)
        .map(item => ({
          id: `birthday-${item.id}`,
          title: `${item.name}'s birthday`,
          date: item.birthday,
          type: 'Birthday',
          person: item.name,
          recurrence: 'yearly' as Recurrence,
          source: 'birthday' as const,
        })),
      ...celebrations.map(item => ({
        id: `celebration-${item.id}`,
        title: item.title,
        date: item.date,
        endDate: item.endDate,
        type: item.type,
        description: item.description,
        recurrence: 'none' as Recurrence,
        source: 'celebration' as const,
      })),
    ];
    return all.flatMap(event => expandRecurringEvent(event, from, to)).sort((a, b) => a.date.localeCompare(b.date));
  }, [occasions, people, celebrations, cursor, view]);

  const activePool = view === 'agenda' ? agendaEvents : events;
  const sourceCounts = useMemo(() => ({
    all: activePool.length,
    birthday: activePool.filter(e => e.source === 'birthday').length,
    occasion: activePool.filter(e => e.source === 'occasion').length,
    celebration: activePool.filter(e => e.source === 'celebration').length,
  }), [activePool]);

  const filteredAgenda = useMemo(
    () => (sourceFilter === 'all' ? agendaEvents : agendaEvents.filter(event => event.source === sourceFilter)),
    [agendaEvents, sourceFilter]
  );

  const label = view === 'agenda' ? String(cursor.getFullYear()) : cursor.toLocaleDateString('en', { month: 'long', year: 'numeric' });
  const visibleAgenda = view === 'agenda' ? filteredAgenda : selectedEvents;

  return (
    <section className="feature-module moments-calendar-module">
      <div className="module-heading">
        <div>
          <span className="eyebrow-small">DATES THAT DESERVE A PLACE</span>
          <h2>Moments Calendar</h2>
          <p>Month, week and agenda views. Birthdays are calculated from saved people records and recurring occasions.</p>
        </div>
        <button className="btn btn-dark" onClick={() => openEditor()}>
          <Plus size={15} /> Add occasion
        </button>
      </div>
      <div className="calendar-toolbar">
        <div className="calendar-nav">
          <button className="icon-button" onClick={() => move(-1)} aria-label="Previous period">
            <ChevronLeft size={17} />
          </button>
          <strong>{label}</strong>
          <button className="icon-button" onClick={() => move(1)} aria-label="Next period">
            <ChevronRight size={17} />
          </button>
          <button
            className="text-button"
            onClick={() => {
              setCursor(localToday());
              setSelectedDate(formatKey(localToday()));
            }}
          >
            Today
          </button>
        </div>
        <div className="calendar-actions">
          <div className="module-tabs compact-tabs">
            {(['month', 'week', 'agenda'] as const).map(item => (
              <button key={item} className={view === item ? 'selected' : ''} onClick={() => setView(item)}>
                {item}
              </button>
            ))}
          </div>
          <button className="btn btn-outline" onClick={exportCalendar}>
            <Download size={14} /> Export ICS
          </button>
          <input type="file" ref={importRef} hidden accept=".ics,text/calendar" onChange={event => void importCalendar(event.target.files?.[0])} />
          <button className="btn btn-outline" onClick={() => importRef.current?.click()}>
            <Upload size={14} /> Import
          </button>
        </div>
      </div>
      <div className="calendar-source-filters" role="tablist" aria-label="Filter calendar moments by category">
        {([
          { id: 'all', label: 'All moments' },
          { id: 'birthday', label: 'Birthdays' },
          { id: 'occasion', label: 'Occasions' },
          { id: 'celebration', label: 'Celebrations' },
        ] as const).map(tab => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={sourceFilter === tab.id}
            className={sourceFilter === tab.id ? 'selected' : ''}
            onClick={() => setSourceFilter(tab.id)}
          >
            {tab.label} <span>{sourceCounts[tab.id]}</span>
          </button>
        ))}
      </div>
      {showEditor && (
        <div className="feature-editor">
          <h3>{editingId ? 'Edit occasion' : 'New occasion'}</h3>
          <div className="form-grid">
            <label>
              Title
              <input value={title} onChange={event => setTitle(event.target.value)} />
            </label>
            <label>
              Date
              <input type="date" value={date} onChange={event => setDate(event.target.value)} />
            </label>
            <label>
              Person or group
              <input list="calendar-people-list" value={person} onChange={event => setPerson(event.target.value)} placeholder="Optional" />
              <datalist id="calendar-people-list">
                {people.map(p => <option key={p.id} value={p.name} />)}
              </datalist>
            </label>
            <label>
              Type
              <select value={type} onChange={event => setType(event.target.value)}>
                {['Birthday', 'Anniversary', 'Graduation', 'Wedding', 'Reunion', 'Milestone', 'Work', 'Personal', 'Reminder', 'Other'].map(item => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label>
              Repeat
              <select value={recurrence} onChange={event => setRecurrence(event.target.value as Recurrence)}>
                <option value="none">Does not repeat</option>
                <option value="yearly">Every year</option>
                <option value="monthly">Every month</option>
                <option value="weekly">Every week</option>
              </select>
            </label>
          </div>
          <label>
            Description
            <textarea rows={2} value={description} onChange={event => setDescription(event.target.value)} />
          </label>
          <label className="check-row">
            <input type="checkbox" checked={reminderEnabled} onChange={event => setReminderEnabled(event.target.checked)} />
            Include this occasion in advance reminders
          </label>
          <div className="button-row">
            <button className="btn btn-dark" onClick={saveOccasion}>Save occasion</button>
            {editingId && (
              <button className="btn btn-outline" onClick={() => deleteOccasion(editingId)}>
                <Trash2 size={14} /> Delete
              </button>
            )}
            <button className="btn btn-outline" onClick={() => setShowEditor(false)}>Cancel</button>
          </div>
        </div>
      )}
      {view === 'month' || view === 'week' ? (
        <div className={`calendar-grid calendar-${view}`}>
          <div className="calendar-weekdays">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
              <span key={day}>{day}</span>
            ))}
          </div>
          {days.map(day => {
            const key = formatKey(day);
            const dayEvents = filteredEvents.filter(event => event.date === key);
            const currentMonth = view === 'week' || day.getMonth() === cursor.getMonth();
            return (
              <button
                key={key}
                className={`calendar-day ${currentMonth ? '' : 'outside'} ${key === selectedDate ? 'selected' : ''} ${key === formatKey(localToday()) ? 'today' : ''}`}
                onClick={() => setSelectedDate(key)}
              >
                <span className="calendar-day-number">{day.getDate()}</span>
                {dayEvents.slice(0, 3).map(event => (
                  <span key={event.id} className={`calendar-event-dot event-${event.type.toLowerCase().replace(/[^a-z]+/g, '-')}`}>
                    {event.title}
                  </span>
                ))}
                {dayEvents.length > 3 && <small>+{dayEvents.length - 3} more</small>}
              </button>
            );
          })}
        </div>
      ) : null}
      <div className="calendar-agenda-panel">
        <div className="section-heading">
          <div>
            <span className="eyebrow-small">{view === 'agenda' ? 'THIS YEAR' : 'SELECTED DATE'}</span>
            <h3>
              {view === 'agenda'
                ? `Agenda · ${cursor.getFullYear()}`
                : new Date(`${selectedDate}T12:00:00`).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </h3>
          </div>
        </div>
        {visibleAgenda.length ? (
          visibleAgenda.map(event => {
            const originalId = event.id.split('@')[0];
            const original = event.source === 'occasion' ? occasions.find(item => item.id === originalId) : undefined;
            return (
              <article key={event.id} className="agenda-row">
                <div className="agenda-date">{event.date}</div>
                <div>
                  <strong>{event.title}</strong>
                  <span>
                    {event.type}
                    {event.person ? ` · ${event.person}` : ''}
                    {event.endDate && event.endDate > event.date ? ` · Until ${event.endDate}` : ''}
                  </span>
                  {event.description && <small>{event.description}</small>}
                </div>
                {original && (
                  <div className="agenda-row-actions">
                    <button
                      className="icon-button"
                      title={original.reminderEnabled === false ? 'Enable reminder' : 'Mute reminder'}
                      aria-label={original.reminderEnabled === false ? `Enable reminder for ${original.title}` : `Mute reminder for ${original.title}`}
                      onClick={() => toggleOccasionReminder(original.id)}
                    >
                      {original.reminderEnabled === false ? <BellOff size={14} /> : <Bell size={14} />}
                    </button>
                    <button className="icon-button" aria-label={`Edit ${original.title}`} onClick={() => openEditor(original)}>
                      <ChevronRight size={15} />
                    </button>
                    <button className="icon-button" aria-label={`Delete ${original.title}`} onClick={() => deleteOccasion(original.id)}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </article>
            );
          })
        ) : (
          <p className="field-hint">No saved occasions for this selection. Birthdays and celebrations will appear here automatically when their dates are recorded.</p>
        )}
      </div>
      <div className="calendar-legend">
        <span><i className="legend-birthday" />Birthdays</span>
        <span><i className="legend-celebration" />Celebrations</span>
        <span><i className="legend-occasion" />Personal occasions</span>
      </div>
    </section>
  );
}
