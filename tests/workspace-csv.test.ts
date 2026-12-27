import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyWorkspace } from '../src/data/seed.ts';
import { buildWorkspaceSummaryCsv } from '../src/lib/workspaceAnalytics.ts';

test('buildWorkspaceSummaryCsv neutralizes spreadsheet formulas and excludes private/sealed items', () => {
  const w = createEmptyWorkspace();
  w.people.push({
    id: 'p1',
    name: '=SUM(A1:A2)',
    group: 'Friends',
    role: 'Mentor "Prime"',
    email: '',
    birthday: '1990-05-12',
    note: 'Great helper',
    color: '#426448',
    demo: false,
  });
  w.memories.push({
    id: 'm1',
    title: '+Sunset Walk',
    date: '2026-06-10',
    people: ['Ada', 'Sam'],
    caption: 'Line one\nLine two',
    photo: '',
    demo: false,
  });
  w.journalEntries.push({
    id: 'j1',
    title: 'SECRET_JOURNAL_TOKEN',
    date: '2026-06-11',
    mood: 'Calm',
    content: 'Private reflection should never appear',
    demo: false,
  });
  w.letters.push(
    {
      id: 'l-sealed',
      title: 'FUTURE_SEALED_LETTER',
      recipient: 'Future Me',
      scheduled: '2099-01-01',
      status: 'Scheduled',
      excerpt: 'Stay sealed',
      sealedUntilDate: true,
      demo: false,
    },
    {
      id: 'l-open',
      title: 'Unlocked Thank You',
      recipient: 'Ada',
      scheduled: '2025-01-01',
      status: 'Sent',
      excerpt: 'Always grateful',
      sealedUntilDate: true,
      demo: false,
    }
  );

  const csv = buildWorkspaceSummaryCsv(w, new Date('2026-12-26T12:00:00Z'));

  // Header present
  assert.ok(csv.startsWith('"Category","Title","Date","People","Details"\n'));
  // Formula injection neutralized with leading single quote
  assert.ok(csv.includes('"\'=SUM(A1:A2)"'));
  assert.ok(csv.includes('"\'+Sunset Walk"'));
  // Double quotes escaped and newlines collapsed
  assert.ok(csv.includes('"Mentor ""Prime"""'));
  assert.ok(csv.includes('"Line one Line two"'));
  // Private journal and sealed future letter strictly excluded
  assert.equal(csv.includes('SECRET_JOURNAL_TOKEN'), false);
  assert.equal(csv.includes('FUTURE_SEALED_LETTER'), false);
  // Unlocked past letter included
  assert.ok(csv.includes('"Unlocked Thank You"'));
});
