#!/usr/bin/env bash
# Alternativa a dbmate cuando Windows (Control de aplicaciones) bloquea dbmate.exe.
# Ejemplos (desde la raíz):
#   bash scripts/migrar-docker.sh sonora-db-1 sonora apps/api/db/migrations
#   bash scripts/migrar-docker.sh sonora-db-test-1 sonora_test apps/api/db/migrations
#   bash scripts/migrar-docker.sh sonora-db-test-1 sonora_test apps/api/db/migrations down 20261216000032
# Aplica las migraciones pendientes con psql dentro del contenedor (igual que
# dbmate: sección migrate:up en una transacción y versión en schema_migrations).
# Uso: migrar.sh <contenedor> <bd> <carpeta de migraciones> [down <version>]
set -euo pipefail
C="$1"; DB="$2"; DIR="$3"
q() { docker exec -i "$C" psql -U sonora -d "$DB" -v ON_ERROR_STOP=1 -q "$@"; }
if [ "${4:-}" = "down" ]; then
  f=$(ls "$DIR"/"$5"_*.sql)
  { echo "BEGIN;"; awk '/^-- migrate:down/{p=1;next} p' "$f"; echo "DELETE FROM schema_migrations WHERE version = '$5';"; echo "COMMIT;"; } | q
  echo "Rolled back: $(basename "$f")"; exit 0
fi
docker exec "$C" psql -U sonora -d "$DB" -qc "CREATE TABLE IF NOT EXISTS schema_migrations (version varchar(128) PRIMARY KEY)" >/dev/null
applied=$(docker exec "$C" psql -U sonora -d "$DB" -Atc "select version from schema_migrations")
for f in "$DIR"/*.sql; do
  v=$(basename "$f" | cut -d_ -f1)
  grep -qx "$v" <<<"$applied" && continue
  { echo "BEGIN;"; awk '/^-- migrate:up/{p=1;next} /^-- migrate:down/{p=0} p' "$f"; echo "INSERT INTO schema_migrations (version) VALUES ('$v');"; echo "COMMIT;"; } | q
  echo "Applied: $(basename "$f")"
done
