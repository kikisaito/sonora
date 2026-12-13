#!/usr/bin/env sh
# Copia de seguridad de la BD de Sonora (formato comprimido de pg_dump).
# Uso: DATABASE_URL=postgres://dueño@host/sonora BACKUP_DIR=/var/backups/sonora ./deploy/backup.sh
# Programarlo a diario (cron o tarea del alojamiento) y copiar los archivos
# FUERA del servidor (otro proveedor o región). Conserva 14 días.
set -eu
: "${DATABASE_URL:?Falta DATABASE_URL}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"
mkdir -p "$BACKUP_DIR"
FILE="$BACKUP_DIR/sonora-$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump --format=custom --no-owner --no-privileges --file="$FILE" "$DATABASE_URL"
# Comprobación: el archivo se puede leer
pg_restore --list "$FILE" > /dev/null
find "$BACKUP_DIR" -name 'sonora-*.dump' -mtime +"$KEEP_DAYS" -delete
echo "Copia creada: $FILE ($(du -h "$FILE" | cut -f1))"
# Restaurar (en una BD vacía): pg_restore --no-owner --dbname="$DATABASE_URL" <archivo>.dump
