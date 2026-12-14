# Sonora — Configuración pendiente (la tienes que hacer tú)

> Pasos que requieren tus cuentas, tus pagos o tus decisiones. Cada uno indica dónde va el resultado.

## 1. Login con Google

> **Guía paso a paso, con capturas de qué poner en cada campo: [GUIA_GOOGLE.md](GUIA_GOOGLE.md).** Lo de abajo es el resumen.

1. Entra en <https://console.cloud.google.com> y crea un proyecto llamado "Sonora".
2. **Google Auth Platform → Branding** (antes "Pantalla de consentimiento"):
   - Nombre: Sonora. Correo de asistencia: el tuyo.
   - Público: **Externo**. Mientras esté en modo de prueba, añade tu Gmail en **Usuarios de prueba**.
   - Dominios autorizados: `kikisait0.me`.
   - Enlaces: `https://musica.kikisait0.me/privacidad` y `https://musica.kikisait0.me/terminos`.
3. **Clients → Create client → Web application**:
   - Orígenes autorizados (la web): `http://localhost:3000` y `https://musica.kikisait0.me`.
   - URI de redirección (la **API**, que es quien recibe a Google): `http://localhost:4000/api/auth/callback/google` y `https://api.musica.kikisait0.me/api/auth/callback/google`.
4. Copia el ID y el secreto en `apps/api/.env`:
   ```
   GOOGLE_CLIENT_ID=...
   GOOGLE_CLIENT_SECRET=...
   ```
5. Reinicia `npm run dev:api`. El botón "Continuar con Google" empezará a funcionar.

**En el entorno desplegado** (la web reenvía `/api/*` a la API, así que Google vuelve al dominio de la web):
- Origen autorizado: `https://sonora-musica-amber.vercel.app`.
- URI de redirección: `https://sonora-musica-amber.vercel.app/api/auth/callback/google`.
- Dominio autorizado en Branding: `vercel.app` no se puede verificar; mientras la app esté en **modo de prueba** basta con añadir cada Gmail que vaya a probar en **Usuarios de prueba**.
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

## 7. Entorno de pruebas desplegado (13/12/2026)

| Pieza | Dónde |
|-------|-------|
| Web | Vercel, proyecto `sonora-musica`: https://sonora-musica-amber.vercel.app |
| API, worker, Postgres, bucket `sonora-media` y correo `sonora-mail` | Railway, proyecto «ethicode» (renómbralo a «sonora» en su panel) |
| Correo de pruebas (Mailpit) | https://sonora-mail-production.up.railway.app — usuario y contraseña en la variable `MP_UI_AUTH` del servicio `sonora-mail` |
| Contraseña de las 10 cuentas demo (`<usuario-con-guiones>@demo.sonora.test`) | Variable `DEMO_PASSWORD` del servicio `sonora-worker` |

**Sin datos demo:** el worker tiene `SEED_ALLOW_REMOTE=no` y `PURGE_DEMO=si`, así que en cada despliegue borra las cuentas `@demo.sonora.test` y todo lo suyo (`scripts/purge-demo.mts`). Las canciones y artistas del catálogo se quedan: son datos reales del proveedor. La búsqueda muestra también el catálogo de Deezer, así que encuentra canciones aunque nadie las haya publicado.

**Correo:** hoy va a Mailpit. Para Gmail: crea una contraseña de aplicación en tu cuenta de Google, guárdala en Shared Variables como `SMTP_PASSWORD` y cambia `SMTP_HOST=smtp.gmail.com` y `SMTP_PORT=465` (`SMTP_USER` y `MAIL_FROM` ya apuntan a tu Gmail).

El repositorio es **público** (Railway no tenía acceso al privado).

## 8. Al elegir alojamiento

Se despliegan **dos aplicaciones** (ver [ARQUITECTURA.md](ARQUITECTURA.md)):
- **API** en `api.musica.kikisait0.me` (imagen `apps/api/Dockerfile`), con `API_URL` y `WEB_URL`, más el **worker** (`--target worker`).
- **Web** en `musica.kikisait0.me` (imagen `apps/web/Dockerfile`), compilada con `--build-arg NEXT_PUBLIC_API_URL=https://api.musica.kikisait0.me` y con `MEDIA_ORIGIN` apuntando al almacenamiento.
- Las dos en el **mismo dominio registrable** (subdominios de `kikisait0.me`): así la cookie de sesión funciona sin `SameSite=None`.


Ver [SEGURIDAD.md](SEGURIDAD.md) §7 y §8 y la carpeta `deploy/`:
- CDN/WAF delante y nginx con `deploy/nginx.conf.example`;
- usuario de BD `sonora_web` miembro de `sonora_app` para la app, y el dueño solo para migraciones;
- `CLIENT_IP_HEADER` según el proxy;
- copias de seguridad diarias (`deploy/backup.sh`);
- el worker (`npm run worker`) como segundo proceso.

## 9. Privacidad (v1.6)

- **Datos del responsable:** el Aviso de privacidad muestra los datos de `apps/web/src/lib/legal.ts`. Hoy dice «el equipo desarrollador de Sonora» y «Universidad Politécnica de Chiapas, Suchiapa, Chiapas». La LFPDPPP pide el **nombre completo** de la persona física responsable (o la razón social) y un domicilio: complétalos ahí.
- **Clave de cifrado (opcional):** `DATA_ENCRYPTION_KEY` (32 bytes en base64) en el servicio `sonora-api`. Si no se define, se deriva de `BETTER_AUTH_SECRET`; **cambiar cualquiera de las dos deja ilegibles** las IP de los consentimientos y los textos de las solicitudes ARCO ya guardados.
  ```powershell
  node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
  ```
- **Buzón `privacidad@kikisait0.me`:** créalo (o un reenvío); es el canal de privacidad del aviso. Revisa las solicitudes ARCO en `/staff` → «Solicitudes ARCO» (plazo: 20 días hábiles).
- **Versión de los documentos:** `PRIVACY_DOCS_VERSION` (API, módulo `privacy`) y `LEGAL.version` (web) deben coincidir. Al subirla, todas las cuentas deben aceptar la versión nueva.
