-- migrate:up
-- Letras sincronizadas (LRCLIB). Se guardan por canción para no volver a
-- pedirlas; una publicación muestra solo las líneas de su fragmento de 30 s.
-- Dueño: módulo lyrics.
CREATE TABLE song_lyrics (
  song_id    uuid PRIMARY KEY REFERENCES songs(id) ON DELETE CASCADE,
  -- [{ "t": milisegundos en la canción completa, "text": "…" }] o NULL si no hay
  lines      jsonb CHECK (lines IS NULL OR (jsonb_typeof(lines) = 'array' AND jsonb_array_length(lines) <= 400)),
  source     text CHECK (source IN ('lrclib')),
  fetched_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((lines IS NULL) = (source IS NULL))
);

-- Dónde cae el fragmento dentro de la canción: el milisegundo de la canción
-- completa que suena en el segundo 0 de la vista previa. Lo marca quien
-- publica eligiendo la línea que suena; NULL = sin letra.
ALTER TABLE posts ADD COLUMN lyrics_offset_ms int CHECK (lyrics_offset_ms BETWEEN -600000 AND 3600000);

-- migrate:down
ALTER TABLE posts DROP COLUMN lyrics_offset_ms;
DROP TABLE song_lyrics;
