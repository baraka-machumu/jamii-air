// How every status the portal shows reads, and how it is toned. Kept out of the badge component
// so screens can use the words in a sentence without importing a component.
//
// Status is carried by the text, not the colour: the dashboard's palette check (Plan 4.3
// decisions) settled that Jamii terracotta, danger and warning are too close together to tell
// apart as a categorical set. The tint only groups rows at a glance.

/**
 * Nothing to do, something to do, someone is on it, something stopped, or something done. The
 * report pills follow Design Brief 13: Open amber, Reviewing blue, Resolved green, Dismissed grey.
 */
export type Tone = 'neutral' | 'attention' | 'progress' | 'stopped' | 'done';

const STATUSES: Record<string, { label: string; tone: Tone }> = {
  // Reports (App Flow §15.4)
  OPEN: { label: 'Open', tone: 'attention' },
  REVIEWING: { label: 'Reviewing', tone: 'progress' },
  RESOLVED: { label: 'Resolved', tone: 'done' },
  DISMISSED: { label: 'Dismissed', tone: 'neutral' },
  // Users (App Flow §15.5)
  ACTIVE: { label: 'Active', tone: 'done' },
  SUSPENDED: { label: 'Suspended', tone: 'stopped' },
  PENDING_DELETION: { label: 'Deletion requested', tone: 'attention' },
  // Posts and comments
  PUBLISHED: { label: 'Published', tone: 'done' },
  PROCESSING: { label: 'Processing', tone: 'progress' },
  FAILED: { label: 'Failed', tone: 'stopped' },
  HIDDEN: { label: 'Hidden', tone: 'stopped' },
  DELETED: { label: 'Deleted', tone: 'neutral' },
  // Udaku rooms (App Flow §16.11)
  CLOSED: { label: 'Closed', tone: 'stopped' },
  // Seller applications (App Flow §16.11)
  PENDING: { label: 'Pending', tone: 'attention' },
  APPROVED: { label: 'Approved', tone: 'done' },
  REJECTED: { label: 'Rejected', tone: 'neutral' },
  // Products (App Flow §16.11, K6b)
  ON_SALE: { label: 'On sale', tone: 'done' },
  PAUSED: { label: 'Paused by the seller', tone: 'neutral' },
  // Orders (design §6.1, K6 P4)
  AWAITING_PAYMENT: { label: 'Waiting for payment', tone: 'neutral' },
  PAID: { label: 'Paid', tone: 'progress' },
  READY_FOR_PICKUP: { label: 'Ready for pick-up', tone: 'progress' },
  SENT: { label: 'On the way', tone: 'progress' },
  DELIVERED: { label: 'Delivered', tone: 'done' },
  COMPLETED: { label: 'Completed', tone: 'done' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
  PROBLEM_RAISED: { label: 'Problem raised', tone: 'attention' },
  REFUNDED: { label: 'Refunded', tone: 'done' },
  // An order's flags
  REFUND_OWED: { label: 'Refund owed', tone: 'attention' },
  DOUBLE_PAID: { label: 'Paid twice', tone: 'attention' },
  HANDOVER_LOCKED: { label: 'Handover locked', tone: 'stopped' },
  // Payment attempts (design §6.3), prefixed: their words differ from an order's
  PAY_CREATED: { label: 'Starting', tone: 'neutral' },
  PAY_SENT: { label: 'Waiting for the buyer', tone: 'progress' },
  PAY_PENDING_CONFIRMATION: { label: 'Network confirming', tone: 'progress' },
  PAY_SUCCEEDED: { label: 'Paid', tone: 'done' },
  PAY_FAILED: { label: 'Didn’t go through', tone: 'neutral' },
  PAY_EXPIRED: { label: 'Timed out', tone: 'neutral' },
  PAY_SUPERSEDED: { label: 'Replaced by a newer one', tone: 'neutral' },
  PAY_HELD: { label: 'Held for review', tone: 'attention' },
  // Bills (design §6.2)
  BILL_PENDING: { label: 'Being issued', tone: 'progress' },
  BILL_ISSUED: { label: 'Issued', tone: 'progress' },
  BILL_PAID: { label: 'Paid', tone: 'done' },
  BILL_FAILED: { label: 'Couldn’t be issued', tone: 'stopped' },
  BILL_CANCELLED: { label: 'Cancelled', tone: 'neutral' },
  // Deliveries (design §9.2)
  DELIVERY_UNASSIGNED: { label: 'No agent yet', tone: 'attention' },
  DELIVERY_ASSIGNED: { label: 'Agent assigned', tone: 'progress' },
  DELIVERY_COLLECTED: { label: 'Collected', tone: 'progress' },
  DELIVERY_ON_THE_WAY: { label: 'On the way', tone: 'progress' },
  DELIVERY_DELIVERED: { label: 'Delivered', tone: 'done' },
  DELIVERY_FAILED: { label: 'Couldn’t deliver', tone: 'stopped' },
  // Callbacks and status answers (integration §4.6)
  RESULT_APPLIED: { label: 'Applied', tone: 'done' },
  RESULT_NO_CHANGE: { label: 'No change', tone: 'neutral' },
  RESULT_HELD: { label: 'Held', tone: 'attention' },
  RESULT_UNMATCHED: { label: 'No bill of ours', tone: 'stopped' },
  // Invite codes (App Flow §15.6)
  USED_UP: { label: 'Used up', tone: 'neutral' },
  EXPIRED: { label: 'Expired', tone: 'neutral' },
  REVOKED: { label: 'Revoked', tone: 'neutral' },
  // Admin accounts (App Flow §15.8)
  DISABLED: { label: 'Disabled', tone: 'neutral' },
};

/**
 * An unknown status is shown as it came rather than hidden: a status the portal does not know
 * about is exactly what a moderator needs to see.
 */
export const statusLabel = (status: string): string => STATUSES[status]?.label ?? status;

export const statusTone = (status: string): Tone => STATUSES[status]?.tone ?? 'neutral';
