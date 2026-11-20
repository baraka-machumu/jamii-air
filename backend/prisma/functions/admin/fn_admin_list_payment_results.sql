-- GET /admin/payment-results?processing=&cursor= (BR-SH-14, design §14): every gateway callback and
-- status answer Kidili recorded, newest first; p_processing UNMATCHED is the queue of callbacks that
-- named no bill of ours, HELD the ones held for review.
CREATE OR REPLACE FUNCTION fn_admin_list_payment_results(
  p_admin_id    uuid,
  p_processing  payment_result_processing DEFAULT NULL,
  p_cursor_time timestamptz               DEFAULT NULL,
  p_cursor_id   uuid                      DEFAULT NULL,
  p_limit       int                       DEFAULT 20)
RETURNS TABLE (
  result_id uuid, source payment_result_source, reference varchar, bill_reference varchar, order_id uuid,
  order_number bigint, attempt_id uuid, outcome payment_outcome, amount_tzs bigint, merchant_code varchar,
  result_code varchar, result_message varchar, processing payment_result_processing, reason varchar,
  source_ip varchar, received_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  RETURN QUERY
  SELECT r.id, r.source, r.callback_reference, r.bill_reference, o.id, o.number, r.attempt_id, r.outcome,
         r.amount_tzs, r.merchant_code, r.result_code, r.result_message, r.processing, r.reason, r.source_ip,
         r.received_at
  FROM payment_results r
  LEFT JOIN payment_bills b ON b.id = r.bill_id
  LEFT JOIN orders o ON o.id = b.order_id
  WHERE (p_processing IS NULL OR r.processing = p_processing)
    AND (r.received_at, r.id) < (c.cursor_time, c.cursor_id)
  ORDER BY r.received_at DESC, r.id DESC
  LIMIT c.page_limit;
END $$;
