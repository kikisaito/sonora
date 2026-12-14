# Sonora — Migrar a otra cuenta de Railway

> 14/12/2026. Mover la API, el worker, la base de datos y las imágenes a un proyecto de Railway en **otra cuenta**, sin perder usuarios, publicaciones ni sesiones. La web (Vercel), Google y Resend **no cambian**: solo se actualizan dos variables en Vercel.
> Scripts probados de punta a punta en local (exportar → importar en un Postgres 18 vacío → migraciones al día, usuario de la API creado y sin permisos para borrar tablas).

## Qué se mueve y qué no

| Pieza | ¿Se mueve? | Cómo |
|-------|-----------|------|
| Base de datos (usuarios, posts, consentimientos…) | Sí | `deploy/migracion/exportar.sh` → `importar.sh` |
| Imágenes y vídeos (bucket) | Sí | Los mismos scripts (con rclone en Docker) |
| Servicios `sonora-api` y `sonora-worker` | Se recrean | Desde el mismo repositorio de GitHub |
| Variables de entorno | Se copian | Lista de abajo |
| Web en Vercel | No | Solo cambian `API_PROXY_URL` y `MEDIA_ORIGIN` |
| Google (inicio de sesión) | No | Las URLs autorizadas son las de la web, que no cambia |
| Resend (correo) | No | Se reutiliza la misma `RESEND_API_KEY` |
| Servicio de correo de pruebas (Mailpit) | No hace falta | El correo ya sale por Resend |

**Ventana de cambio:** desde que exportas hasta que la web apunta a la API nueva, lo que se publique en la vieja no pasa a la nueva. Haz la migración en un momento sin uso (unos 30 minutos).

## Requisitos

- Docker Desktop encendido (los scripts usan las imágenes `postgres:18` y `rclone/rclone`; no hace falta instalar nada más).
- Acceso a la cuenta vieja y a la nueva de Railway, y al proyecto de Vercel.
- Git Bash (Windows) o cualquier terminal bash.

## Paso 1. Crear el proyecto en la cuenta nueva

1. Entra en Railway con la **cuenta nueva** → **New Project** → **Deploy PostgreSQL**. Cuando termine, en el servicio Postgres → **Settings → Networking**, activa **TCP Proxy** (lo necesitan los scripts para conectarse desde tu equipo).
2. En el mismo proyecto: **+ New → Bucket** (almacenamiento de imágenes). En su pestaña **Credentials** verás endpoint, bucket, access key y secret key.
3. **+ New → GitHub Repo** → `kikisaito/sonora` (el repositorio es público; si pide permiso, autoriza la app de Railway en GitHub). Renombra el servicio a **`sonora-worker`** y en **Settings**:
   - **Build → Dockerfile Path:** `apps/api/Dockerfile.worker`
   - **Deploy → Pre-deploy Command:**
     ```
     sh -c 'npx dbmate --no-dump-schema --wait --wait-timeout 90s up && npx tsx scripts/ensure-app-role.mts && if [ "$SEED_ALLOW_REMOTE" = si ]; then npx tsx scripts/seed-demo.mts; fi && npx tsx scripts/purge-demo.mts'
     ```
   - **Restart policy:** On failure, 5 reintentos.
4. Otra vez **+ New → GitHub Repo** → `kikisaito/sonora`. Renombra a **`sonora-api`** y en **Settings**:
   - **Build → Dockerfile Path:** `apps/api/Dockerfile`
   - **Deploy → Healthcheck Path:** `/api/health` (timeout 120 s)
   - **Networking → Generate Domain**: anota la dirección (`https://sonora-api-….up.railway.app`).

**No despliegues todavía** (si Railway lanzó un despliegue al crear los servicios, no pasa nada: fallará por falta de variables). Primero van los datos.

## Paso 2. Copiar los datos (desde tu equipo)

**2.1 Exportar del proyecto viejo.** En la cuenta **vieja**, copia del servicio Postgres la variable **`DATABASE_PUBLIC_URL`** y, del bucket, sus credenciales. Desde la raíz del repositorio:

```bash
ORIGEN_DATABASE_URL='<DATABASE_PUBLIC_URL del Postgres viejo>' \
ORIGEN_S3_ENDPOINT='<endpoint del bucket viejo>' ORIGEN_S3_BUCKET='<bucket viejo>' \
ORIGEN_S3_ACCESS_KEY='<access key vieja>' ORIGEN_S3_SECRET_KEY='<secret key vieja>' \
./deploy/migracion/exportar.sh
```

Crea una carpeta `migracion-AAAAMMDDTHHMMSSZ` con `sonora.dump` y `imagenes/`. **Contiene datos personales**: no la subas a ningún sitio y bórrala al terminar.

**2.2 Importar en el proyecto nuevo.** Con los datos del Postgres y del bucket **nuevos**:

```bash
MIGRACION_DIR='./migracion-AAAAMMDDTHHMMSSZ' \
DESTINO_DATABASE_URL='<DATABASE_PUBLIC_URL del Postgres nuevo>' \
DESTINO_S3_ENDPOINT='<endpoint del bucket nuevo>' DESTINO_S3_BUCKET='<bucket nuevo>' \
DESTINO_S3_ACCESS_KEY='<access key nueva>' DESTINO_S3_SECRET_KEY='<secret key nueva>' \
./deploy/migracion/importar.sh
```

El script se niega a continuar si la base de datos de destino no está vacía. Al final muestra cuántos usuarios y publicaciones cargó: deben coincidir con los del origen.

## Paso 3. Variables de entorno

Copia los valores de la cuenta vieja (Railway → servicio → **Variables** → icono del ojo) salvo los marcados como **nuevo**.

**`sonora-worker`**

| Variable | Valor |
|----------|-------|
| `DATABASE_URL` | **nuevo:** referencia `${{Postgres.DATABASE_URL}}` (usuario dueño: aplica migraciones) |
| `APP_DB_USER` | `sonora_web` |
| `APP_DB_PASSWORD` | el mismo que en la cuenta vieja (o uno nuevo de 24+ caracteres; entonces cámbialo también en `DATABASE_URL` de la API) |
| `BETTER_AUTH_SECRET` | **el mismo** que en la cuenta vieja (ver la nota de abajo) |
| `API_URL` | **nuevo:** la dirección de `sonora-api` del paso 1.4 |
| `WEB_URL` | `https://sonora-musica-amber.vercel.app` |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_REGION` | **nuevos:** los del bucket nuevo |
| `S3_URL_STYLE` | `virtual` |
| `MAIL_FROM`, `NODE_ENV`, `PLAYER_MODE`, `CLIENT_IP_HEADER`, `DEMO_PASSWORD`, `SEED_ALLOW_REMOTE`, `PURGE_DEMO`, `SMTP_*` | los mismos |

**`sonora-api`**

| Variable | Valor |
|----------|-------|
| `DATABASE_URL` | **nuevo:** `postgresql://sonora_web:<APP_DB_PASSWORD>@${{Postgres.RAILWAY_PRIVATE_DOMAIN}}:5432/${{Postgres.PGDATABASE}}` (usuario de mínimo privilegio) |
| `BETTER_AUTH_SECRET` | **el mismo** que en la cuenta vieja |
| `RESEND_API_KEY` | la misma |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | los mismos |
| `API_URL` | **nuevo:** su propia dirección (paso 1.4) |
| `WEB_URL`, `MAIL_FROM`, `NODE_ENV`, `PLAYER_MODE`, `CLIENT_IP_HEADER`, `SMTP_*` | los mismos |
| `S3_*` | **nuevos:** los del bucket nuevo (`S3_URL_STYLE=virtual`) |
| `DATA_ENCRYPTION_KEY` | solo si la tenías definida: **la misma** |

> **Por qué `BETTER_AUTH_SECRET` (y `DATA_ENCRYPTION_KEY`) deben ser los mismos:** con ellos se cifraron las claves de verificación en dos pasos, las IP de los consentimientos y los textos de las solicitudes ARCO. Con otro valor, la base de datos llega bien pero esos datos ya no se pueden leer, y todas las sesiones abiertas se cierran.

## Paso 4. Desplegar y cambiar la web

1. Despliega **`sonora-worker`** primero. En sus logs debe aparecer `rol sonora_web: creado y miembro de sonora_app` (las migraciones no tienen nada pendiente).
2. Despliega **`sonora-api`** y espera a que el healthcheck pase.
3. Comprueba la API nueva directamente: `https://<api nueva>/api/health` → `{"status":"ok",…}`.
4. En **Vercel** → proyecto de la web → **Settings → Environment Variables** (entornos Production y Preview), cambia **dos** variables y después **Redeploy** la web:
   - **`API_PROXY_URL`** → la dirección de la API nueva (paso 1.4).
   - **`MEDIA_ORIGIN`** → el origen del bucket nuevo: `https://<nombre del bucket>.<host del endpoint>` (con el endpoint `https://t3.storageapi.dev` y el bucket `sonora-media-abc123`, sería `https://sonora-media-abc123.t3.storageapi.dev`). La política de seguridad de la web (CSP) solo deja cargar imágenes de ese origen: si no lo cambias, las fotos no se verán.
5. Prueba en https://sonora-musica-amber.vercel.app: iniciar sesión (con correo y con Google), ver el muro, abrir una foto (comprueba que las imágenes cargan desde el bucket nuevo) y registrar una cuenta nueva (llega el correo).

## Paso 5. Cerrar la cuenta vieja

Cuando todo funcione al menos un día:

1. Borra la carpeta `migracion-…` de tu equipo.
2. En la cuenta vieja, borra el proyecto (esto elimina su base de datos y su bucket: hazlo solo después de verificar).

## Notas sobre los planes gratuitos

- Railway **bloquea el SMTP** en los planes Free, Trial y Hobby: por eso el correo sale por la API de Resend (ya configurado).
- Los planes gratuitos tienen poco crédito al mes. Con 4 piezas (Postgres, bucket, API y worker) el consumo es bajo, pero revisa **Usage** en la cuenta nueva la primera semana.
- Para repetir la migración más adelante, basta con volver a ejecutar estos pasos: los scripts no dependen de la cuenta.
