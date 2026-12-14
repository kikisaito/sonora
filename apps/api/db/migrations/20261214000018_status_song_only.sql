-- migrate:up
-- Un estado puede ser solo la canción que suena, sin texto: hace falta texto o canción.
ALTER TABLE profile_status ALTER COLUMN text DROP NOT NULL;
ALTER TABLE profile_status DROP CONSTRAINT profile_status_text_check;
ALTER TABLE profile_status ADD CONSTRAINT profile_status_text_check
  CHECK (text IS NULL OR char_length(text) BETWEEN 1 AND 80);
ALTER TABLE profile_status ADD CONSTRAINT profile_status_has_content
  CHECK (text IS NOT NULL OR song_id IS NOT NULL);
-- Con SET NULL, borrar la canción dejaría un estado vacío y fallaría el CHECK:
-- el estado (que dura 24 h) se va con su canción.
ALTER TABLE profile_status DROP CONSTRAINT profile_status_song_id_fkey;
ALTER TABLE profile_status ADD CONSTRAINT profile_status_song_id_fkey
  FOREIGN KEY (song_id) REFERENCES songs(id) ON DELETE CASCADE;

-- migrate:down
DELETE FROM profile_status WHERE text IS NULL;
ALTER TABLE profile_status DROP CONSTRAINT profile_status_song_id_fkey;
ALTER TABLE profile_status ADD CONSTRAINT profile_status_song_id_fkey
  FOREIGN KEY (song_id) REFERENCES songs(id) ON DELETE SET NULL;
ALTER TABLE profile_status DROP CONSTRAINT profile_status_has_content;
ALTER TABLE profile_status DROP CONSTRAINT profile_status_text_check;
ALTER TABLE profile_status ADD CONSTRAINT profile_status_text_check
  CHECK (char_length(text) BETWEEN 1 AND 80);
ALTER TABLE profile_status ALTER COLUMN text SET NOT NULL;
