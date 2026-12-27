import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyWorkspace } from '../data/seed';
import {
  auditWorkspaceIntegrity,
  daysUntilDate,
  getDueReminders,
  getPersonTimeline,
  getUpcomingMoments,
  isLetterSealed,
  searchWorkspace,
} from './workspaceAnalytics';

function makeFixture() {
  const w = createEmptyWorkspace();
  w.people.push({
    id: 'p1', name: 'Amara Osei', role: 'Sister', group: 'Family',
    email: 'amara@example.com', birthday: '1994-05-20', note: 'Loves botanical tea',
    initials: 'AO', color: '#21483d', demo: false,
  });
  w.memories.push({
    id: 'm1', title: 'Coastal Sunrise Walk', date: '2026-04-12', category: 'Travel',
    caption: 'Walked the pier with Amara', theme: 'evergreen', people: ['Amara Osei'],
    mediaIds: ['blob-1', 'blob-missing'], coverAssetId: 'blob-1', tags: ['ocean', 'morning'], demo: false,
  });
  w.experiences.push({
    id: 'e1', type: 'appreciation', title: 'Thank you for Sunday dinner',
    recipient: 'Amara Osei', message: 'Best roast ever', date: '2026-05-01',
    status: 'Saved', theme: 'champagne', favorite: true, demo: false,
  });
  w.occasions.push({
    id: 'o1', title: 'Family Reunion', date: '2026-05-14', person: 'Amara Osei',
    type: 'Anniversary', daysAway: 0, recurrence: 'yearly', reminderEnabled: true, demo: false,
  });
  w.celebrations.push({
    id: 'c1', title: 'Summer Solstice Dinner', type: 'Dinner', date: '2026-05-20',
    description: 'Garden table gathering', host: 'Me', theme: 'terracotta',
    visibility: 'invitation', guests: [{ id: 'g1', name: 'Amara Osei', personId: 'p1', status: 'attending' }],
    guestbook: [], createdAt: '2026-05-01T10:00:00Z', updatedAt: '2026-05-01T10:00:00Z', status: 'ready',
  });
  w.letters.push({
    id: 'l1', title: 'Open on your 32nd birthday', recipient: 'Amara Osei',
    scheduled: '2026-05-20', status: 'Scheduled', excerpt: 'Secret heartfelt note',
    content: 'Secret heartfelt note full text', sealedUntilDate: true, demo: false,
  });
  w.journalEntries.push({
    id: 'j1', title: 'Quiet Gratitude', content: 'Grateful for warm rain and tea',
    date: '2026-05-10', mood: 'Grateful', tags: ['tea'], attachmentIds: [],
    createdAt: '2026-05-10T08:00:00Z', updatedAt: '2026-05-10T08:00:00Z',
  });
  w.designs.push({
    id: 'd1', title: 'Botanical Thank You Card', recipient: 'Amara Osei',
    message: 'Warmest thanks', theme: 'evergreen', font: 'Playfair Display',
    align: 'center', layout: 'portrait', decoration: 'corner-gold', accent: '#c6a66e',
    createdAt: '2026-05-02T00:00:00Z', updatedAt: '2026-05-02T00:00:00Z', status: 'approved',
  });
  w.circles.push({
    id: 'cir1', name: 'Osei Family Yearbook', description: 'Shared stories',
    members: 4, contributions: 12, status: 'Active', theme: 'evergreen', demo: false,
  });
  w.campaigns.push({
    id: 'camp1', name: 'Client Appreciation Q2', audience: 'Clients', recipients: 10,
    status: 'Draft', date: '2026-06-01', theme: 'midnight', demo: false,
  });
  return w;
}

test('searchWorkspace matches across all collections and respects sealed letters', () => {
  const w = makeFixture();
  const amaraResults = searchWorkspace(w, 'Amara');
  assert.ok(amaraResults.some(r => r.category === 'person' && r.id === 'p1'));
  assert.ok(amaraResults.some(r => r.category === 'memory' && r.id === 'm1'));
  assert.ok(amaraResults.some(r => r.category === 'experience' && r.id === 'e1'));
  assert.ok(amaraResults.some(r => r.category === 'celebration' && r.id === 'c1'));
  assert.ok(amaraResults.some(r => r.category === 'design' && r.id === 'd1'));

  // Sealed letter body should not leak in search while sealed
  const secretSearch = searchWorkspace(w, 'Secret heartfelt', 30, new Date(2026, 4, 13, 12, 0, 0));
  assert.equal(secretSearch.filter(r => r.category === 'letter').length, 0);

  // Other collections also searchable
  assert.ok(searchWorkspace(w, 'Osei Family').some(r => r.category === 'circle'));
  assert.ok(searchWorkspace(w, 'Client Appreciation').some(r => r.category === 'campaign'));
  assert.ok(searchWorkspace(w, 'warm rain').some(r => r.category === 'journal'));
});

test('getUpcomingMoments and getDueReminders compute dynamic daysAway and lead-time alerts', () => {
  const w = makeFixture();
  w.notificationSettings.leadDays = [7, 1, 0];
  const now = new Date(2026, 4, 13, 12, 0, 0); // 2026-05-13

  const upcoming = getUpcomingMoments(w, now, 30);
  const reunion = upcoming.find(u => u.sourceId === 'o1');
  const birthday = upcoming.find(u => u.sourceId === 'p1' && u.kind === 'birthday');
  const celebration = upcoming.find(u => u.sourceId === 'c1');
  const letter = upcoming.find(u => u.sourceId === 'l1');

  assert.equal(reunion?.daysAway, 1);
  assert.equal(birthday?.daysAway, 7);
  assert.equal(celebration?.daysAway, 7);
  assert.equal(letter?.daysAway, 7);

  const due = getDueReminders(w, now);
  assert.equal(due.length, 4);
  assert.ok(due.some(d => d.moment.sourceId === 'o1' && d.leadDay === 1));
  assert.ok(due.some(d => d.moment.sourceId === 'p1' && d.leadDay === 7));

  // Marking one delivered prevents duplicates
  w.notificationSettings.lastDelivered[due[0].key] = now.toISOString();
  assert.equal(getDueReminders(w, now).length, 3);
});

test('isLetterSealed locks future letters and unlocks on scheduled date or early unseal', () => {
  const w = makeFixture();
  const letter = w.letters[0];
  assert.equal(isLetterSealed(letter, new Date(2026, 4, 19, 12, 0, 0)), true);
  assert.equal(isLetterSealed(letter, new Date(2026, 4, 20, 12, 0, 0)), false);
  assert.equal(isLetterSealed({ ...letter, unsealedAt: '2026-05-15T10:00:00Z' }, new Date(2026, 4, 15, 12, 0, 0)), false);
  assert.equal(daysUntilDate('2026-05-20', new Date(2026, 4, 13, 12, 0, 0)), 7);
});

test('getPersonTimeline aggregates all linked records across modules', () => {
  const w = makeFixture();
  const timeline = getPersonTimeline(w, w.people[0], new Date(2026, 4, 13, 12, 0, 0));
  assert.equal(timeline.nextBirthday?.daysAway, 7);
  assert.equal(timeline.memories.length, 1);
  assert.equal(timeline.experiences.length, 1);
  assert.equal(timeline.occasions.length, 1);
  assert.equal(timeline.celebrations.length, 1);
  assert.equal(timeline.letters.length, 1);
  assert.equal(timeline.totalTouchpoints, 5);
});

test('auditWorkspaceIntegrity detects missing and orphaned media blobs', () => {
  const w = makeFixture();
  const report = auditWorkspaceIntegrity(w, ['blob-1', 'blob-orphan-99']);
  assert.deepEqual(report.missingMediaIds, ['blob-missing']);
  assert.deepEqual(report.orphanedBlobIds, ['blob-orphan-99']);
  assert.equal(report.healthyMediaCount, 1);
  assert.ok(report.totalRecords >= 10);
});
