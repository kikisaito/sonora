# Sonora — Configuración pendiente (la tienes que hacer tú)

> Pasos que requieren tus cuentas, tus pagos o tus decisiones. Cada uno indica dónde va el resultado.

## 1. Login con Google

> **Guía paso a paso, con capturas de qué poner en cada campo: [GUIA_GOOGLE.md](GUIA_GOOGLE.md).** Lo de abajo es el resumen.

1. Entra en <https://console.cloud.google.com> y crea un proyecto llamado "Sonora".
2. **Google Auth Platform → Branding** (antes "Pantalla de consentimiento"):
   - Nombre: Sonora. Correo de asistencia: el tuyo.
   - Público: **Externo**. Mientras esté en modo de prueba, añade tu Gmail en **Usuarios de prueba**.
   - Dominios autorizados: `kikisait0.me`.
   - Enlaces: `https://sonora.kikisait0.me/privacidad` y `https://sonora.kikisait0.me/terminos`.
3. **Clients → Create client → Web application**:
   - Orígenes autorizados (la web): `http://localhost:3000` y `https://sonora.kikisait0.me`.
   - URI de redirección (la **API**, que es quien recibe a Google): `http://localhost:4000/api/auth/callback/google` y `https://sonora.kikisait0.me/api/auth/callback/google` (en producción la web reenvía `/api/*` a la API).
4. Copia el ID y el secreto en `apps/api/.env`:
   ```
   GOOGLE_CLIENT_ID=...
   GOOGLE_CLIENT_SECRET=...
   ```
5. Reinicia `npm run dev:api`. El botón "Continuar con Google" empezará a funcionar.

**En el entorno desplegado** (la web reenvía `/api/*` a la API, así que Google vuelve al dominio de la web):
- Orígenes autorizados: `https://sonora.kikisait0.me`. (La antigua `https://sonora-musica-amber.vercel.app` ya solo redirige al dominio: se puede quitar de Google cuando quieras.)
- URI de redirección: `https://sonora.kikisait0.me/api/auth/callback/google`.
- Dominio autorizado en Branding: `kikisait0.me` (tuyo y verificable). Mientras la app esté en **modo de prueba**, solo pueden entrar con Google los Gmail añadidos en **Usuarios de prueba**.
- En Railway → proyecto → **Shared Variables**, añade `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`, y en los servicios `sonora-api` y `sonora-worker` las referencias `${{shared.GOOGLE_CLIENT_ID}}` y `${{shared.GOOGLE_CLIENT_SECRET}}`.

Los botones de Google solo aparecen cuando la API tiene las dos variables (`/api/config` devuelve `googleSignIn: true`).

## 2. Secretos

- **Local:** `BETTER_AUTH_SECRET` ya está generado en tu `.env` (no se sube a GitHub).
- **Producción:** genera uno **distinto** y guárdalo solo en el gestor de secretos del alojamiento:
  ```powershell
  node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
  ```
  Si lo cambias, las sesiones abiertas se cierran y **los MFA activados dejan de funcionar**, porque su clave está cifrada con él. Elige el definitivo antes de lanzar.

## 3. Correo (Resend + dominio, por API)

Railway **bloquea el SMTP** en los planes Free, Trial y Hobby (solo lo permite en Pro). Por eso, en producción los correos salen por la **API HTTPS de Resend**: basta con definir `RESEND_API_KEY` en el servicio `sonora-api` (módulo `mail`, `resend.ts`). Sin esa variable se usa SMTP (Mailpit en local y en las pruebas).

1. Crea una cuenta en <https://resend.com> y añade el dominio `kikisait0.me` (región us-east-1).
2. Copia en **Namecheap → Domain List → kikisait0.me → Advanced DNS** los registros que muestra Resend (TXT de DKIM en `resend._domainkey`, MX y TXT de SPF en `send`) y, recomendado, `TXT` en `_dmarc` con `v=DMARC1; p=none; rua=mailto:privacidad@kikisait0.me`.
3. Cuando Resend marque el dominio como **Verified**, crea una API key con permiso **Sending access** solo para `kikisait0.me`.
4. En Railway → `sonora-api` → Variables: `RESEND_API_KEY=<la clave>` y `MAIL_FROM=Sonora <notificaciones@kikisait0.me>`. Despliega.
5. Prueba: regístrate con un correo real; el de verificación debe llegar en segundos (revisa spam la primera vez).

Límites del plan gratuito: 100 correos al día y 3 000 al mes. Si la clave se filtra, revócala en Resend y crea otra.

## 4. Dominio

⚠️ `kikisait0.me` **vence el 4 de marzo de 2027** y la renovación automática está **desactivada**. Actívala en **Namecheap → Domain List → kikisait0.me → Auto-Renew**, o renuévalo manualmente antes de esa fecha.

## 5. Proveedores de música

Lee [PROVEEDORES.md](PROVEEDORES.md). Mínimo: registra Sonora como app en <https://developers.deezer.com/myapps>, describe el uso real y pide su confirmación por escrito.

Mientras no haya respuesta, puedes lanzar con los **reproductores oficiales**: pon `PLAYER_MODE=embed` en el entorno de producción y reinicia.

## 6. Textos legales

`/terminos` y `/privacidad` están redactados a partir de lo que hace la app, pero **son un borrador**. Antes de lanzar:
- que los revise alguien de leyes, según el país donde operes (en México, la LFPDPPP);
- indicar quién es el responsable legal del tratamiento de datos;
- si cambias algo importante, sube `TERMS_VERSION` en `src/server/modules/users/schemas.ts`: la app pedirá aceptarlos de nuevo.

## 7. Entorno desplegado

| Pieza | Dónde |
|-------|-------|
| Web | Vercel: https://sonora.kikisait0.me (dominio propio; `WEB_URL` y `API_URL` de la API y del worker). La antigua https://sonora-musica-amber.vercel.app redirige aquí (308, variable `CANONICAL_URL` de Vercel; `apps/web/src/lib/canonical.ts`). Las passkeys creadas en la dirección vieja hay que volver a crearlas |
| API, worker, Postgres y almacenamiento de imágenes | Railway (servicios `sonora-api` y `sonora-worker`, base de datos y bucket del proyecto) |
| Correo | Resend, por API (§3) |

Los secretos (claves, contraseñas, `DEMO_PASSWORD`) viven solo en las variables de Railway y Vercel, nunca en el repositorio ni en esta documentación.

**Sin datos demo:** el worker tiene `SEED_ALLOW_REMOTE=no` y `PURGE_DEMO=si`, así que en cada despliegue borra las cuentas `@demo.sonora.test` y todo lo suyo (`scripts/purge-demo.mts`). Las canciones y artistas del catálogo se quedan: son datos reales del proveedor.

Para mover todo a otra cuenta de Railway: [MIGRACION.md](MIGRACION.md).

## 7.1 Solo a través de la web (`EDGE_SECRET`)

Para que nadie use la dirección directa de Railway (saltándose los límites de Vercel):
1. Genera un valor aleatorio largo en tu equipo: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.
2. Ponlo como `EDGE_SECRET` en **Vercel** (proyecto de la web, Production) y vuelve a desplegar la web.
3. Después ponlo, con el mismo valor, en **Railway → sonora-api → Variables** y despliega.
El orden importa: primero la web (que empieza a enviar la cabecera) y luego la API (que empieza a exigirla). Sin la variable no se comprueba nada.

## 7.2 Copias de seguridad

El worker hace una copia diaria de la BD (`db-backup`, 03:30 UTC) en el almacenamiento privado, carpeta `backups/`, y conserva 14 días. Para restaurar: descarga la copia desde Railway (bucket) y ejecuta `pg_restore --no-owner --dbname=<url de una BD vacía> sonora-<fecha>.dump`. Copia a mano: `npm run worker -w @sonora/api -- --once db-backup`. Recomendado: de vez en cuando, descargar una copia y guardarla fuera de Railway.

**Copias cifradas (desde el 16/12/2026).** Se guardan como `backups/sonora-<fecha>.dump.enc`, cifradas con AES-256-GCM. La clave es `BACKUP_ENCRYPTION_KEY` (32 bytes en base64; genérala con `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`, ponla en Railway en `sonora-worker` y **guarda una copia fuera de Railway**, por ejemplo en tu gestor de contraseñas). Si no está, se deriva de `DATA_ENCRYPTION_KEY` o de `BETTER_AUTH_SECRET`. Para restaurar: descarga la copia, ejecuta `npm run backup:decrypt -w @sonora/api -- <archivo>.dump.enc` (con las mismas variables que producción en `apps/api/.env`) y luego `pg_restore` sobre una BD vacía. Borra el `.dump` descifrado al terminar.

### 7.3 Ensayo de restauración (16/12/2026)

Se ensayó el ciclo completo con el mismo formato que usa el worker (`pg_dump --format=custom`):

1. `pg_dump -U sonora -d sonora --format=custom --no-owner -f ensayo.dump` (390 KB).
2. `createdb ensayo_restauracion` y `pg_restore -d ensayo_restauracion --no-owner --exit-on-error ensayo.dump`.
3. Comparación: mismas filas en `users` (25), `posts` (27), `comments` (8), `comment_likes` (3) y `notifications` (15); misma última migración (`20261216000032`); 75 triggers en las dos; funciones operativas (`gen_short_id()`, `can_view_post()`).

Tiempo total: **5 s**. Repetir el ensayo cada vez que cambie mucho el esquema y, al menos una vez por trimestre, con una copia real descargada de producción (en una BD vacía, nunca sobre la de producción).

## 8. Al elegir alojamiento

Se despliegan **dos aplicaciones** (ver [ARQUITECTURA.md](ARQUITECTURA.md)). Hoy: la web en Vercel (`sonora.kikisait0.me`) reenvía `/api/*` a la API y al worker en Railway (sección 7). Si algún día se alojan con Docker en otro sitio:
- **API** (imagen `apps/api/Dockerfile`), con `API_URL` y `WEB_URL`, más el **worker** (`--target worker`).
- **Web** (imagen `apps/web/Dockerfile`), compilada con `--build-arg NEXT_PUBLIC_API_URL=<dirección de la API>` y con `MEDIA_ORIGIN` apuntando al almacenamiento. Con `API_PROXY_URL` la web reenvía `/api/*` y las dos quedan en el mismo origen (como ahora).
- Si van en dos direcciones, que sean del **mismo dominio registrable** (por ejemplo `sonora.kikisait0.me` y `api.sonora.kikisait0.me`): así la cookie de sesión funciona sin `SameSite=None`.


Ver [SEGURIDAD.md](SEGURIDAD.md) §7 y §8 y la carpeta `deploy/`:
- CDN/WAF delante y nginx con `deploy/nginx.conf.example`;
- usuario de BD `sonora_web` miembro de `sonora_app` para la app, y el dueño solo para migraciones;
- `CLIENT_IP_HEADER` según el proxy (lista separada por comas; por defecto `x-vercel-forwarded-for,x-real-ip`, el caso Vercel → Railway);
- copias de seguridad diarias (`deploy/backup.sh`);
- el worker (`npm run worker`) como segundo proceso.

## 9. Privacidad (v1.6)

- **Datos del responsable:** el Aviso de privacidad y los Términos muestran los datos de `apps/web/src/lib/legal.ts` (texto final en [AVISO_DE_PRIVACIDAD.md](AVISO_DE_PRIVACIDAD.md)). La LFPDPPP pide el **domicilio completo** del responsable: hoy dice solo «Chiapas, México».
- **Clave de cifrado (opcional):** `DATA_ENCRYPTION_KEY` (32 bytes en base64) en el servicio `sonora-api`. Si no se define, se deriva de `BETTER_AUTH_SECRET`; **cambiar cualquiera de las dos deja ilegibles** las IP de los consentimientos y los textos de las solicitudes ARCO ya guardados.
  ```powershell
  node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
  ```
- **Buzón `privacidad@kikisait0.me`:** créalo (o un reenvío); es el canal de privacidad del aviso. Revisa las solicitudes ARCO en `/staff` → «Solicitudes ARCO» (plazo: 20 días hábiles).
- **Versión de los documentos:** `PRIVACY_DOCS_VERSION` (API, módulo `privacy`) y `LEGAL.version` (web) deben coincidir. Al subirla, todas las cuentas deben aceptar la versión nueva.

## GIF de GIPHY

1. Crea una cuenta en **developers.giphy.com** → **Create an App** → **API** → nombre «Sonora».
2. Copia la **API Key** (la gratuita es de tipo *beta*: pocas búsquedas por hora; Sonora guarda las búsquedas 10 min para gastar menos. Cuando haya más uso, pide en el mismo panel la clave de producción).
3. En Railway → `sonora-api` → Variables: `GIPHY_API_KEY=<la clave>`. Despliega.
4. Comprueba `https://sonora.kikisait0.me/api/config`: debe decir `"gifs":true`. Sin la variable, el botón de GIF no aparece.

