-- fn_get_room_posts (App Flow §16.6): newest first, limit + 1 rows; cursor = the last room_post_id.
-- @param {String} $1:viewerId
-- @param {String} $2:roomId
-- @param {String} $3:cursorId?
-- @param {Int} $4:limit
SELECT room_post_id, kind::text AS kind, body, status::text AS status, created_at, published_at,
       reaction_count, reaction_counts, my_reaction::text AS my_reaction, view_count, media, poll, hidden_reason
FROM fn_get_room_posts($1::uuid, $2::uuid, $3::uuid, $4::int);
