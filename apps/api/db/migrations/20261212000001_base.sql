-- migrate:up
-- Extensiones, utilidades y tipos enumerados (DISENO_BD.md §3)

CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- UUID v7: ordenable por tiempo (Postgres 17 no lo trae de serie)
CREATE FUNCTION uuid_v7() RETURNS uuid
LANGUAGE sql VOLATILE AS $$
  SELECT encode(
    set_bit(set_bit(
      overlay(uuid_send(gen_random_uuid())
              PLACING substring(int8send(floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint) FROM 3)
              FROM 1 FOR 6),
    52, 1), 53, 1), 'hex')::uuid;
$$;

-- unaccent inmutable, para poder usarlo en índices
CREATE FUNCTION f_unaccent(text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $$
  SELECT public.unaccent('public.unaccent'::regdictionary, $1);
$$;

-- Mantiene updated_at en las tablas que lo tienen
CREATE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

CREATE TYPE user_role          AS ENUM ('user', 'admin', 'dev');
CREATE TYPE account_status     AS ENUM ('active', 'suspended', 'deactivated');
CREATE TYPE follow_status      AS ENUM ('pending', 'accepted');
CREATE TYPE post_visibility    AS ENUM ('public', 'followers', 'group', 'custom');
CREATE TYPE audience_mode      AS ENUM ('include', 'exclude');
CREATE TYPE music_provider     AS ENUM ('deezer', 'itunes');
CREATE TYPE track_availability AS ENUM ('available', 'unavailable');
CREATE TYPE report_reason      AS ENUM ('spam', 'offensive', 'impersonation');
CREATE TYPE report_status      AS ENUM ('pending', 'resolved', 'dismissed');
CREATE TYPE moderation_action  AS ENUM ('hide_post', 'unhide_post', 'delete_post',
  'suspend_user', 'reactivate_user', 'resolve_report', 'dismiss_report',
  'change_role', 'merge_songs', 'merge_artists');

-- migrate:down
DROP TYPE moderation_action, report_status, report_reason, track_availability,
  music_provider, audience_mode, post_visibility, follow_status, account_status, user_role;
DROP FUNCTION set_updated_at(), f_unaccent(text), uuid_v7();
DROP EXTENSION unaccent;
DROP EXTENSION pg_trgm;
DROP EXTENSION citext;
