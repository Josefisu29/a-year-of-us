import { Sparkles, X } from 'lucide-react';
import type { CelebrationDelivery } from '../../types/countdown';

interface GlobalArrivalBannerProps {
  celebration: CelebrationDelivery;
  onOpenWelcome: (celebration: CelebrationDelivery) => void;
  onDismiss: () => void;
}

export default function GlobalArrivalBanner({
  celebration,
  onOpenWelcome,
  onDismiss,
}: GlobalArrivalBannerProps) {
  return (
    <div
      className="fixed bottom-4 left-4 right-4 z-[95] mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#d9b465]/60 bg-[#10201a] px-4 py-3 text-[#fdf9f1] shadow-2xl"
      role="status"
      aria-live="polite"
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#e2bc72]/20 text-[#e2bc72]">
          <Sparkles className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="truncate font-serif text-base font-semibold">
            {celebration.message.heading}
          </p>
          <p className="truncate text-xs text-[#cfd8d3]">
            Your {celebration.eventTitle} celebration message has arrived and is saved in your Inbox.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onOpenWelcome(celebration)}
          className="rounded-full bg-[#e2bc72] px-4 py-1.5 text-xs font-bold text-[#10201a] transition hover:brightness-105"
        >
          Open Celebration
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-full border border-white/20 p-1.5 text-[#cfd8d3] transition hover:bg-white/10"
          aria-label="Dismiss banner (message stays saved in Celebration Inbox)"
          title="Dismiss banner — your message stays saved in Celebration Inbox"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
