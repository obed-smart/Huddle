import { IConversation } from "../../db/schema";
import { INewMeet } from "../../db/schema/schema.meet";
import {
  ParticipantInput,
  ParticipantPatch,
  ParticipantState,
  ParticipantView,
  PublishedTrack,
  TrackKind,
} from "../call/call.types";

export type Meet = {
  meetId: string;
  createdBy: string;
  title: INewMeet["title"];
  conversationId: string;
  conversationType: IConversation["type"];
  scheduledFor: Date | null;
  authorizedUsers: Set<string>;
  invitedUsers: Set<string>;
  /** keyed by userId */
  participants: Map<string, ParticipantState>;
  createdAt: Date;
  startedAt: Date | null;
  lastActiveAt: number;
};


export type CreateMeetInput = {
  meetId: string;
  conversationId: string;
  conversationType: IConversation["type"];
  createdBy: string;
  title: INewMeet["title"];
  authorizedUserIds: string[];
  scheduledFor?: Date | null;
  startedAt?: Date | null;
};

export type ActiveMeetSummary = {
  meetId: string;
  conversationId: string;
  title: INewMeet["title"];
  scheduledFor: Date | null;
};

export type IcreateMeet = {
  conversationId: string;
  createdBy: string;
  title: INewMeet["title"];
  scheduledFor: Date | null;
};

export type IjoinMeet = {
  meetId: string;
  userId: string;
  sessionId: string;
};


export interface MeetStore {
  createMeet(input: CreateMeetInput): Promise<Meet>;
  getMeet(meetId: string): Promise<Meet | undefined>;
  endMeet(meetId: string): Promise<Meet>;

  isAuthorized(meetId: string, userId: string): Promise<boolean>;
  isParticipant(meetId: string, userId: string): Promise<boolean>;
  addAuthorizedUser(meetId: string, userId: string): Promise<boolean>;
  addInvitedUser(meetId: string, userId: string): Promise<void>;

  addParticipant(meetId: string, p: ParticipantInput): Promise<void>;
  removeParticipant(
    meetId: string,
    userId: string,
  ): Promise<ParticipantState | null>;
  updateParticipant(
    meetId: string,
    userId: string,
    patch: ParticipantPatch,
  ): Promise<boolean>;
  getParticipants(meetId: string): Promise<ParticipantView[]>;

  setTrack(
    meetId: string,
    userId: string,
    kind: TrackKind,
    track: PublishedTrack,
  ): Promise<boolean>;
  removeTrack(
    meetId: string,
    userId: string,
    kind: TrackKind,
  ): Promise<PublishedTrack | null>;

  meetIdForSession(sessionId: string): Promise<string | undefined>;
  getActiveMeetsForUser(userId: string): Promise<ActiveMeetSummary[]>;
}