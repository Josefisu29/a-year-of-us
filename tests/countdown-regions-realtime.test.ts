import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  COMMON_TIMEZONES,
  REGION_OPTIONS,
  computeCountdownSnapshot,
  computeGlobalCelebrationWave,
  computeParticipantArrivalUtcMs,
  getRegionDefaultTimeZone,
  getTimeZoneOffsetSummary,
  isValidIanaTimeZone,
} from '../src/lib/countdowns/countdownEngine';
import { buildInitialGeneralEvents } from '../src/lib/countdowns/officialCatalog';
import {
  applyServerClockSample,
  getAuthoritativeNowMs,
  getServerClockOffsetMs,
  resetClockCachesForTest,
  subscribeAuthoritativeTick,
} from '../src/lib/countdowns/countdownClock';
import { CountdownStore } from '../server/countdownStore';

describe('Countdown Region, Location & Real-Time Clock Precision', () => {
  afterEach(() => {
    resetClockCachesForTest();
  });

  it('resolves every supported region to a valid IANA timezone and live offset summary', () => {
    for (const region of REGION_OPTIONS) {
      if (region.code === 'ALL') {
        assert.equal(getRegionDefaultTimeZone(region.code), null);
        continue;
      }
      const tz = getRegionDefaultTimeZone(region.code);
      assert.ok(tz, `Expected default timezone for region ${region.code}`);
      assert.equal(isValidIanaTimeZone(tz), true, `Expected valid IANA zone ${tz} for ${region.code}`);
      assert.ok(
        COMMON_TIMEZONES.some(c => c.id === tz),
        `Expected ${tz} (${region.code}) to be present in COMMON_TIMEZONES`
      );
      const offsetSummary = getTimeZoneOffsetSummary(tz, Date.parse('2026-12-30T23:00:00.000Z'));
      assert.ok(offsetSummary.length > 0);
    }
  });

  it('computes accurate local-time arrival instants across all global hubs around New Year 2027', () => {
    const catalog = buildInitialGeneralEvents('2026-12-30T00:00:00.000Z');
    const newYear = catalog.find(e => e.id === 'gen-new-year-2027');
    assert.ok(newYear);

    const nowMs = Date.parse('2026-12-31T10:15:00.000Z'); // 10:15 UTC Dec 31: Kiritimati (UTC+14) is 00:15 Jan 1
    const kiritimati = computeCountdownSnapshot(newYear, nowMs, 'Pacific/Kiritimati');
    const auckland = computeCountdownSnapshot(newYear, nowMs, 'Pacific/Auckland'); // UTC+13 -> 23:15 Dec 31 (45m left)
    const tokyo = computeCountdownSnapshot(newYear, nowMs, 'Asia/Tokyo'); // UTC+9 -> 19:15 Dec 31 (4h45m left)
    const lagos = computeCountdownSnapshot(newYear, nowMs, 'Africa/Lagos'); // UTC+1 -> 11:15 Dec 31 (12h45m left)
    const ny = computeCountdownSnapshot(newYear, nowMs, 'America/New_York'); // UTC-5 -> 05:15 Dec 31 (18h45m left)
    const la = computeCountdownSnapshot(newYear, nowMs, 'America/Los_Angeles'); // UTC-8 -> 02:15 Dec 31 (21h45m left)
    const honolulu = computeCountdownSnapshot(newYear, nowMs, 'Pacific/Honolulu'); // UTC-10 -> 00:15 Dec 31 (23h45m left)

    assert.equal(kiritimati.stage, 'afterglow');
    assert.equal(auckland.hours, 0);
    assert.equal(auckland.minutes, 45);
    assert.equal(tokyo.hours, 4);
    assert.equal(tokyo.minutes, 45);
    assert.equal(lagos.hours, 12);
    assert.equal(lagos.minutes, 45);
    assert.equal(ny.hours, 18);
    assert.equal(ny.minutes, 45);
    assert.equal(la.hours, 21);
    assert.equal(la.minutes, 45);
    assert.equal(honolulu.hours, 23);
    assert.equal(honolulu.minutes, 45);
  });

  it('keeps selected-location and fixed-global UTC target instants invariant when previewing other regions', () => {
    const catalog = buildInitialGeneralEvents('2026-12-30T00:00:00.000Z');
    const nigeriaIndep = catalog.find(e => e.id === 'gen-nigeria-independence');
    const solstice = catalog.find(e => e.id === 'gen-summer-solstice');
    assert.ok(nigeriaIndep);
    assert.ok(solstice);

    // Nigeria Independence Day = Oct 1 00:00 WAT (Africa/Lagos = UTC+1) -> Sept 30 23:00 UTC
    assert.equal(nigeriaIndep.targetUtc, '2027-09-30T23:00:00.000Z');

    const nowMs = Date.parse('2027-09-30T20:00:00.000Z');
    const inLagos = computeCountdownSnapshot(nigeriaIndep, nowMs, 'Africa/Lagos', 'Africa/Lagos');
    const inNewYork = computeCountdownSnapshot(nigeriaIndep, nowMs, 'America/New_York', 'America/New_York');
    const inTokyo = computeCountdownSnapshot(nigeriaIndep, nowMs, 'Asia/Tokyo', 'Asia/Tokyo');

    // Exact same UTC target instant and remaining time everywhere
    assert.equal(inLagos.targetInstantMs, Date.parse('2027-09-30T23:00:00.000Z'));
    assert.equal(inNewYork.targetInstantMs, inLagos.targetInstantMs);
    assert.equal(inTokyo.targetInstantMs, inLagos.targetInstantMs);
    assert.equal(inLagos.hours, 3);
    assert.equal(inNewYork.hours, 3);
    assert.equal(inTokyo.hours, 3);
    assert.equal(inLagos.anchorTimeZone, 'Africa/Lagos');
    assert.equal(inNewYork.anchorTimeZone, 'Africa/Lagos');
    assert.equal(inNewYork.effectiveTimeZone, 'America/New_York');
    assert.equal(inTokyo.effectiveTimeZone, 'Asia/Tokyo');

    // Fixed-global Solstice preserves UTC instant across previews too
    const solNow = Date.parse('2027-06-21T12:11:00.000Z');
    const solUtc = computeCountdownSnapshot(solstice, solNow, 'UTC');
    const solLa = computeCountdownSnapshot(solstice, solNow, 'America/Los_Angeles', 'America/Los_Angeles');
    assert.equal(solUtc.targetInstantMs, Date.parse('2027-06-21T14:11:00.000Z'));
    assert.equal(solLa.targetInstantMs, solUtc.targetInstantMs);
    assert.equal(solUtc.hours, 2);
    assert.equal(solLa.hours, 2);
    assert.equal(solLa.anchorTimeZone, 'UTC');
    assert.equal(solLa.effectiveTimeZone, 'America/Los_Angeles');
  });

  it('keeps Dec 31 annual events in afterglow across Jan 1 midnight in Pacific/Kiritimati & Pacific/Auckland', () => {
    const catalog = buildInitialGeneralEvents('2026-12-30T00:00:00.000Z');
    const gratitude = catalog.find(e => e.id === 'gen-year-end-gratitude');
    assert.ok(gratitude);

    // 2026-12-31 12:30 UTC -> in Pacific/Auckland (UTC+13) it is 2027-01-01 01:30 (5h30m after 20:00 Dec 31)
    const afterMidnightAucklandUtc = Date.parse('2026-12-31T12:30:00.000Z');
    const snap = computeCountdownSnapshot(gratitude, afterMidnightAucklandUtc, 'Pacific/Auckland');
    assert.equal(snap.occurrenceKey, '2026-12-31');
    assert.equal(snap.stage, 'afterglow');
    assert.equal(snap.runtimeStatus, 'celebrated');
  });

  it('computes Global Celebration Wave sequentially for local-time and synchronously for anchored events', () => {
    const catalog = buildInitialGeneralEvents('2026-12-30T00:00:00.000Z');
    const newYear = catalog.find(e => e.id === 'gen-new-year-2027')!;
    const nigeriaIndep = catalog.find(e => e.id === 'gen-nigeria-independence')!;

    // 2026-12-31 15:30 UTC: Kiritimati, Auckland, Sydney, Tokyo, Seoul are past midnight; Singapore is next (UTC+8 = 23:30)
    const nyWave = computeGlobalCelebrationWave(newYear, Date.parse('2026-12-31T15:30:00.000Z'));
    assert.equal(nyWave.isLocalWave, true);
    assert.equal(nyWave.totalZones, 20);
    assert.equal(nyWave.celebratingCount, 5);
    assert.equal(nyWave.nextZone?.id, 'Asia/Singapore');

    const ngWave = computeGlobalCelebrationWave(nigeriaIndep, Date.parse('2027-09-30T20:00:00.000Z'));
    assert.equal(ngWave.isLocalWave, false);
    assert.equal(ngWave.celebratingCount, 0);
    assert.ok(ngWave.zones.every(z => z.targetInstantMs === Date.parse('2027-09-30T23:00:00.000Z')));
    assert.ok(ngWave.zones.every(z => z.localTimeFormatted.length > 0));
  });

  it('persists updated wallClock/timingMode/timeZone in CountdownStore.updateEvent and recalculates member arrivals', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ayou-regions-store-'));
    try {
      const store = new CountdownStore({ dataDir: tmpDir, envAdminSecret: '' });
      const { event, ownerSecret } = await store.createEvent(
        {
          title: 'Tokyo Milestone',
          category: 'personal',
          privacy: 'public',
          timingMode: 'selected-location',
          targetUtc: '2027-05-10T15:00:00.000Z',
          wallClock: { year: 2027, month: 5, day: 11, hour: 0, minute: 0, second: 0 },
          timeZone: 'Asia/Tokyo',
          regions: ['JP'],
        },
        { participantId: 'host_jp_1' }
      );
      assert.equal(event.targetUtc, '2027-05-10T15:00:00.000Z');

      const guestJoin = await store.joinEvent(event.id, {
        participantId: 'guest_ny_1',
        displayName: 'Yuki',
        timeZone: 'America/New_York',
      });
      assert.equal(guestJoin.membership.arrivalUtc, '2027-05-10T15:00:00.000Z');

      // Update event to local-time mode at Nov 2 00:00:00 (after US DST fall-back & keeping wallClock)
      const updated = await store.updateEvent(
        event.id,
        {
          timingMode: 'local-time',
          recurrence: 'annual',
          regions: ['JP', 'US'],
          wallClock: { year: 2027, month: 11, day: 15, hour: 0, minute: 0, second: 0 },
          timeZone: 'America/Los_Angeles',
        },
        { participantId: 'host_jp_1', ownerSecret }
      );

      assert.equal(updated.timingMode, 'local-time');
      assert.equal(updated.recurrence, 'annual');
      assert.deepEqual(updated.regions, ['JP', 'US']);
      assert.equal(updated.wallClock?.month, 11);
      assert.equal(updated.wallClock?.day, 15);

      const recalculatedGuest = store.getEventMembershipForParticipant(event.id, 'guest_ny_1');
      assert.ok(recalculatedGuest);
      // Nov 15 00:00 EST (UTC-5) = 2027-11-15T05:00:00.000Z
      assert.equal(recalculatedGuest?.arrivalUtc, '2027-11-15T05:00:00.000Z');

      // Also verify computeParticipantArrivalUtcMs directly preserves participant timezone
      const comp = computeParticipantArrivalUtcMs(updated, 'Africa/Lagos', Date.parse('2027-10-01T00:00:00.000Z'));
      assert.equal(comp.arrivalUtc, '2027-11-14T23:00:00.000Z');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('tracks server clock offset samples and pushes real-time listener updates when offset shifts', () => {
    let notifiedNow = 0;
    const unsub = subscribeAuthoritativeTick(now => {
      notifiedNow = now;
    });
    try {
      const t0 = 1_798_700_000_000;
      const t1 = t0 + 20; // 20ms RTT -> 10ms half
      const serverNow = t1 + 12_000; // Server is 12 seconds ahead
      const offset = applyServerClockSample(t0, serverNow, t1);
      assert.equal(offset, 12_010);
      assert.equal(getServerClockOffsetMs(), 12_010);
      assert.ok(notifiedNow > Date.now() + 10_000);
      assert.ok(getAuthoritativeNowMs() >= Date.now() + 11_900);
    } finally {
      unsub();
    }
  });
});
