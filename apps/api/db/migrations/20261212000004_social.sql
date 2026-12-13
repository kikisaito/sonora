-- migrate:up
-- Grafo social y grupos de audiencia (DISENO_BD.md §4.4)

CREATE TABLE follows (
  follower_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  followee_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  status      follow_status NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  PRIMARY KEY (follower_id, followee_id),
  CHECK (follower_id <> followee_id),
  CHECK ((status = 'accepted') = (accepted_at IS NOT NULL))
);
-- A2 (Siguiendo) y A7/A8 (listas y solicitudes)
CREATE INDEX follows_follower ON follows (follower_id, status, followee_id);
CREATE INDEX follows_followee ON follows (followee_id, status, created_at DESC);

CREATE TABLE audience_groups (
  id               uuid PRIMARY KEY DEFAULT uuid_v7(),
  owner_id         uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  name             text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
  is_close_friends boolean NOT NULL DEFAULT false,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, name)
);
-- Un solo "Amigos cercanos" por usuario
CREATE UNIQUE INDEX audience_groups_one_close_friends ON audience_groups (owner_id) WHERE is_close_friends;

CREATE TABLE audience_group_members (
  group_id  uuid NOT NULL REFERENCES audience_groups ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  added_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, member_id)
);
CREATE INDEX audience_group_members_member ON audience_group_members (member_id);

-- migrate:down
DROP TABLE audience_group_members, audience_groups, follows;
