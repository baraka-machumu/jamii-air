-- fn_create_room_post (BR-UD-02/05): the host posts; media to enqueue; published = push now.
-- @param {String} $1:viewerId
-- @param {String} $2:roomId
-- @param {String} $3:kind
-- @param {String} $4:body?
-- @param {String} $5:mediaIdsJson
-- @param {String} $6:pollOptionsJson
-- @param {String} $7:idempotencyKey?
-- @param {String} $8:requestHash?
SELECT room_post_id, status::text AS status, media_to_process::text[] AS media_to_process, published, replayed
FROM fn_create_room_post($1::uuid, $2::uuid, $3::room_post_kind, $4::text,
  ARRAY(SELECT jsonb_array_elements_text($5::text::jsonb)::uuid),
  ARRAY(SELECT jsonb_array_elements_text($6::text::jsonb)), $7::text, $8::text);
