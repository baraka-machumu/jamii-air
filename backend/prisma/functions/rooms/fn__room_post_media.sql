-- A room post's media in order, the shape fn_get_home_feed uses: a photo carries feedKey; a video
-- videoKey, posterKey and durationMs; both thumbKey and the size of what is shown. Null when none.
CREATE OR REPLACE FUNCTION fn__room_post_media(p_room_post_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_agg(jsonb_build_object(
           'id', ma.id, 'kind', ma.kind, 'blurhash', ma.blurhash,
           'feedKey', fv.object_key, 'thumbKey', tv.object_key,
           'posterKey', pv.object_key, 'videoKey', vv.object_key, 'durationMs', ma.duration_ms,
           'width', COALESCE(fv.width, vv.width), 'height', COALESCE(fv.height, vv.height))
           ORDER BY rm.position)
  FROM room_post_media rm
  JOIN media_assets ma ON ma.id = rm.media_id
  LEFT JOIN media_variants fv ON fv.media_id = ma.id AND fv.variant = 'FEED'
  LEFT JOIN media_variants tv ON tv.media_id = ma.id AND tv.variant = 'THUMB'
  LEFT JOIN media_variants pv ON pv.media_id = ma.id AND pv.variant = 'POSTER'
  LEFT JOIN media_variants vv ON vv.media_id = ma.id AND vv.variant = 'VIDEO_720'
  WHERE rm.room_post_id = p_room_post_id
$$;
