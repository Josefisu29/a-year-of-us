import type { Person } from '../data/seed';
import { isLetterSealed, type PersonTimeline } from './workspaceAnalytics';

export type TimelineFilter = 'all' | 'memories' | 'appreciations' | 'moments' | 'letters';

export type TimelineTargetPage =
  | 'memories'
  | 'appreciation'
  | 'greetings'
  | 'calendar'
  | 'celebrations'
  | 'letters';

export type UnifiedTimelineEntry = {
  key: string;
  id: string;
  category: Exclude<TimelineFilter, 'all'>;
  kindLabel: string;
  date: string;
  sortDate: string;
  title: string;
  subtitle: string;
  actionLabel: string;
  targetPage: TimelineTargetPage;
  isSealed?: boolean;
};

export type TimelineFilterCounts = Record<TimelineFilter, number>;

export const TIMELINE_FILTERS: Array<{ id: TimelineFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'memories', label: 'Memories' },
  { id: 'appreciations', label: 'Appreciations' },
  { id: 'moments', label: 'Moments' },
  { id: 'letters', label: 'Letters' },
];

export function getTimelineFilterCounts(timeline: PersonTimeline): TimelineFilterCounts {
  const memories = timeline.memories.length;
  const appreciations = timeline.experiences.length;
  const moments = timeline.occasions.length + timeline.celebrations.length;
  const letters = timeline.letters.length;
  return {
    all: memories + appreciations + moments + letters,
    memories,
    appreciations,
    moments,
    letters,
  };
}

export function buildUnifiedPersonTimeline(timeline: PersonTimeline, from = new Date()): UnifiedTimelineEntry[] {
  const entries: UnifiedTimelineEntry[] = [];

  for (const m of timeline.memories) {
    entries.push({
      key: `memory-${m.id}`,
      id: m.id,
      category: 'memories',
      kindLabel: 'Memory',
      date: m.date || '',
      sortDate: m.date || '',
      title: m.title,
      subtitle: `${m.date || 'Undated'} · ${m.category || 'Memory'}`,
      actionLabel: 'View',
      targetPage: 'memories',
    });
  }

  for (const e of timeline.experiences) {
    const isGreeting = e.type === 'greeting';
    entries.push({
      key: `experience-${e.id}`,
      id: e.id,
      category: 'appreciations',
      kindLabel: isGreeting ? 'Greeting' : 'Appreciation',
      date: e.date || '',
      sortDate: e.date || '',
      title: e.title,
      subtitle: `${e.date || 'Undated'} · ${e.type}`,
      actionLabel: 'Open',
      targetPage: isGreeting ? 'greetings' : 'appreciation',
    });
  }

  for (const o of timeline.occasions) {
    entries.push({
      key: `occasion-${o.id}`,
      id: o.id,
      category: 'moments',
      kindLabel: 'Occasion',
      date: o.date || '',
      sortDate: o.date || '',
      title: o.title,
      subtitle: `${o.date || 'Undated'} · ${o.type}`,
      actionLabel: 'Calendar',
      targetPage: 'calendar',
    });
  }

  for (const c of timeline.celebrations) {
    entries.push({
      key: `celebration-${c.id}`,
      id: c.id,
      category: 'moments',
      kindLabel: 'Celebration',
      date: c.date || '',
      sortDate: c.date || '',
      title: c.title,
      subtitle: `${c.date || 'Undated'} · ${c.type}`,
      actionLabel: 'Celebration',
      targetPage: 'celebrations',
    });
  }

  for (const l of timeline.letters) {
    const sealed = isLetterSealed(l, from);
    entries.push({
      key: `letter-${l.id}`,
      id: l.id,
      category: 'letters',
      kindLabel: sealed ? 'Sealed letter' : 'Letter',
      date: l.scheduled || '',
      sortDate: l.scheduled || '',
      title: l.title,
      subtitle: `Scheduled ${l.scheduled || 'TBD'} · ${sealed ? 'Sealed' : l.status}`,
      actionLabel: 'Letters',
      targetPage: 'letters',
      isSealed: sealed,
    });
  }

  return entries.sort((a, b) => {
    const dateCmp = b.sortDate.localeCompare(a.sortDate);
    if (dateCmp !== 0) return dateCmp;
    return a.title.localeCompare(b.title);
  });
}

export function filterTimelineEntries(
  entries: UnifiedTimelineEntry[],
  filter: TimelineFilter
): UnifiedTimelineEntry[] {
  if (filter === 'all') return entries;
  return entries.filter(item => item.category === filter);
}

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] || ch));

/**
 * Generates an XSS-safe printable HTML keepsake for a single person's timeline.
 * Sealed future-dated letters are intentionally masked to title/date only.
 */
export function buildPersonKeepsakeHtml(person: Person, timeline: PersonTimeline, from = new Date()): string {
  const unified = buildUnifiedPersonTimeline(timeline, from);
  const detailsByKey = new Map<string, string>();
  timeline.memories.forEach(m => { if (m.caption) detailsByKey.set(`memory-${m.id}`, m.caption); });
  timeline.experiences.forEach(e => { if (e.message) detailsByKey.set(`experience-${e.id}`, e.message); });
  timeline.occasions.forEach(o => { if (o.description) detailsByKey.set(`occasion-${o.id}`, o.description); });
  timeline.celebrations.forEach(c => { if (c.description) detailsByKey.set(`celebration-${c.id}`, c.description); });
  timeline.letters.forEach(l => {
    if (!isLetterSealed(l, from) && (l.content || l.excerpt)) {
      detailsByKey.set(`letter-${l.id}`, l.content || l.excerpt);
    }
  });

  const rows = unified.length
    ? unified
        .map(entry => {
          const body = entry.isSealed
            ? `<em>Sealed time-capsule until ${escapeHtml(entry.date || 'scheduled date')}.</em>`
            : detailsByKey.get(entry.key)
              ? `<p>${escapeHtml(detailsByKey.get(entry.key)!)}</p>`
              : '';
          return `<article class="entry"><div class="meta">${escapeHtml(entry.date || 'Undated')} · ${escapeHtml(entry.kindLabel)}</div><h3>${escapeHtml(entry.title)}</h3>${body}</article>`;
        })
        .join('')
    : '<p class="empty">No linked memories, appreciations, moments, or letters recorded yet.</p>';

  const noteHtml = person.note
    ? `<section class="note"><strong>Personal note</strong><p>${escapeHtml(person.note)}</p></section>`
    : '';
  const birthdayMeta = person.birthday ? ` · Birthday ${escapeHtml(person.birthday)}` : '';

  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(person.name)} · A Year of Us</title><style>*{box-sizing:border-box}body{margin:0;background:#f3f1ea;color:#2c3c31;font:16px/1.68 system-ui;-webkit-print-color-adjust:exact;print-color-adjust:exact}main{max-width:780px;margin:0 auto;padding:clamp(20px,5vw,48px)}header{background:#1f4338;color:#fffaf0;padding:34px;border-radius:16px;margin-bottom:22px}.kicker{font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#dcc79b}h1{font:500 clamp(32px,6vw,48px)/1.12 Georgia,serif;margin:10px 0 8px}header p{margin:0;opacity:.88;font-size:14px}.note{background:#e7eee2;border-radius:12px;padding:18px 22px;margin-bottom:20px}.note p{margin:6px 0 0;white-space:pre-wrap}.entry{background:#fffefa;border:1px solid #e6e1d5;border-radius:12px;padding:20px 22px;margin:12px 0;break-inside:avoid}.meta{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#876e42}.entry h3{font:500 22px Georgia,serif;margin:6px 0}.entry p{margin:6px 0 0;white-space:pre-wrap}.entry em{color:#6a726a;font-size:14px}.empty{color:#667067;font-style:italic}footer{text-align:center;margin-top:32px;font-size:12px;color:#6c756d}@media print{body{background:#fff}main{padding:0}}</style><main><header><div class="kicker">A YEAR OF US · ${escapeHtml(person.group)}</div><h1>${escapeHtml(person.name)}</h1><p>${escapeHtml(person.role || 'Someone who matters')}${birthdayMeta}</p></header>${noteHtml}${rows}<footer>A Year of Us · An experience by The TechSpace</footer></main></html>`;
}
