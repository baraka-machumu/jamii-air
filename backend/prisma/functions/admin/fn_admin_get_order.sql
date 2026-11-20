-- GET /admin/orders/:id (BR-SH-13/14, design §14; security doc SP-19): an order's page in the portal —
-- the order, its items, buyer and seller (with the shop and whether it is suspended), the whole
-- timeline with every note, the bill and each attempt with the masked gateway request and answer,
-- every gateway result for the bill, the delivery and its agent, and what admins did. The agent's
-- location trail is a separate, audited read (fn_admin_get_order_locations). Unknown: JA404
-- ORDER_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_admin_get_order(p_admin_id uuid, p_order_id uuid)
RETURNS TABLE (
  order_id uuid, number bigint, status order_status, fulfilment fulfilment, flags order_flag[],
  items_tzs bigint, delivery_tzs bigint, total_tzs bigint, address jsonb, phone varchar, note varchar,
  payment_due_at timestamptz, paid_at timestamptz, delivered_at timestamptz, completed_at timestamptz,
  cancelled_at timestamptz, cancelled_by order_actor, cancel_reason varchar, problem_at timestamptz,
  problem_details varchar, refunded_at timestamptz, handover_tries int, created_at timestamptz,
  items jsonb, buyer jsonb, seller jsonb, events jsonb, bill jsonb, attempts jsonb, results jsonb,
  delivery jsonb, history jsonb, location_points int)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  IF NOT EXISTS (SELECT 1 FROM orders o WHERE o.id = p_order_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT o.id, o.number, o.status, o.fulfilment, o.flags, o.items_tzs, o.delivery_tzs, o.total_tzs, o.address,
         o.phone, o.note, o.payment_due_at, o.paid_at, o.delivered_at, o.completed_at, o.cancelled_at,
         o.cancelled_by, o.cancel_reason, o.problem_at, o.problem_details, o.refunded_at, o.handover_tries::int,
         o.created_at,
         (SELECT COALESCE(jsonb_agg(jsonb_build_object('productId', i.product_id, 'optionId', i.product_option_id,
                   'name', i.name, 'optionLabel', i.option_label, 'cover', i.cover, 'priceTzs', i.price_tzs,
                   'quantity', i.quantity) ORDER BY i.position), '[]'::jsonb)
          FROM order_items i WHERE i.order_id = o.id),
         fn__person_json(o.buyer_id) || COALESCE((SELECT jsonb_build_object('status', u.status) FROM users u WHERE u.id = o.buyer_id), '{}'::jsonb),
         CASE WHEN s.user_id IS NOT NULL THEN fn__person_json(s.user_id) || jsonb_build_object(
           'shopName', s.shop_name, 'lipaCode', s.lipa_code, 'suspendedAt', s.suspended_at,
           'suspendedReason', s.suspended_reason) END,
         (SELECT COALESCE(jsonb_agg(jsonb_build_object('seq', e.id, 'kind', e.kind, 'status', e.status,
                   'actor', e.actor, 'actorId', e.actor_id, 'note', e.note, 'data', e.data, 'at', e.at) ORDER BY e.id), '[]'::jsonb)
          FROM order_events e WHERE e.order_id = o.id),
         (SELECT jsonb_build_object('id', b.id, 'reference', b.reference, 'gatewayRef', b.gateway_ref,
                   'amountTzs', b.amount_tzs, 'merchantCode', b.merchant_code, 'status', b.status, 'tries', b.tries,
                   'lastError', b.last_error, 'expiresAt', b.expires_at, 'issuedAt', b.issued_at, 'paidAt', b.paid_at,
                   'requestLog', b.request_log)
          FROM payment_bills b WHERE b.order_id = o.id),
         (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id, 'channel', a.channel, 'msisdn', a.msisdn,
                   'status', a.status, 'providerRef', a.provider_ref, 'callbackReference', a.callback_reference,
                   'amountTzs', a.amount_tzs, 'gatewayMessage', a.gateway_message, 'heldReason', a.held_reason,
                   'requestLog', a.request_log, 'createdAt', a.created_at, 'sentAt', a.sent_at,
                   'expiresAt', a.expires_at, 'settledAt', a.settled_at) ORDER BY a.created_at), '[]'::jsonb)
          FROM payment_attempts a WHERE a.order_id = o.id),
         (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', r.id, 'source', r.source, 'reference', r.callback_reference,
                   'attemptId', r.attempt_id, 'outcome', r.outcome, 'amountTzs', r.amount_tzs,
                   'merchantCode', r.merchant_code, 'transactionRef', r.transaction_ref, 'resultCode', r.result_code,
                   'resultMessage', r.result_message, 'processing', r.processing, 'reason', r.reason,
                   'sourceIp', r.source_ip, 'payload', r.payload, 'receivedAt', r.received_at) ORDER BY r.received_at), '[]'::jsonb)
          FROM payment_results r JOIN payment_bills b ON b.id = r.bill_id WHERE b.order_id = o.id),
         (SELECT jsonb_build_object('status', d.status, 'agent', fn__person_json(d.agent_id),
                   'agentIsSeller', d.agent_id = o.seller_id, 'assignedAt', d.assigned_at, 'collectedAt', d.collected_at,
                   'startedAt', d.started_at, 'deliveredAt', d.delivered_at, 'failedAt', d.failed_at,
                   'failReason', d.fail_reason)
          FROM deliveries d WHERE d.order_id = o.id),
         (SELECT COALESCE(jsonb_agg(jsonb_build_object('action', m.action, 'note', m.note, 'adminName', ma.display_name,
                   'createdAt', m.created_at) ORDER BY m.created_at DESC), '[]'::jsonb)
          FROM moderation_actions m JOIN admin_users ma ON ma.id = m.admin_id WHERE m.target_order_id = o.id),
         (SELECT count(*)::int FROM delivery_locations l WHERE l.order_id = o.id)
  FROM orders o
  LEFT JOIN sellers s ON s.user_id = o.seller_id
  WHERE o.id = p_order_id;
END $$;
