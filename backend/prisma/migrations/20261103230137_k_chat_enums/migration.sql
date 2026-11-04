-- Increment K, stage K5.2 (BRS §6.3, BR-CH-01/08): the enum values chat needs, on their own as
-- k_stories_enums: a value added by ALTER TYPE ... ADD VALUE cannot be used in the same
-- transaction, and k_chat's procedures use them.

-- AlterEnum
ALTER TYPE "media_purpose" ADD VALUE 'MESSAGE';

-- AlterEnum
ALTER TYPE "moderation_action_type" ADD VALUE 'REMOVE_MESSAGE';

-- AlterEnum
ALTER TYPE "report_target_type" ADD VALUE 'MESSAGE';
