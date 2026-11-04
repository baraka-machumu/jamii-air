-- Increment K, stage K6a (BRS §6.3, BR-SH-02/03, NFR-11): the enum values sellers need, on their
-- own as k_rooms_enums: a value added by ALTER TYPE ... ADD VALUE cannot be used in the same
-- transaction, and k_sellers's procedures use them.

-- AlterEnum
ALTER TYPE "media_purpose" ADD VALUE 'SELLER_ID';

-- AlterEnum
ALTER TYPE "moderation_action_type" ADD VALUE 'APPROVE_SELLER';
ALTER TYPE "moderation_action_type" ADD VALUE 'REJECT_SELLER';
ALTER TYPE "moderation_action_type" ADD VALUE 'SUSPEND_SELLER';
ALTER TYPE "moderation_action_type" ADD VALUE 'REINSTATE_SELLER';

-- AlterEnum
ALTER TYPE "notification_type" ADD VALUE 'SELLER_APPROVED';
ALTER TYPE "notification_type" ADD VALUE 'SELLER_REJECTED';
