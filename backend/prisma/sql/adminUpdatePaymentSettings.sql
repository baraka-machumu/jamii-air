-- fn_admin_update_payment_settings (Schema §33, SUPER_ADMIN). The addresses go as one JSON array of strings.
-- @param {String} $1:adminId
-- @param {String} $2:callbackAllowedIpsJson
-- @param {Int} $3:gatewayTimeoutMs?
-- @param {Int} $4:pushWaitSeconds?
-- @param {String} $5:note
SELECT callback_allowed_ips, gateway_timeout_ms, push_wait_seconds, updated_at, updated_by_name
FROM fn_admin_update_payment_settings($1::uuid, ARRAY(SELECT jsonb_array_elements_text($2::jsonb)), $3::integer, $4::integer, $5::text);
