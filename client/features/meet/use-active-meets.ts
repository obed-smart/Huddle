"use client";

import { useEffect } from "react";

import { useSocket } from "@/features/realtime/socket-provider";
import { useActiveMeets } from "@/stores/active-meets";
import type { Meet } from "@/lib/api/meet";

/** Keep the joinable-meets list fresh and live. GET /meet/active is the source
    of truth, reloaded on every socket connect and reconnect. Between those, the
    backend tells a conversation's members when a meeting starts (meet:active,
    carrying the meet to join) and ends (meet:new:ended), so the Meet panel and
    the in-chat bar appear and clear at once, not only after a reconnect. */
export function useActiveMeetsSync() {
  const socket = useSocket();
  const load = useActiveMeets((s) => s.load);

  useEffect(() => {
    if (!socket) return;
    const refresh = () => void load();
    const onActive = (m: Meet) => {
      if (m?.meetId && m?.conversationId) useActiveMeets.getState().upsert(m);
      else refresh();
    };
    const onEnded = (d: { meetId?: string }) =>
      d?.meetId ? useActiveMeets.getState().remove(d.meetId) : refresh();

    refresh();
    socket.on("connect", refresh);
    socket.on("meet:active", onActive);
    socket.on("meet:new:ended", onEnded);
    return () => {
      socket.off("connect", refresh);
      socket.off("meet:active", onActive);
      socket.off("meet:new:ended", onEnded);
    };
  }, [socket, load]);
}
