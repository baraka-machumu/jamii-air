// Localised push text (TRD NT-03, App Flow §9). English and Swahili; the device's app language
// wins over the account setting so a shared phone shows what its user reads.

export type NotificationType = 'FOLLOW' | 'LIKE' | 'COMMENT' | 'REPLY' | 'FOLLOW_REQUEST' | 'FOLLOW_ACCEPTED'
  | 'SELLER_APPROVED' | 'SELLER_REJECTED' | OrderNotificationType;
type Lang = 'en' | 'sw';

/** Shops orders and delivery (design §12): about an order, or (AGENT_INVITED) a shop. */
export type OrderNotificationType = 'ORDER_PAID' | 'PAYMENT_RECEIVED' | 'ORDER_READY' | 'ORDER_SENT' | 'ORDER_DELIVERED'
  | 'ORDER_COMPLETED' | 'ORDER_CANCELLED' | 'ORDER_PROBLEM' | 'REFUND_OWED' | 'AGENT_INVITED' | 'DELIVERY_ASSIGNED'
  | 'DELIVERY_FAILED' | 'HANDOVER_LOCKED';

/** What an order push names: the order's number and total, and the shop. */
export interface OrderContext {
  number: number | null;
  totalTzs: number | null;
  shopName: string | null;
}

type Text = (username: string, o: OrderContext) => string;

const tsh = (n: number | null) => `TSh ${(n ?? 0).toLocaleString('en-US')}`;

const TEXT: Record<Lang, Record<NotificationType, Text>> = {
  en: {
    LIKE: (u) => `${u} liked your post`,
    COMMENT: (u) => `${u} commented on your post`,
    REPLY: (u) => `${u} replied to your comment`,
    FOLLOW: (u) => `${u} started following you`,
    FOLLOW_REQUEST: (u) => `${u} asked to follow you`,
    FOLLOW_ACCEPTED: (u) => `${u} accepted your follow request`,
    // A seller decision is about your own application (BR-SH-03): no actor to name.
    SELLER_APPROVED: () => 'You can sell on Kidili now: your shop is approved',
    SELLER_REJECTED: () => 'Your seller application was not approved. See why in Apply to sell',
    ORDER_PAID: (_, o) => `New order #${o.number} — ${tsh(o.totalTzs)} paid`,
    PAYMENT_RECEIVED: (_, o) => `Payment received for order #${o.number}`,
    ORDER_READY: (_, o) => `Order #${o.number} is ready for pick-up at ${o.shopName ?? 'the shop'}`,
    ORDER_SENT: (_, o) => `Your order #${o.number} is on the way`,
    ORDER_DELIVERED: (_, o) => `Order #${o.number} delivered`,
    ORDER_COMPLETED: (_, o) => `Order #${o.number} is complete`,
    ORDER_CANCELLED: (_, o) => `${o.shopName ?? 'The shop'} cancelled order #${o.number}`,
    ORDER_PROBLEM: (_, o) => `A problem was raised on order #${o.number}`,
    REFUND_OWED: (_, o) => `Order #${o.number}: a refund is owed. See the order`,
    AGENT_INVITED: (u, o) => `${o.shopName ?? u} added you as a delivery agent`,
    DELIVERY_ASSIGNED: (_, o) => `Deliver order #${o.number}${o.shopName ? ` for ${o.shopName}` : ''}`,
    DELIVERY_FAILED: (_, o) => `Order #${o.number} couldn't be delivered`,
    HANDOVER_LOCKED: (_, o) => `Order #${o.number}: handover locked after 5 wrong codes`,
  },
  sw: {
    LIKE: (u) => `${u} amependa chapisho lako`,
    COMMENT: (u) => `${u} ametoa maoni kwenye chapisho lako`,
    REPLY: (u) => `${u} amejibu maoni yako`,
    FOLLOW: (u) => `${u} ameanza kukufuata`,
    FOLLOW_REQUEST: (u) => `${u} ameomba kukufuata`,
    FOLLOW_ACCEPTED: (u) => `${u} amekubali ombi lako la kumfuata`,
    SELLER_APPROVED: () => 'Sasa unaweza kuuza Kidili: duka lako limekubaliwa',
    SELLER_REJECTED: () => 'Ombi lako la kuuza halikukubaliwa. Ona sababu kwenye Omba kuuza',
    ORDER_PAID: (_, o) => `Oda mpya #${o.number} — ${tsh(o.totalTzs)} imelipwa`,
    PAYMENT_RECEIVED: (_, o) => `Malipo ya oda #${o.number} yamepokelewa`,
    ORDER_READY: (_, o) => `Oda #${o.number} iko tayari kuchukuliwa kwa ${o.shopName ?? 'duka'}`,
    ORDER_SENT: (_, o) => `Oda yako #${o.number} iko njiani`,
    ORDER_DELIVERED: (_, o) => `Oda #${o.number} imefikishwa`,
    ORDER_COMPLETED: (_, o) => `Oda #${o.number} imekamilika`,
    ORDER_CANCELLED: (_, o) => `${o.shopName ?? 'Duka'} limesitisha oda #${o.number}`,
    ORDER_PROBLEM: (_, o) => `Tatizo limeripotiwa kwenye oda #${o.number}`,
    REFUND_OWED: (_, o) => `Oda #${o.number}: kuna pesa za kurudisha. Angalia oda`,
    AGENT_INVITED: (u, o) => `${o.shopName ?? u} limekuongeza kama msafirishaji`,
    DELIVERY_ASSIGNED: (_, o) => `Safirisha oda #${o.number}${o.shopName ? ` ya ${o.shopName}` : ''}`,
    DELIVERY_FAILED: (_, o) => `Oda #${o.number} haikufikishwa`,
    HANDOVER_LOCKED: (_, o) => `Oda #${o.number}: makabidhiano yamefungwa baada ya namba zisizo sahihi mara 5`,
  },
};

export function pushLanguage(deviceLocale: string | null, accountLocale: string | null): Lang {
  const locale = (deviceLocale || accountLocale || 'en').toLowerCase();
  return locale.startsWith('sw') ? 'sw' : 'en';
}

const NO_ORDER: OrderContext = { number: null, totalTzs: null, shopName: null };

export function pushText(type: NotificationType, username: string, lang: Lang, order: OrderContext = NO_ORDER): { title: string; body: string } {
  return { title: 'Kidili', body: TEXT[lang][type](username, order) };
}

/**
 * A new post in an Udaku room (BR-UD-06): the room as the title, and what the host posted or a
 * word for it.
 */
export function roomPostPushText(p: { room: string; kind: string; body: string | null }, lang: Lang): { title: string; body: string } {
  const sw = lang === 'sw';
  const body = p.kind === 'POLL' ? `${sw ? 'Kura' : 'Poll'}: ${p.body ?? ''}`
    : p.body ?? (p.kind === 'VIDEO' ? (sw ? 'Ameweka video' : 'Posted a video') : p.kind === 'PHOTO' ? (sw ? 'Ameweka picha' : 'Posted a photo') : '');
  return { title: p.room, body };
}

/**
 * A chat push (BR-CH-02): the sender as the title and what they wrote, or a word for what they
 * sent. A request names the sender only: what a stranger wrote is not shown on the lock screen
 * before it is accepted (BR-CH-04).
 */
export function messagePushText(
  m: { sender: string; kind: string; body: string | null; isRequest: boolean }, lang: Lang,
): { title: string; body: string } {
  const sw = lang === 'sw';
  if (m.isRequest) return { title: 'Kidili', body: sw ? `${m.sender} amekutumia ombi la ujumbe` : `${m.sender} sent you a message request` };
  const body = m.kind === 'PHOTO' ? `${sw ? 'Ametuma picha' : 'Sent a photo'}${m.body ? `: ${m.body}` : ''}`
    : m.kind === 'POST' ? (sw ? 'Ameshiriki chapisho' : 'Shared a post')
      : m.kind === 'STORY_REPLY' ? `${sw ? 'Amejibu hadithi yako' : 'Replied to your story'}: ${m.body ?? ''}`
        : m.body ?? '';
  return { title: m.sender, body };
}
