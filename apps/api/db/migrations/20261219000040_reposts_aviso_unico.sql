-- migrate:up
-- Compartir y quitar el repost varias veces deja un solo aviso (notify usa
-- ON CONFLICT DO NOTHING). Va aparte de …039: el valor 'repost' del enum no se
-- podía usar en la misma transacción en que se creó.
CREATE UNIQUE INDEX notifications_once_repost ON notifications (user_id, actor_id, post_id) WHERE kind = 'repost';

-- migrate:down
DROP INDEX notifications_once_repost;
