import type {
  Celebration, Experience, Letter, Memory, Occasion, Person, Workspace
} from '../data/seed';
import { nextRecurringDate, parseLocalDate, toLocalDateKey } from './calendar';

export type SearchCategory =
  | 'person'
  | 'memory'
  | 'experience'
  | 'celebration'
  | 'letter'
  | 'journal'
  | 'occasion'
  | 'design'
  | 'circle'
  | 'campaign';

export type SearchPageTarget =
  | 'people'
  | 'memories'
  | 'appreciation'
  | 'greetings'
  | 'celebrations'
  | 'letters'
  | 'calendar'
  | 'design'
  | 'circles'
  | 'business';

export type SearchResult = {
  id: string;
  category: SearchCategory;
  categoryLabel: string;
  title: string;
  subtitle: string;
  date?: string;
  page: SearchPageTarget;
  score: number;
};

export type UpcomingMomentKind = 'birthday' | 'occasion' | 'celebration' | 'letter';

export type UpcomingMoment = {
  id: string;
  sourceId: string;
  kind: UpcomingMomentKind;
  title: string;
  person?: string;
  date: string;
  daysAway: number;
  reminderEnabled: boolean;
  page: SearchPageTarget;
  subtitle: string;
};

export type PersonTimeline = {
  person: Person;
  nextBirthday: { date: string; daysAway: number } | null;
  memories: Memory[];
  experiences: Experience[];
  occasions: Occasion[];
  celebrations: Celebration[];
  letters: Letter[];
  totalTouchpoints: number;
};

export type IntegrityReport = {
  referencedMediaIds: string[];
  storedBlobIds: string[];
  missingMediaIds: string[];
  orphanedBlobIds: string[];
  healthyMediaCount: number;
  totalRecords: number;
};

export function daysUntilDate(dateStr: string, from = new Date()): number | null {
  const parsed = parseLocalDate(dateStr);
  if (!parsed) return null;
  const fromUtc = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const targetUtc = Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  return Math.round((targetUtc - fromUtc) / 86_400_000);
}

export function isLetterSealed(letter: Letter, from = new Date()): boolean {
  if (!letter.sealedUntilDate || letter.unsealedAt) return false;
  const days = daysUntilDate(letter.scheduled, from);
  return days !== null && days > 0;
}

export function countWorkspaceRecords(w: Workspace): number {
  return (
    w.people.length +
    w.experiences.length +
    w.memories.length +
    w.occasions.length +
    w.circles.length +
    w.letters.length +
    w.inbox.length +
    w.campaigns.length +
    w.albums.length +
    w.folders.length +
    w.mediaAssets.length +
    w.celebrations.length +
    w.journalEntries.length +
    w.designs.length +
    (w.wrappedProjects?.length || 0)
  );
}

function matchScore(query: string, primary: string, secondary: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  const p = primary.toLowerCase();
  const s = secondary.toLowerCase();
  if (p === q) return 100;
  if (p.startsWith(q)) return 85;
  if (p.includes(q)) return 65;
  if (s.includes(q)) return 40;
  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length > 1 && tokens.every(tok => p.includes(tok) || s.includes(tok))) return 35;
  return 0;
}

export function searchWorkspace(w: Workspace, rawQuery: string, limit = 30, from = new Date()): SearchResult[] {
  const query = rawQuery.trim();
  const results: SearchResult[] = [];

  const pushIf = (
    item: Omit<SearchResult, 'score'>,
    searchableSecondary: string
  ) => {
    const score = matchScore(query, item.title, searchableSecondary);
    if (score > 0) results.push({ ...item, score });
  };

  for (const p of w.people) {
    pushIf(
      {
        id: p.id,
        category: 'person',
        categoryLabel: 'Person',
        title: p.name,
        subtitle: [p.role, p.group, p.email].filter(Boolean).join(' · ') || 'Personal circle',
        date: p.birthday || undefined,
        page: 'people',
      },
      `${p.role} ${p.group} ${p.email} ${p.note} ${p.birthday}`
    );
  }

  for (const m of w.memories) {
    pushIf(
      {
        id: m.id,
        category: 'memory',
        categoryLabel: 'Memory',
        title: m.title,
        subtitle: [m.category, m.location, m.people.join(', ')].filter(Boolean).join(' · ') || m.caption.slice(0, 72),
        date: m.date,
        page: 'memories',
      },
      `${m.caption} ${m.category} ${m.location || ''} ${m.people.join(' ')} ${(m.tags || []).join(' ')}`
    );
  }

  for (const e of w.experiences) {
    pushIf(
      {
        id: e.id,
        category: 'experience',
        categoryLabel: e.type === 'greeting' ? 'Greeting' : 'Appreciation',
        title: e.title,
        subtitle: `For ${e.recipient || 'Someone special'} · ${e.status}`,
        date: e.date,
        page: e.type === 'greeting' ? 'greetings' : 'appreciation',
      },
      `${e.recipient} ${e.message} ${e.type} ${e.theme} ${e.status}`
    );
  }

  for (const c of w.celebrations) {
    pushIf(
      {
        id: c.id,
        category: 'celebration',
        categoryLabel: 'Celebration',
        title: c.title,
        subtitle: [c.type, c.location, `${c.guests.length} guests`].filter(Boolean).join(' · '),
        date: c.date,
        page: 'celebrations',
      },
      `${c.type} ${c.location || ''} ${c.description} ${c.host} ${c.guests.map(g => g.name).join(' ')}`
    );
  }

  for (const l of w.letters) {
    const sealed = isLetterSealed(l, from);
    pushIf(
      {
        id: l.id,
        category: 'letter',
        categoryLabel: sealed ? 'Sealed Letter' : 'Letter',
        title: l.title,
        subtitle: `To ${l.recipient || 'Future self'} · Scheduled ${l.scheduled}`,
        date: l.scheduled,
        page: 'letters',
      },
      `${l.recipient} ${sealed ? '' : `${l.excerpt} ${l.content || ''}`} ${l.scheduled} ${l.status}`
    );
  }

  for (const j of w.journalEntries) {
    pushIf(
      {
        id: j.id,
        category: 'journal',
        categoryLabel: 'Journal',
        title: j.title,
        subtitle: [j.mood, (j.tags || []).slice(0, 3).map(t => `#${t}`).join(' ')].filter(Boolean).join(' · '),
        date: j.date,
        page: 'letters',
      },
      `${j.content} ${j.mood} ${(j.tags || []).join(' ')}`
    );
  }

  for (const o of w.occasions) {
    pushIf(
      {
        id: o.id,
        category: 'occasion',
        categoryLabel: 'Occasion',
        title: o.title,
        subtitle: [o.person, o.type, o.recurrence && o.recurrence !== 'none' ? o.recurrence : ''].filter(Boolean).join(' · '),
        date: o.date,
        page: 'calendar',
      },
      `${o.person} ${o.type} ${o.description || ''} ${o.date}`
    );
  }

  for (const d of w.designs) {
    pushIf(
      {
        id: d.id,
        category: 'design',
        categoryLabel: 'Design',
        title: d.title,
        subtitle: `${d.recipient ? `For ${d.recipient} · ` : ''}${d.layout} · ${d.theme}`,
        date: d.updatedAt.slice(0, 10),
        page: 'design',
      },
      `${d.recipient} ${d.message} ${d.theme} ${d.layout}`
    );
  }

  for (const c of w.circles) {
    pushIf(
      {
        id: c.id,
        category: 'circle',
        categoryLabel: 'Circle',
        title: c.name,
        subtitle: c.description || `${c.members} members · ${c.contributions} contributions`,
        page: 'circles',
      },
      `${c.description} ${c.status} ${c.theme}`
    );
  }

  for (const camp of w.campaigns) {
    pushIf(
      {
        id: camp.id,
        category: 'campaign',
        categoryLabel: 'Campaign',
        title: camp.name,
        subtitle: `${camp.audience || 'General'} · ${camp.recipientsList?.length ?? camp.recipients} recipients`,
        date: camp.date,
        page: 'business',
      },
      `${camp.audience} ${camp.brandName || ''} ${camp.messageTemplate || ''} ${camp.status}`
    );
  }

  return results
    .sort((a, b) => b.score - a.score || (b.date || '').localeCompare(a.date || '') || a.title.localeCompare(b.title))
    .slice(0, limit);
}

export function getUpcomingMoments(w: Workspace, from = new Date(), windowDays = 90): UpcomingMoment[] {
  const moments: UpcomingMoment[] = [];
  const today = new Date(from.getFullYear(), from.getMonth(), from.getDate(), 12, 0, 0, 0);

  for (const p of w.people) {
    if (!p.birthday) continue;
    const next = nextRecurringDate(p.birthday, 'yearly', today);
    if (!next) continue;
    const dateKey = toLocalDateKey(next);
    const daysAway = daysUntilDate(dateKey, today);
    if (daysAway === null || daysAway < 0 || daysAway > windowDays) continue;
    moments.push({
      id: `bday-${p.id}-${dateKey}`,
      sourceId: p.id,
      kind: 'birthday',
      title: `${p.name}'s birthday`,
      person: p.name,
      date: dateKey,
      daysAway,
      reminderEnabled: true,
      page: 'people',
      subtitle: p.role ? `${p.role} · ${p.group}` : p.group || 'Birthday',
    });
  }

  for (const o of w.occasions) {
    const next = nextRecurringDate(o.date, o.recurrence || 'none', today);
    if (!next) continue;
    const dateKey = toLocalDateKey(next);
    const daysAway = daysUntilDate(dateKey, today);
    if (daysAway === null || daysAway < 0 || daysAway > windowDays) continue;
    moments.push({
      id: `occ-${o.id}-${dateKey}`,
      sourceId: o.id,
      kind: 'occasion',
      title: o.title,
      person: o.person || undefined,
      date: dateKey,
      daysAway,
      reminderEnabled: o.reminderEnabled !== false,
      page: 'calendar',
      subtitle: [o.person, o.type, o.recurrence && o.recurrence !== 'none' ? `Repeats ${o.recurrence}` : ''].filter(Boolean).join(' · ') || 'Occasion',
    });
  }

  for (const c of w.celebrations) {
    if (c.status === 'completed') continue;
    const daysAway = daysUntilDate(c.date, today);
    if (daysAway === null || daysAway < 0 || daysAway > windowDays) continue;
    moments.push({
      id: `cel-${c.id}-${c.date}`,
      sourceId: c.id,
      kind: 'celebration',
      title: c.title,
      person: c.host || undefined,
      date: c.date,
      daysAway,
      reminderEnabled: true,
      page: 'celebrations',
      subtitle: [c.type, c.location, `${c.guests.length} guests`].filter(Boolean).join(' · '),
    });
  }

  for (const l of w.letters) {
    const daysAway = daysUntilDate(l.scheduled, today);
    if (daysAway === null || daysAway < 0 || daysAway > windowDays) continue;
    moments.push({
      id: `let-${l.id}-${l.scheduled}`,
      sourceId: l.id,
      kind: 'letter',
      title: l.title,
      person: l.recipient || undefined,
      date: l.scheduled,
      daysAway,
      reminderEnabled: true,
      page: 'letters',
      subtitle: `${isLetterSealed(l, today) ? 'Sealed time-capsule' : 'Scheduled letter'} · To ${l.recipient || 'Future self'}`,
    });
  }

  return moments.sort((a, b) => a.daysAway - b.daysAway || a.title.localeCompare(b.title));
}

export function getDueReminders(w: Workspace, now = new Date()): Array<{ key: string; moment: UpcomingMoment; leadDay: number }> {
  const leadDays = w.notificationSettings.leadDays?.length ? w.notificationSettings.leadDays : [7, 1, 0];
  const maxLead = Math.max(...leadDays, 0);
  const upcoming = getUpcomingMoments(w, now, maxLead);
  const due: Array<{ key: string; moment: UpcomingMoment; leadDay: number }> = [];

  for (const moment of upcoming) {
    if (!moment.reminderEnabled) continue;
    if (leadDays.includes(moment.daysAway)) {
      const key = `${moment.kind}:${moment.sourceId}:${moment.date}:lead-${moment.daysAway}`;
      if (!w.notificationSettings.lastDelivered[key]) {
        due.push({ key, moment, leadDay: moment.daysAway });
      }
    }
  }
  return due;
}

function nameMatches(value: string | undefined, target: string): boolean {
  if (!value || !target) return false;
  const v = value.trim().toLowerCase();
  const t = target.trim().toLowerCase();
  return v === t || v.includes(t);
}

export function getPersonTimeline(w: Workspace, person: Person, from = new Date()): PersonTimeline {
  const today = new Date(from.getFullYear(), from.getMonth(), from.getDate(), 12, 0, 0, 0);
  let nextBirthday: { date: string; daysAway: number } | null = null;
  if (person.birthday) {
    const next = nextRecurringDate(person.birthday, 'yearly', today);
    if (next) {
      const date = toLocalDateKey(next);
      const daysAway = daysUntilDate(date, today);
      if (daysAway !== null) nextBirthday = { date, daysAway };
    }
  }

  const memories = w.memories
    .filter(m => m.people.some(n => nameMatches(n, person.name)))
    .sort((a, b) => b.date.localeCompare(a.date));

  const experiences = w.experiences
    .filter(e => nameMatches(e.recipient, person.name))
    .sort((a, b) => b.date.localeCompare(a.date));

  const occasions = w.occasions
    .filter(o => nameMatches(o.person, person.name))
    .sort((a, b) => a.date.localeCompare(b.date));

  const celebrations = w.celebrations
    .filter(c =>
      nameMatches(c.host, person.name) ||
      c.guests.some(g => g.personId === person.id || nameMatches(g.name, person.name))
    )
    .sort((a, b) => b.date.localeCompare(a.date));

  const letters = w.letters
    .filter(l => nameMatches(l.recipient, person.name))
    .sort((a, b) => b.scheduled.localeCompare(a.scheduled));

  return {
    person,
    nextBirthday,
    memories,
    experiences,
    occasions,
    celebrations,
    letters,
    totalTouchpoints: memories.length + experiences.length + occasions.length + celebrations.length + letters.length,
  };
}

export function auditWorkspaceIntegrity(w: Workspace, storedBlobIds: string[]): IntegrityReport {
  const referenced = new Set<string>();
  for (const a of w.mediaAssets) referenced.add(a.id);
  for (const m of w.memories) {
    for (const id of m.mediaIds || []) referenced.add(id);
    if (m.coverAssetId) referenced.add(m.coverAssetId);
  }
  for (const a of w.albums) {
    if (a.coverAssetId) referenced.add(a.coverAssetId);
  }
  for (const l of w.letters) {
    for (const id of l.attachmentIds || []) referenced.add(id);
  }
  for (const j of w.journalEntries) {
    for (const id of j.attachmentIds || []) referenced.add(id);
  }
  for (const c of w.celebrations) {
    if (c.coverAssetId) referenced.add(c.coverAssetId);
  }
  for (const d of w.designs) {
    if (d.photoAssetId) referenced.add(d.photoAssetId);
  }

  const storedSet = new Set(storedBlobIds);
  const referencedList = Array.from(referenced);
  const missingMediaIds = referencedList.filter(id => !storedSet.has(id));
  const orphanedBlobIds = storedBlobIds.filter(id => !referenced.has(id));
  const healthyMediaCount = referencedList.length - missingMediaIds.length;

  return {
    referencedMediaIds: referencedList,
    storedBlobIds,
    missingMediaIds,
    orphanedBlobIds,
    healthyMediaCount,
    totalRecords: countWorkspaceRecords(w),
  };
}

function escapeCsvField(value: unknown): string {
  const raw = String(value ?? '');
  const trimmed = raw.replace(/\r?\n/g, ' ');
  // Neutralize spreadsheet formula prefixes (CWE-1236)
  const safe = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Generates a formula-safe CSV summary of public/non-private workspace records.
 * Strictly skips private journal entries and sealed future-dated letters.
 */
export function buildWorkspaceSummaryCsv(w: Workspace, from = new Date()): string {
  const header = ['Category', 'Title', 'Date', 'People', 'Details'];
  const rows: string[][] = [];

  for (const person of w.people) {
    rows.push(['Person', person.name, person.birthday || '', person.group, person.role || person.note || '']);
  }
  for (const memory of w.memories) {
    rows.push(['Memory', memory.title, memory.date, (memory.people || []).join('; '), memory.caption || '']);
  }
  for (const exp of w.experiences) {
    rows.push(['Appreciation', exp.title, exp.date, exp.recipient || '', exp.message || '']);
  }
  for (const occ of w.occasions) {
    rows.push(['Occasion', occ.title, occ.date, occ.person || '', `${occ.type}${occ.description ? ` - ${occ.description}` : ''}`]);
  }
  for (const cel of w.celebrations) {
    rows.push(['Celebration', cel.title, cel.date, '', cel.description || '']);
  }
  for (const letter of w.letters) {
    if (isLetterSealed(letter, from)) continue;
    rows.push(['Letter', letter.title, letter.scheduled, letter.recipient || '', letter.excerpt || '']);
  }

  return [header, ...rows]
    .map(cols => cols.map(escapeCsvField).join(','))
    .join('\n');
}
