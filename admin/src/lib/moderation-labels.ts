// What a logged action reads as. The moderation history and the audit log show the same words for
// the same action, so a moderator does not have to learn two vocabularies.

/** Moderation actions (`moderation_action_type`), as the history and the audit log read them. */
export const MODERATION_ACTIONS = [
  'HIDE_POST', 'UNHIDE_POST', 'HIDE_COMMENT', 'UNHIDE_COMMENT',
  'SUSPEND_USER', 'REINSTATE_USER', 'REVOKE_USER_SESSIONS', 'SET_USER_PASSWORD',
  'RESOLVE_REPORT', 'DISMISS_REPORT', 'REMOVE_STORY', 'REMOVE_MESSAGE',
  'HIDE_ROOM_POST', 'UNHIDE_ROOM_POST', 'CLOSE_ROOM', 'REOPEN_ROOM', 'VERIFY_ROOM', 'UNVERIFY_ROOM', 'VERIFY_USER', 'UNVERIFY_USER',
  'APPROVE_SELLER', 'REJECT_SELLER', 'SUSPEND_SELLER', 'REINSTATE_SELLER', 'HIDE_PRODUCT', 'UNHIDE_PRODUCT',
  'RESOLVE_PAYMENT', 'DECIDE_ORDER_PROBLEM', 'RECORD_REFUND', 'UNLOCK_HANDOVER',
] as const;

/** What the admin side writes through `fn__admin_audit`. */
export const ADMIN_ACTIONS = [
  'ADMIN_BOOTSTRAPPED', 'ADMIN_CREATED', 'ADMIN_UPDATED',
  'INVITE_CREATED', 'INVITE_REVOKED',
  'PASSWORD_CHANGED', 'PASSWORD_SET', 'TOTP_ENABLED', 'TOTP_RESET',
  'SELLER_ID_VIEWED', 'ORDER_LOCATIONS_VIEWED', 'PAYMENT_SETTINGS_CHANGED',
] as const;

const ACTIONS: Record<string, string> = {
  HIDE_POST: 'Hid a post',
  UNHIDE_POST: 'Restored a post',
  HIDE_COMMENT: 'Hid a comment',
  UNHIDE_COMMENT: 'Restored a comment',
  SUSPEND_USER: 'Suspended the account',
  REINSTATE_USER: 'Reinstated the account',
  REVOKE_USER_SESSIONS: 'Signed the account out everywhere',
  SET_USER_PASSWORD: 'Set a new password for the account',
  RESOLVE_REPORT: 'Resolved a report',
  DISMISS_REPORT: 'Dismissed a report',
  REMOVE_STORY: 'Removed a story',
  REMOVE_MESSAGE: 'Removed a message',
  HIDE_ROOM_POST: 'Hid a room post',
  UNHIDE_ROOM_POST: 'Restored a room post',
  CLOSE_ROOM: 'Closed the room',
  REOPEN_ROOM: 'Reopened the room',
  VERIFY_ROOM: 'Verified the room',
  UNVERIFY_ROOM: 'Removed the room’s verified mark',
  VERIFY_USER: 'Verified the account',
  UNVERIFY_USER: 'Removed the account’s verified mark',
  APPROVE_SELLER: 'Approved a seller application',
  REJECT_SELLER: 'Rejected a seller application',
  SUSPEND_SELLER: 'Suspended the seller',
  REINSTATE_SELLER: 'Let the seller sell again',
  HIDE_PRODUCT: 'Hid a product',
  UNHIDE_PRODUCT: 'Put a product back on sale',
  SELLER_ID_VIEWED: 'Looked at a seller’s ID photo',
  RESOLVE_PAYMENT: 'Resolved a held payment',
  DECIDE_ORDER_PROBLEM: 'Decided a problem on an order',
  RECORD_REFUND: 'Recorded a seller’s refund',
  UNLOCK_HANDOVER: 'Unlocked an order’s handover',
  ORDER_LOCATIONS_VIEWED: 'Looked at a delivery’s location trail',
  INVITE_CREATED: 'Created an invite code',
  INVITE_REVOKED: 'Revoked an invite code',
  ADMIN_BOOTSTRAPPED: 'Created the first super-admin',
  ADMIN_CREATED: 'Added an admin',
  ADMIN_UPDATED: 'Changed an admin',
  PASSWORD_CHANGED: 'Changed their own password',
  PASSWORD_SET: 'Set another admin’s password',
  TOTP_ENABLED: 'Set up their own 2FA',
  TOTP_RESET: 'Reset an admin’s 2FA',
  PAYMENT_SETTINGS_CHANGED: 'Changed the payment settings',
};

/** An action the portal has no words for is shown unpicked rather than hidden. */
export const actionLabel = (action: string): string =>
  ACTIONS[action] ?? action.toLowerCase().replace(/_/g, ' ');

/** A timestamp a moderator can quote in a note: "15 Oct 2026, 14:05". */
export function when(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}
