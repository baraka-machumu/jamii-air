-- fn_admin_set_room_closed (BR-UD-09): close or reopen, logged; closes the report if given.
-- @param {String} $1:adminId
-- @param {String} $2:roomId
-- @param {Boolean} $3:closed
-- @param {String} $4:note
-- @param {String} $5:reportId?
SELECT room_id, closed FROM fn_admin_set_room_closed($1::uuid, $2::uuid, $3::boolean, $4::text, $5::uuid);
