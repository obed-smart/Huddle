import AppError from "../../shared/utils/apiError";
import logger from "../../shared/utils/logger";
import {
  ParticipantInput,
  ParticipantPatch,
  ParticipantState,
  ParticipantView,
  PublishedTrack,
  TrackKind,
} from "../call/call.types";
import {
  ActiveMeetSummary,
  CreateMeetInput,
  Meet,
  MeetStore,
} from "./meet.type";

export class InMemoryMeetRegistry implements MeetStore {
  private meets = new Map<string, Meet>();

  private meetBySession = new Map<string, string>();

  async createMeet({
    meetId,
    conversationId,
    conversationType,
    createdBy,
    title,
    authorizedUserIds,
    scheduledFor,
    startedAt,
  }: CreateMeetInput): Promise<Meet> {
    const meet: Meet = {
      meetId,
      conversationId,
      conversationType,
      createdBy,
      title,
      scheduledFor: scheduledFor ?? null,
      authorizedUsers: new Set(authorizedUserIds),
      invitedUsers: new Set(),
      participants: new Map(),
      createdAt: new Date(),
      startedAt: startedAt ?? null,
      lastActiveAt: Date.now(),
    };

    this.meets.set(meetId, meet);
    logger.debug({ meetId, conversationId }, "meet session created");

    return meet;
  }

  async getMeet(meetId: string): Promise<Meet | undefined> {
    return this.meets.get(meetId);
  }

  async endMeet(meetId: string): Promise<Meet> {
    const meet = this.requireMeet(meetId);

    for (const p of meet.participants.values()) {
      this.unlink(p.sessionId, meetId);
    }
    this.meets.delete(meetId);

    return meet;
  }

  async isAuthorized(meetId: string, userId: string): Promise<boolean> {
    return this.meets.get(meetId)?.authorizedUsers.has(userId) ?? false;
  }

  async isParticipant(meetId: string, userId: string): Promise<boolean> {
    return this.meets.get(meetId)?.participants.has(userId) ?? false;
  }

  /** Promotes an invited user to authorized. Returns false when nothing changed. */
  
  async addAuthorizedUser(meetId: string, userId: string): Promise<boolean> {
    const meet = this.requireMeet(meetId);

    if (!meet.invitedUsers.has(userId) || meet.authorizedUsers.has(userId)) {
      return false;
    }

    meet.authorizedUsers.add(userId);
    meet.invitedUsers.delete(userId);
    return true;
  }

  async addInvitedUser(meetId: string, userId: string): Promise<void> {
    this.requireMeet(meetId).invitedUsers.add(userId);
  }

  async addParticipant(meetId: string, p: ParticipantInput): Promise<void> {
    const meet = this.requireMeet(meetId);

    if (!meet.authorizedUsers.has(p.userId)) {
      throw new AppError("You are not authorized to join this meet", 403);
    }
    if (meet.participants.has(p.userId)) {
      throw new AppError("User is already in this meet", 409);
    }

    this.link(p.sessionId, meetId);

    const { userId, ...state } = p;
    meet.participants.set(userId, { ...state, tracks: {} });

    meet.startedAt ??= new Date();
    meet.lastActiveAt = Date.now();
  }

  async removeParticipant(
    meetId: string,
    userId: string,
  ): Promise<ParticipantState | null> {
    const meet = this.requireMeet(meetId);

    const participant = meet.participants.get(userId);
    if (!participant) return null;

    this.unlink(participant.sessionId, meetId);
    meet.participants.delete(userId);
    meet.lastActiveAt = Date.now();

    return participant;
  }

  async updateParticipant(
    meetId: string,
    userId: string,
    patch: ParticipantPatch,
  ): Promise<boolean> {
    const participant = this.requireMeet(meetId).participants.get(userId);
    if (!participant) return false;

    Object.assign(participant, patch);
    return true;
  }

  async getParticipants(meetId: string): Promise<ParticipantView[]> {
    const meet = this.meets.get(meetId);
    if (!meet) return [];

    return [...meet.participants.entries()].map(([userId, p]) => ({
      userId,
      username: p.username,
      avatarUrl: p.avatarUrl,
      status: p.status,
      audioOn: p.audioOn,
      videoOn: p.videoOn,
      joinedAt: p.joinedAt,
      tracks: p.tracks,
    }));
  }

  async setTrack(
    meetId: string,
    userId: string,
    kind: TrackKind,
    track: PublishedTrack,
  ): Promise<boolean> {
    const participant = this.requireMeet(meetId).participants.get(userId);
    if (!participant) return false;

    participant.tracks[kind] = track;
    return true;
  }

  async removeTrack(
    meetId: string,
    userId: string,
    kind: TrackKind,
  ): Promise<PublishedTrack | null> {
    const participant = this.requireMeet(meetId).participants.get(userId);
    const track = participant?.tracks[kind];
    if (!participant || !track) return null;

    delete participant.tracks[kind];
    return track;
  }

  async meetIdForSession(sessionId: string): Promise<string | undefined> {
    return this.meetBySession.get(sessionId);
  }

  async getActiveMeetsForUser(userId: string): Promise<ActiveMeetSummary[]> {
    return [...this.meets.values()]
      .filter(
        (meet) =>
          (meet.authorizedUsers.has(userId) || meet.invitedUsers.has(userId)) &&
          !meet.participants.has(userId),
      )
      .map((meet) => ({
        meetId: meet.meetId,
        conversationId: meet.conversationId,
        title: meet.title,
        scheduledFor: meet.scheduledFor,
      }));
  }

  /* ---- INTERNALS -------- */

  private requireMeet(meetId: string): Meet {
    const meet = this.meets.get(meetId);
    if (!meet) throw new AppError("Meet not found", 404);
    return meet;
  }

  private link(sessionId: string, meetId: string) {
    if (this.meetBySession.has(sessionId)) {
      throw new AppError("This session is already in an active meet", 400);
    }
    this.meetBySession.set(sessionId, meetId);
  }

  private unlink(sessionId: string, meetId: string) {
    if (this.meetBySession.get(sessionId) !== meetId) return;
    this.meetBySession.delete(sessionId);
  }
}

export default InMemoryMeetRegistry;