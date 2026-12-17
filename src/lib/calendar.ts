export type Recurrence = 'none' | 'yearly' | 'monthly' | 'weekly';
export type CalendarEvent = { id: string; title: string; date: string; endDate?: string; type: string; person?: string; description?: string; recurrence?: Recurrence; source?: 'occasion' | 'birthday' | 'celebration' };

export function parseLocalDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]); const month = Number(match[2]); const day = Number(match[3]);
  const date = new Date(year, month - 1, day, 12, 0, 0, 0);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

export function toLocalDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function nextRecurringDate(dateKey: string, recurrence: Recurrence, from = new Date()): Date | null {
  const source = parseLocalDate(dateKey);
  if (!source) return null;
  const today = new Date(from.getFullYear(), from.getMonth(), from.getDate(), 12);
  const candidate = new Date(source.getFullYear(), source.getMonth(), source.getDate(), 12);
  if (recurrence === 'none') return candidate;
  if (recurrence === 'weekly') {
    const dayDifference = Math.floor((Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - Date.UTC(source.getFullYear(), source.getMonth(), source.getDate())) / 86_400_000);
    const weeks = Math.max(0, Math.ceil(dayDifference / 7));
    candidate.setDate(candidate.getDate() + weeks * 7);
    return candidate;
  }
  if (recurrence === 'monthly') {
    let monthOffset = Math.max(0, (today.getFullYear() - source.getFullYear()) * 12 + today.getMonth() - source.getMonth());
    const setMonthOccurrence = (offset: number) => {
      const target = new Date(source.getFullYear(), source.getMonth() + offset, 1, 12);
      target.setDate(Math.min(source.getDate(), new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()));
      return target;
    };
    let value = setMonthOccurrence(monthOffset);
    if (value < today) value = setMonthOccurrence(++monthOffset);
    return value;
  }
  if (recurrence === 'yearly') {
    let year = Math.max(source.getFullYear(), today.getFullYear());
    const setYearOccurrence = (targetYear: number) => new Date(targetYear, source.getMonth(), Math.min(source.getDate(), new Date(targetYear, source.getMonth() + 1, 0).getDate()), 12);
    let value = setYearOccurrence(year);
    if (value < today) value = setYearOccurrence(++year);
    return value;
  }
  return candidate;
}

export function expandRecurringEvent(event: CalendarEvent, from: Date, to: Date): CalendarEvent[] {
  const recurrence = event.recurrence || 'none';
  const start = parseLocalDate(event.date);
  const fromDate = new Date(from.getFullYear(), from.getMonth(), from.getDate(), 12, 0, 0, 0);
  const toDate = new Date(to.getFullYear(), to.getMonth(), to.getDate(), 12, 0, 0, 0);
  if (!start || start > toDate || fromDate > toDate) return [];
  if (recurrence === 'none') return start >= fromDate ? [event] : [];

  const originalDay = start.getDate();
  let cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 12, 0, 0, 0);

  // Jump close to the requested range while retaining the original series anchor.
  // This avoids both date drift (e.g. Jan 31 -> Feb 28 -> Mar 31) and long loops
  // for old recurring occasions.
  if (recurrence === 'weekly') {
    const dayDifference = Math.floor((Date.UTC(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate()) - Date.UTC(cursor.getFullYear(), cursor.getMonth(), cursor.getDate())) / 86_400_000);
    const weeks = Math.max(0, Math.ceil(dayDifference / 7));
    cursor.setDate(cursor.getDate() + weeks * 7);
  } else if (recurrence === 'monthly') {
    const months = Math.max(0, (fromDate.getFullYear() - cursor.getFullYear()) * 12 + fromDate.getMonth() - cursor.getMonth());
    cursor.setDate(1);
    cursor.setMonth(cursor.getMonth() + months);
    cursor.setDate(Math.min(originalDay, new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate()));
    if (cursor < fromDate) {
      cursor.setDate(1);
      cursor.setMonth(cursor.getMonth() + 1);
      cursor.setDate(Math.min(originalDay, new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate()));
    }
  } else if (recurrence === 'yearly') {
    let targetYear = Math.max(start.getFullYear(), fromDate.getFullYear());
    const occurrence = (year: number) => new Date(year, start.getMonth(), Math.min(originalDay, new Date(year, start.getMonth() + 1, 0).getDate()), 12);
    const first = occurrence(targetYear);
    cursor = first < fromDate ? occurrence(++targetYear) : first;
  }

  const out: CalendarEvent[] = [];
  let guard = 0;
  while (cursor <= toDate && guard < 10_000) {
    if (cursor >= fromDate) out.push({ ...event, id: `${event.id}@${toLocalDateKey(cursor)}`, date: toLocalDateKey(cursor) });
    if (recurrence === 'weekly') cursor.setDate(cursor.getDate() + 7);
    else if (recurrence === 'monthly') {
      cursor.setDate(1);
      cursor.setMonth(cursor.getMonth() + 1);
      cursor.setDate(Math.min(originalDay, new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate()));
    } else {
      const nextYear = cursor.getFullYear() + 1;
      cursor = new Date(nextYear, start.getMonth(), Math.min(originalDay, new Date(nextYear, start.getMonth() + 1, 0).getDate()), 12);
    }
    guard += 1;
  }
  return out;
}

export function escapeIcs(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

export function createIcs(events: CalendarEvent[], calendarName = 'A Year of Us'): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//The TechSpace//A Year of Us 3.0//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${escapeIcs(calendarName)}`];
  for (const event of events) {
    const start = event.date.replace(/-/g, '');
    const uid = `${event.id.replace(/[^a-zA-Z0-9._-]/g, '-') }@ayou.local`;
    lines.push('BEGIN:VEVENT', `UID:${uid}`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`, `DTSTART;VALUE=DATE:${start}`, `SUMMARY:${escapeIcs(event.title)}`);
    if (event.endDate && /^\d{4}-\d{2}-\d{2}$/.test(event.endDate) && event.endDate >= event.date) {
      const endParsed = parseLocalDate(event.endDate);
      if (endParsed) {
        // RFC 5545 all-day DTEND is non-inclusive, so add 1 day.
        endParsed.setDate(endParsed.getDate() + 1);
        lines.push(`DTEND;VALUE=DATE:${toLocalDateKey(endParsed).replace(/-/g, '')}`);
      }
    }
    if (event.description) lines.push(`DESCRIPTION:${escapeIcs(event.description)}`);
    if (event.person) lines.push(`X-A-YOU-PERSON:${escapeIcs(event.person)}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function parseIcs(text: string): Array<{ title: string; date: string; description: string }> {
  if (text.length > 2_000_000) throw new Error('The calendar file is too large to import.');
  const unfolded = text.replace(/\r?\n[ \t]/g, '');
  const events = unfolded.split('BEGIN:VEVENT').slice(1).map(block => block.split('END:VEVENT')[0]);
  return events.map(block => {
    const fields = new Map<string, string>();
    for (const line of block.split(/\r?\n/)) {
      const index = line.indexOf(':');
      if (index < 0) continue;
      const key = line.slice(0, index).split(';')[0].toUpperCase();
      if (!fields.has(key)) fields.set(key, line.slice(index + 1));
    }
    const rawDate = fields.get('DTSTART') || '';
    const match = /^(\d{4})(\d{2})(\d{2})/.exec(rawDate);
    const unescapeIcs = (value: string) => value.replace(/\\[nN]/g, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\');
    const title = unescapeIcs(fields.get('SUMMARY') || 'Imported occasion');
    if (!match) return null;
    const date = `${match[1]}-${match[2]}-${match[3]}`;
    if (!parseLocalDate(date)) return null;
    return { title: title.slice(0, 180), date, description: unescapeIcs(fields.get('DESCRIPTION') || '').slice(0, 2000) };
  }).filter((item): item is { title: string; date: string; description: string } => item !== null).slice(0, 1000);
}

export function occursOnDate(eventDate: string, recurrence: Recurrence | undefined, targetDate: Date): boolean {
  const target = toLocalDateKey(new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), 12));
  const rule = recurrence || 'none';
  if (rule === 'none') return eventDate === target;
  const next = nextRecurringDate(eventDate, rule, new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), 12));
  return Boolean(next && toLocalDateKey(next) === target);
}
