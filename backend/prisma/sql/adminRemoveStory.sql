-- fn_admin_remove_story (BR-ST-08): PUBLISHED or PROCESSING -> HIDDEN, logged; closes the report if given.
-- @param {String} $1:adminId
-- @param {String} $2:storyId
-- @param {String} $3:note
-- @param {String} $4:reportId?
SELECT story_id, status::text AS status FROM fn_admin_remove_story($1::uuid, $2::uuid, $3::text, $4::uuid);
