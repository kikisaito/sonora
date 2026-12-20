# Sonora: mover todo lo desplegado a otras cuentas de los mismos servicios

> Actualizada el 20/12/2026 (v3.14). Sustituye a la guía del 14/12, que solo cubría Railway.
> Sirve para pasar cada pieza (Railway, Vercel, dominio, correo, Google, GIPHY y GitHub) a **otra cuenta del mismo servicio** sin perder usuarios, publicaciones, sesiones, MFA ni fotos.
> Los scripts de datos (`deploy/migracion/exportar.sh` e `importar.sh`) se probaron de punta a punta en local.

**Regla de oro:** los secretos (claves, contraseñas, tokens) solo se copian de un panel a otro **a mano, por ti**. Nunca los pegues en un chat, un issue, un commit ni en este documento.

---

## 0. Lo que hay desplegado hoy

| Pieza | Servicio | Qué hay | Dónde se configura |
|---|---|---|---|
| Web (pantallas) | **Vercel**, proyecto `sonora-musica` (carpeta `apps/web`) | `https://sonora.kikisait0.me` (y la vieja `*.vercel.app`, que redirige) | Variables `API_PROXY_URL`, `MEDIA_ORIGIN`, `NEXT_PUBLIC_API_URL`, `CANONICAL_URL` (y opcional `EDGE_SECRET`) |
| API | **Railway**, servicio `sonora-api` | `https://sonora-api-production-….up.railway.app` (nadie la usa directamente: la web le reenvía `/api/*`) | Variables del servicio (§3) |
| Worker (tareas programadas, migraciones al desplegar) | **Railway**, servicio `sonora-worker` | Sin dirección pública | Variables del servicio (§3) |
| Base de datos | **Railway**, servicio `Postgres` (Postgres 18) | Usuarios, publicaciones, colas de pg-boss (esquema `pgboss`), etc. | — |
| Fotos, vídeos y copias de seguridad | **Railway**, Bucket (S3) `sonora-media-…` | Carpetas `avatars/`, `banners/`, `posts/`, `space/`, `backups/` | Credenciales del bucket |
| Dominio | **Namecheap**, `kikisait0.me` | Registro `CNAME sonora → …vercel-dns-017.com` y los de Resend | Advanced DNS |
| Correo | **Resend** | Dominio `kikisait0.me` verificado; clave de envío | `RESEND_API_KEY`, `MAIL_FROM` |
| Entrar con Google | **Google Cloud**, cliente OAuth «Sonora» | ID y secreto | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| GIF | **GIPHY Developers** | Clave de la app «Sonora» | `GIPHY_API_KEY` |
| Código | **GitHub**, `kikisaito/sonora` | Repositorio, CI (`ci.yml`, `codeql.yml`, `zap.yml`), etiquetas `v*` | Railway y Vercel despliegan desde aquí |
| Música | Deezer, iTunes y LRCLIB | **Sin cuenta ni clave**: no hay nada que migrar | — |

> En Railway el proyecto se llama **«ethicode»**. En Namecheap, `kikisait0.me` tiene registros de **otros proyectos** (`see`, `apisee`, `auth`, `reports`, `benchmarking`, `musica`). **No los toques**: de Sonora solo son `sonora`, `send`, `rsend`, `resend._domainkey` y `_dmarc`.

---

## 1. Antes de empezar: decisiones y lo que debes saber

### 1.1 Cada pieza se puede mover por separado

No hace falta mover todo a la vez. Lo que cambia en las demás piezas cuando mueves una:

| Si mueves… | Tienes que cambiar en otro sitio |
|---|---|
| Railway (API, worker, BD, bucket) | Vercel: `API_PROXY_URL` y `MEDIA_ORIGIN` |
| Vercel (web) | Namecheap: el `CNAME sonora` que te dé el proyecto nuevo |
| Dominio a otra cuenta de Namecheap **(mismo nombre)** | Nada: DNS y certificados siguen igual |
| Resend | Railway: `RESEND_API_KEY` (y los registros DNS de Resend) |
| Google Cloud | Railway: `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` |
| GIPHY | Railway: `GIPHY_API_KEY` |
| GitHub (transferir el repositorio) | Reconectar el repositorio en Railway (2 servicios) y en Vercel |

**Orden recomendado si mueves todo:** GitHub → Railway → Vercel → dominio → Resend → Google → GIPHY. Así cada paso se apoya en algo que ya funciona.

### 1.2 Lo que NUNCA debe cambiar (o perderás datos)

Estos valores se copian **idénticos** de la cuenta vieja a la nueva. Antes de empezar, guárdalos en tu gestor de contraseñas:

| Variable | Si cambia… |
|---|---|
| `BETTER_AUTH_SECRET` | Se cierran todas las sesiones y **dejan de funcionar todas las verificaciones en dos pasos (MFA)**, porque su clave está cifrada con él |
| `DATA_ENCRYPTION_KEY` (y `DATA_ENCRYPTION_KEY_PREVIOUS` si existe) | Quedan ilegibles las IP de los consentimientos y los textos de las solicitudes ARCO. Si no está definida, se deriva de `BETTER_AUTH_SECRET` |
| `BACKUP_ENCRYPTION_KEY` | Las copias de seguridad cifradas (`backups/*.dump.enc`) ya no se pueden abrir |
| El **dominio** `sonora.kikisait0.me` | Las **passkeys** se atan al dominio (`WEB_URL`): con otro dominio hay que volver a crearlas todas. También cambian Google, Resend y la cookie de sesión. Mantén el dominio |

### 1.3 Ventana de mantenimiento

Desde que exportas la base de datos hasta que la web apunta a la API nueva, lo que alguien publique en la vieja **no pasa a la nueva**. Elige un momento sin uso: unos 30 a 45 minutos si mueves Railway, y unos minutos más si también mueves la web y el dominio.

### 1.4 Planes y costes

- **Railway:** el periodo de prueba de la cuenta actual termina hacia el **30/12/2026**. En la cuenta nueva revisa el plan antes de empezar. Con 4 piezas (Postgres, bucket, API y worker) el consumo es bajo, pero mira **Usage** la primera semana. Railway **bloquea el SMTP** en Free, Trial y Hobby: por eso el correo sale por la API de Resend.
- **Vercel:** el plan Hobby es gratuito pero solo para uso no comercial.
- **Resend gratuito:** 100 correos al día y 3 000 al mes.
- **Dominio:** `kikisait0.me` **vence el 4 de marzo de 2027** y la renovación automática está **desactivada**. Si lo mueves de cuenta, actívala en la cuenta nueva.

### 1.5 Requisitos en tu equipo

- Docker Desktop encendido. Los scripts usan las imágenes `postgres:18` y `rclone/rclone`; no hace falta instalar nada más.
- Git Bash (Windows) o cualquier terminal bash, en la raíz del repositorio.
- Acceso a la cuenta vieja **y** a la nueva de cada servicio que muevas.

### 1.6 La víspera

1. **Copia de seguridad manual** en la cuenta vieja: Railway → `sonora-worker` → abre una consola o, desde tu equipo con las variables de producción, ejecuta `npm run worker -w @sonora/api -- --once db-backup`. Descarga la copia del bucket (`backups/`) y guárdala **fuera** de Railway.
2. **Baja el TTL** del registro `CNAME sonora` en Namecheap a 300 s (ya está en 300). Así el cambio de DNS se nota en minutos.
3. Apunta en tu gestor de contraseñas los valores de §1.2 y el resto de variables de §3 (Railway → servicio → **Variables** → icono del ojo).
4. Crea las cuentas nuevas que vayas a usar y entra en todas para comprobar el acceso.

---

## 2. GitHub (solo si el repositorio cambia de cuenta)

Si el código se queda en `kikisaito/sonora`, sáltate este paso: las cuentas nuevas de Railway y Vercel pueden desplegar desde un repositorio público ajeno, o puedes dar acceso a la cuenta nueva como colaboradora.

Para moverlo:

1. GitHub → repositorio → **Settings → General → Danger Zone → Transfer ownership** → la cuenta u organización nueva. Se mueven el código, las etiquetas `v*`, los issues y los workflows. GitHub deja una redirección desde el nombre viejo.
2. En la cuenta nueva: **Settings → Actions → General**: comprueba que las Actions están permitidas. El CI no usa secretos guardados en GitHub (levanta su propia Postgres), así que no hay nada más que copiar. Si activaste reglas de rama o la comprobación obligatoria del CI, vuelve a crearlas en **Settings → Branches**.
3. En tu equipo: `git remote set-url origin https://github.com/<cuenta-nueva>/sonora.git`.
4. Instala la app de **Railway** y la de **Vercel** en la cuenta nueva de GitHub (te lo pedirán al conectar el repositorio en los pasos siguientes) y dales acceso solo a este repositorio.
5. Si **no** mueves Railway o Vercel, reconecta allí el repositorio (Railway: servicio → **Settings → Source**; Vercel: **Settings → Git**). Si no, el siguiente push no desplegará.

---

## 3. Railway: API, worker, base de datos y fotos

### 3.1 Crear el proyecto en la cuenta nueva

1. Entra en Railway con la **cuenta nueva** → **New Project** → **Deploy PostgreSQL**. Cuando termine, en el servicio Postgres → **Settings → Networking**, activa **TCP Proxy**: lo necesitan los scripts para conectarse desde tu equipo.
2. En el mismo proyecto: **+ New → Bucket**. En su pestaña **Credentials** verás el endpoint, el nombre del bucket, la access key y la secret key.
3. **+ New → GitHub Repo** → el repositorio de Sonora. Renombra el servicio a **`sonora-worker`** y en **Settings**:
   - **Build → Dockerfile Path:** `apps/api/Dockerfile.worker`
   - **Deploy → Pre-deploy Command:**
     ```
     sh -c 'npx dbmate --no-dump-schema --wait --wait-timeout 90s up && npx tsx scripts/ensure-app-role.mts && if [ "$SEED_ALLOW_REMOTE" = si ]; then npx tsx scripts/seed-demo.mts; fi && npx tsx scripts/purge-demo.mts'
     ```
   - **Restart policy:** On failure, 5 reintentos.
4. Otra vez **+ New → GitHub Repo** → el mismo repositorio. Renombra a **`sonora-api`** y en **Settings**:
   - **Build → Dockerfile Path:** `apps/api/Dockerfile`
   - **Deploy → Healthcheck Path:** `/api/health` (timeout 120 s)
   - **Networking → Generate Domain**: anota la dirección (`https://sonora-api-….up.railway.app`).

**No despliegues todavía.** Si Railway lanzó un despliegue al crear los servicios, no pasa nada: fallará por falta de variables. Primero van los datos.

### 3.2 Copiar los datos (desde tu equipo, en la ventana de mantenimiento)

**Exportar del proyecto viejo.** En la cuenta **vieja**, copia del servicio Postgres la variable **`DATABASE_PUBLIC_URL`** y, del bucket, sus credenciales. Desde la raíz del repositorio:

```bash
ORIGEN_DATABASE_URL='<DATABASE_PUBLIC_URL del Postgres viejo>' \
ORIGEN_S3_ENDPOINT='<endpoint del bucket viejo>' ORIGEN_S3_BUCKET='<bucket viejo>' \
ORIGEN_S3_ACCESS_KEY='<access key vieja>' ORIGEN_S3_SECRET_KEY='<secret key vieja>' \
./deploy/migracion/exportar.sh
```

Crea una carpeta `migracion-AAAAMMDDTHHMMSSZ` con `sonora.dump` (toda la base de datos, incluidas las colas del worker) e `imagenes/` (todo el bucket, incluidas las copias de `backups/`). **Contiene datos personales**: no la subas a ningún sitio y bórrala al terminar.

**Importar en el proyecto nuevo.** Con los datos del Postgres y del bucket **nuevos**:

```bash
MIGRACION_DIR='./migracion-AAAAMMDDTHHMMSSZ' \
DESTINO_DATABASE_URL='<DATABASE_PUBLIC_URL del Postgres nuevo>' \
DESTINO_S3_ENDPOINT='<endpoint del bucket nuevo>' DESTINO_S3_BUCKET='<bucket nuevo>' \
DESTINO_S3_ACCESS_KEY='<access key nueva>' DESTINO_S3_SECRET_KEY='<secret key nueva>' \
./deploy/migracion/importar.sh
```

El script se niega a continuar si la base de datos de destino no está vacía. Al final muestra cuántos usuarios y publicaciones cargó: **deben coincidir** con los del origen. Las fotos se guardan con la misma ruta, así que la base de datos no cambia: solo cambia el bucket que las sirve.

> Un aviso de `pg_restore` sobre el dueño de algún objeto es normal (se usa `--no-owner`). Un error que detiene el script, no: revisa que el Postgres nuevo sea la versión 18 o superior.

### 3.3 Variables de entorno

Copia los valores de la cuenta vieja (Railway → servicio → **Variables** → icono del ojo) salvo los marcados como **nuevo**. Lo más cómodo: en el proyecto nuevo, **Settings → Shared Variables** para lo que comparten los dos servicios, y en cada servicio la referencia `${{shared.NOMBRE}}`.

**`sonora-worker`**

| Variable | Valor |
|---|---|
| `DATABASE_URL` | **nuevo:** referencia `${{Postgres.DATABASE_URL}}` (usuario dueño: aplica las migraciones) |
| `APP_DB_USER` | `sonora_web` |
| `APP_DB_PASSWORD` | el mismo (o uno nuevo de 24+ caracteres; entonces úsalo también en `DATABASE_URL` de la API) |
| `BETTER_AUTH_SECRET` | **el mismo** (§1.2) |
| `DATA_ENCRYPTION_KEY`, `DATA_ENCRYPTION_KEY_PREVIOUS` | **los mismos**, si existen |
| `BACKUP_ENCRYPTION_KEY` | **la misma** |
| `API_URL` | **nuevo:** la dirección de `sonora-api` (§3.1 paso 4) |
| `WEB_URL` | `https://sonora.kikisait0.me` |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_REGION` | **nuevos:** los del bucket nuevo |
| `S3_URL_STYLE` | `virtual` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | los mismos (o los nuevos si mueves Google, §7) |
| `STAFF_EMAIL` | el mismo, si lo usas (da el rol de staff a esa cuenta al desplegar) |
| `MAIL_FROM`, `NODE_ENV`, `PLAYER_MODE`, `CLIENT_IP_HEADER`, `LYRICS_ENABLED` | los mismos |
| `SEED_ALLOW_REMOTE` | `no` |
| `PURGE_DEMO` | `si` (borra las cuentas de demostración en cada despliegue) |
| `DEMO_PASSWORD`, `SMTP_*` | no hacen falta en producción (con `SEED_ALLOW_REMOTE=no` y Resend) |

**`sonora-api`**

| Variable | Valor |
|---|---|
| `DATABASE_URL` | **nuevo:** `postgresql://sonora_web:<APP_DB_PASSWORD>@${{Postgres.RAILWAY_PRIVATE_DOMAIN}}:5432/${{Postgres.PGDATABASE}}` (usuario de mínimo privilegio) |
| `BETTER_AUTH_SECRET`, `DATA_ENCRYPTION_KEY`, `DATA_ENCRYPTION_KEY_PREVIOUS` | **los mismos** (§1.2) |
| `API_URL` | **nuevo:** su propia dirección |
| `WEB_URL` | `https://sonora.kikisait0.me` |
| `S3_*` | **nuevos:** los del bucket nuevo (`S3_URL_STYLE=virtual`) |
| `RESEND_API_KEY`, `MAIL_FROM` | los mismos (o los nuevos si mueves Resend, §6) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | los mismos (o los nuevos, §7) |
| `GIPHY_API_KEY` | la misma (o la nueva, §8) |
| `EDGE_SECRET` | solo si lo activaste (§4.3); el mismo valor que en Vercel |
| `NODE_ENV`, `PLAYER_MODE`, `CLIENT_IP_HEADER`, `LYRICS_ENABLED`, `PASSWORD_BREACH_CHECK` | los mismos |

### 3.4 Desplegar

1. Despliega **`sonora-worker`** primero. En sus registros debe aparecer `rol sonora_web: creado y miembro de sonora_app`, y las migraciones no deben tener nada pendiente (ya venían en la copia).
2. Despliega **`sonora-api`** y espera a que pase el healthcheck.
3. Comprueba la API nueva directamente: `https://<api nueva>/api/health` → `{"status":"ok",…}`.
4. **Apaga el worker viejo** (Railway viejo → `sonora-worker` → **Deployments** → en el despliegue activo, **Remove**) para que no haya dos workers con tareas programadas en dos bases de datos distintas.

---

## 4. Vercel: la web

### 4.1 Si la web se queda en la misma cuenta de Vercel

Solo cambian **dos** variables (Production y Preview) y después **Redeploy**:

- **`API_PROXY_URL`** → la dirección de la API nueva.
- **`MEDIA_ORIGIN`** → el origen del bucket nuevo: `https://<nombre del bucket>.<host del endpoint>`. Por ejemplo, con el endpoint `https://t3.storageapi.dev` y el bucket `sonora-media-abc123`: `https://sonora-media-abc123.t3.storageapi.dev`. La política de seguridad de la web (CSP) solo deja cargar imágenes de ese origen: si no lo cambias, **las fotos no se verán**.

### 4.2 Si la web pasa a otra cuenta de Vercel

1. Cuenta nueva → **Add New → Project** → importa el repositorio de Sonora.
   - **Root Directory:** `apps/web`
   - **Framework:** Next.js (lo detecta solo). No cambies los comandos de build ni de instalación.
   - Marca la opción de incluir archivos de fuera del directorio raíz (es un monorepo: la web usa `packages/contracts`).
2. **Settings → Environment Variables**. Son 4 y ninguna es secreta:

   | Variable | Entornos | Valor |
   |---|---|---|
   | `NEXT_PUBLIC_API_URL` | Production y Preview | `/` (la web reenvía `/api/*` a la API: mismo origen) |
   | `API_PROXY_URL` | Production y Preview | la dirección de la API (la nueva si moviste Railway) |
   | `MEDIA_ORIGIN` | Production y Preview | el origen del bucket (§4.1) |
   | `CANONICAL_URL` | solo Production | `https://sonora.kikisait0.me` (la dirección `*.vercel.app` redirige aquí) |

   `NEXT_PUBLIC_*` se fija **al compilar**: si la cambias, hay que volver a desplegar.
3. **Deploy.** Abre la dirección `*.vercel.app` que te da: debe redirigir a `sonora.kikisait0.me`. Hasta que cambies el DNS, esa dirección todavía es la web vieja.
4. **Settings → Domains → Add** → `sonora.kikisait0.me`. Antes, quítalo del proyecto viejo (**Settings → Domains → Remove**): un dominio solo puede estar en un proyecto. Vercel te mostrará el `CNAME` que necesita (`…vercel-dns-0xx.com`) y, si lo pide, un `TXT` de verificación (`_vercel`).
5. En **Namecheap → Domain List → kikisait0.me → Advanced DNS**:
   - Cambia el valor del `CNAME` **`sonora`** por el nuevo.
   - Si Vercel pidió el `TXT _vercel`, añádelo.
   - No toques los demás registros.
6. En unos minutos Vercel marca el dominio como **Valid Configuration** y emite el certificado HTTPS.
7. **Analytics, Speed Insights y Firewall** no se copian: actívalos en el proyecto nuevo si los usabas.

### 4.3 `EDGE_SECRET` (opcional)

Hoy **no** está activado. Si lo activas en la cuenta nueva (para que nadie pueda usar la dirección directa de Railway), el orden importa: primero ponlo en **Vercel** y vuelve a desplegar la web, y después pon el mismo valor en `sonora-api` y despliega. Ver [CONFIGURACION.md §7.1](CONFIGURACION.md).

---

## 5. Dominio (Namecheap)

### 5.1 Mismo dominio, otra cuenta de Namecheap

Namecheap lo llama **Push domain** (cambio de cuenta dentro de Namecheap; no es una transferencia a otro registrador, así que no hay bloqueo de 60 días ni pago):

1. Cuenta vieja → **Domain List** → `kikisait0.me` → **Manage → Sharing & Transfer → Push Domain**. Escribe el usuario de la cuenta nueva y su correo.
2. La cuenta nueva lo acepta desde el aviso que recibe.
3. Los registros DNS **se conservan**. Revísalos en **Advanced DNS** de la cuenta nueva y compáralos con la tabla de §0.
4. Activa **Auto-Renew** (vence el 4/3/2027) y la protección de privacidad del titular (**WhoisGuard / Withheld for Privacy**) en la cuenta nueva.
5. Cambia el correo de contacto del titular si era el de la cuenta vieja: lo usa ICANN para verificar el dominio, y si nadie confirma ese correo el dominio se puede suspender.

> Recuerda que `kikisait0.me` también sirve a otros proyectos tuyos (`see`, `apisee`, etc.). Moverlo de cuenta no les afecta mientras no borres sus registros.

### 5.2 Otro dominio (no recomendado)

Si algún día Sonora cambia de dominio, además de todo lo anterior:

- `WEB_URL` (API y worker) y `CANONICAL_URL` (Vercel) con el dominio nuevo.
- **Las passkeys dejan de servir**: cada persona tendrá que crear una nueva.
- Google: orígenes, URI de redirección y dominio autorizado nuevos (§7).
- Resend: verificar el dominio nuevo y cambiar `MAIL_FROM` (§6).
- Textos legales (`apps/web/src/lib/legal.ts`) y el buzón `privacidad@…`.
- La sesión de todo el mundo se cierra (la cookie es del dominio viejo).

---

## 6. Correo (Resend)

Solo si cambias de cuenta de Resend:

1. Cuenta nueva → **Domains → Add Domain** → `kikisait0.me` (región **us-east-1**).
2. Resend mostrará sus registros (DKIM en `resend._domainkey`, y `send` / `rsend` para el envío y el rebote). En Namecheap, **sustituye** los valores viejos por los nuevos. El `TXT _dmarc` se queda igual.
3. Cuando el dominio salga como **Verified**, crea una API key con permiso **Sending access** limitado a `kikisait0.me`.
4. Railway → `sonora-api` → `RESEND_API_KEY` = la clave nueva (y `MAIL_FROM=Sonora <notificaciones@kikisait0.me>` si no estaba). Despliega.
5. **Revoca la clave vieja** en la cuenta vieja de Resend.
6. Prueba: regístrate con un correo real; el correo de verificación debe llegar en segundos (revisa spam la primera vez).

> Mientras el dominio no esté verificado en la cuenta nueva, los correos fallan: haz este paso en un momento tranquilo o verifica antes de cambiar la clave.

---

## 7. Entrar con Google (Google Cloud)

Solo si cambias de cuenta de Google Cloud. Guía con capturas: [GUIA_GOOGLE.md](GUIA_GOOGLE.md).

1. <https://console.cloud.google.com> con la cuenta nueva → crea el proyecto «Sonora».
2. **Google Auth Platform → Branding**: nombre Sonora, tu correo de asistencia, público **Externo**, dominio autorizado `kikisait0.me`, enlaces `https://sonora.kikisait0.me/privacidad` y `/terminos`.
3. **Clients → Create client → Web application**:
   - Orígenes autorizados: `https://sonora.kikisait0.me` (y `http://localhost:3000` para desarrollo).
   - URI de redirección: `https://sonora.kikisait0.me/api/auth/callback/google` (y `http://localhost:4000/api/auth/callback/google`).
4. Si la app sigue en **modo de prueba**, añade en **Audience → Test users** los Gmail que puedan entrar. Para que entre cualquiera, publícala (**Publish app**); con los permisos básicos (correo y perfil) no hace falta la revisión de Google.
5. Railway → `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` nuevos en `sonora-api` y `sonora-worker`. Despliega.
6. Comprueba `https://sonora.kikisait0.me/api/config` → `"googleSignIn": true`, y entra con Google.

**Las cuentas que ya entraban con Google siguen funcionando:** Sonora las reconoce por el identificador de Google de la persona, que no depende del cliente OAuth. Si alguna no pudiera entrar, puede usar «¿Olvidaste tu contraseña?» con su correo.

Después, borra el cliente OAuth viejo.

---

## 8. GIF (GIPHY)

1. <https://developers.giphy.com> con la cuenta nueva → **Create an App → API** → «Sonora».
2. Railway → `sonora-api` → `GIPHY_API_KEY` = la clave nueva. Despliega.
3. `https://sonora.kikisait0.me/api/config` debe decir `"gifs": true`.
4. Borra la app vieja.

Los GIF ya publicados no dependen de la clave: se guardó su dirección de GIPHY.

---

## 9. Comprobar que todo funciona

Con la web ya apuntando a lo nuevo, en `https://sonora.kikisait0.me`:

- [ ] `/api/health` → `{"status":"ok"}`.
- [ ] Entrar con correo y contraseña en una cuenta que ya existía.
- [ ] Entrar en una cuenta con **verificación en dos pasos**: el código de la app funciona (prueba de que `BETTER_AUTH_SECRET` es el mismo).
- [ ] Entrar con **Google** y con una **passkey**.
- [ ] El muro, Explorar y un perfil muestran **fotos** (prueba de `MEDIA_ORIGIN` y del bucket nuevo).
- [ ] Publicar una canción con foto; darle me gusta; comentar.
- [ ] Registrar una cuenta nueva: el **correo** de verificación llega.
- [ ] Buscar un GIF al publicar.
- [ ] Panel de staff (`/staff`): las solicitudes ARCO se leen (prueba de `DATA_ENCRYPTION_KEY`).
- [ ] Al día siguiente: el worker hizo la copia de las 03:30 UTC (`backups/` del bucket nuevo) y las tareas `post-colors`, `reco-recompute` y `badges-award` aparecen en sus registros.
- [ ] Railway nuevo → **Usage**: el consumo es razonable.

---

## 10. Si algo sale mal (volver atrás)

Mientras no borres nada de la cuenta vieja, volver atrás es cambiar de nuevo lo que apunta a lo nuevo:

1. Vercel → `API_PROXY_URL` y `MEDIA_ORIGIN` con los valores viejos → **Redeploy**. Si moviste la web, vuelve a poner el `CNAME sonora` viejo en Namecheap y el dominio en el proyecto viejo de Vercel.
2. Reactiva el worker viejo (**Redeploy** de su último despliegue).
3. Lo que se haya publicado en lo nuevo durante la prueba se pierde: por eso conviene probar primero con la ventana de mantenimiento todavía abierta.

---

## 11. Cerrar las cuentas viejas

Cuando todo funcione **al menos una semana**:

1. Descarga una copia de seguridad del bucket nuevo y guárdala fuera de Railway.
2. Borra la carpeta `migracion-…` de tu equipo.
3. Railway viejo: borra el proyecto. Esto elimina su base de datos y su bucket: hazlo solo después de verificar.
4. Vercel viejo: borra el proyecto (o quita su dominio si lo quieres conservar).
5. Revoca las claves viejas de Resend, Google y GIPHY si no lo hiciste.
6. Actualiza [CONFIGURACION.md §7](CONFIGURACION.md) si cambió algún nombre o dirección.

---

## 12. Resumen de lo que solo puedes hacer tú

Crear las cuentas, aceptar sus términos, elegir y pagar los planes, copiar los secretos de un panel a otro, aceptar el Push del dominio, verificar el dominio en Resend y publicar la app de Google. Todo lo demás se puede repetir con esta guía y los dos scripts, que no dependen de la cuenta.
