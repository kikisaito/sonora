-- migrate:up
-- Reglas de acceso (DISENO_BD.md §5). Toda la app las usa: nunca se decide
-- la visibilidad solo en el código TypeScript.

CREATE FUNCTION is_follower(p_viewer uuid, p_owner uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM follows
    WHERE follower_id = p_viewer AND followee_id = p_owner AND status = 'accepted');
$$;

CREATE FUNCTION is_staff(p_user uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM users
    WHERE id = p_user AND role IN ('admin', 'dev') AND status = 'active');
$$;

-- §5.1 Perfil completo (posts, listas de seguidores) o solo la ficha básica
CREATE FUNCTION can_view_profile(p_viewer uuid, p_owner uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT
    (o.status = 'active' AND (
        o.id = p_viewer
        OR NOT o.is_private
        OR is_follower(p_viewer, o.id)))
    -- Staff: solo si el perfil fue reportado (decisión 25)
    OR (is_staff(p_viewer) AND EXISTS (
        SELECT 1 FROM reports r WHERE r.target_user_id = o.id))
  FROM users o
  WHERE o.id = p_owner;
$$;

-- §5.2 ¿Puede p_viewer ver este post?
CREATE FUNCTION can_view_post(p_viewer uuid, p_post uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT
    CASE
      -- 1. Borrado: solo el autor (papelera de 30 días)
      WHEN p.deleted_at IS NOT NULL THEN p.author_id = p_viewer
      -- 2. El autor siempre
      WHEN p.author_id = p_viewer THEN true
      -- 3. Staff: lo descubrible, o lo reportado (el post o su autor)
      WHEN v.role IN ('admin', 'dev') AND (p.is_discoverable OR EXISTS (
             SELECT 1 FROM reports r
             WHERE r.target_post_id = p.id OR r.target_user_id = p.author_id)) THEN true
      -- 4. Autor no activo u oculto por moderación
      WHEN a.status <> 'active' OR p.hidden_at IS NOT NULL THEN false
      -- 5. Perfil privado: solo seguidores aceptados
      WHEN a.is_private AND NOT is_follower(p_viewer, a.id) THEN false
      -- 6. Según la visibilidad
      WHEN p.visibility = 'public'    THEN true
      WHEN p.visibility = 'followers' THEN is_follower(p_viewer, a.id)
      WHEN p.visibility = 'group'     THEN p.audience_group_id IS NOT NULL AND EXISTS (
             SELECT 1 FROM audience_group_members m
             WHERE m.group_id = p.audience_group_id AND m.member_id = p_viewer)
      WHEN p.audience_mode = 'include' THEN EXISTS (
             SELECT 1 FROM post_audience pa WHERE pa.post_id = p.id AND pa.user_id = p_viewer)
      -- "Todos excepto…": público = cualquiera menos la lista; privado = el paso 5 ya exigió seguir
      WHEN p.audience_mode = 'exclude' THEN NOT EXISTS (
             SELECT 1 FROM post_audience pa WHERE pa.post_id = p.id AND pa.user_id = p_viewer)
      ELSE false
    END
  FROM posts p
  JOIN users a ON a.id = p.author_id
  LEFT JOIN users v ON v.id = p_viewer AND v.status = 'active'
  WHERE p.id = p_post;
$$;

-- §5.3 Jerarquía: Dev > Admin > Usuario. Nadie se modera a sí mismo.
CREATE FUNCTION can_moderate_user(p_actor uuid, p_target uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT p_actor <> p_target AND CASE a.role
      WHEN 'dev'   THEN true
      WHEN 'admin' THEN t.role = 'user'
      ELSE false
    END
  FROM users a, users t
  WHERE a.id = p_actor AND a.status = 'active' AND t.id = p_target;
$$;

-- migrate:down
DROP FUNCTION can_moderate_user(uuid, uuid), can_view_post(uuid, uuid),
  can_view_profile(uuid, uuid), is_staff(uuid), is_follower(uuid, uuid);
