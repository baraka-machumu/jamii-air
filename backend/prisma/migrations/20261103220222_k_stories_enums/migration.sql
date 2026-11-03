-- Increment K, stage K3.2 (BRS §6.3, BR-ST-01/08): the enum values stories need. In their own
-- migration, as r1_scope_enums: Postgres refuses a value added by ALTER TYPE ... ADD VALUE inside
-- the transaction that uses it, and k_stories's CHECKs and procedures do.

-- AlterEnum
ALTER TYPE "media_purpose" ADD VALUE 'STORY';

-- AlterEnum
ALTER TYPE "moderation_action_type" ADD VALUE 'REMOVE_STORY';

-- AlterEnum
ALTER TYPE "report_target_type" ADD VALUE 'STORY';
