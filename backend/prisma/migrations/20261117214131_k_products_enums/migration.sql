-- Increment K, stage K6b (BRS §6.3, BR-SH-04/15): the enum values the catalogue needs, on their own
-- as k_sellers_enums: a value added by ALTER TYPE ... ADD VALUE cannot be used in the same
-- transaction, and k_products's constraints and procedures use them.

-- AlterEnum
ALTER TYPE "media_purpose" ADD VALUE 'PRODUCT';

-- AlterEnum
ALTER TYPE "moderation_action_type" ADD VALUE 'HIDE_PRODUCT';
ALTER TYPE "moderation_action_type" ADD VALUE 'UNHIDE_PRODUCT';

-- AlterEnum
ALTER TYPE "report_target_type" ADD VALUE 'PRODUCT';
