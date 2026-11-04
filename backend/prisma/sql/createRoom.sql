-- fn_create_room (BR-UD-01, Kidili K4.3): a room with the viewer as host; the photo to enqueue.
-- @param {String} $1:viewerId
-- @param {String} $2:name
-- @param {String} $3:about?
-- @param {String} $4:topic
-- @param {Boolean} $5:isListed
-- @param {String} $6:avatarMediaId?
SELECT room_id, avatar_to_process::text[] AS avatar_to_process
FROM fn_create_room($1::uuid, $2::text, $3::text, $4::room_topic, $5::boolean, $6::uuid);
