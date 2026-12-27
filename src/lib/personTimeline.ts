import type { PersonTimeline } from './workspaceAnalytics';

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

export function buildUnifiedPersonTimeline(timeline: PersonTimeline): UnifiedTimelineEntry[] {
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
    const sealed = Boolean(l.sealedUntilDate && !l.unsealedAt);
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
