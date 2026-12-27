import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookHeart,
  Download,
  Film,
  FileJson,
  Music2,
  QrCode,
  RefreshCw,
  Share2,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  computeFeatureBreakdown,
  computeGrowthSummary,
  exportUsageReportCsv,
  exportUsageReportJson,
  formatShortDayLabel,
  formatUsageCount,
  getTotalMomentsCreated,
  getTotalSoundActions,
  getTotalWrapsExported,
  type PublicUsageDaily,
  type TimeframeDays,
} from '../lib/usageAnalytics';
import {
  fetchPublicUsageSnapshot,
  loadLocalContribution,
  subscribeLocalUsageEvents,
  type PublicUsageSnapshot,
} from '../lib/usageTracker';

interface PublicUsageTrackerProps {
  notify: (message: string) => void;
}

type ChartSeriesMode = 'all' | 'visitors' | 'wraps' | 'sound';

const TIMEFRAME_OPTIONS: TimeframeDays[] = [7, 14, 30];

function downloadTextFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getDayMetricValue(day: PublicUsageDaily, mode: ChartSeriesMode): number {
  switch (mode) {
    case 'visitors':
      return day.visitors;
    case 'wraps':
      return day.wrapsCreated + day.wrapsExported + day.wrapsShared;
    case 'sound':
      return day.soundActions;
    case 'all':
    default:
      return (
        day.visitors +
        day.wrapsCreated +
        day.wrapsExported +
        day.wrapsShared +
        day.appreciationsCreated +
        day.memoriesSaved +
        day.soundActions
      );
  }
}

export default function PublicUsageTracker({ notify }: PublicUsageTrackerProps) {
  const [windowDays, setWindowDays] = useState<TimeframeDays>(14);
  const [chartMode, setChartMode] = useState<ChartSeriesMode>('all');
  const [snapshot, setSnapshot] = useState<PublicUsageSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [localContribution, setLocalContribution] = useState(() => loadLocalContribution());
  const [selectedDay, setSelectedDay] = useState<PublicUsageDaily | null>(null);

  const loadSnapshot = useCallback(
    async (days: TimeframeDays, isManual = false) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);
      setErrorMessage('');
      try {
        const result = await fetchPublicUsageSnapshot(days);
        setSnapshot(result);
        setLocalContribution(result.localContribution);
        setSelectedDay(current => {
          if (!current) return result.daily[result.daily.length - 1] || null;
          return result.daily.find(d => d.dayKey === current.dayKey) || result.daily[result.daily.length - 1] || null;
        });
        if (isManual) notify('Public usage totals refreshed.');
      } catch (error) {
        const message =
          error instanceof Error && error.message.includes('permission')
            ? 'Live public metrics are temporarily unavailable while database rules synchronize.'
            : 'Unable to load public usage totals right now. Showing your local device activity below.';
        setErrorMessage(message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    void loadSnapshot(windowDays);
  }, [loadSnapshot, windowDays]);

  useEffect(() => {
    return subscribeLocalUsageEvents(() => {
      setLocalContribution(loadLocalContribution());
    });
  }, []);

  const totals = snapshot?.totals;
  const daily = snapshot?.daily ?? [];

  const breakdown = useMemo(
    () => (totals ? computeFeatureBreakdown(totals) : []),
    [totals]
  );

  const summary = useMemo(
    () => computeGrowthSummary(daily, windowDays),
    [daily, windowDays]
  );

  const maxBarValue = useMemo(() => {
    const values = daily.map(day => getDayMetricValue(day, chartMode));
    return Math.max(1, ...values);
  }, [daily, chartMode]);

  const totalExports = totals ? getTotalWrapsExported(totals) : 0;
  const totalSoundActions = totals ? getTotalSoundActions(totals) : 0;
  const totalMoments = totals ? getTotalMomentsCreated(totals) : 0;
  const maxBreakdownCount = useMemo(
    () => Math.max(1, ...breakdown.map(item => item.count)),
    [breakdown]
  );

  const localTotalActions = useMemo(
    () =>
      getTotalMomentsCreated(localContribution) +
      getTotalWrapsExported(localContribution) +
      localContribution.wrapsShared +
      localContribution.hostedLinksPublished +
      localContribution.qrCodesGenerated +
      getTotalSoundActions(localContribution),
    [localContribution]
  );

  const handleExportCsv = () => {
    if (!totals) return;
    const csv = exportUsageReportCsv(totals, daily, windowDays);
    downloadTextFile(csv, `a-year-of-us-public-usage-${windowDays}d.csv`, 'text/csv;charset=utf-8');
    notify(`Exported ${windowDays}-day aggregate usage CSV.`);
  };

  const handleExportJson = () => {
    if (!totals) return;
    const json = exportUsageReportJson(totals, daily, windowDays);
    downloadTextFile(json, `a-year-of-us-public-usage-${windowDays}d.json`, 'application/json;charset=utf-8');
    notify(`Exported ${windowDays}-day aggregate usage JSON.`);
  };

  const labelStep = windowDays === 30 ? 5 : windowDays === 14 ? 2 : 1;

  return (
    <div className="usage-tracker-page">
      <div className="page-intro usage-page-intro">
        <div>
          <span className="eyebrow-small">PUBLIC COMMUNITY PULSE · ZERO PII</span>
          <h1>Public usage tracker</h1>
          <p>
            Anonymous, live aggregate counts of visitors, registered accounts, Wrapped stories,
            exports, shares, and Sound Studio activity across A Year of Us.
          </p>
        </div>
        <div className="usage-intro-actions">
          <div className="usage-timeframe-group" role="group" aria-label="Activity timeframe">
            {TIMEFRAME_OPTIONS.map(days => (
              <button
                key={days}
                type="button"
                className={'usage-seg-btn ' + (windowDays === days ? 'active' : '')}
                onClick={() => setWindowDays(days)}
              >
                {days}D
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => void loadSnapshot(windowDays, true)}
            disabled={loading || refreshing}
          >
            <RefreshCw size={15} className={refreshing ? 'usage-spin' : ''} />
            {refreshing ? 'Refreshing' : 'Refresh'}
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="usage-notice usage-notice-warn" role="status">
          <ShieldCheck size={16} />
          <span>{errorMessage}</span>
        </div>
      )}

      {loading && !snapshot ? (
        <div className="usage-loading-grid" aria-label="Loading public usage metrics">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div className="usage-skeleton-card" key={idx} />
          ))}
        </div>
      ) : (
        <>
          <section className="usage-kpi-grid" aria-label="All-time community totals">
            <article className="usage-kpi-card">
              <div className="usage-kpi-top">
                <span>Unique visitors</span>
                <Users size={16} />
              </div>
              <strong>{formatUsageCount(totals?.totalVisitors ?? 0)}</strong>
              <small>{formatUsageCount(summary.totalVisitsInWindow)} in last {windowDays} days</small>
            </article>

            <article className="usage-kpi-card">
              <div className="usage-kpi-top">
                <span>Registered users</span>
                <UserCheck size={16} />
              </div>
              <strong>{formatUsageCount(totals?.totalRegisteredUsers ?? 0)}</strong>
              <small>Verified signed-in accounts</small>
            </article>

            <article className="usage-kpi-card">
              <div className="usage-kpi-top">
                <span>Sessions &amp; views</span>
                <Activity size={16} />
              </div>
              <strong>{formatUsageCount(totals?.totalSessions ?? 0)}</strong>
              <small>{formatUsageCount(totals?.totalPageViews ?? 0)} total page views</small>
            </article>

            <article className="usage-kpi-card usage-kpi-featured">
              <div className="usage-kpi-top">
                <span>Wraps created</span>
                <Sparkles size={16} />
              </div>
              <strong>{formatUsageCount(totals?.wrapsCreated ?? 0)}</strong>
              <small>{formatUsageCount(summary.totalWrapsInWindow)} in last {windowDays} days</small>
            </article>

            <article className="usage-kpi-card">
              <div className="usage-kpi-top">
                <span>Video exports</span>
                <Film size={16} />
              </div>
              <strong>{formatUsageCount(totalExports)}</strong>
              <small>
                {formatUsageCount(totals?.wrapsExportedMp4 ?? 0)} MP4 · {formatUsageCount(totals?.wrapsExportedWebm ?? 0)} WebM
              </small>
            </article>

            <article className="usage-kpi-card">
              <div className="usage-kpi-top">
                <span>Shares &amp; hosted links</span>
                <Share2 size={16} />
              </div>
              <strong>{formatUsageCount((totals?.wrapsShared ?? 0) + (totals?.hostedLinksPublished ?? 0))}</strong>
              <small>{formatUsageCount(totals?.qrCodesGenerated ?? 0)} QR codes generated</small>
            </article>

            <article className="usage-kpi-card">
              <div className="usage-kpi-top">
                <span>Moments &amp; stories</span>
                <BookHeart size={16} />
              </div>
              <strong>{formatUsageCount(totalMoments)}</strong>
              <small>
                {formatUsageCount(totals?.memoriesSaved ?? 0)} memories · {formatUsageCount((totals?.appreciationsCreated ?? 0) + (totals?.greetingsCreated ?? 0))} cards
              </small>
            </article>

            <article className="usage-kpi-card">
              <div className="usage-kpi-top">
                <span>Sound Studio actions</span>
                <Music2 size={16} />
              </div>
              <strong>{formatUsageCount(totalSoundActions)}</strong>
              <small>{formatUsageCount(totals?.aiTracksImported ?? 0)} AI imports · {formatUsageCount(totals?.videoAudioExtracted ?? 0)} extracted</small>
            </article>
          </section>

          <section className="usage-main-grid">
            <article className="usage-panel usage-chart-panel">
              <div className="usage-panel-head">
                <div>
                  <span className="eyebrow-small">DAILY ACTIVITY · UTC</span>
                  <h2>{windowDays}-day trend</h2>
                </div>
                <div className="usage-chart-modes" role="group" aria-label="Chart metric filter">
                  {(
                    [
                      ['all', 'All activity'],
                      ['visitors', 'Visitors'],
                      ['wraps', 'Wraps'],
                      ['sound', 'Sound'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      className={'usage-mode-btn ' + (chartMode === mode ? 'active' : '')}
                      onClick={() => setChartMode(mode)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="usage-chart-wrap" role="group" aria-label={`Daily activity bar chart for the last ${windowDays} days`}>
                <div className="usage-bar-chart">
                  {daily.map((day, idx) => {
                    const value = getDayMetricValue(day, chartMode);
                    const heightPct = value === 0 ? 3 : Math.max(8, Math.round((value / maxBarValue) * 100));
                    const isSelected = selectedDay?.dayKey === day.dayKey;
                    const showLabel = idx % labelStep === 0 || idx === daily.length - 1;
                    return (
                      <button
                        key={day.dayKey}
                        type="button"
                        className={'usage-bar-col ' + (isSelected ? 'selected' : '')}
                        onClick={() => setSelectedDay(day)}
                        title={`${formatShortDayLabel(day.dayKey)}: ${value}`}
                        aria-label={`${formatShortDayLabel(day.dayKey)}: ${value} actions`}
                      >
                        <span className="usage-bar-track">
                          <span
                            className={'usage-bar-fill ' + (value === 0 ? 'empty' : '')}
                            style={{ height: `${heightPct}%` }}
                          />
                        </span>
                        <span className="usage-bar-label">
                          {showLabel ? formatShortDayLabel(day.dayKey).replace(/\s/g, ' ') : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedDay && (
                <div className="usage-selected-day">
                  <div>
                    <strong>{formatShortDayLabel(selectedDay.dayKey)} (UTC)</strong>
                    <span>Daily snapshot</span>
                  </div>
                  <div className="usage-day-stats">
                    <span><b>{selectedDay.visitors}</b> visitors</span>
                    <span><b>{selectedDay.sessions}</b> sessions</span>
                    <span><b>{selectedDay.wrapsCreated}</b> wraps</span>
                    <span><b>{selectedDay.wrapsExported}</b> exports</span>
                    <span><b>{selectedDay.wrapsShared}</b> shares</span>
                    <span><b>{selectedDay.appreciationsCreated}</b> cards</span>
                    <span><b>{selectedDay.memoriesSaved}</b> memories</span>
                    <span><b>{selectedDay.soundActions}</b> sound</span>
                  </div>
                </div>
              )}

              <div className="usage-summary-strip">
                <div>
                  <span>Avg daily visitors</span>
                  <strong>{summary.averageDailyVisitors}</strong>
                </div>
                <div>
                  <span>Window exports</span>
                  <strong>{formatUsageCount(summary.totalExportsInWindow)}</strong>
                </div>
                <div>
                  <span>Window shares</span>
                  <strong>{formatUsageCount(summary.totalSharesInWindow)}</strong>
                </div>
                <div>
                  <span>Peak day</span>
                  <strong>{summary.peakDayKey ? formatShortDayLabel(summary.peakDayKey) : '—'}</strong>
                </div>
              </div>
            </article>

            <article className="usage-panel usage-breakdown-panel">
              <div className="usage-panel-head">
                <div>
                  <span className="eyebrow-small">FEATURE ADOPTION</span>
                  <h2>Where people spend time</h2>
                </div>
                <BarChart3 size={18} className="usage-head-icon" />
              </div>

              <div className="usage-breakdown-list">
                {breakdown.slice(0, 10).map(item => (
                  <div className="usage-breakdown-row" key={item.id}>
                    <div className="usage-breakdown-meta">
                      <strong>{item.label}</strong>
                      <span>
                        {formatUsageCount(item.count)}
                        <small>{item.sharePercent}%</small>
                      </span>
                    </div>
                    <div className="usage-progress-track">
                      <div
                        className="usage-progress-fill"
                        style={{ width: `${item.count > 0 ? Math.max(4, Math.round((item.count / maxBreakdownCount) * 100)) : 0}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </article>
          </section>

          <section className="usage-lower-grid">
            <article className="usage-panel">
              <div className="usage-panel-head">
                <div>
                  <span className="eyebrow-small">DETAILED TOTALS</span>
                  <h2>All tracked metrics</h2>
                </div>
                <div className="usage-export-actions">
                  <button type="button" className="btn btn-outline" onClick={handleExportCsv} disabled={!totals}>
                    <Download size={14} /> CSV
                  </button>
                  <button type="button" className="btn btn-outline" onClick={handleExportJson} disabled={!totals}>
                    <FileJson size={14} /> JSON
                  </button>
                </div>
              </div>

              <div className="usage-table-wrap">
                <table className="usage-table">
                  <thead>
                    <tr>
                      <th>Feature</th>
                      <th>Area</th>
                      <th className="num">All-time</th>
                      <th className="num">Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {breakdown.map(item => (
                      <tr key={item.id}>
                        <td>{item.label}</td>
                        <td className="usage-table-cat">{item.category}</td>
                        <td className="num">{item.count.toLocaleString('en')}</td>
                        <td className="num">{item.sharePercent}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>

            <div className="usage-side-stack">
              <article className="usage-panel usage-local-card">
                <div className="usage-panel-head">
                  <div>
                    <span className="eyebrow-small">THIS DEVICE</span>
                    <h2>Your contribution</h2>
                  </div>
                  <QrCode size={17} className="usage-head-icon" />
                </div>
                <p className="usage-local-lead">
                  Counts recorded from this browser toward the global community totals.
                </p>
                <div className="usage-local-stats">
                  <div>
                    <strong>{localTotalActions}</strong>
                    <span>Actions logged</span>
                  </div>
                  <div>
                    <strong>{localContribution.wrapsCreated}</strong>
                    <span>Wraps</span>
                  </div>
                  <div>
                    <strong>{getTotalWrapsExported(localContribution)}</strong>
                    <span>Exports</span>
                  </div>
                  <div>
                    <strong>{getTotalSoundActions(localContribution)}</strong>
                    <span>Sound</span>
                  </div>
                </div>
              </article>

              <article className="usage-panel usage-privacy-card">
                <div className="usage-privacy-head">
                  <ShieldCheck size={18} />
                  <strong>Privacy &amp; methodology</strong>
                </div>
                <p>
                  Only anonymous aggregate integer counters are stored publicly. No names, emails,
                  user IDs, IP addresses, story contents, photos, or audio files are ever included.
                </p>
                <ul>
                  <li>Visitors are counted once per browser; sessions once per visit.</li>
                  <li>Registered accounts are counted once after verified sign-in.</li>
                  <li>Every counter update is strictly bounded to +1 in database rules.</li>
                </ul>
                <small className="usage-updated-stamp">
                  {totals?.updatedAt
                    ? `Last synced update: ${new Date(totals.updatedAt).toLocaleString()}`
                    : 'Waiting for first recorded community event.'}
                </small>
              </article>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
