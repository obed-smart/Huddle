/** Every meet signaling event in one place. The backend owns these strings.
    Meet is a mesh: each participant holds a direct peer connection to every
    other, keyed by sessionId. The newcomer offers to everyone already in the
    room; they answer. Join returns your sessionId and the roster. */
export const MEET_EVENTS = {
  // client to backend (with ack)
  join: "meet:join",
  offer: "meet:offer",
  answer: "meet:answer",
  ice: "meet:ice-candidate",
  leave: "meet:leave",

  // backend to client (listen)
  newJoin: "meet:new:join",
  newOffer: "meet:new:offer",
  newAnswer: "meet:new:answer",
  newIce: "meet:new:ice-candidate",
  newLeave: "meet:new:leave",
  /** Sent only once the backend grows an end handler; harmless until then. */
  newEnded: "meet:new:ended",
} as const;
