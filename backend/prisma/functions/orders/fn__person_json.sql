-- A person as an order shows them (design §13): id, username, display name and small avatar; null for
-- an erased account.
CREATE OR REPLACE FUNCTION fn__person_json(p_user_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object('id', u.id, 'username', u.username, 'displayName', u.display_name,
                            'avatarKey', av.object_key)
  FROM users u
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE u.id = p_user_id
$$;
