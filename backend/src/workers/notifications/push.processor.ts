// Sends one notification as push (TRD NT-03, BR-NT-03): every device of the recipient, localised,
// IDs-only data. The payload procedure decides whether anything is still worth sending (already
// pushed or read, older than 24 h, block, target gone). Tokens Expo rejects are deleted at once
// (ticket) or after the receipt check (receipt).
import { Injectable, Logger } from '@nestjs/common';
import { ChatProcedures, type MessagePushRow } from '../../infrastructure/db-procedures/chat.procedures.js';
import { NotificationsProcedures, type PushRow } from '../../infrastructure/db-procedures/notifications.procedures.js';
import { RoomsProcedures, type RoomPushRow } from '../../infrastructure/db-procedures/rooms.procedures.js';
import { ExpoPushClient, type PushMessage } from '../../infrastructure/push/expo-push.client.js';
import type { PushTicket } from '../../infrastructure/queue/queue.module.js';
import { messagePushText, type NotificationType, pushLanguage, pushText, roomPostPushText } from './push-text.js';

/** Android notification channel the app creates at startup (task 3.10). */
export const ANDROID_CHANNEL = 'default';

export interface PushResult {
  result: 'SENT' | 'SKIPPED';
  /** Accepted tickets whose receipts are checked later. */
  tickets: PushTicket[];
}

@Injectable()
export class PushProcessor {
  private readonly logger = new Logger(PushProcessor.name);

  constructor(
    private readonly procedures: NotificationsProcedures,
    private readonly expo: ExpoPushClient,
    private readonly chat: ChatProcedures,
    private readonly rooms: RoomsProcedures,
  ) {}

  async push(notificationId: string): Promise<PushResult> {
    const devices = await this.procedures.getPushPayload(notificationId);
    if (devices.length === 0) return { result: 'SKIPPED', tickets: [] };

    const messages = devices.map((d) => this.message(notificationId, d));
    const tickets = await this.expo.send(messages); // throws on HTTP failure: the job retries
    await this.procedures.markPushed(notificationId);

    const accepted: PushTicket[] = [];
    const invalid: string[] = [];
    tickets.forEach((ticket, i) => {
      const token = messages[i].to;
      if (ticket.status === 'ok' && ticket.id) accepted.push({ id: ticket.id, token });
      else if (ticket.details?.error === 'DeviceNotRegistered') invalid.push(token);
      else this.logger.warn({ notificationId, error: ticket.details?.error, message: ticket.message }, 'push ticket error');
    });
    const deleted = await this.procedures.deleteDeviceTokens(invalid);
    this.logger.log({ notificationId, devices: messages.length, accepted: accepted.length, deleted }, 'push sent');
    return { result: 'SENT', tickets: accepted };
  }

  /**
   * A chat message (BR-CH-02): every device of the recipient, unless it has been read, deleted or
   * muted meanwhile (fn_get_message_push). A request says it is one, not what it says (BR-CH-04).
   */
  async pushMessage(messageId: string): Promise<PushResult> {
    const devices = await this.chat.pushPayload(messageId);
    if (devices.length === 0) return { result: 'SKIPPED', tickets: [] };
    const messages = devices.map((d) => this.chatMessage(d));
    const tickets = await this.expo.send(messages);
    const accepted: PushTicket[] = [];
    const invalid: string[] = [];
    tickets.forEach((ticket, i) => {
      const token = messages[i].to;
      if (ticket.status === 'ok' && ticket.id) accepted.push({ id: ticket.id, token });
      else if (ticket.details?.error === 'DeviceNotRegistered') invalid.push(token);
    });
    await this.procedures.deleteDeviceTokens(invalid);
    this.logger.log({ messageId, devices: messages.length, accepted: accepted.length }, 'chat push sent');
    return { result: 'SENT', tickets: accepted };
  }

  private chatMessage(d: MessagePushRow): PushMessage {
    const { title, body } = messagePushText(
      { sender: d.sender_username!, kind: d.kind!, body: d.body, isRequest: d.is_request ?? false },
      pushLanguage(d.device_locale, d.recipient_locale),
    );
    return {
      to: d.expo_push_token!, title, body, sound: 'default', priority: 'high', channelId: ANDROID_CHANNEL,
      data: { type: 'MESSAGE', conversationId: d.conversation_id!, username: d.sender_username! },
    };
  }

  /**
   * A new post in an Udaku room (BR-UD-06): the members fn_get_room_post_push picked — not muted,
   * not read yet, not pushed about this room in the last 10 minutes — one message per device.
   */
  async pushRoomPost(roomPostId: string): Promise<PushResult> {
    const devices = await this.rooms.pushPayload(roomPostId);
    if (devices.length === 0) return { result: 'SKIPPED', tickets: [] };
    const messages = devices.map((d) => this.roomMessage(d));
    const accepted: PushTicket[] = [];
    const invalid: string[] = [];
    // Expo takes at most 100 messages per request.
    for (let i = 0; i < messages.length; i += 100) {
      const batch = messages.slice(i, i + 100);
      const tickets = await this.expo.send(batch);
      tickets.forEach((ticket, j) => {
        const token = batch[j].to;
        if (ticket.status === 'ok' && ticket.id) accepted.push({ id: ticket.id, token });
        else if (ticket.details?.error === 'DeviceNotRegistered') invalid.push(token);
      });
    }
    await this.procedures.deleteDeviceTokens(invalid);
    this.logger.log({ roomPostId, devices: messages.length, accepted: accepted.length }, 'room push sent');
    return { result: 'SENT', tickets: accepted };
  }

  private roomMessage(d: RoomPushRow): PushMessage {
    const { title, body } = roomPostPushText(
      { room: d.room_name!, kind: d.kind!, body: d.body }, pushLanguage(d.device_locale, d.recipient_locale));
    return {
      to: d.expo_push_token!, title, body, sound: 'default', priority: 'high', channelId: ANDROID_CHANNEL,
      data: { type: 'ROOM_POST', roomId: d.room_id! },
    };
  }

  /** Receipt check: deletes tokens of devices that are no longer registered. */
  async checkReceipts(tickets: PushTicket[]): Promise<number> {
    const receipts = await this.expo.getReceipts(tickets.map((t) => t.id));
    const invalid: string[] = [];
    for (const ticket of tickets) {
      const receipt = receipts[ticket.id];
      if (!receipt || receipt.status === 'ok') continue; // missing = not ready or expired
      if (receipt.details?.error === 'DeviceNotRegistered') invalid.push(ticket.token);
      else this.logger.warn({ ticketId: ticket.id, error: receipt.details?.error, message: receipt.message }, 'push receipt error');
    }
    return this.procedures.deleteDeviceTokens(invalid);
  }

  private message(notificationId: string, d: PushRow): PushMessage {
    const type = d.type as NotificationType;
    const { title, body } = pushText(type, d.actor_username!, pushLanguage(d.device_locale, d.recipient_locale),
      { number: d.order_number, totalTzs: d.order_total_tzs, shopName: d.shop_name });
    const data: Record<string, string> = { notificationId, type, username: d.actor_username! };
    if (d.order_id) data.orderId = d.order_id;
    if (d.post_id) data.postId = d.post_id;
    if (d.comment_id) data.commentId = d.comment_id;
    return { to: d.expo_push_token!, title, body, data, sound: 'default', priority: 'high', channelId: ANDROID_CHANNEL };
  }
}
