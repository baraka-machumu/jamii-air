// The chat on screen, if any (App Flow §16.7): its new messages are read at once, and its pushes are
// not toasted. On its own, so the push handler can read it without loading the chat machinery.
import { create } from 'zustand';

export const useOpenChat = create<{ conversationId: string | null }>(() => ({ conversationId: null }));
