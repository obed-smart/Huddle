import type { Socket } from "socket.io-client";

import { makeOffer, makeAnswer } from "@/features/call/call-rtc";
import { RemoteAudio } from "@/features/call/call-audio";
import { useMeet } from "./meet-store";
import { applyRoster, putRemote, dropRemote, clearRoster } from "./meet-roster";
import { MEET_EVENTS as E } from "./signaling/events";
import type { JoinAck, SdpEvt, IceEvt, NewJoinEvt, NewLeaveEvt } from "./signaling/types";

const ACK_TIMEOUT = 15000;
/** The backend's mesh join returns no ICE servers, so fall back to public STUN.
    (A relay/TURN is needed for peers on strict NATs; that is a backend add.) */
const DEFAULT_ICE: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];
type Listener = (data: unknown) => void;

/** The meet's media plane: a full mesh. We hold one peer connection per other
    participant, keyed by their sessionId. On join we offer to everyone already
    in the room; a later joiner offers to us and we answer. Matches the backend
    meet.event.ts (meet:offer / meet:answer / meet:new:join / meet:new:leave). */
class MeetSignaling {
  private socket: Socket | null = null;
  private meetId = "";
  private conversationId = "";
  private mySid = "";
  private peers = new Map<string, RTCPeerConnection>();
  private bound: Array<[string, Listener]> = [];
  private audio = new RemoteAudio();

  attach(socket: Socket) {
    if (this.socket === socket) return;
    this.detach();
    this.socket = socket;
    this.on(E.newJoin, (d) => this.onNewJoin(d as NewJoinEvt));
    this.on(E.newOffer, (d) => void this.onOffer(d as SdpEvt));
    this.on(E.newAnswer, (d) => void this.onAnswer(d as SdpEvt));
    this.on(E.newIce, (d) => void this.onIce(d as IceEvt));
    this.on(E.newLeave, (d) => this.onNewLeave(d as NewLeaveEvt));
  }

  detach() {
    for (const [event, fn] of this.bound) this.socket?.off(event, fn);
    this.bound = [];
    this.socket = null;
  }

  private on(event: string, fn: Listener) {
    this.socket?.on(event, fn);
    this.bound.push([event, fn]);
  }

  private request<T>(event: string, payload: unknown): Promise<T> {
    if (!this.socket) return Promise.reject(new Error("meet socket is not connected"));
    return this.socket.timeout(ACK_TIMEOUT).emitWithAck(event, payload) as Promise<T>;
  }

  /** Join the meet and open a connection to everyone already here. */
  async join(meetId: string, conversationId: string) {
    const local = useMeet.getState().local;
    if (!local || this.mySid) return;
    this.meetId = meetId;
    this.conversationId = conversationId;
    try {
      const ack = await this.request<JoinAck>(E.join, { meetId, conversationId });
      if (!ack?.success || !ack.data) return;
      this.mySid = ack.data.sessionId;
      applyRoster(ack.data.participants ?? [], this.mySid);
      for (const p of ack.data.participants ?? []) {
        if (p.sessionId && p.sessionId !== this.mySid) await this.offerTo(p.sessionId);
      }
    } catch {
      // A failed join leaves the lobby preview up; the user can retry.
    }
  }

  private peerFor(sid: string): RTCPeerConnection {
    let pc = this.peers.get(sid);
    if (pc) return pc;
    pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE });
    const local = useMeet.getState().local;
    if (local) for (const t of local.getTracks()) pc.addTrack(t, local);
    pc.ontrack = (e) => this.onTrack(sid, e.track);
    this.peers.set(sid, pc);
    return pc;
  }

  // makeOffer/makeAnswer wait for ICE gathering, so the full SDP carries every
  // candidate: no separate trickle. We still accept incoming ones (onIce) in
  // case the backend or a peer sends them.
  private async offerTo(sid: string) {
    const pc = this.peerFor(sid);
    const description = await makeOffer(pc);
    await this.request(E.offer, { meetId: this.meetId, conversationId: this.conversationId, to: sid, description }).catch(() => {});
  }

  private async onOffer(d: SdpEvt) {
    if (d.meetId !== this.meetId || !useMeet.getState().local) return;
    const pc = this.peerFor(d.from);
    await pc.setRemoteDescription(d.description);
    const description = await makeAnswer(pc);
    await this.request(E.answer, { meetId: this.meetId, conversationId: this.conversationId, to: d.from, description }).catch(() => {});
  }

  private async onAnswer(d: SdpEvt) {
    const pc = this.peers.get(d.from);
    if (pc && !pc.currentRemoteDescription) await pc.setRemoteDescription(d.description).catch(() => {});
  }

  private async onIce(d: IceEvt) {
    await this.peers.get(d.from)?.addIceCandidate(d.candidate).catch(() => {});
  }

  private onTrack(sid: string, track: MediaStreamTrack) {
    const stream = new MediaStream([track]);
    if (track.kind === "audio") this.audio.attach(sid, stream);
    else putRemote(sid, { stream, camOn: true });
  }

  /** A newcomer arrived: show them now. They will offer to us; we answer. */
  private onNewJoin(d: NewJoinEvt) {
    if (d.meetId === this.meetId && d.participant) applyRoster([d.participant], this.mySid);
  }

  private onNewLeave(d: NewLeaveEvt) {
    const sid = d.from;
    if (!sid) return;
    const pc = this.peers.get(sid);
    if (pc) {
      pc.ontrack = null;
      pc.onicecandidate = null;
      pc.close();
      this.peers.delete(sid);
    }
    this.audio.remove(sid);
    dropRemote(sid);
  }

  /** Swap the video sender's track on every peer (camera to screen and back). */
  replaceVideo(track: MediaStreamTrack | null) {
    for (const pc of this.peers.values()) {
      void pc.getSenders().find((s) => s.track?.kind === "video")?.replaceTrack(track);
    }
  }

  /** Reactions are local only until the backend's meet:send data channel lands. */
  react(emoji: string) {
    useMeet.getState().react(emoji, "You");
  }

  /** The backend has no end event yet, so ending just leaves for now. */
  end() {
    this.leave();
  }

  /** Leave the meeting and tear every peer connection down. */
  leave() {
    if (this.mySid) {
      this.request(E.leave, { meetId: this.meetId, conversationId: this.conversationId }).catch(() => {});
    }
    for (const pc of this.peers.values()) {
      pc.ontrack = null;
      pc.onicecandidate = null;
      pc.close();
    }
    this.peers.clear();
    this.audio.clear();
    clearRoster();
    this.mySid = "";
    this.meetId = "";
    this.conversationId = "";
  }
}

export const meetSignaling = new MeetSignaling();
