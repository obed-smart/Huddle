import { create } from "zustand";

import { fetchActiveMeets, type Meet } from "@/lib/api/meet";

type Status = "idle" | "loading" | "ready" | "error";

type ActiveMeetsState = {
  /** The meetings running (or scheduled) in the user's conversations that they
      can join and are not already in. Refetched on every socket connect, which
      is the source of truth; there is no live start event. */
  items: Meet[];
  status: Status;
  load: () => Promise<void>;
  /** A meeting started (or came back): add or update it, so the Meet tab and the
      in-chat banner appear live without a refetch. */
  upsert: (meet: Meet) => void;
  /** A meeting ended: drop it. */
  remove: (meetId: string) => void;
  /** A meeting for this conversation, if one is live to join. */
  forConversation: (conversationId: string) => Meet | undefined;
};

export const useActiveMeets = create<ActiveMeetsState>((set, get) => ({
  items: [],
  status: "idle",
  load: async () => {
    if (get().status !== "loading") set({ status: "loading" });
    try {
      const items = await fetchActiveMeets();
      set({ items: Array.isArray(items) ? items : [], status: "ready" });
    } catch {
      set({ status: "error" });
    }
  },
  upsert: (meet) =>
    set((s) => ({ items: [...s.items.filter((m) => m.meetId !== meet.meetId), meet] })),
  remove: (meetId) => set((s) => ({ items: s.items.filter((m) => m.meetId !== meetId) })),
  forConversation: (conversationId) =>
    get().items.find((m) => m.conversationId === conversationId && !m.scheduledFor),
}));
