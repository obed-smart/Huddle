"use client";

import { useEffect } from "react";

import { useSocket } from "@/features/realtime/socket-provider";
import { useActiveMeets } from "@/stores/active-meets";
import type { Meet } from "@/lib/api/meet";

/** Keep the joinable-meets list fresh. The source of truth is GET /meet/active,
    reloaded on every socket connect and reconnect. For live updates while
    online, the backend should also tell a conversation's members when a meeting
    starts or ends; we listen for those here so the Meet tab and the in-chat
    banner appear the moment a meeting begins, not only after a reconnect.

    Expected backend events (emit to the conversation's members, e.g. each
    member's user room, not the meet room):
      meet:new:active-started  { meetId, conversationId, title, scheduledFor }
      meet:new:active-ended    { meetId } */
export function useActiveMeetsSync() {
  const socket = useSocket();
  const load = useActiveMeets((s) => s.load);

  useEffect(() => {
    if (!socket) return;
    void load();
    const onConnect = () => void load();
    const onStarted = (m: Meet) => m?.meetId && useActiveMeets.getState().upsert(m);
    const onEnded = (d: { meetId?: string }) => d?.meetId && useActiveMeets.getState().remove(d.meetId);
    socket.on("connect", onConnect);
    socket.on("meet:new:active-started", onStarted);
    socket.on("meet:new:active-ended", onEnded);
    return () => {
      socket.off("connect", onConnect);
      socket.off("meet:new:active-started", onStarted);
      socket.off("meet:new:active-ended", onEnded);
    };
  }, [socket, load]);
}
