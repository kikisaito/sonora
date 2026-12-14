#!/usr/bin/env bash
# Migración de cuenta (1/2): copia la base de datos y las imágenes del entorno ACTUAL
# a una carpeta local. Solo lee: no cambia nada en el origen.
# Requiere Docker. Ver docs/MIGRACION.md.
#
#   ORIGEN_DATABASE_URL='postgresql://postgres:…@….proxy.rlwy.net:PUERTO/railway' \
#   ORIGEN_S3_ENDPOINT='https://…' ORIGEN_S3_BUCKET='…' \
#   ORIGEN_S3_ACCESS_KEY='…' ORIGEN_S3_SECRET_KEY='…' \
#   ./deploy/migracion/exportar.sh
set -euo pipefail
: "${ORIGEN_DATABASE_URL:?Falta ORIGEN_DATABASE_URL (DATABASE_PUBLIC_URL del Postgres de origen)}"
DIR="${MIGRACION_DIR:-./migracion-$(date -u +%Y%m%dT%H%M%SZ)}"
mkdir -p "$DIR/imagenes"
DIR_ABS="$(cd "$DIR" && pwd -W 2>/dev/null || pwd)"

echo "1/2 Base de datos → $DIR/sonora.dump"
# pg_dump 18: la versión del cliente debe ser igual o mayor que la del servidor
MSYS_NO_PATHCONV=1 docker run --rm -v "$DIR_ABS:/out" postgres:18 \
  pg_dump --format=custom --no-owner --file=/out/sonora.dump "$ORIGEN_DATABASE_URL"
MSYS_NO_PATHCONV=1 docker run --rm -v "$DIR_ABS:/out" postgres:18 pg_restore --list /out/sonora.dump > /dev/null
echo "    OK ($(du -h "$DIR/sonora.dump" | cut -f1))"

if [ -n "${ORIGEN_S3_ENDPOINT:-}" ]; then
  : "${ORIGEN_S3_BUCKET:?Falta ORIGEN_S3_BUCKET}" "${ORIGEN_S3_ACCESS_KEY:?}" "${ORIGEN_S3_SECRET_KEY:?}"
  echo "2/2 Imágenes y vídeos del bucket → $DIR/imagenes"
  MSYS_NO_PATHCONV=1 docker run --rm -v "$DIR_ABS/imagenes:/data" \
    -e RCLONE_CONFIG_ORIGEN_TYPE=s3 -e RCLONE_CONFIG_ORIGEN_PROVIDER=Other \
    -e RCLONE_CONFIG_ORIGEN_ENDPOINT="$ORIGEN_S3_ENDPOINT" \
    -e RCLONE_CONFIG_ORIGEN_ACCESS_KEY_ID="$ORIGEN_S3_ACCESS_KEY" \
    -e RCLONE_CONFIG_ORIGEN_SECRET_ACCESS_KEY="$ORIGEN_S3_SECRET_KEY" \
    -e RCLONE_CONFIG_ORIGEN_FORCE_PATH_STYLE="${ORIGEN_S3_PATH_STYLE:-false}" \
    rclone/rclone:1 copy "origen:$ORIGEN_S3_BUCKET" /data --progress
  echo "    OK ($(find "$DIR/imagenes" -type f | wc -l) archivos)"
else
  echo "2/2 Sin ORIGEN_S3_ENDPOINT: se omiten las imágenes"
fi
echo "Listo. Carpeta: $DIR  (contiene datos personales: guárdala en privado y bórrala al terminar)"
