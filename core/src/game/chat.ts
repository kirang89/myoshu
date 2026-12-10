// A game's chat between its players, as OGS keeps it: each line said at a move, the move the
// person was looking at when they said it, so a line can be read beside the position it's about.

export interface ChatMessage {
  /** OGS's id for the line, to tell lines apart when the log is sent again. */
  readonly id: string;
  readonly playerId: number;
  readonly name: string;
  readonly text: string;
  /** The move the board showed when it was said; 0 before the first move. */
  readonly move: number;
  /** When it was said, ms since the epoch. */
  readonly time: number;
}

/** Adds a line to a conversation in time order, once: a line already there (by id) is left as it is. */
export function withMessage(chat: ReadonlyArray<ChatMessage>, message: ChatMessage): ReadonlyArray<ChatMessage> {
  if (chat.some(m => m.id === message.id)) {
    return chat;
  }
  const at = chat.findLastIndex(m => m.time <= message.time) + 1;
  return [...chat.slice(0, at), message, ...chat.slice(at)];
}
