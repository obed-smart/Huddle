"use client";

import { Video, X } from "lucide-react";

import { useMeet } from "./meet-store";

/** The floating pill shown while a meeting is minimized: the meeting keeps
    running, tap it to go back, or leave from the red button. */
export function MeetPill({ onRestore, onLeave }: { onRestore: () => void; onLeave: () => void }) {
  const title = useMeet((s) => s.title);

  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex justify-center px-4"
      style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}
    >
      <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-green-500/30 bg-[#0b0c11] py-1.5 pl-2 pr-1.5 text-white shadow-xl">
        <button type="button" onClick={onRestore} className="flex items-center gap-2 rounded-full pr-1 text-left">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-green-500/20 text-green-400">
            <Video className="size-4" />
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="max-w-[40vw] truncate text-xs font-semibold leading-tight">{title}</span>
            <span className="flex items-center gap-1 text-[11px] text-green-400">
              <span className="size-1.5 animate-pulse rounded-full bg-green-500" />
              Tap to return
            </span>
          </span>
        </button>
        <button type="button" onClick={onLeave} aria-label="Leave meeting" className="grid size-7 shrink-0 place-items-center rounded-full bg-red-500 text-white transition-transform active:scale-95">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
