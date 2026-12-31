import test from 'node:test';
import assert from 'node:assert';
import {
  resolveEventSchedule,
} from '../src/lib/countdowns/eventTimeResolver.ts';
import {
  getZonedWallClock,
  isValidIanaTimeZone,
} from '../src/lib/countdowns/timezoneService.ts';
import type { CountdownEvent } from '../src/types/countdown.ts';

test('Universal Timezone Engine & Event Time Resolver Test Matrix', async t => {
  await t.test('1. Validate IANA timezones', () => {
    assert.strictEqual(isValidIanaTimeZone('Africa/Lagos'), true);
    assert.strictEqual(isValidIanaTimeZone('America/New_York'), true);
    assert.strictEqual(isValidIanaTimeZone('Asia/Tokyo'), true);
    assert.strictEqual(isValidIanaTimeZone('Invalid/Zone'), false);
  });

  await t.test('2. Mode A: Local Time Midnight 2027 across 8 cities', () => {
    const matrixCities = [
      { id: 'Africa/Lagos' },
      { id: 'Africa/Accra' },
      { id: 'Europe/London' },
      { id: 'America/New_York' },
      { id: 'America/Los_Angeles' },
      { id: 'Asia/Dubai' },
      { id: 'Asia/Tokyo' },
      { id: 'Australia/Sydney' },
    ];

    const event: CountdownEvent = {
      id: 'gen-new-year-2027',
      slug: 'new-year-2027',
      kind: 'general',
      title: 'New Year 2027',
      subtitle: 'Test',
      description: 'Test',
      category: 'worldwide',
      regions: ['GLOBAL'],
      locationLabel: 'Local',
      timingMode: 'local-time',
      targetUtc: '2027-01-01T00:00:00.000Z',
      wallClock: { year: 2027, month: 1, day: 1, hour: 0, minute: 0, second: 0 },
      timeZone: 'UTC',
      allowTimezoneSwitch: true,
      recurrence: 'none',
      privacy: 'public',
      lifecycleStatus: 'published',
      featured: true,
      featuredOrder: 1,
      ownerId: 'system',
      ownerDisplayName: 'System',
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    const nowMs = Date.parse('2026-12-30T00:00:00.000Z');

    for (const city of matrixCities) {
      const schedule = resolveEventSchedule(event, nowMs, city.id, city.id);
      assert.strictEqual(schedule.isInvalidDate, false);
      const zoned = getZonedWallClock(schedule.targetInstantMs, city.id);
      assert.strictEqual(zoned.year, 2027, `${city.id} year must be 2027`);
      assert.strictEqual(zoned.month, 1, `${city.id} month must be 1`);
      assert.strictEqual(zoned.day, 1, `${city.id} day must be 1`);
      assert.strictEqual(zoned.hour, 0, `${city.id} hour must be 0`);
      assert.strictEqual(zoned.minute, 0, `${city.id} minute must be 0`);
    }
  });

  await t.test('3. Mode B: Fixed Timezone Event', () => {
    const event: CountdownEvent = {
      id: 'fixed-event',
      slug: 'fixed',
      kind: 'general',
      title: 'Lagos Midnight Anchor',
      subtitle: 'Test',
      description: 'Test',
      category: 'worldwide',
      regions: ['NG'],
      locationLabel: 'Lagos',
      timingMode: 'selected-location',
      targetUtc: '2027-01-01T00:00:00.000Z',
      wallClock: { year: 2027, month: 1, day: 1, hour: 0, minute: 0, second: 0 },
      timeZone: 'Africa/Lagos',
      allowTimezoneSwitch: true,
      recurrence: 'none',
      privacy: 'public',
      lifecycleStatus: 'published',
      featured: true,
      featuredOrder: 1,
      ownerId: 'system',
      ownerDisplayName: 'System',
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    const nowMs = Date.parse('2026-12-30T00:00:00.000Z');
    const scheduleLagos = resolveEventSchedule(event, nowMs, 'Africa/Lagos', 'Africa/Lagos');
    const scheduleNy = resolveEventSchedule(event, nowMs, 'America/New_York', 'America/New_York');

    assert.strictEqual(scheduleLagos.targetInstantMs, scheduleNy.targetInstantMs);
    const zonedNy = getZonedWallClock(scheduleNy.targetInstantMs, 'America/New_York');
    assert.strictEqual(zonedNy.year, 2026);
    assert.strictEqual(zonedNy.month, 12);
    assert.strictEqual(zonedNy.day, 31);
    assert.strictEqual(zonedNy.hour, 19);
  });
});
