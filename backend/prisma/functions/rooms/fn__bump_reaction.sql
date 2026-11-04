-- room_posts.reaction_counts with one reaction's count moved by p_delta (BR-UD-04); a count that
-- reaches zero leaves the object, so the app shows only the reactions someone chose.
CREATE OR REPLACE FUNCTION fn__bump_reaction(p_counts jsonb, p_reaction room_reaction, p_delta int)
RETURNS jsonb
LANGUAGE sql IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE WHEN COALESCE((p_counts->>p_reaction::text)::int, 0) + p_delta <= 0
              THEN p_counts - p_reaction::text
              ELSE jsonb_set(p_counts, ARRAY[p_reaction::text],
                             to_jsonb(COALESCE((p_counts->>p_reaction::text)::int, 0) + p_delta))
         END
$$;
