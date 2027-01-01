"use client";
import { useEffect, useState } from "react";
import { useSession } from "@/stores/session";
import { useMeet } from "@/features/meet/meet-store";
import { MeetRoom } from "@/features/meet/meet-room";
import { MeetPill } from "@/features/meet/meet-pill";
export default function P() {
  const [r, setR] = useState(false);
  useEffect(() => {
    useSession.setState({ user: { id: "me", email: "", username: "you", displayName: "You" }, status: "authed" });
    useMeet.setState({
      active: false, minimized: false, meetId: "m1", conversationId: "c1",
      phase: "joined", title: "Q3 Roadmap Alignment", joinedAt: Date.now() - 95000,
      mic: true, cam: true, sharing: false, panel: "none", pinnedId: null, ownerId: "me",
      local: null,
      remotes: [
        { id: "u1", name: "Marcus T.", avatar: null, stream: null, micOn: true, camOn: false },
        { id: "u2", name: "Elena R.", avatar: null, stream: null, micOn: false, camOn: false },
      ],
      reactions: [],
    });
    setR(true);
  }, []);
  if (!r) return null;
  return (
    <div className="relative h-dvh w-screen bg-[#0b0c11] text-white">
      <MeetRoom onLeave={() => {}} onEnd={() => {}} onMinimize={() => {}} />
      <div className="absolute inset-x-0 top-0"><MeetPill onRestore={() => {}} onLeave={() => {}} /></div>
    </div>
  );
}
