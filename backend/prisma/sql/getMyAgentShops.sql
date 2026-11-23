-- fn_get_my_agent_shops: GET /me/agent-invites (BR-SH-17, App Flow §16.9 step 6).
-- @param {String} $1:viewerId
SELECT seller_id, shop_name, username::text AS username, avatar_key, status::text AS status, invited_at, answered_at
FROM fn_get_my_agent_shops($1::uuid);
