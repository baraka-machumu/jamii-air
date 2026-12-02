-- fn_get_payment_settings (Schema §33): the portal's payment settings, read every 30 s.
SELECT callback_allowed_ips, gateway_timeout_ms, push_wait_seconds, updated_at, updated_by_name FROM fn_get_payment_settings();
