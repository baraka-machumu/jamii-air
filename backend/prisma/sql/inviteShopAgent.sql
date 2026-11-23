-- fn_invite_shop_agent: POST /me/shop/agents.
-- @param {String} $1:viewerId
-- @param {String} $2:username?
-- @param {Int} $3:maxAgents?
SELECT user_id, status::text AS status, notification_id
FROM fn_invite_shop_agent($1::uuid, $2::text, $3::int);
