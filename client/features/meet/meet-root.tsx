"use client";

import { useEffect, useRef } from "react";

import { toast } from "@/lib/notify";
import { createMeet } from "@/lib/api/meet";
import { useSocket } from "@/features/realtime/socket-provider";
import { useMeet } from "./meet-store";
import { meetMedia, mediaSupported } from "./meet-media";
import { meetSignaling } from "./meet-signaling";
import { MeetLobby } from "./meet-lobby";
import { MeetRoom } from "./meet-room";
import { MeetPill } from "./meet-pill";

/** The one meeting overlay for the whole app, mounted at the root like the call.
    A meeting is global state, not a route, so you can tuck it into a pill and
    keep chatting while it runs. Joining runs the SFU handshake; an instant
    meeting is created only when its creator joins, not when the sheet opens. */
export function MeetRoot() {
  const active = useMeet((s) => s.active);
  const minimized = useMeet((s) => s.minimized);
  const phase = useMeet((s) => s.phase);
  const hasLocal = useMeet((s) => !!s.local);
  const meetId = useMeet((s) => s.meetId);
  const conversationId = useMeet((s) => s.conversationId);
  const socket = useSocket();
  const started = useRef(false);

  useEffect(() => {
    if (socket) meetSignaling.attach(socket);
    return () => meetSignaling.detach();
  }, [socket]);

  // Opening a meeting turns the camera on for the lobby preview and the room.
  useEffect(() => {
    started.current = false;
    if (active && mediaSupported()) void meetMedia.open();
  }, [active]);

  // Leaving the lobby is the cue to join: create the meeting first if it has no
  // id yet (an instant meeting), then run the handshake. Guarded to run once.
  useEffect(() => {
    if (phase !== "joined" || !hasLocal || started.current) return;
    started.current = true;
    void (async () => {
      let id = meetId;
      if (!id) {
        try {
          id = (await createMeet(conversationId)).meetId;
          useMeet.getState().setMeetId(id);
        } catch {
          toast("Could not start the meeting.");
          return close();
        }
      }
      await meetSignaling.join(id, conversationId);
    })();
  }, [phase, hasLocal, meetId, conversationId]);

  // The owner ended it for everyone: close on every participant's screen.
  useEffect(() => {
    if (!socket) return;
    const onEnded = (d: { meetId?: string }) => {
      if (d?.meetId && d.meetId === useMeet.getState().meetId) {
        meetSignaling.leave();
        meetMedia.leave();
      }
    };
    socket.on("meet:new:ended", onEnded);
    return () => {
      socket.off("meet:new:ended", onEnded);
    };
  }, [socket]);

  function close() {
    meetSignaling.leave();
    meetMedia.leave();
  }
  function endMeeting() {
    meetSignaling.end();
    meetMedia.leave();
  }

  if (!active) return null;
  if (minimized) return <MeetPill onRestore={() => useMeet.getState().restore()} onLeave={close} />;

  return (
    <div className="fixed inset-0 z-50 bg-[#0b0c11] text-white">
      {phase === "lobby" ? (
        <MeetLobby />
      ) : (
        <MeetRoom onLeave={close} onEnd={endMeeting} onMinimize={() => useMeet.getState().minimize()} />
      )}
    </div>
  );
}
