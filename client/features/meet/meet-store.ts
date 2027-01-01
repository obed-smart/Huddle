import { create } from "zustand";

/** One remote person in the meet. The local participant is not here: their
    stream and flags live at the top level so toggles are a single write. */
export type MeetParticipant = {
  id: string;
  name: string;
  avatar: string | null;
  stream: MediaStream | null;
  micOn: boolean;
  camOn: boolean;
};

/** A reaction in flight: it floats up from the controls and removes itself. */
export type MeetReaction = { id: string; emoji: string; by: string };

type Panel = "none" | "people" | "chat";

type MeetState = {
  /** A meeting is open (the overlay is mounted). The meet runs as a global
      overlay, not a route, so it survives navigating around the app. */
  active: boolean;
  /** Tucked into a floating pill so the rest of the app is usable; the media
      keeps running. */
  minimized: boolean;
  /** The meeting id, null until an instant meeting is created on join. */
  meetId: string | null;
  conversationId: string;
  /** The lobby is the pre-join screen; joined is the live room. */
  phase: "lobby" | "joined";
  title: string;
  mic: boolean;
  cam: boolean;
  sharing: boolean;
  panel: Panel;
  /** A participant tapped to fill the stage, or null for the default pick. */
  pinnedId: string | null;
  /** Epoch ms we joined the room, for the header timer. */
  joinedAt: number | null;
  /** The user id that created the meeting, so only they see End meeting. */
  ownerId: string | null;
  local: MediaStream | null;
  remotes: MeetParticipant[];
  reactions: MeetReaction[];
  /** Open a meeting: join an existing one (meetId given) or start an instant one
      (no meetId; it is created when the creator joins). */
  open: (args: { conversationId: string; meetId?: string | null; title?: string }) => void;
  setMeetId: (meetId: string) => void;
  minimize: () => void;
  restore: () => void;
  setTitle: (title: string) => void;
  setOwner: (ownerId: string | null) => void;
  join: () => void;
  setLocal: (stream: MediaStream | null) => void;
  setMic: (on: boolean) => void;
  setCam: (on: boolean) => void;
  setSharing: (on: boolean) => void;
  togglePanel: (panel: Exclude<Panel, "none">) => void;
  setPanel: (panel: Panel) => void;
  setPinned: (id: string | null) => void;
  upsertRemote: (p: MeetParticipant) => void;
  removeRemote: (id: string) => void;
  react: (emoji: string, by?: string) => void;
  dropReaction: (id: string) => void;
  reset: () => void;
};

const base = {
  active: false,
  minimized: false,
  meetId: null as string | null,
  conversationId: "",
  phase: "lobby" as const,
  title: "Meeting",
  mic: true,
  cam: true,
  sharing: false,
  panel: "none" as Panel,
  pinnedId: null,
  joinedAt: null,
  ownerId: null,
  local: null,
  remotes: [] as MeetParticipant[],
  reactions: [] as MeetReaction[],
};

export const useMeet = create<MeetState>((set) => ({
  ...base,
  open: ({ conversationId, meetId = null, title }) =>
    set({ ...base, active: true, conversationId, meetId, title: title || "Meeting" }),
  setMeetId: (meetId) => set({ meetId }),
  minimize: () => set({ minimized: true }),
  restore: () => set({ minimized: false }),
  setTitle: (title) => set({ title }),
  setOwner: (ownerId) => set({ ownerId }),
  join: () => set({ phase: "joined", joinedAt: Date.now() }),
  setLocal: (local) => set({ local }),
  setMic: (mic) => set({ mic }),
  setCam: (cam) => set({ cam }),
  setSharing: (sharing) => set({ sharing }),
  togglePanel: (panel) => set((s) => ({ panel: s.panel === panel ? "none" : panel })),
  setPanel: (panel) => set({ panel }),
  setPinned: (pinnedId) => set({ pinnedId }),
  upsertRemote: (p) =>
    set((s) => ({ remotes: [...s.remotes.filter((r) => r.id !== p.id), p] })),
  removeRemote: (id) =>
    set((s) => ({ remotes: s.remotes.filter((r) => r.id !== id), pinnedId: s.pinnedId === id ? null : s.pinnedId })),
  react: (emoji, by = "You") =>
    set((s) => ({ reactions: [...s.reactions, { id: `${Date.now()}-${Math.random()}`, emoji, by }] })),
  dropReaction: (id) => set((s) => ({ reactions: s.reactions.filter((r) => r.id !== id) })),
  reset: () => set(base),
}));
