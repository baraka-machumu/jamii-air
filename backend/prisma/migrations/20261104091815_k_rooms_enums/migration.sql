-- Increment K, stage K4.2 (BRS §6.3, BR-UD-02/09/11): the enum values Udaku rooms need, on their
-- own as k_chat_enums: a value added by ALTER TYPE ... ADD VALUE cannot be used in the same
-- transaction, and k_rooms's CHECKs and procedures use them.

-- AlterEnum
ALTER TYPE "media_purpose" ADD VALUE 'ROOM_POST';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "moderation_action_type" ADD VALUE 'HIDE_ROOM_POST';
ALTER TYPE "moderation_action_type" ADD VALUE 'UNHIDE_ROOM_POST';
ALTER TYPE "moderation_action_type" ADD VALUE 'CLOSE_ROOM';
ALTER TYPE "moderation_action_type" ADD VALUE 'REOPEN_ROOM';
ALTER TYPE "moderation_action_type" ADD VALUE 'VERIFY_ROOM';
ALTER TYPE "moderation_action_type" ADD VALUE 'UNVERIFY_ROOM';
ALTER TYPE "moderation_action_type" ADD VALUE 'VERIFY_USER';
ALTER TYPE "moderation_action_type" ADD VALUE 'UNVERIFY_USER';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "report_target_type" ADD VALUE 'ROOM';
ALTER TYPE "report_target_type" ADD VALUE 'ROOM_POST';
