-- migrate:up
-- Color dominante de la portada con que se ve cada publicación en Explorar
-- (su foto, la primera del carrusel o la del álbum). Lo calcula el worker
-- (tarea post-colors) y sirve para filtrar Explorar por color.
-- Va en su propia tabla para no reescribir la fila de posts (ni disparar sus
-- triggers) al guardarlo. hex nulo = no se pudo calcular; se reintenta pasado
-- un día (checked_at).
CREATE TABLE post_colors (
  post_id    uuid PRIMARY KEY REFERENCES posts (id) ON DELETE CASCADE,
  hex        text CHECK (hex ~ '^#[0-9a-f]{6}$'),
  hue        smallint CHECK (hue BETWEEN 0 AND 359),
  sat        smallint CHECK (sat BETWEEN 0 AND 100),
  lum        smallint CHECK (lum BETWEEN 0 AND 100),
  checked_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((hex IS NULL) = (hue IS NULL) AND (hue IS NULL) = (sat IS NULL) AND (sat IS NULL) = (lum IS NULL))
);

-- Reintentos de los que fallaron (los más antiguos primero)
CREATE INDEX post_colors_retry ON post_colors (checked_at) WHERE hex IS NULL;

-- migrate:down
DROP TABLE post_colors;
