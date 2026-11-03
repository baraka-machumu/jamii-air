-- fn_create_story (BR-ST-01, Kidili K3.3): story PROCESSING + media to enqueue; replayed = Idempotency-Key repeat.
-- @param {String} $1:viewerId
-- @param {String} $2:mediaId
-- @param {String} $3:text?
-- @param {String} $4:idempotencyKey?
-- @param {String} $5:requestHash?
SELECT story_id, status::text AS status, media_to_process::text[] AS media_to_process, replayed
FROM fn_create_story($1::uuid, $2::uuid, $3::text, $4::text, $5::text);
