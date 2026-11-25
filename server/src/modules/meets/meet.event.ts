import { Server, Socket } from "socket.io";
import { catchSocketAsync, validateSocketData } from "../../sockets/utils";
import {
  inviteMeetSchema,
  joinMeetSchema,
  leaveMeetSchema,
  meetCloseSchema,
  meetPublishSchema,
  meetRenegotiateSchema,
  meetSubscribeSchema,
} from "./meet.validation";
import { authService } from "../auth/auth.modules";
import AppError from "../../shared/utils/apiError";
import logger from "../../shared/utils/logger";
import { meetRegistry, meetService } from "./meet.modules";
import { cfRtc } from "../../config/cloudflare/cloudflare.rtc.client";
import { getTurnCredentials } from "../../config/cloudflare/cloudflare.turns";
import { AddTracksBody, AddTracksResponse } from "../../config/cloudflare/cloudflare.rtc.types";
import { TrackKind } from "../call/call.types";
import { withRetry } from "../call/call.utils";

type Ack = ((res: Record<string, unknown>) => void) | undefined;

const meetRoom = (meetId: string) => `meet:${meetId}`;

async function requireMeet(meetId: string, conversationId: string) {
  const meet = await meetRegistry.getMeet(meetId);
  if (!meet) throw new AppError("Meet not found", 404);

  if (meet.conversationId !== conversationId) {
    throw new AppError(
      "This conference room does not belong to the specified conversation",
      400,
    );
  }
  return meet;
}

async function requireMe(meetId: string, userId: string) {
  const meet = await meetRegistry.getMeet(meetId);
  const me = meet?.participants.get(userId);

  if (!meet || !me) throw new AppError("You are not in this meet", 403);
  return { meet, me };
}

async function buildRoster(meetId: string) {
  const meet = await meetRegistry.getMeet(meetId);
  if (!meet) throw new AppError("Meet not found", 404);

  return {
    meetId,
    conversationId: meet.conversationId,
    startedAt: meet.startedAt,
    serverTime: Date.now(),
    participants: await meetRegistry.getParticipants(meetId),
  };
}

async function handleLeave(
  socket: Socket,
  meetId: string,
  conversationId: string,
  callback?: Ack,
) {
  const { id: userId, sid } = socket.data.user;

  const meet = await meetRegistry.getMeet(meetId);
  if (!meet) return callback?.({ success: true });

  await requireMeet(meetId, conversationId);

  const me = meet.participants.get(userId);
  if (!me) return callback?.({ success: true });

  const { rtcSessionId } = me;
  const mids = Object.values(me.tracks).flatMap((t) => (t?.mid ? [t.mid] : []));

  await meetService.leaveMeet({ meetId, userId, sessionId: sid });
  await meetRegistry.removeParticipant(meetId, userId);

  socket.leave(meetRoom(meetId));

  // Best-effort Cloudflare media cleanup.
  if (rtcSessionId && mids.length > 0) {
    try {
      await withRetry("closeTracks", () => cfRtc.closeTracks(rtcSessionId, mids));
    } catch (err) {
      logger.error({ err, meetId, userId, rtcSessionId, mids }, "Failed to close tracks");
    }
  }

  socket.to(meetRoom(meetId)).emit("meet:new:leave", {
    meetId,
    from: userId,
    participants: await meetRegistry.getParticipants(meetId),
  });

  callback?.({ success: true });
}

export function meetEvent(io: Server, socket: Socket) {
  // Recovery after a disconnect/reconnect, in the background so handlers register immediately.
  void (async () => {
    const meetId = await meetRegistry.meetIdForSession(socket.data.user.sid);
    if (!meetId) return;

    socket.join(meetRoom(meetId));
    io.to(meetRoom(meetId)).emit("meet:new:roster", await buildRoster(meetId));
  })().catch((err) => logger.error({ err }, "meet recovery failed"));

  socket.on(
    "meet:join",
    catchSocketAsync(async (data, callback) => {
      const { conversationId, meetId } = validateSocketData(joinMeetSchema, data);

      const user = socket.data.user;
      const { id: userId, sid } = user;

      if (!(await authService.isActive(sid))) {
        throw new AppError("Unauthorized", 401);
      }

      const meet = await requireMeet(meetId, conversationId);

      const activeMeetId = await meetRegistry.meetIdForSession(sid);
      if (activeMeetId && activeMeetId !== meetId) {
        throw new AppError("This session is already in an active meet", 400);
      }

      // moves an invited user to authorized (no-op for group members)
      if (await meetRegistry.addAuthorizedUser(meetId, userId)) {
        await meetService.markInviteeAsAccepted(meetId, userId);
      }

      if (!(await meetRegistry.isAuthorized(meetId, userId))) {
        throw new AppError("You are not permitted to join this conference room", 403);
      }

      const [{ sessionId: rtcSessionId }, iceServers] = await Promise.all([
        withRetry("cfRtc.newSession", () => cfRtc.newSession()),
        withRetry("getTurnCredentials", () => getTurnCredentials()),
      ]);

      const previous = meet.participants.get(userId);

      if (previous) {
        // rejoin: new browser connection = new Cloudflare session, old tracks are dead
        const staleKinds = Object.keys(previous.tracks) as TrackKind[];

        for (const kind of staleKinds) {
          await meetRegistry.removeTrack(meetId, userId, kind);
        }

        await meetRegistry.updateParticipant(meetId, userId, {
          rtcSessionId,
          status: "connecting",
        });

        if (staleKinds.length > 0) {
          socket.to(meetRoom(meetId)).emit("meet:new:close", {
            meetId,
            userId,
            kinds: staleKinds,
          });
        }
      } else {
        await meetRegistry.addParticipant(meetId, {
          userId,
          sessionId: sid,
          rtcSessionId,
          status: "accepted",
          username: user.username,
          avatarUrl: user.avatarUrl,
          audioOn: false,
          videoOn: false,
          joinedAt: Date.now(),
        });

        try {
          await meetService.joinMeet({ meetId, userId, sessionId: sid });
        } catch (err) {
          await meetRegistry.removeParticipant(meetId, userId); // roll back
          throw err;
        }
      }

      socket.join(meetRoom(meetId));

      const roster = await buildRoster(meetId);

      if (!previous) {
        socket.to(meetRoom(meetId)).emit("meet:new:join", {
          meetId,
          participant: roster.participants.find((p) => p.userId === userId),
        });
      }

      callback?.({ success: true, iceServers, ...roster });
    }),
  );

  socket.on(
    "meet:publish",
    catchSocketAsync(async (data, callback) => {
      const { meetId, description, tracks } = validateSocketData(
        meetPublishSchema,
        data,
      );
      const { id: userId } = socket.data.user;

      const { me } = await requireMe(meetId, userId);

      for (const t of tracks) {
        if (me.tracks[t.kind]) {
          throw new AppError(`You are already publishing ${t.kind}`, 409);
        }
      }

      const body: AddTracksBody = {
        sessionDescription: description,
        tracks: tracks.map((t) => ({
          location: "local",
          mid: t.mid,
          trackName: t.kind,
        })),
      };

      let rtcSessionId = me.rtcSessionId;
      if (!rtcSessionId) {
        rtcSessionId = (await cfRtc.newSession()).sessionId;
        await meetRegistry.updateParticipant(meetId, userId, { rtcSessionId });
      }

      // TODO: run this through a per-rtcSessionId queue
      let res: AddTracksResponse;
      try {
        res = await cfRtc.addTracks(rtcSessionId, body);
      } catch (err) {
        const expired = err instanceof AppError && err.statusCode === 410;
        if (!expired) throw err;

        if (Object.keys(me.tracks).length === 0) {
          // never connected: one new session, same offer
          rtcSessionId = (await cfRtc.newSession()).sessionId;
          await meetRegistry.updateParticipant(meetId, userId, { rtcSessionId });
          res = await cfRtc.addTracks(rtcSessionId, body);
        } else {
          // the browser must build a new RTCPeerConnection and publish again
          await meetRegistry.updateParticipant(meetId, userId, {
            rtcSessionId: undefined,
          });
          return callback?.({ success: false, reason: "session_expired" });
        }
      }

      if (res.errorCode) {
        throw new AppError(res.errorDescription ?? "Publish failed", 502);
      }

      const published: { kind: TrackKind }[] = [];
      const failed: { kind: TrackKind; errorCode: string }[] = [];

      for (const t of tracks) {
        const result = res.tracks?.find((r) => r.trackName === t.kind);

        if (!result || result.errorCode) {
          failed.push({ kind: t.kind, errorCode: result?.errorCode ?? "no_result" });
          continue;
        }

        await meetRegistry.setTrack(meetId, userId, t.kind, {
          trackName: t.kind,
          kind: t.kind,
          mid: t.mid,
          publishedAt: Date.now(),
        });
        published.push({ kind: t.kind });
      }

      // everyone else's tracks, so the client knows what to pull
      const existing = (await meetRegistry.getParticipants(meetId))
        .filter((p) => p.userId !== userId)
        .map((p) => ({
          userId: p.userId,
          kinds: Object.keys(p.tracks) as TrackKind[],
        }))
        .filter((p) => p.kinds.length > 0);

      if (published.length > 0) {
        socket.to(meetRoom(meetId)).emit("meet:new:publish", {
          meetId,
          userId,
          tracks: published,
        });
      }

      callback?.({
        success: published.length > 0,
        description: res.sessionDescription,
        published,
        failed,
        existing,
      });
    }),
  );

  socket.on(
    "meet:subscribe",
    catchSocketAsync(async (data, callback) => {
      const { meetId, targets } = validateSocketData(meetSubscribeSchema, data);
      const { id: userId } = socket.data.user;

      const { meet, me } = await requireMe(meetId, userId);

      if (!me.rtcSessionId) {
        throw new AppError("Your media session is not ready yet", 400);
      }

      // resolve what to pull from OUR state, never from client-supplied session ids
      const wanted: {
        userId: string;
        kind: TrackKind;
        rtcSessionId: string;
        trackName: string;
      }[] = [];

      for (const target of targets) {
        if (target.userId === userId) continue;

        const peer = meet.participants.get(target.userId);
        if (!peer?.rtcSessionId) continue;

        const kinds = target.kinds ?? (Object.keys(peer.tracks) as TrackKind[]);

        for (const kind of kinds) {
          const track = peer.tracks[kind];
          if (!track) continue;

          wanted.push({
            userId: target.userId,
            kind,
            rtcSessionId: peer.rtcSessionId,
            trackName: track.trackName,
          });
        }
      }

      if (wanted.length === 0) {
        return callback?.({ success: true, subscribed: [], failed: [] });
      }

      // TODO: per-rtcSessionId queue; for subscribe the lock must stay held
      // until the matching meet:renegotiate finishes.
      const res = await cfRtc.addTracks(me.rtcSessionId, {
        tracks: wanted.map((w) => ({
          location: "remote",
          sessionId: w.rtcSessionId,
          trackName: w.trackName,
        })),
      });

      if (res.errorCode) {
        throw new AppError(res.errorDescription ?? "Subscribe failed", 502);
      }

      const subscribed: { userId: string; kind: TrackKind; mid: string }[] = [];
      const failed: { userId: string; kind: TrackKind; errorCode: string }[] = [];
      const results = res.tracks ?? [];

      for (const [i, w] of wanted.entries()) {
        const byId = results.find(
          (r) => r.sessionId === w.rtcSessionId && r.trackName === w.trackName,
        );

        // fallback: same position in the request, and the name matches
        const byOrder = results[i];
        const result =
          byId ??
          (byOrder && !byOrder.sessionId && byOrder.trackName === w.trackName
            ? byOrder
            : undefined);

        if (!result || result.errorCode || !result.mid) {
          failed.push({
            userId: w.userId,
            kind: w.kind,
            errorCode: result?.errorCode ?? "no_result",
          });
          continue;
        }

        subscribed.push({ userId: w.userId, kind: w.kind, mid: result.mid });
      }

      callback?.({
        success: subscribed.length > 0,
        // true: the client must apply `description` (an offer), then reply
        // with meet:renegotiate carrying its answer
        requiresRenegotiation: res.requiresImmediateRenegotiation ?? false,
        description: res.sessionDescription,
        subscribed,
        failed,
      });
    }),
  );

  socket.on(
    "meet:renegotiate",
    catchSocketAsync(async (data, callback) => {
      const { meetId, description } = validateSocketData(
        meetRenegotiateSchema,
        data,
      );
      const { me } = await requireMe(meetId, socket.data.user.id);

      if (!me.rtcSessionId) {
        throw new AppError("Your media session is not ready yet", 400);
      }

      await cfRtc.renegotiate(me.rtcSessionId, description);

      callback?.({ success: true });
    }),
  );

  socket.on(
    "meet:close",
    catchSocketAsync(async (data, callback) => {
      const { meetId, kinds } = validateSocketData(meetCloseSchema, data);
      const { id: userId } = socket.data.user;

      const { me } = await requireMe(meetId, userId);

      if (!me.rtcSessionId) {
        throw new AppError("Your media session is not ready yet", 400);
      }
      const { rtcSessionId } = me;

      const toClose = (kinds ?? (Object.keys(me.tracks) as TrackKind[])).filter(
        (kind) => me.tracks[kind],
      );

      if (toClose.length === 0) {
        return callback?.({ success: true, closed: [] });
      }

      const mids = toClose.map((kind) => me.tracks[kind]!.mid);

      // Close on Cloudflare first; if this throws, memory still matches reality
      await withRetry("closeTracks", () => cfRtc.closeTracks(rtcSessionId, mids));

      for (const kind of toClose) {
        await meetRegistry.removeTrack(meetId, userId, kind);
      }

      socket.to(meetRoom(meetId)).emit("meet:new:close", {
        meetId,
        userId,
        kinds: toClose,
      });

      callback?.({ success: true, closed: toClose });
    }),
  );

  socket.on(
    "meet:connected",
    catchSocketAsync(async (data, callback) => {
      const { meetId, conversationId } = validateSocketData(leaveMeetSchema, data);
      const { id: userId } = socket.data.user;

      await requireMeet(meetId, conversationId);
      await requireMe(meetId, userId);

      await meetRegistry.updateParticipant(meetId, userId, { status: "connected" });

      callback?.({ success: true });
    }),
  );

  socket.on(
    "meet:rejoin",
    catchSocketAsync(async (data, callback) => {
      const { meetId, conversationId } = validateSocketData(leaveMeetSchema, data);
      const { id: userId } = socket.data.user;

      const meet = await meetRegistry.getMeet(meetId);
      if (!meet) return callback?.({ success: false, reason: "meet_not_found" });

      await requireMeet(meetId, conversationId);

      if (!meet.participants.has(userId)) {
        return callback?.({ success: false, reason: "not_a_participant" });
      }

      socket.join(meetRoom(meetId));

      const roster = await buildRoster(meetId);

      socket.to(meetRoom(meetId)).emit("meet:new:roster", roster);
      callback?.({ success: true, data: roster });
    }),
  );

  socket.on(
    "meet:invite",
    catchSocketAsync(async (data, callback) => {
      const { meetId, conversationId, targetUserId } = validateSocketData(
        inviteMeetSchema,
        data,
      );
      const { id: userId } = socket.data.user;

      const meet = await requireMeet(meetId, conversationId);
      await requireMe(meetId, userId);

      if (
        meet.authorizedUsers.has(targetUserId) ||
        meet.invitedUsers.has(targetUserId)
      ) {
        throw new AppError(
          "User is already authorized or invited to join this conference room",
          400,
        );
      }

      await meetService.inviteNewUser(meetId, targetUserId);
      await meetRegistry.addInvitedUser(meetId, targetUserId);

      // TODO: notify user:${targetUserId} once the invite event name is decided
      callback?.({ success: true });
    }),
  );

  socket.on(
    "meet:leave",
    catchSocketAsync(async (data, callback) => {
      const { meetId, conversationId } = validateSocketData(leaveMeetSchema, data);
      await handleLeave(socket, meetId, conversationId, callback);
    }),
  );

  // TODO: data channel room for in-meet messaging
  socket.on(
    "meet:send",
    catchSocketAsync(async (data, callback) => {}),
  );
}