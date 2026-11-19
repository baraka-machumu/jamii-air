// Localised push text (TRD NT-03, App Flow §9). English and Swahili; the device's app language
// wins over the account setting so a shared phone shows what its user reads.

export type NotificationType = 'FOLLOW' | 'LIKE' | 'COMMENT' | 'REPLY' | 'FOLLOW_REQUEST' | 'FOLLOW_ACCEPTED'
  | 'SELLER_APPROVED' | 'SELLER_REJECTED';
type Lang = 'en' | 'sw';

const TEXT: Record<Lang, Record<NotificationType, (username: string) => string>> = {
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
  },
};

export function pushLanguage(deviceLocale: string | null, accountLocale: string | null): Lang {
  const locale = (deviceLocale || accountLocale || 'en').toLowerCase();
  return locale.startsWith('sw') ? 'sw' : 'en';
}

export function pushText(type: NotificationType, username: string, lang: Lang): { title: string; body: string } {
  return { title: 'Kidili', body: TEXT[lang][type](username) };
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
