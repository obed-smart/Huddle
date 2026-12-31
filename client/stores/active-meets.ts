import { create } from "zustand";

import { fetchActiveMeets, type Meet } from "@/lib/api/meet";

type Status = "idle" | "loading" | "ready" | "error";

type ActiveMeetsState = {
  /** The meetings running (or scheduled) in the user's conversations that they
      can join and are not already in. The authoritative list comes from
      GET /meet/active on every socket connect; meet:active / meet:new:ended keep
      it live in between. */
  items: Meet[];
  status: Status;
  load: () => Promise<void>;
  /** A meeting just started (meet:active): add it so the Meet panel and the
      in-chat bar appear at once. */
  upsert: (meet: Meet) => void;
  /** A meeting ended (meet:new:ended): drop it. */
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
