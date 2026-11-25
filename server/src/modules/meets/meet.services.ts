import AppError from "../../shared/utils/apiError";
import logger from "../../shared/utils/logger";
import { callService } from "../call/call.modules";
import { RealtimeGateway } from "../conversations/conversations.types";
import MeetRepository from "./meet.repository";
import { IcreateMeet, IjoinMeet, MeetStore } from "./meet.type";

class MeetService {
  constructor(
    private readonly meetRepo: MeetRepository,
    private readonly realtime: RealtimeGateway,
    private readonly registry: MeetStore,
  ) {}

  async createMeet({
    conversationId,
    createdBy,
    title,
    scheduledFor,
  }: IcreateMeet) {
    const { type, participantIds } = await callService.validateCallParticipant(
      conversationId,
      createdBy,
    );

    const meet = await this.meetRepo.create({
      conversationId,
      createdBy,
      title,
      scheduledFor,
    });

    if (!meet) throw new AppError("Failed to create meet", 404);

    await this.registry.createMeet({
      meetId: meet.id,
      conversationId,
      conversationType: type,
      createdBy,
      title,
      authorizedUserIds: participantIds,
      scheduledFor,
    });

    this.realtime.emitToUser(participantIds, "meet:new", {
      meetId: meet.id,
      conversationId,
      title: meet.title,
      scheduledFor: meet.scheduledFor,
    });

    logger.debug({ meetId: meet.id }, "meet created");

    return {
      meetId: meet.id,
      conversationId,
      title: meet.title,
      scheduledFor: meet.scheduledFor,
    };
  }

  async joinMeet(input: IjoinMeet) {
    return this.meetRepo.joinMeet(input);
  }

  async leaveMeet(input: IjoinMeet) {
    await this.meetRepo.leaveMeet(input);
  }

  async endMeet(meetId: string) {
    await this.meetRepo.endMeet(meetId); // make sure this exists on the repo
    await this.registry.endMeet(meetId);
  }

  async inviteNewUser(meetId: string, userId: string) {
    await this.meetRepo.inviteNewUser(meetId, userId);
  }

  async markInviteeAsAccepted(meetId: string, userId: string) {
    await this.meetRepo.markInviteeAsAccepted(meetId, userId);
  }
}

export default MeetService;