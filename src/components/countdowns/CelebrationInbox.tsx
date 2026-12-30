import { useMemo, useState } from 'react';
import {
  Bookmark,
  CheckCheck,
  Clock,
  Globe,
  MailOpen,
  Play,
  Share2,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import type { CelebrationDelivery, ScheduledNotificationRecord } from '../../types/countdown';
import { formatArrivalDateLabel } from '../../lib/countdowns/goodwillEngine';

interface CelebrationInboxProps {
  celebrations: CelebrationDelivery[];
  notifications: ScheduledNotificationRecord[];
  offlineFallback?: boolean;
  loading?: boolean;
  onMarkSeen: (id: string) => Promise<void> | void;
  onMarkRead: (id: string, read: boolean) => Promise<void> | void;
  onToggleSave: (id: string, saved: boolean) => Promise<void> | void;
  onShare: (celebration: CelebrationDelivery) => Promise<void> | void;
  onReplayArrival: (celebration: CelebrationDelivery) => void;
  onMarkAllNotificationsRead?: () => Promise<void> | void;
  onOpenStage?: (eventId: string) => void;
}

type InboxTab = 'new' | 'unread' | 'saved' | 'all' | 'reminders';

const OCCASION_LABELS: Record<string, string> = {
  'new-year': 'New Year',
  birthday: 'Birthday',
  anniversary: 'Anniversary',
  wedding: 'Wedding',
  graduation: 'Graduation',
  holiday: 'Holiday',
  cultural: 'Cultural',
  achievement: 'Achievement',
  milestone: 'Milestone',
  general: 'Celebration',
};

export default function CelebrationInbox({
  celebrations,
  notifications,
  offlineFallback = false,
  loading = false,
  onMarkSeen,
  onMarkRead,
  onToggleSave,
  onShare,
  onReplayArrival,
  onMarkAllNotificationsRead,
  onOpenStage,
}: CelebrationInboxProps) {
  const [tab, setTab] = useState<InboxTab>('all');
  const [activeCelebration, setActiveCelebration] = useState<CelebrationDelivery | null>(null);

  const counts = useMemo(
    () => ({
      new: celebrations.filter(c => !c.seenAt).length,
      unread: celebrations.filter(c => !c.readAt).length,
      saved: celebrations.filter(c => c.saved).length,
      all: celebrations.length,
      reminders: notifications.filter(n => !n.read).length,
    }),
    [celebrations, notifications]
  );

  const filteredCelebrations = useMemo(() => {
    if (tab === 'new') return celebrations.filter(c => !c.seenAt);
    if (tab === 'unread') return celebrations.filter(c => !c.readAt);
    if (tab === 'saved') return celebrations.filter(c => c.saved);
    return celebrations;
  }, [celebrations, tab]);

  const handleOpenCelebration = async (item: CelebrationDelivery) => {
    setActiveCelebration(item);
    if (!item.seenAt) {
      await onMarkSeen(item.id);
    } else if (!item.readAt) {
      await onMarkRead(item.id, true);
    }
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#21483d]">
            Permanent Keepsakes
          </p>
          <h2 className="mt-1 font-serif text-2xl font-semibold text-[#18221e]">
            Celebration Inbox
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[#56635d]">
            Every New Year greeting, milestone tribute, and goodwill message stays safely stored here—even if a notification is dismissed or opened from another device.
          </p>
        </div>

        {tab === 'reminders' && counts.reminders > 0 && onMarkAllNotificationsRead && (
          <button
            type="button"
            onClick={() => void onMarkAllNotificationsRead()}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#21483d]/25 bg-white px-3.5 py-2 text-xs font-semibold text-[#21483d] transition hover:bg-[#edf3f0]"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Mark all read
          </button>
        )}
      </div>

      {offlineFallback && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50/90 px-4 py-3 text-xs text-amber-900">
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Local-only preview active</p>
            <p className="mt-0.5 text-amber-800">
              The celebration server is temporarily unreachable. Cross-device inbox sync and remote Web Push require an active backend connection.
            </p>
          </div>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Celebration inbox filters">
        {(
          [
            { id: 'all', label: 'All Celebrations', count: counts.all },
            { id: 'new', label: 'New', count: counts.new },
            { id: 'unread', label: 'Unread', count: counts.unread },
            { id: 'saved', label: 'Saved', count: counts.saved },
            { id: 'reminders', label: 'Reminders Log', count: counts.reminders },
          ] as Array<{ id: InboxTab; label: string; count: number }>
        ).map(t => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                active
                  ? 'border-[#21483d] bg-[#21483d] text-white'
                  : 'border-[#d6ddd9] bg-white text-[#2e3c36] hover:border-[#21483d]/40'
              }`}
            >
              <span>{t.label}</span>
              {t.count > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none ${
                    active ? 'bg-white/20 text-white' : 'bg-[#edf2ef] text-[#21483d]'
                  }`}
                >
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {loading && (
        <div className="rounded-2xl border border-[#e0e5e2] bg-white p-8 text-center text-sm text-[#5b6962]">
          Loading your Celebration Inbox…
        </div>
      )}

      {/* Celebration Cards */}
      {!loading && tab !== 'reminders' && (
        <>
          {filteredCelebrations.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#c9d3ce] bg-[#f9faf8] p-10 text-center">
              <Sparkles className="mx-auto h-7 w-7 text-[#21483d]/60" />
              <h3 className="mt-3 font-serif text-lg font-medium text-[#1e2a25]">
                {tab === 'all'
                  ? 'Your celebration keepsakes will arrive here'
                  : tab === 'new'
                    ? 'No unseen celebrations right now'
                    : tab === 'unread'
                      ? 'You are all caught up'
                      : 'No saved keepsakes yet'}
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs text-[#5f6d66]">
                When New Year 2027—or any joined birthday, anniversary, or milestone—reaches arrival in your timezone, your official goodwill message is permanently delivered here.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filteredCelebrations.map(item => {
                const isUnread = !item.readAt;
                const isUnseen = !item.seenAt;
                const arrivalStr = formatArrivalDateLabel(
                  Date.parse(item.arrivalUtc),
                  item.participantTimeZone
                );
                return (
                  <article
                    key={item.id}
                    className={`flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-sm transition hover:shadow-md ${
                      isUnseen
                        ? 'border-[#d6a952] ring-1 ring-[#d6a952]/30'
                        : isUnread
                          ? 'border-[#21483d]/45'
                          : 'border-[#dde3df]'
                    }`}
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#edf3f0] px-2.5 py-0.5 text-[11px] font-semibold text-[#21483d]">
                          {OCCASION_LABELS[item.occasionType] || 'Celebration'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {isUnseen && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800">
                              New
                            </span>
                          )}
                          {item.saved && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#f5efe0] px-2 py-0.5 text-[10px] font-semibold text-[#7d5c1e]">
                              <Bookmark className="h-3 w-3 fill-current" />
                              Saved
                            </span>
                          )}
                        </div>
                      </div>

                      <h3 className="mt-3 font-serif text-xl font-semibold text-[#18221e]">
                        {item.message.heading}
                      </h3>
                      <p className="mt-1 text-sm font-medium text-[#21483d]">
                        {item.message.greetingLine}
                      </p>
                      <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#526059]">
                        {item.message.bodyParagraphs[0]}
                      </p>

                      <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-[#6a7871]">
                        <span className="inline-flex items-center gap-1">
                          <Globe className="h-3 w-3" />
                          {item.participantTimeZone}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {arrivalStr || item.occurrenceKey}
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#eef1ef] pt-3">
                      <button
                        type="button"
                        onClick={() => void handleOpenCelebration(item)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#21483d] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#19382f]"
                      >
                        <MailOpen className="h-3.5 w-3.5" />
                        Open Message
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onReplayArrival(item)}
                          className="rounded-full border border-[#d6ddd9] p-1.5 text-[#384740] transition hover:bg-[#f1f5f3]"
                          title="Replay arrival welcome"
                          aria-label="Replay arrival welcome"
                        >
                          <Play className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onToggleSave(item.id, !item.saved)}
                          className={`rounded-full border p-1.5 transition ${
                            item.saved
                              ? 'border-[#d6a952] bg-[#f9f1de] text-[#8a651e]'
                              : 'border-[#d6ddd9] text-[#384740] hover:bg-[#f1f5f3]'
                          }`}
                          title={item.saved ? 'Remove from saved' : 'Save keepsake'}
                          aria-label={item.saved ? 'Remove from saved' : 'Save keepsake'}
                        >
                          <Bookmark className={`h-3.5 w-3.5 ${item.saved ? 'fill-current' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onShare(item)}
                          className="rounded-full border border-[#d6ddd9] p-1.5 text-[#384740] transition hover:bg-[#f1f5f3]"
                          title="Share greeting"
                          aria-label="Share greeting"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Server Reminder Notifications Log */}
      {!loading && tab === 'reminders' && (
        <div className="space-y-2.5">
          {notifications.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#c9d3ce] bg-[#f9faf8] p-8 text-center text-xs text-[#5f6d66]">
              No scheduled countdown notifications have been delivered yet. Join a countdown to receive your confirmation and upcoming reminders.
            </div>
          ) : (
            notifications.map(n => (
              <div
                key={n.id}
                className={`flex flex-wrap items-start justify-between gap-3 rounded-xl border bg-white px-4 py-3 text-xs ${
                  n.read ? 'border-[#e3e8e5]' : 'border-[#21483d]/40 bg-[#f6faf8]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#edf3f0] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#21483d]">
                      {n.milestone}
                    </span>
                    <span className="font-semibold text-[#18221e]">{n.headline}</span>
                  </div>
                  <p className="mt-1 text-[#526059]">{n.body}</p>
                  <p className="mt-1 text-[11px] text-[#73817a]">
                    {n.eventTitle} · {n.participantTimeZone} ·{' '}
                    {new Date(n.deliveredAt || n.createdAt).toLocaleString()} · Channel: {n.channel} · Status: {n.status}
                  </p>
                </div>
                {onOpenStage && (
                  <button
                    type="button"
                    onClick={() => onOpenStage(n.eventId)}
                    className="rounded-full border border-[#d6ddd9] px-3 py-1 text-[11px] font-semibold text-[#21483d] hover:bg-[#edf3f0]"
                  >
                    Open Stage
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Full Message Viewer Modal */}
      {activeCelebration && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={activeCelebration.message.heading}
        >
          <div className="relative max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-[#e0d6bf] bg-[#fdfbf6] p-6 shadow-2xl sm:p-8">
            <button
              type="button"
              onClick={() => setActiveCelebration(null)}
              className="absolute right-4 top-4 rounded-full border border-[#d8d3c8] bg-white p-1.5 text-[#37423d] hover:bg-[#f2efe8]"
              aria-label="Close message viewer"
            >
              <X className="h-4 w-4" />
            </button>

            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#8a651e]">
              {activeCelebration.message.branding?.brandName || 'A Year of Us'} ·{' '}
              {OCCASION_LABELS[activeCelebration.occasionType] || 'Celebration'}
            </p>
            <h3 className="mt-2 pr-8 font-serif text-3xl font-semibold text-[#18221e]">
              {activeCelebration.message.heading}
            </h3>
            <p className="mt-2 font-serif text-lg italic text-[#21483d]">
              {activeCelebration.message.greetingLine}
            </p>

            <div className="mt-5 space-y-3.5 text-sm leading-relaxed text-[#2c3832]">
              {activeCelebration.message.bodyParagraphs.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>

            {activeCelebration.message.branding?.signature && (
              <p className="mt-5 font-serif text-base italic text-[#21483d]">
                {activeCelebration.message.branding.signature}
              </p>
            )}

            <div className="mt-6 rounded-xl border border-[#e4dfd3] bg-[#f5f2ea] px-4 py-3 text-[11px] text-[#55615b]">
              <p>
                Event: <strong>{activeCelebration.eventTitle}</strong> · Arrival:{' '}
                {formatArrivalDateLabel(
                  Date.parse(activeCelebration.arrivalUtc),
                  activeCelebration.participantTimeZone
                )}
              </p>
              <p className="mt-1">
                Delivery: In-App ({activeCelebration.deliveryState.inApp}) · Web Push (
                {activeCelebration.deliveryState.webPush}) · Source: {activeCelebration.message.source}
              </p>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onReplayArrival(activeCelebration);
                    setActiveCelebration(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#21483d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#18352d]"
                >
                  <Play className="h-3.5 w-3.5" />
                  Replay Welcome
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextSaved = !activeCelebration.saved;
                    setActiveCelebration({ ...activeCelebration, saved: nextSaved });
                    void onToggleSave(activeCelebration.id, nextSaved);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#d6ddd9] bg-white px-3.5 py-2 text-xs font-semibold text-[#2a3832] hover:bg-[#f2f6f4]"
                >
                  <Bookmark className={`h-3.5 w-3.5 ${activeCelebration.saved ? 'fill-current text-[#8a651e]' : ''}`} />
                  {activeCelebration.saved ? 'Saved' : 'Save'}
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void onMarkRead(activeCelebration.id, !activeCelebration.readAt)}
                  className="rounded-full border border-[#d6ddd9] bg-white px-3 py-2 text-xs font-medium text-[#3d4c45] hover:bg-[#f2f6f4]"
                >
                  {activeCelebration.readAt ? 'Mark Unread' : 'Mark Read'}
                </button>
                <button
                  type="button"
                  onClick={() => void onShare(activeCelebration)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#d6ddd9] bg-white px-3.5 py-2 text-xs font-semibold text-[#21483d] hover:bg-[#edf3f0]"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Share
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
