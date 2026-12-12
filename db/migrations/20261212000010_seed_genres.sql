-- migrate:up
-- Géneros canónicos y su traducción desde Deezer e iTunes.
-- provider_key = nombre del género del proveedor en minúsculas y sin tildes.
-- Los géneros desconocidos los crea el módulo catalog al vuelo.

INSERT INTO genres (name, slug) VALUES
  ('Pop', 'pop'), ('Rock', 'rock'), ('Indie', 'indie'), ('Alternativo', 'alternativo'),
  ('Electrónica', 'electronica'), ('Dance', 'dance'), ('Hip-Hop', 'hip-hop'),
  ('R&B', 'rnb'), ('Soul y Funk', 'soul-funk'), ('Jazz', 'jazz'), ('Blues', 'blues'),
  ('Clásica', 'clasica'), ('Folk', 'folk'), ('Cantautor', 'cantautor'), ('Country', 'country'),
  ('Metal', 'metal'), ('Punk', 'punk'), ('Reggae', 'reggae'), ('Reggaetón', 'reggaeton'),
  ('Latina', 'latina'), ('Cumbia', 'cumbia'), ('Salsa', 'salsa'), ('Regional mexicano', 'regional-mexicano'),
  ('K-Pop', 'k-pop'), ('Lo-fi', 'lo-fi'), ('Ambient', 'ambient'), ('Bandas sonoras', 'bandas-sonoras'),
  ('Infantil', 'infantil'), ('Gospel', 'gospel'), ('World', 'world');

INSERT INTO genre_aliases (provider, provider_key, genre_id)
SELECT a.provider::music_provider, a.provider_key, g.id
FROM (VALUES
  -- Deezer
  ('deezer', 'pop', 'pop'), ('deezer', 'rock', 'rock'), ('deezer', 'alternative', 'alternativo'),
  ('deezer', 'indie pop', 'indie'), ('deezer', 'indie rock', 'indie'), ('deezer', 'electro', 'electronica'),
  ('deezer', 'dance', 'dance'), ('deezer', 'rap/hip hop', 'hip-hop'), ('deezer', 'r&b', 'rnb'),
  ('deezer', 'soul & funk', 'soul-funk'), ('deezer', 'jazz', 'jazz'), ('deezer', 'blues', 'blues'),
  ('deezer', 'classical', 'clasica'), ('deezer', 'folk', 'folk'), ('deezer', 'country', 'country'),
  ('deezer', 'metal', 'metal'), ('deezer', 'reggae', 'reggae'), ('deezer', 'reggaeton', 'reggaeton'),
  ('deezer', 'latin music', 'latina'), ('deezer', 'films/games', 'bandas-sonoras'),
  ('deezer', 'kids', 'infantil'), ('deezer', 'african music', 'world'), ('deezer', 'asian music', 'world'),
  ('deezer', 'brazilian music', 'world'), ('deezer', 'k-pop', 'k-pop'), ('deezer', 'chill out', 'ambient'),
  -- iTunes (primaryGenreName)
  ('itunes', 'pop', 'pop'), ('itunes', 'rock', 'rock'), ('itunes', 'alternative', 'alternativo'),
  ('itunes', 'indie pop', 'indie'), ('itunes', 'indie rock', 'indie'), ('itunes', 'electronic', 'electronica'),
  ('itunes', 'dance', 'dance'), ('itunes', 'hip-hop/rap', 'hip-hop'), ('itunes', 'r&b/soul', 'rnb'),
  ('itunes', 'jazz', 'jazz'), ('itunes', 'blues', 'blues'), ('itunes', 'classical', 'clasica'),
  ('itunes', 'folk', 'folk'), ('itunes', 'singer/songwriter', 'cantautor'), ('itunes', 'country', 'country'),
  ('itunes', 'metal', 'metal'), ('itunes', 'hard rock', 'rock'), ('itunes', 'punk', 'punk'),
  ('itunes', 'reggae', 'reggae'), ('itunes', 'urbano latino', 'reggaeton'), ('itunes', 'latin', 'latina'),
  ('itunes', 'pop latino', 'latina'), ('itunes', 'cumbia', 'cumbia'), ('itunes', 'salsa y tropical', 'salsa'),
  ('itunes', 'regional mexicano', 'regional-mexicano'), ('itunes', 'k-pop', 'k-pop'),
  ('itunes', 'ambient', 'ambient'), ('itunes', 'soundtrack', 'bandas-sonoras'),
  ('itunes', 'children''s music', 'infantil'), ('itunes', 'christian & gospel', 'gospel'),
  ('itunes', 'gospel', 'gospel'), ('itunes', 'worldwide', 'world'), ('itunes', 'world', 'world')
) AS a(provider, provider_key, slug)
JOIN genres g ON g.slug = a.slug;

-- migrate:down
DELETE FROM genre_aliases;
DELETE FROM genres;
