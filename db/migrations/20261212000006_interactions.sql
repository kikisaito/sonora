-- migrate:up
-- Interacciones y sesiones de feed (DISENO_BD.md §4.5 y §4.6)

CREATE TABLE likes (
  user_id    uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  post_id    uuid NOT NULL REFERENCES posts ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, post_id)
);
CREATE INDEX likes_post ON likes (post_id, created_at DESC);   -- A6
CREATE INDEX likes_user ON likes (user_id, created_at DESC);   -- A9

CREATE TABLE saves (
  user_id    uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  post_id    uuid NOT NULL REFERENCES posts ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, post_id)
);
CREATE INDEX saves_user ON saves (user_id, created_at DESC);   -- A9
CREATE INDEX saves_post ON saves (post_id);

-- Una reproducción por usuario, post y día UTC (hallazgo 14). Particionada por mes.
CREATE TABLE plays (
  user_id         uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  post_id         uuid NOT NULL REFERENCES posts ON DELETE CASCADE,
  played_on       date NOT NULL,
  first_played_at timestamptz NOT NULL DEFAULT now(),
  listened_ms     int NOT NULL CHECK (listened_ms > 0),
  PRIMARY KEY (user_id, post_id, played_on),
  CHECK (played_on = (first_played_at AT TIME ZONE 'UTC')::date)
) PARTITION BY RANGE (played_on);
CREATE INDEX plays_post ON plays (post_id);

-- Crea las particiones mensuales desde el mes actual hasta N meses después
CREATE FUNCTION ensure_plays_partitions(months_ahead int DEFAULT 2) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  m date := date_trunc('month', (now() AT TIME ZONE 'UTC'))::date;
  i int;
  part text;
BEGIN
  FOR i IN 0..months_ahead LOOP
    part := format('plays_%s', to_char(m + make_interval(months => i), 'YYYY_MM'));
    EXECUTE format(
      'CREATE TABLE IF NOT EXISTS %I PARTITION OF plays FOR VALUES FROM (%L) TO (%L)',
      part, m + make_interval(months => i), m + make_interval(months => i + 1));
  END LOOP;
END $$;

-- Borra las particiones cuyo mes completo es más antiguo que keep_days (hallazgo 10: los totales quedan en post_stats)
CREATE FUNCTION drop_old_plays_partitions(keep_days int DEFAULT 90) RETURNS int
LANGUAGE plpgsql AS $$
DECLARE
  r record;
  dropped int := 0;
  limit_date date := (now() AT TIME ZONE 'UTC')::date - keep_days;
BEGIN
  FOR r IN
    SELECT c.relname
    FROM pg_inherits i
    JOIN pg_class c ON c.oid = i.inhrelid
    JOIN pg_class p ON p.oid = i.inhparent
    WHERE p.relname = 'plays' AND c.relname ~ '^plays_\d{4}_\d{2}$'
  LOOP
    IF (to_date(substring(r.relname FROM 7), 'YYYY_MM') + interval '1 month')::date <= limit_date THEN
      EXECUTE format('DROP TABLE %I', r.relname);
      dropped := dropped + 1;
    END IF;
  END LOOP;
  RETURN dropped;
END $$;

SELECT ensure_plays_partitions(2);

-- Qué posts se le mostraron a cada usuario en "Para ti" (hallazgo 9)
CREATE TABLE post_impressions (
  user_id      uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  post_id      uuid NOT NULL REFERENCES posts ON DELETE CASCADE,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, post_id)
);
CREATE INDEX post_impressions_seen ON post_impressions (last_seen_at);

-- Ranking fijo de "Para ti" durante el scroll (hallazgo 9)
CREATE TABLE feed_sessions (
  id         uuid PRIMARY KEY DEFAULT uuid_v7(),
  user_id    uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 minutes'
);
CREATE INDEX feed_sessions_user ON feed_sessions (user_id, created_at DESC);
CREATE INDEX feed_sessions_expires ON feed_sessions (expires_at);

CREATE TABLE feed_session_items (
  session_id uuid NOT NULL REFERENCES feed_sessions ON DELETE CASCADE,
  position   int  NOT NULL CHECK (position >= 0),
  post_id    uuid NOT NULL REFERENCES posts ON DELETE CASCADE,
  PRIMARY KEY (session_id, position)
);

-- migrate:down
DROP TABLE feed_session_items, feed_sessions, post_impressions, plays, saves, likes;
DROP FUNCTION drop_old_plays_partitions(int), ensure_plays_partitions(int);
