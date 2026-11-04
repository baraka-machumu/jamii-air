import { Injectable } from '@nestjs/common';
import { answerMessageRequest } from '../../generated/prisma/sql/answerMessageRequest.js';
import { deleteMessage } from '../../generated/prisma/sql/deleteMessage.js';
import { getChatCounts } from '../../generated/prisma/sql/getChatCounts.js';
import { getConversations } from '../../generated/prisma/sql/getConversations.js';
import { getConversationWith } from '../../generated/prisma/sql/getConversationWith.js';
import { getMessagePush } from '../../generated/prisma/sql/getMessagePush.js';
import { getMessages } from '../../generated/prisma/sql/getMessages.js';
import { markConversationRead } from '../../generated/prisma/sql/markConversationRead.js';
import { markMessagesDelivered } from '../../generated/prisma/sql/markMessagesDelivered.js';
import { sendMessage } from '../../generated/prisma/sql/sendMessage.js';
import { updateConversation } from '../../generated/prisma/sql/updateConversation.js';
import type { Cursor } from '../../common/pagination/cursor.js';
import { ProcedureRunner } from './procedure-runner.js';

export type ConversationRow = getConversations.Result;
export type ChatHeadRow = getConversationWith.Result;
export type MessageRow = getMessages.Result;
export type MessagePushRow = getMessagePush.Result;

export interface SendArgs {
  recipientId: string;
  clientId: string;
  kind: string;
  body: string | null;
  mediaId: string | null;
  postId: string | null;
  storyId: string | null;
}

/** One-to-one chat (Schema §25, Kidili K5). */
@Injectable()
export class ChatProcedures {
  constructor(private readonly db: ProcedureRunner) {}

  async send(senderId: string, a: SendArgs) {
    const row = await this.db.one('fn_send_message', sendMessage(senderId, a.recipientId, a.clientId, a.kind, a.body, a.mediaId, a.postId, a.storyId));
    return {
      messageId: row.message_id!, conversationId: row.conversation_id!, replayed: row.replayed ?? false,
      recipientState: row.recipient_state!, recipientMuted: row.recipient_muted ?? false, mediaToProcess: row.media_to_process ?? [],
    };
  }

  list(viewerId: string, filter: string, cursor: Cursor | undefined, limit: number): Promise<ConversationRow[]> {
    return this.db.rows('fn_get_conversations', getConversations(viewerId, filter, cursor?.time ?? null, cursor?.id ?? null, limit));
  }

  head(viewerId: string, otherId: string | null, conversationId: string | null): Promise<ChatHeadRow> {
    return this.db.one('fn_get_conversation_with', getConversationWith(viewerId, otherId, conversationId));
  }

  messages(viewerId: string, conversationId: string, beforeId: string | null, limit: number): Promise<MessageRow[]> {
    return this.db.rows('fn_get_messages', getMessages(viewerId, conversationId, beforeId, limit));
  }

  async read(viewerId: string, conversationId: string, upTo: string | null) {
    const row = await this.db.one('fn_mark_conversation_read', markConversationRead(viewerId, conversationId, upTo));
    return { otherId: row.other_id!, readUpTo: row.read_up_to, myState: row.my_state!, changed: row.changed ?? false };
  }

  async delivered(viewerId: string) {
    const rows = await this.db.rows('fn_mark_messages_delivered', markMessagesDelivered(viewerId));
    return rows.map((r) => ({ conversationId: r.conversation_id!, otherId: r.other_id!, deliveredUpTo: r.delivered_up_to! }));
  }

  async answer(viewerId: string, conversationId: string, accept: boolean) {
    const row = await this.db.one('fn_answer_message_request', answerMessageRequest(viewerId, conversationId, accept));
    return { otherId: row.other_id!, state: row.state!, changed: row.changed ?? false };
  }

  async deleteMessage(viewerId: string, messageId: string) {
    const row = await this.db.one('fn_delete_message', deleteMessage(viewerId, messageId));
    return { conversationId: row.conversation_id!, otherId: row.other_id!, changed: row.changed ?? false };
  }

  async update(viewerId: string, conversationId: string, muted: boolean | null, clear: boolean | null) {
    const row = await this.db.one('fn_update_conversation', updateConversation(viewerId, conversationId, muted, clear));
    return { muted: row.muted ?? false };
  }

  async counts(viewerId: string) {
    const row = await this.db.one('fn_get_chat_counts', getChatCounts(viewerId));
    return { unreadChats: row.unread_chats ?? 0, requests: row.requests ?? 0 };
  }

  pushPayload(messageId: string): Promise<MessagePushRow[]> {
    return this.db.rows('fn_get_message_push', getMessagePush(messageId));
  }
}
