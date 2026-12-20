"use client";

import { useEffect } from "react";

import { useSocket } from "@/features/realtime/socket-provider";
import { useActiveMeets } from "@/stores/active-meets";

/** The events the backend may emit to a conversation's members when a meeting
    starts or ends. The name is not settled yet, so we listen for every likely
    one and just refetch GET /meet/active (the source of truth) on any of them;
    that also sidesteps differences in the payload shape. Prune this list to the
    single chosen name once the backend decides. */
const MEET_SIGNALS = [
  "meet:new:active-started",
  "meet:new:active",
  "meet:new:ended",
  "meet:active",
  "meet:ended",
  "meet:incoming",
] as const;

/** Keep the joinable-meets list fresh. GET /meet/active is the source of truth,
    reloaded on every socket connect and reconnect, and again whenever the
    backend signals a meeting started or ended, so the Meet tab and the in-chat
    banner update live rather than only after a reconnect. */
export function useActiveMeetsSync() {
  const socket = useSocket();
  const load = useActiveMeets((s) => s.load);

  useEffect(() => {
    if (!socket) return;
    const refresh = () => void load();
    refresh();
    socket.on("connect", refresh);
    for (const event of MEET_SIGNALS) socket.on(event, refresh);
    return () => {
      socket.off("connect", refresh);
      for (const event of MEET_SIGNALS) socket.off(event, refresh);
    };
  }, [socket, load]);
}
