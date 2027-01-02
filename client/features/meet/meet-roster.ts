import { useMeet, type MeetParticipant } from "./meet-store";
import type { MeetParticipantDto } from "./signaling/types";

/** Names and avatars for the meet's remote participants, by sessionId, so a tile
    can be labelled before (or without) their media. */
const names = new Map<string, { name: string; avatar: string | null }>();

/** Fold a roster (from the join ack or a single join) into the store: record
    names and show everyone but ourselves, each with an avatar until media
    arrives. */
export function applyRoster(ps: MeetParticipantDto[], mySid: string) {
  for (const p of ps) {
    if (!p?.sessionId || p.sessionId === mySid) continue;
    names.set(p.sessionId, { name: p.name, avatar: p.avatarUrl ?? null });
    putRemote(p.sessionId, {});
  }
}

/** Merge a change into a remote participant, keeping their existing stream. */
export function putRemote(sessionId: string, patch: Partial<MeetParticipant>) {
  const prev = useMeet.getState().remotes.find((r) => r.id === sessionId);
  const known = names.get(sessionId);
  useMeet.getState().upsertRemote({
    id: sessionId,
    name: patch.name ?? prev?.name ?? known?.name ?? "",
    avatar: patch.avatar ?? prev?.avatar ?? known?.avatar ?? null,
    stream: patch.stream !== undefined ? patch.stream : prev?.stream ?? null,
    micOn: patch.micOn ?? prev?.micOn ?? true,
    camOn: patch.camOn ?? prev?.camOn ?? false,
  });
}

export function dropRemote(sessionId: string) {
  names.delete(sessionId);
  useMeet.getState().removeRemote(sessionId);
}

export function clearRoster() {
  names.clear();
}
