import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_USAGE_TOTALS,
  clampCounter,
  computeDailySeries,
  computeFeatureBreakdown,
  computeGrowthSummary,
  createEmptyDaily,
  exportUsageReportCsv,
  exportUsageReportJson,
  formatShortDayLabel,
  formatUsageCount,
  getRecentUtcDayKeys,
  getTotalMomentsCreated,
  getTotalSoundActions,
  getTotalWrapsExported,
  getUtcDayKey,
  isValidDayKey,
  mapUsageEventToDailyKey,
  sanitizeDaily,
  sanitizeTotals,
} from '../src/lib/usageAnalytics.ts';

test('usageAnalytics clamps invalid/negative values and strips unknown PII fields', () => {
  const sanitized = sanitizeTotals({
    totalVisitors: 42,
    totalRegisteredUsers: 12.9,
    wrapsCreated: -5,
    wrapsExportedMp4: Number.NaN,
    wrapsShared: 9_999_999_999,
    email: 'secret@example.com',
    userId: 'uid-should-never-exist',
  });

  assert.equal(sanitized.totalVisitors, 42);
  assert.equal(sanitized.totalRegisteredUsers, 12);
  assert.equal(sanitized.wrapsCreated, 0);
  assert.equal(sanitized.wrapsExportedMp4, 0);
  assert.equal(sanitized.wrapsShared, 1_000_000_000);
  assert.equal('email' in sanitized, false);
  assert.equal('userId' in sanitized, false);
  assert.equal(clampCounter(undefined), 0);
});

test('usageAnalytics builds gap-free UTC daily series and computes growth summary', () => {
  const anchor = new Date('2026-12-26T10:00:00Z');
  const keys = getRecentUtcDayKeys(7, anchor);
  assert.equal(keys.length, 7);
  assert.equal(keys[0], '2026-12-20');
  assert.equal(keys[6], '2026-12-26');
  assert.equal(getUtcDayKey(anchor), '2026-12-26');
  assert.equal(isValidDayKey('2026-12-26'), true);
  assert.equal(isValidDayKey('not-a-date'), false);
  assert.equal(formatShortDayLabel('2026-12-26'), 'Dec 26');

  const day24 = sanitizeDaily('2026-12-24', {
    visitors: 10,
    sessions: 14,
    pageViews: 40,
    wrapsCreated: 5,
    wrapsExported: 3,
    wrapsShared: 4,
    appreciationsCreated: 6,
    memoriesSaved: 8,
    soundActions: 9,
  });

  const series = computeDailySeries(keys, { '2026-12-24': day24 });
  assert.equal(series.length, 7);
  assert.equal(series[0].visitors, 0);
  assert.equal(series[4].wrapsCreated, 5);

  const summary = computeGrowthSummary(series, 7);
  assert.equal(summary.totalVisitsInWindow, 10);
  assert.equal(summary.totalWrapsInWindow, 5);
  assert.equal(summary.totalExportsInWindow, 3);
  assert.equal(summary.totalSharesInWindow, 4);
  assert.equal(summary.totalMomentsInWindow, 14);
  assert.equal(summary.totalSoundActionsInWindow, 9);
  assert.equal(summary.peakDayKey, '2026-12-24');
  assert.equal(summary.peakDayActivity, 45);
});

test('usageAnalytics computes aggregate totals, feature breakdown, and daily event mapping', () => {
  const totals = {
    ...EMPTY_USAGE_TOTALS,
    wrapsCreated: 10,
    wrapsExportedMp4: 4,
    wrapsExportedWebm: 2,
    wrapsShared: 6,
    hostedLinksPublished: 4,
    appreciationsCreated: 8,
    greetingsCreated: 2,
    memoriesSaved: 12,
    soundTracksPlayed: 15,
    aiTracksImported: 3,
    localAudioImported: 2,
    videoAudioExtracted: 1,
    proceduralSfxCreated: 4,
  };

  assert.equal(getTotalWrapsExported(totals), 6);
  assert.equal(getTotalSoundActions(totals), 25);
  assert.equal(getTotalMomentsCreated(totals), 32);

  const breakdown = computeFeatureBreakdown(totals);
  assert.equal(breakdown[0].id, 'sound-play');
  assert.equal(breakdown[0].count, 15);
  const sumShare = breakdown.reduce((s, row) => s + row.sharePercent, 0);
  assert.ok(sumShare >= 99 && sumShare <= 101);

  assert.equal(mapUsageEventToDailyKey('wrapsExportedMp4'), 'wrapsExported');
  assert.equal(mapUsageEventToDailyKey('wrapsExportedWebm'), 'wrapsExported');
  assert.equal(mapUsageEventToDailyKey('aiTracksImported'), 'soundActions');
  assert.equal(mapUsageEventToDailyKey('totalRegisteredUsers'), null);
});

test('usageAnalytics formats counts and exports formula-safe CSV and structured JSON reports', () => {
  assert.equal(formatUsageCount(0), '0');
  assert.equal(formatUsageCount(980), '980');
  assert.equal(formatUsageCount(12_400), '12.4K');
  assert.equal(formatUsageCount(2_500_000), '2.5M');

  const totals = {
    ...EMPTY_USAGE_TOTALS,
    totalVisitors: 25,
    wrapsCreated: 8,
    updatedAt: '=cmd|"/C calc"!A0',
  };
  const series = [createEmptyDaily('2026-12-26')];

  const csv = exportUsageReportCsv(totals, series, 7);
  assert.match(csv, /'=cmd/);
  assert.match(csv, /totalVisitors,25/);
  assert.match(csv, /2026-12-26/);

  const parsed = JSON.parse(exportUsageReportJson(totals, series, 7));
  assert.equal(parsed.product, 'A Year of Us');
  assert.equal(parsed.windowDays, 7);
  assert.equal(parsed.totals.totalVisitors, 25);
  assert.equal(parsed.daily.length, 1);
  assert.ok(Array.isArray(parsed.breakdown));
});
