"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Video } from "lucide-react";

import { useActiveMeets } from "@/stores/active-meets";

/** A bar above the messages when a meeting is live in the open conversation and
    you are not in it, so you can jump straight in, like a call-in-progress bar.
    Refetches on open so a meeting started while you were elsewhere shows up even
    before the backend sends a live start event. */
export function MeetBanner({ conversationId }: { conversationId: string }) {
  const router = useRouter();
  const load = useActiveMeets((s) => s.load);
  const meet = useActiveMeets((s) => s.items.find((m) => m.conversationId === conversationId && !m.scheduledFor));

  useEffect(() => {
    void load();
  }, [conversationId, load]);

  if (!meet) return null;

  return (
    <button
      type="button"
      onClick={() => router.push(`/meet/${meet.meetId}?conversationId=${encodeURIComponent(conversationId)}`)}
      className="flex items-center gap-3 border-b border-green-500/25 bg-green-500/10 px-4 py-2.5 text-left transition-colors hover:bg-green-500/15"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-green-500/20 text-green-600 dark:text-green-400">
        <Video className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-sm font-medium text-green-700 dark:text-green-300">
          <span className="size-1.5 animate-pulse rounded-full bg-green-500" />
          Meeting in progress
        </p>
        <p className="truncate text-xs text-muted-foreground">{meet.title || "Tap to join"}</p>
      </div>
      <span className="shrink-0 rounded-full bg-green-600 px-3.5 py-1.5 text-xs font-semibold text-white">Join</span>
    </button>
  );
}
