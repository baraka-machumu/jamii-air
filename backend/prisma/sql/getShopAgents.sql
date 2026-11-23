-- fn_get_shop_agents: GET /me/shop/agents (BR-SH-17, App Flow §16.9 step 5).
-- @param {String} $1:viewerId
SELECT user_id, username::text AS username, display_name, avatar_key, status::text AS status, invited_at,
       answered_at, open_deliveries
FROM fn_get_shop_agents($1::uuid);
