-- migrate:up
-- Tope de subidas del carrusel sin publicar (30 por persona) en la BD: la
-- comprobación en TypeScript tenía una carrera (40 subidas simultáneas se
-- colaban todas). Un bloqueo consultivo por persona serializa solo sus
-- inserciones pendientes; las de otras personas no esperan.
CREATE FUNCTION post_media_pending_cap() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.post_id IS NOT NULL THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('post_media_pending:' || NEW.user_id::text, 0));
  IF (SELECT count(*) FROM post_media WHERE user_id = NEW.user_id AND post_id IS NULL) >= 30 THEN
    RAISE EXCEPTION 'Tienes muchos archivos sin publicar: publica o espera un poco' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER post_media_pending_cap BEFORE INSERT ON post_media
  FOR EACH ROW EXECUTE FUNCTION post_media_pending_cap();

-- migrate:down
DROP TRIGGER post_media_pending_cap ON post_media;
DROP FUNCTION post_media_pending_cap();
