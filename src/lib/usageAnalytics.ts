export type UsageMetricKey =
  | 'totalVisitors'
  | 'totalRegisteredUsers'
  | 'totalSessions'
  | 'totalPageViews'
  | 'wrapsCreated'
  | 'wrapsExportedMp4'
  | 'wrapsExportedWebm'
  | 'wrapsShared'
  | 'appreciationsCreated'
  | 'greetingsCreated'
  | 'memoriesSaved'
  | 'occasionsCreated'
  | 'lettersWritten'
  | 'circlesCreated'
  | 'campaignsPublished'
  | 'hostedLinksPublished'
  | 'qrCodesGenerated'
  | 'soundTracksPlayed'
  | 'aiTracksImported'
  | 'localAudioImported'
  | 'videoAudioExtracted'
  | 'proceduralSfxCreated';

export type DailyMetricKey =
  | 'visitors'
  | 'sessions'
  | 'pageViews'
  | 'wrapsCreated'
  | 'wrapsExported'
  | 'wrapsShared'
  | 'appreciationsCreated'
  | 'memoriesSaved'
  | 'soundActions';

export type PublicUsageTotals = Record<UsageMetricKey, number> & {
  updatedAt?: string | null;
  createdAt?: string | null;
};

export type PublicUsageDaily = Record<DailyMetricKey, number> & {
  dayKey: string;
  updatedAt?: string | null;
};

export type TimeframeDays = 7 | 14 | 30;

export interface FeatureBreakdownItem {
  id: string;
  label: string;
  category: string;
  count: number;
  sharePercent: number;
}

export interface UsageGrowthSummary {
  windowDays: TimeframeDays;
  totalVisitsInWindow: number;
  totalSessionsInWindow: number;
  totalPageViewsInWindow: number;
  totalWrapsInWindow: number;
  totalExportsInWindow: number;
  totalSharesInWindow: number;
  totalMomentsInWindow: number;
  totalSoundActionsInWindow: number;
  averageDailyVisitors: number;
  peakDayKey: string | null;
  peakDayActivity: number;
}

export const ALL_USAGE_KEYS: readonly UsageMetricKey[] = [
  'totalVisitors',
  'totalRegisteredUsers',
  'totalSessions',
  'totalPageViews',
  'wrapsCreated',
  'wrapsExportedMp4',
  'wrapsExportedWebm',
  'wrapsShared',
  'appreciationsCreated',
  'greetingsCreated',
  'memoriesSaved',
  'occasionsCreated',
  'lettersWritten',
  'circlesCreated',
  'campaignsPublished',
  'hostedLinksPublished',
  'qrCodesGenerated',
  'soundTracksPlayed',
  'aiTracksImported',
  'localAudioImported',
  'videoAudioExtracted',
  'proceduralSfxCreated',
] as const;

export const ALL_DAILY_KEYS: readonly DailyMetricKey[] = [
  'visitors',
  'sessions',
  'pageViews',
  'wrapsCreated',
  'wrapsExported',
  'wrapsShared',
  'appreciationsCreated',
  'memoriesSaved',
  'soundActions',
] as const;

export const EMPTY_USAGE_TOTALS: PublicUsageTotals = {
  totalVisitors: 0,
  totalRegisteredUsers: 0,
  totalSessions: 0,
  totalPageViews: 0,
  wrapsCreated: 0,
  wrapsExportedMp4: 0,
  wrapsExportedWebm: 0,
  wrapsShared: 0,
  appreciationsCreated: 0,
  greetingsCreated: 0,
  memoriesSaved: 0,
  occasionsCreated: 0,
  lettersWritten: 0,
  circlesCreated: 0,
  campaignsPublished: 0,
  hostedLinksPublished: 0,
  qrCodesGenerated: 0,
  soundTracksPlayed: 0,
  aiTracksImported: 0,
  localAudioImported: 0,
  videoAudioExtracted: 0,
  proceduralSfxCreated: 0,
  createdAt: null,
  updatedAt: null,
};

export function createEmptyDaily(dayKey: string): PublicUsageDaily {
  return {
    dayKey,
    visitors: 0,
    sessions: 0,
    pageViews: 0,
    wrapsCreated: 0,
    wrapsExported: 0,
    wrapsShared: 0,
    appreciationsCreated: 0,
    memoriesSaved: 0,
    soundActions: 0,
    updatedAt: null,
  };
}

export function clampCounter(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0;
  return Math.min(1_000_000_000, Math.floor(value));
}

export function sanitizeTotals(raw: Record<string, unknown> | null | undefined): PublicUsageTotals {
  const result: PublicUsageTotals = { ...EMPTY_USAGE_TOTALS };
  if (!raw) return result;
  for (const key of ALL_USAGE_KEYS) {
    result[key] = clampCounter(raw[key]);
  }
  result.createdAt = normalizeTimestamp(raw.createdAt);
  result.updatedAt = normalizeTimestamp(raw.updatedAt);
  return result;
}

export function sanitizeDaily(dayKey: string, raw: Record<string, unknown> | null | undefined): PublicUsageDaily {
  const result = createEmptyDaily(dayKey);
  if (!raw) return result;
  for (const key of ALL_DAILY_KEYS) {
    result[key] = clampCounter(raw[key]);
  }
  result.updatedAt = normalizeTimestamp(raw.updatedAt);
  return result;
}

export function normalizeTimestamp(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    const dt = (value as { toDate: () => Date }).toDate();
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
  }
  return null;
}

export function getUtcDayKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isValidDayKey(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function getRecentUtcDayKeys(days: TimeframeDays, anchor: Date = new Date()): string[] {
  const keys: string[] = [];
  const start = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), anchor.getUTCDate()));
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(start.getTime() - i * 86_400_000);
    keys.push(getUtcDayKey(d));
  }
  return keys;
}

export function computeDailySeries(
  dayKeys: readonly string[],
  byDay: Record<string, PublicUsageDaily | undefined>
): PublicUsageDaily[] {
  return dayKeys.map(key => byDay[key] ? sanitizeDaily(key, byDay[key] as unknown as Record<string, unknown>) : createEmptyDaily(key));
}

export function getTotalWrapsExported(totals: PublicUsageTotals): number {
  return clampCounter(totals.wrapsExportedMp4) + clampCounter(totals.wrapsExportedWebm);
}

export function getTotalSoundActions(totals: PublicUsageTotals): number {
  return (
    clampCounter(totals.soundTracksPlayed) +
    clampCounter(totals.aiTracksImported) +
    clampCounter(totals.localAudioImported) +
    clampCounter(totals.videoAudioExtracted) +
    clampCounter(totals.proceduralSfxCreated)
  );
}

export function getTotalMomentsCreated(totals: PublicUsageTotals): number {
  return (
    clampCounter(totals.wrapsCreated) +
    clampCounter(totals.appreciationsCreated) +
    clampCounter(totals.greetingsCreated) +
    clampCounter(totals.memoriesSaved) +
    clampCounter(totals.occasionsCreated) +
    clampCounter(totals.lettersWritten) +
    clampCounter(totals.circlesCreated) +
    clampCounter(totals.campaignsPublished)
  );
}

export function computeFeatureBreakdown(totals: PublicUsageTotals): FeatureBreakdownItem[] {
  const rows: Omit<FeatureBreakdownItem, 'sharePercent'>[] = [
    { id: 'wraps', label: '2026 Wrapped stories', category: 'Stories', count: totals.wrapsCreated },
    { id: 'exports', label: 'Video renders (MP4 + WebM)', category: 'Stories', count: getTotalWrapsExported(totals) },
    { id: 'shares', label: 'Shared stories & hosted links', category: 'Sharing', count: totals.wrapsShared + totals.hostedLinksPublished },
    { id: 'qr', label: 'QR codes generated', category: 'Sharing', count: totals.qrCodesGenerated },
    { id: 'appreciations', label: 'Appreciation cards', category: 'Moments', count: totals.appreciationsCreated },
    { id: 'greetings', label: 'Seasonal & birthday greetings', category: 'Moments', count: totals.greetingsCreated },
    { id: 'memories', label: 'Memories saved', category: 'Moments', count: totals.memoriesSaved },
    { id: 'occasions', label: 'Occasions scheduled', category: 'Moments', count: totals.occasionsCreated },
    { id: 'letters', label: 'Letters & journal entries', category: 'Reflection', count: totals.lettersWritten },
    { id: 'circles', label: 'Circles created', category: 'Collaboration', count: totals.circlesCreated },
    { id: 'campaigns', label: 'Appreciation campaigns', category: 'Outreach', count: totals.campaignsPublished },
    { id: 'sound-play', label: 'Sound Studio plays & previews', category: 'Sound Studio', count: totals.soundTracksPlayed },
    { id: 'sound-ai', label: 'AI soundtracks imported', category: 'Sound Studio', count: totals.aiTracksImported },
    { id: 'sound-local', label: 'Local audio imported', category: 'Sound Studio', count: totals.localAudioImported },
    { id: 'sound-extract', label: 'Video-to-audio extractions', category: 'Sound Studio', count: totals.videoAudioExtracted },
    { id: 'sound-sfx', label: 'Original SFX generated', category: 'Sound Studio', count: totals.proceduralSfxCreated },
  ];

  const total = rows.reduce((sum, item) => sum + item.count, 0);
  return rows
    .map(item => ({
      ...item,
      sharePercent: total > 0 ? Math.round((item.count / total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function computeGrowthSummary(series: readonly PublicUsageDaily[], windowDays: TimeframeDays): UsageGrowthSummary {
  let totalVisitsInWindow = 0;
  let totalSessionsInWindow = 0;
  let totalPageViewsInWindow = 0;
  let totalWrapsInWindow = 0;
  let totalExportsInWindow = 0;
  let totalSharesInWindow = 0;
  let totalMomentsInWindow = 0;
  let totalSoundActionsInWindow = 0;
  let peakDayKey: string | null = null;
  let peakDayActivity = 0;

  for (const day of series) {
    totalVisitsInWindow += day.visitors;
    totalSessionsInWindow += day.sessions;
    totalPageViewsInWindow += day.pageViews;
    totalWrapsInWindow += day.wrapsCreated;
    totalExportsInWindow += day.wrapsExported;
    totalSharesInWindow += day.wrapsShared;
    totalMomentsInWindow += day.appreciationsCreated + day.memoriesSaved;
    totalSoundActionsInWindow += day.soundActions;

    const activity =
      day.visitors +
      day.wrapsCreated +
      day.wrapsExported +
      day.wrapsShared +
      day.appreciationsCreated +
      day.memoriesSaved +
      day.soundActions;

    if (activity > peakDayActivity) {
      peakDayActivity = activity;
      peakDayKey = day.dayKey;
    }
  }

  return {
    windowDays,
    totalVisitsInWindow,
    totalSessionsInWindow,
    totalPageViewsInWindow,
    totalWrapsInWindow,
    totalExportsInWindow,
    totalSharesInWindow,
    totalMomentsInWindow,
    totalSoundActionsInWindow,
    averageDailyVisitors: windowDays > 0 ? Math.round((totalVisitsInWindow / windowDays) * 10) / 10 : 0,
    peakDayKey,
    peakDayActivity,
  };
}

export function mapUsageEventToDailyKey(event: UsageMetricKey): DailyMetricKey | null {
  switch (event) {
    case 'totalVisitors':
      return 'visitors';
    case 'totalSessions':
      return 'sessions';
    case 'totalPageViews':
      return 'pageViews';
    case 'wrapsCreated':
      return 'wrapsCreated';
    case 'wrapsExportedMp4':
    case 'wrapsExportedWebm':
      return 'wrapsExported';
    case 'wrapsShared':
    case 'hostedLinksPublished':
      return 'wrapsShared';
    case 'appreciationsCreated':
    case 'greetingsCreated':
      return 'appreciationsCreated';
    case 'memoriesSaved':
      return 'memoriesSaved';
    case 'soundTracksPlayed':
    case 'aiTracksImported':
    case 'localAudioImported':
    case 'videoAudioExtracted':
    case 'proceduralSfxCreated':
      return 'soundActions';
    default:
      return null;
  }
}

export function formatUsageCount(count: number): string {
  const safe = clampCounter(count);
  if (safe >= 1_000_000) return `${(safe / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (safe >= 10_000) return `${(safe / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return safe.toLocaleString('en');
}

export function formatShortDayLabel(dayKey: string): string {
  if (!isValidDayKey(dayKey)) return dayKey;
  const date = new Date(`${dayKey}T12:00:00Z`);
  return date.toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function escapeCsvCell(value: string | number): string {
  let text = String(value);
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function exportUsageReportCsv(
  totals: PublicUsageTotals,
  series: readonly PublicUsageDaily[],
  windowDays: TimeframeDays
): string {
  const lines: string[] = [];
  lines.push(['Section', 'Metric', 'Value'].map(escapeCsvCell).join(','));
  lines.push(['Meta', 'Report window (days)', windowDays].map(escapeCsvCell).join(','));
  lines.push(['Meta', 'Last updated', totals.updatedAt || 'No activity recorded yet'].map(escapeCsvCell).join(','));
  lines.push(['Meta', 'Privacy policy', 'Aggregate anonymous counts only - zero PII'].map(escapeCsvCell).join(','));
  for (const key of ALL_USAGE_KEYS) {
    lines.push(['All-time total', key, totals[key]].map(escapeCsvCell).join(','));
  }
  lines.push('');
  lines.push(
    ['Day (UTC)', 'Visitors', 'Sessions', 'Page views', 'Wraps created', 'Wraps exported', 'Wraps shared', 'Appreciations & greetings', 'Memories saved', 'Sound actions']
      .map(escapeCsvCell)
      .join(',')
  );
  for (const row of series) {
    lines.push(
      [
        row.dayKey,
        row.visitors,
        row.sessions,
        row.pageViews,
        row.wrapsCreated,
        row.wrapsExported,
        row.wrapsShared,
        row.appreciationsCreated,
        row.memoriesSaved,
        row.soundActions,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return lines.join('\n');
}

export function exportUsageReportJson(
  totals: PublicUsageTotals,
  series: readonly PublicUsageDaily[],
  windowDays: TimeframeDays
): string {
  return JSON.stringify(
    {
      product: 'A Year of Us',
      privacy: 'Aggregate anonymous counts only. Zero personal data, emails, user IDs, stories, or media are stored.',
      exportedAt: new Date().toISOString(),
      windowDays,
      totals,
      daily: series,
      breakdown: computeFeatureBreakdown(totals),
      summary: computeGrowthSummary(series, windowDays),
    },
    null,
    2
  );
}
