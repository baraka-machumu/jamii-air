-- fn_get_room_post_push (BR-UD-06): devices of the members to tell, claimed for 10 minutes.
-- @param {String} $1:roomPostId
SELECT room_id, room_name::text AS room_name, kind::text AS kind, body, recipient_id, recipient_locale,
       expo_push_token, device_locale
FROM fn_get_room_post_push($1::uuid);
