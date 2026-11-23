-- fn_admin_resolve_payment: POST /admin/payments/:id/resolve.
-- @param {String} $1:adminId
-- @param {String} $2:attemptId?
-- @param {Boolean} $3:succeeded?
-- @param {String} $4:note?
-- @param {String} $5:handoverHashHex?
-- @param {String} $6:handoverSealHex?
SELECT attempt_id, status::text AS status, order_id, order_status::text AS order_status, flags::text[] AS flags,
       buyer_id, seller_id, notification_ids, seq::float8 AS seq
FROM fn_admin_resolve_payment(
  $1::uuid,
  $2::uuid,
  $3::boolean,
  $4::text,
  decode($5::text, 'hex'),
  decode($6::text, 'hex'));
