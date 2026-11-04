-- fn_vote_room_poll (BR-UD-05): once, final; returns the results.
-- @param {String} $1:viewerId
-- @param {String} $2:roomPostId
-- @param {String} $3:optionId
SELECT poll FROM fn_vote_room_poll($1::uuid, $2::uuid, $3::uuid);
