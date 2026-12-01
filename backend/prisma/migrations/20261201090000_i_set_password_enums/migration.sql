-- I.11 (owner, 2026-12-01): a super-admin sets passwords while the project is on UAT. The enum value on
-- its own, as k_orders_enums: one added by ALTER TYPE ... ADD VALUE cannot be used in the same transaction.

-- AlterEnum
ALTER TYPE "moderation_action_type" ADD VALUE 'SET_USER_PASSWORD';
