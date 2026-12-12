-- migrate:up
-- Moderación (DISENO_BD.md §4.7) y recomendaciones precalculadas (§4.8)

CREATE TABLE reports (
  id             uuid PRIMARY KEY DEFAULT uuid_v7(),
  reporter_id    uuid REFERENCES users ON DELETE SET NULL,
  target_post_id uuid REFERENCES posts ON DELETE SET NULL,
  target_user_id uuid REFERENCES users ON DELETE SET NULL,
  reason         report_reason NOT NULL,
  status         report_status NOT NULL DEFAULT 'pending',
  resolved_by    uuid REFERENCES users ON DELETE SET NULL,
  resolved_at    timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  -- Al crearse debe tener exactamente un objetivo (trigger); tras una purga puede quedar sin ninguno
  CHECK (num_nonnulls(target_post_id, target_user_id) <= 1),
  CHECK ((status = 'pending') = (resolved_at IS NULL))
);
CREATE INDEX reports_status ON reports (status, created_at);            -- A14
CREATE INDEX reports_target_post ON reports (target_post_id) WHERE target_post_id IS NOT NULL;  -- A16
CREATE INDEX reports_target_user ON reports (target_user_id) WHERE target_user_id IS NOT NULL;  -- A16
-- Nadie reporta lo mismo dos veces mientras está pendiente
CREATE UNIQUE INDEX reports_unique_pending_post ON reports (reporter_id, target_post_id)
  WHERE status = 'pending' AND target_post_id IS NOT NULL;
CREATE UNIQUE INDEX reports_unique_pending_user ON reports (reporter_id, target_user_id)
  WHERE status = 'pending' AND target_user_id IS NOT NULL;

-- Auditoría: solo inserciones; sobrevive a la purga de cuentas (hallazgo 1)
CREATE TABLE moderation_log (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id        uuid REFERENCES users ON DELETE SET NULL,
  actor_username  text NOT NULL,
  action          moderation_action NOT NULL,
  target_post_id  uuid REFERENCES posts ON DELETE SET NULL,
  target_user_id  uuid REFERENCES users ON DELETE SET NULL,
  target_username text,
  report_id       uuid REFERENCES reports ON DELETE SET NULL,
  note            text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX moderation_log_created ON moderation_log (created_at DESC);
CREATE INDEX moderation_log_target_user ON moderation_log (target_user_id);

-- Recomendaciones
CREATE TABLE user_genre_affinity (
  user_id    uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  genre_id   smallint NOT NULL REFERENCES genres ON DELETE CASCADE,
  score      real NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, genre_id)
);

CREATE TABLE user_artist_affinity (
  user_id    uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  artist_id  uuid NOT NULL REFERENCES artists ON DELETE CASCADE,
  score      real NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, artist_id)
);

CREATE TABLE user_similarity (
  user_id         uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  similar_user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  score           real NOT NULL,
  PRIMARY KEY (user_id, similar_user_id),
  CHECK (user_id <> similar_user_id)
);

CREATE TABLE pymk_suggestions (
  user_id           uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  suggested_user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  score             real NOT NULL,
  mutual_count      int NOT NULL DEFAULT 0,
  -- Solo géneros favoritos públicos del sugerido (hallazgo 3)
  shared_genre_ids  smallint[] NOT NULL DEFAULT '{}',
  computed_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, suggested_user_id),
  CHECK (user_id <> suggested_user_id)
);
CREATE INDEX pymk_suggestions_score ON pymk_suggestions (user_id, score DESC);  -- A13

CREATE TABLE pymk_dismissed (
  user_id           uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  suggested_user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  dismissed_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, suggested_user_id)
);

-- Usuarios con actividad nueva pendientes de recalcular
CREATE TABLE reco_queue (
  user_id   uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  queued_at timestamptz NOT NULL DEFAULT now()
);

-- migrate:down
DROP TABLE reco_queue, pymk_dismissed, pymk_suggestions, user_similarity,
  user_artist_affinity, user_genre_affinity, moderation_log, reports;
