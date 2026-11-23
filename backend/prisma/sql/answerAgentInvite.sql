-- fn_answer_agent_invite: POST /me/agent-invites/:sellerId/accept · /decline (BR-SH-17, design §9.1).
-- @param {String} $1:viewerId
-- @param {String} $2:sellerId?
-- @param {Boolean} $3:accept?
SELECT seller_id, status::text AS status
FROM fn_answer_agent_invite($1::uuid, $2::uuid, $3::boolean);
