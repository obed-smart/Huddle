/** The meet signaling contract, mirrored from the backend (meet.event.ts). Meet
    is a mesh keyed by sessionId: every message carries the peer's sessionId in
    `from`, and the join ack tells us our own. */
import type { RtcDescription } from "@/features/call/signaling/types";

/** A participant as the backend stores it, keyed by sessionId. */
export type MeetParticipantDto = {
  state?: string;
  userId: string;
  name: string;
  avatarUrl?: string | null;
  sessionId: string;
  joinedAt?: string | number | Date;
};

/* ---- client to backend (requests + acks) ---- */

export type JoinReq = { conversationId: string; meetId: string };
/** Join returns our own sessionId and the current roster (which includes us). */
export type JoinAck = {
  success: boolean;
  data?: { sessionId: string; participants: MeetParticipantDto[] };
};

export type SdpReq = { meetId: string; conversationId: string; to: string; description: RtcDescription };
export type IceReq = { meetId: string; conversationId: string; to: string; candidate: RTCIceCandidateInit };
export type LeaveReq = { meetId: string; conversationId: string };

/* ---- backend to client (listen payloads) ---- */

export type NewJoinEvt = { meetId: string; conversationId: string; from: string; participant?: MeetParticipantDto };
export type SdpEvt = { meetId: string; conversationId: string; from: string; description: RtcDescription };
export type IceEvt = { meetId: string; conversationId: string; from: string; candidate: RTCIceCandidateInit };
export type NewLeaveEvt = { meetId?: string; conversationId?: string; from?: string };
