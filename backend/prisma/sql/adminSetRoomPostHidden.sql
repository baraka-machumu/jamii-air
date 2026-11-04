-- fn_admin_set_room_post_hidden (BR-UD-09): PUBLISHED <-> HIDDEN, logged; closes the report if given.
-- @param {String} $1:adminId
-- @param {String} $2:roomPostId
-- @param {Boolean} $3:hidden
-- @param {String} $4:note
-- @param {String} $5:reportId?
SELECT room_post_id, status::text AS status FROM fn_admin_set_room_post_hidden($1::uuid, $2::uuid, $3::boolean, $4::text, $5::uuid);
