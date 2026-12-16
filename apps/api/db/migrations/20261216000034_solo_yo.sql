-- migrate:up
-- Visibilidad «Solo yo»: la publicación solo la ve quien la hizo. can_view_post
-- ya la cubre (el autor la ve; para cualquier otra persona cae en ELSE false) y
-- no es descubrible (is_discoverable exige 'public'). Las menciones no avisan
-- porque post_mentions_notify comprueba can_view_post.
ALTER TYPE post_visibility ADD VALUE IF NOT EXISTS 'private';

-- migrate:down
-- Postgres no puede quitar un valor de un enum; las publicaciones «Solo yo»
-- pasan a «Seguidores» para que el valor deje de usarse.
UPDATE posts SET visibility = 'followers' WHERE visibility::text = 'private';
