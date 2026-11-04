-- fn_set_room_reaction (BR-UD-04): one of six, changeable; null removes it. Members only.
-- @param {String} $1:viewerId
-- @param {String} $2:roomPostId
-- @param {String} $3:reaction?
SELECT my_reaction::text AS my_reaction, reaction_count, reaction_counts
FROM fn_set_room_reaction($1::uuid, $2::uuid, $3::room_reaction);
