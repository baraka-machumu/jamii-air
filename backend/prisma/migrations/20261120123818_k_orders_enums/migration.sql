-- Increment K, stages K6c–K6f (BRS §8.14, BR-SH-07…19; design 11): the enum values the cart, orders,
-- payments and delivery need, on their own as k_products_enums: a value added by ALTER TYPE ... ADD VALUE
-- cannot be used in the same transaction, and k_orders's procedures use them.

-- AlterEnum
ALTER TYPE "moderation_action_type" ADD VALUE 'RESOLVE_PAYMENT';
ALTER TYPE "moderation_action_type" ADD VALUE 'DECIDE_ORDER_PROBLEM';
ALTER TYPE "moderation_action_type" ADD VALUE 'RECORD_REFUND';
ALTER TYPE "moderation_action_type" ADD VALUE 'UNLOCK_HANDOVER';

-- AlterEnum
ALTER TYPE "notification_type" ADD VALUE 'ORDER_PAID';
ALTER TYPE "notification_type" ADD VALUE 'PAYMENT_RECEIVED';
ALTER TYPE "notification_type" ADD VALUE 'ORDER_READY';
ALTER TYPE "notification_type" ADD VALUE 'ORDER_SENT';
ALTER TYPE "notification_type" ADD VALUE 'ORDER_DELIVERED';
ALTER TYPE "notification_type" ADD VALUE 'ORDER_COMPLETED';
ALTER TYPE "notification_type" ADD VALUE 'ORDER_CANCELLED';
ALTER TYPE "notification_type" ADD VALUE 'ORDER_PROBLEM';
ALTER TYPE "notification_type" ADD VALUE 'REFUND_OWED';
ALTER TYPE "notification_type" ADD VALUE 'AGENT_INVITED';
ALTER TYPE "notification_type" ADD VALUE 'DELIVERY_ASSIGNED';
ALTER TYPE "notification_type" ADD VALUE 'DELIVERY_FAILED';
ALTER TYPE "notification_type" ADD VALUE 'HANDOVER_LOCKED';
