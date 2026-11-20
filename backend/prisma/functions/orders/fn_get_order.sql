-- GET /orders/:id (BR-SH-10/11, design §13, App Flow §16.8 step 6, §16.9 step 3): an order for the
-- people in it, each seeing their part (security doc SP-08): the buyer, the seller, and the agent
-- assigned to deliver it while assigned (my_role BUYER, SELLER or AGENT). Everyone else: JA404
-- ORDER_NOT_FOUND. The bill (state, reference, QR) is the buyer's; handover_available says the buyer
-- can read their code (fn_get_handover_code). last_seq is the newest event, for catching up.
CREATE OR REPLACE FUNCTION fn_get_order(p_viewer_id uuid, p_order_id uuid)
RETURNS TABLE (
  order_id uuid, number bigint, my_role text, status order_status, fulfilment fulfilment, flags order_flag[],
  items_tzs bigint, delivery_tzs bigint, total_tzs bigint, address jsonb, phone varchar, note varchar,
  payment_due_at timestamptz, paid_at timestamptz, ready_at timestamptz, sent_at timestamptz,
  delivered_at timestamptz, completed_at timestamptz, cancelled_at timestamptz, cancelled_by order_actor,
  cancel_reason varchar, problem_at timestamptz, problem_details varchar, refunded_at timestamptz,
  created_at timestamptz, items jsonb, shop jsonb, buyer jsonb, delivery jsonb, bill jsonb,
  handover_available boolean, last_seq bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_role text;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  SELECT CASE WHEN o.buyer_id = p_viewer_id THEN 'BUYER'
              WHEN o.seller_id = p_viewer_id THEN 'SELLER'
              WHEN d.agent_id = p_viewer_id AND d.status IN ('ASSIGNED', 'COLLECTED', 'ON_THE_WAY', 'DELIVERED', 'FAILED') THEN 'AGENT'
         END
  INTO v_role
  FROM orders o LEFT JOIN deliveries d ON d.order_id = o.id
  WHERE o.id = p_order_id;
  IF v_role IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT o.id, o.number, v_role, o.status, o.fulfilment, o.flags, o.items_tzs, o.delivery_tzs, o.total_tzs,
         o.address, o.phone, o.note, o.payment_due_at, o.paid_at, o.ready_at, o.sent_at, o.delivered_at,
         o.completed_at, o.cancelled_at, o.cancelled_by, o.cancel_reason, o.problem_at, o.problem_details,
         o.refunded_at, o.created_at,
         (SELECT COALESCE(jsonb_agg(jsonb_build_object('productId', i.product_id, 'optionId', i.product_option_id,
                   'name', i.name, 'optionLabel', i.option_label, 'cover', i.cover, 'priceTzs', i.price_tzs,
                   'quantity', i.quantity) ORDER BY i.position), '[]'::jsonb)
          FROM order_items i WHERE i.order_id = o.id),
         CASE WHEN s.user_id IS NOT NULL THEN
           jsonb_build_object('sellerId', s.user_id, 'shopName', s.shop_name, 'region', s.region,
                              'username', su.username, 'avatarKey', sav.object_key)
         END,
         fn__person_json(o.buyer_id),
         CASE WHEN d.order_id IS NOT NULL THEN jsonb_build_object(
           'status', d.status, 'assignedAt', d.assigned_at, 'collectedAt', d.collected_at,
           'startedAt', d.started_at, 'deliveredAt', d.delivered_at, 'failedAt', d.failed_at,
           'failReason', d.fail_reason, 'agentIsSeller', d.agent_id = o.seller_id,
           'agent', fn__person_json(d.agent_id)) END,
         CASE WHEN v_role = 'BUYER' THEN jsonb_build_object(
           'status', b.status, 'reference', b.reference, 'qrPayload', b.qr_payload, 'amountTzs', b.amount_tzs) END,
         v_role = 'BUYER' AND o.handover_sealed IS NOT NULL,
         (SELECT max(e.id) FROM order_events e WHERE e.order_id = o.id)
  FROM orders o
  LEFT JOIN sellers s ON s.user_id = o.seller_id
  LEFT JOIN users su ON su.id = o.seller_id
  LEFT JOIN media_variants sav ON sav.media_id = su.avatar_media_id AND sav.variant = 'AVATAR_S'
  LEFT JOIN deliveries d ON d.order_id = o.id
  LEFT JOIN payment_bills b ON b.order_id = o.id
  WHERE o.id = p_order_id;
END $$;
