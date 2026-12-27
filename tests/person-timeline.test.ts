import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyWorkspace, type Person } from '../src/data/seed.ts';
import { getPersonTimeline } from '../src/lib/workspaceAnalytics.ts';
import {
  TIMELINE_FILTERS,
  buildPersonKeepsakeHtml,
  buildUnifiedPersonTimeline,
  filterTimelineEntries,
  getTimelineFilterCounts,
} from '../src/lib/personTimeline.ts';

function makePerson(): Person {
  return {
    id: 'p-ada',
    name: 'Ada Okafor',
    initials: 'AO',
    role: 'Sister',
    group: 'Family',
    email: 'ada@example.com',
    birthday: '1996-05-14',
    note: 'Loves warm tea.',
    color: '#21483d',
  };
}

test('TIMELINE_FILTERS exposes expected filter badges including memories and appreciations', () => {
  const ids = TIMELINE_FILTERS.map(f => f.id);
  assert.deepEqual(ids, ['all', 'memories', 'appreciations', 'moments', 'letters']);
});

test('getTimelineFilterCounts and buildUnifiedPersonTimeline merge, count, and sort newest first', () => {
  const ws = createEmptyWorkspace();
  const person = makePerson();
  ws.people = [person];
  ws.memories = [
    {
      id: 'm1',
      title: 'Beach picnic',
      caption: 'Sunny afternoon',
      date: '2026-08-12',
      category: 'Travel',
      people: ['Ada Okafor'],
      tags: [],
    },
  ];
  ws.experiences = [
    {
      id: 'e1',
      type: 'appreciation',
      title: 'Thank you for always listening',
      recipient: 'Ada Okafor',
      message: 'Grateful for you',
      theme: 'evergreen',
      date: '2026-10-03',
    },
    {
      id: 'e2',
      type: 'greeting',
      title: 'Happy Birthday Ada',
      recipient: 'Ada Okafor',
      message: 'Wishing you joy',
      theme: 'champagne',
      date: '2026-05-14',
    },
  ];
  ws.occasions = [
    {
      id: 'o1',
      title: 'Family dinner',
      date: '2026-11-20',
      person: 'Ada Okafor',
      type: 'Family',
    },
  ];
  ws.letters = [
    {
      id: 'l1',
      title: 'Open next spring',
      recipient: 'Ada Okafor',
      scheduled: '2027-04-01',
      status: 'Scheduled',
      excerpt: 'Sealed letter',
      sealedUntilDate: true,
    },
  ];

  const timeline = getPersonTimeline(ws, person, new Date(2026, 4, 1));
  const counts = getTimelineFilterCounts(timeline);
  assert.deepEqual(counts, {
    all: 5,
    memories: 1,
    appreciations: 2,
    moments: 1,
    letters: 1,
  });

  const unified = buildUnifiedPersonTimeline(timeline);
  assert.equal(unified.length, 5);
  assert.equal(unified[0].id, 'l1');
  assert.equal(unified[0].isSealed, true);
  assert.equal(unified[1].id, 'o1');
  assert.equal(unified[2].id, 'e1');
  assert.equal(unified[3].id, 'm1');
  assert.equal(unified[4].id, 'e2');
  assert.equal(unified[4].targetPage, 'greetings');
});

test('filterTimelineEntries filters cleanly by each badge category', () => {
  const ws = createEmptyWorkspace();
  const person = makePerson();
  ws.memories = [
    {
      id: 'm1',
      title: 'Graduation photo',
      caption: '',
      date: '2026-06-01',
      category: 'Milestone',
      people: ['Ada Okafor'],
      tags: [],
    },
  ];
  ws.experiences = [
    {
      id: 'e1',
      type: 'appreciation',
      title: 'Big thank you',
      recipient: 'Ada Okafor',
      message: 'Thanks!',
      theme: 'evergreen',
      date: '2026-07-02',
    },
  ];

  const unified = buildUnifiedPersonTimeline(getPersonTimeline(ws, person));
  assert.equal(filterTimelineEntries(unified, 'all').length, 2);
  assert.deepEqual(filterTimelineEntries(unified, 'memories').map(e => e.id), ['m1']);
  assert.deepEqual(filterTimelineEntries(unified, 'appreciations').map(e => e.id), ['e1']);
  assert.equal(filterTimelineEntries(unified, 'moments').length, 0);
  assert.equal(filterTimelineEntries(unified, 'letters').length, 0);
});

test('buildUnifiedPersonTimeline unlocks past-due letters and buildPersonKeepsakeHtml escapes XSS & masks sealed text', () => {
  const ws = createEmptyWorkspace();
  const person = { ...makePerson(), note: '<script>alert("xss")</script>' };
  ws.memories = [
    {
      id: 'm1',
      title: 'Picnic <tag>',
      caption: 'Sunny day & cake',
      date: '2026-06-01',
      category: 'Travel',
      people: ['Ada Okafor'],
      tags: [],
    },
  ];
  ws.letters = [
    {
      id: 'l-future',
      title: 'Future Capsule',
      recipient: 'Ada Okafor',
      scheduled: '2099-01-01',
      status: 'Scheduled',
      excerpt: 'DO_NOT_LEAK_FUTURE_TEXT',
      sealedUntilDate: true,
    },
    {
      id: 'l-past',
      title: 'Past Capsule',
      recipient: 'Ada Okafor',
      scheduled: '2025-01-01',
      status: 'Scheduled',
      excerpt: 'VISIBLE_PAST_TEXT',
      sealedUntilDate: true,
    },
  ];

  const refDate = new Date('2026-12-26T12:00:00Z');
  const timeline = getPersonTimeline(ws, person, refDate);
  const unified = buildUnifiedPersonTimeline(timeline, refDate);
  assert.equal(unified.find(e => e.id === 'l-future')?.isSealed, true);
  assert.equal(unified.find(e => e.id === 'l-past')?.isSealed, false);

  const html = buildPersonKeepsakeHtml(person, timeline, refDate);
  assert.equal(html.includes('<script>'), false);
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('Picnic &lt;tag&gt;'));
  assert.equal(html.includes('DO_NOT_LEAK_FUTURE_TEXT'), false);
  assert.ok(html.includes('VISIBLE_PAST_TEXT'));
});
