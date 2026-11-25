import z from "zod";
import { icePayloadSchema, sdpPayloadSchema } from "../call/call.validation";

import {
  closeOwnTracksSchema,
  publishSchema,
  renegotiateSchema,
  subscribeSchema,
} from "../call/call.validation";

export const createMeetSchema = z.object({
  conversationId: z.uuid(),

  title: z.string().optional(),

  scheduledFor: z.coerce.date().optional(),
});

export const joinMeetSchema = z.object({
  conversationId: z.uuid(),
  meetId: z.uuid(),
});

export const leaveMeetSchema = joinMeetSchema;

export const meetSdpSchema = sdpPayloadSchema.extend({
  meetId: z.uuid(),
});

export const meetIceSchema = icePayloadSchema.extend({
  meetId: z.uuid(),
});

export const inviteMeetSchema = z.object({
  meetId: z.uuid(),
  conversationId: z.uuid(),
  targetUserId: z.uuid(),
});

const meetId = joinMeetSchema.shape.meetId;

export const meetPublishSchema = publishSchema
  .omit({ callId: true })
  .extend({ meetId });

export const meetSubscribeSchema = subscribeSchema
  .omit({ callId: true })
  .extend({ meetId });

export const meetRenegotiateSchema = renegotiateSchema
  .omit({ callId: true })
  .extend({ meetId });

export const meetCloseSchema = closeOwnTracksSchema
  .omit({ callId: true })
  .extend({ meetId });
