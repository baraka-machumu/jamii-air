-- For the API and the bill.issue job (design §5.2; integration §4.1): what G1 needs for a bill — the
-- reference, amount, the seller's Lipa code, the deadline, the order number and the buyer's name
-- (display name, else username; empty when the account is gone). Unknown: JA404 BILL_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_get_bill_to_issue(p_bill_id uuid)
RETURNS TABLE (
  bill_id uuid, order_id uuid, order_number bigint, order_status order_status, reference varchar,
  amount_tzs bigint, merchant_code varchar, expires_at timestamptz, status bill_status, tries int,
  buyer_name varchar)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  IF NOT EXISTS (SELECT 1 FROM payment_bills b WHERE b.id = p_bill_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'BILL_NOT_FOUND';
  END IF;
  RETURN QUERY
  SELECT b.id, o.id, o.number, o.status, b.reference, b.amount_tzs, b.merchant_code, b.expires_at, b.status,
         b.tries, COALESCE(NULLIF(btrim(u.display_name), ''), u.username::varchar, '')::varchar
  FROM payment_bills b
  JOIN orders o ON o.id = b.order_id
  LEFT JOIN users u ON u.id = o.buyer_id
  WHERE b.id = p_bill_id;
END $$;
