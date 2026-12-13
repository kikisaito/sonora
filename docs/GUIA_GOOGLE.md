# Guía: iniciar sesión con Google en Sonora

> Para hacerla tú, con calma. Tardas unos 15 minutos. Al terminar, en la web aparecen los botones «Continuar con Google» y «Registrarme con Google».

## Qué vas a conseguir

Dos datos que Google te da al registrar Sonora como aplicación:

| Dato | Cómo se ve | ¿Es secreto? |
|------|------------|--------------|
| **ID de cliente** (`GOOGLE_CLIENT_ID`) | `123456789-abc….apps.googleusercontent.com` | No, pero no hace falta compartirlo |
| **Secreto de cliente** (`GOOGLE_CLIENT_SECRET`) | `GOCSPX-…` | **Sí.** No lo pegues en chats, correos ni en el código |

Los dos van en **Railway**, en las variables del proyecto. En ningún otro sitio.

---

## Paso 1. Crear el proyecto en Google Cloud

1. Entra en **https://console.cloud.google.com** con tu cuenta de Google.
2. Si es la primera vez, acepta los términos de Google Cloud. **No hace falta** poner tarjeta ni activar la prueba de pago.
3. Arriba a la izquierda, junto al logotipo, pulsa el **selector de proyectos** → **Proyecto nuevo**.
4. Nombre: `Sonora`. Organización: *Sin organización*. Pulsa **Crear**.
5. Cuando termine, vuelve al selector y **elige el proyecto Sonora** (comprueba que su nombre aparece arriba).

## Paso 2. Pantalla de consentimiento (lo que ve la gente al entrar)

1. En el buscador de arriba escribe **Google Auth Platform** y ábrelo (también está en el menú ☰ → *APIs y servicios* → *Pantalla de consentimiento de OAuth*).
2. Pulsa **Comenzar** (*Get started*) y rellena:
   - **Información de la aplicación**: nombre `Sonora`; correo de asistencia: tu Gmail.
   - **Público** (*Audience*): **Externo** (*External*).
   - **Información de contacto**: tu Gmail.
   - Acepta la política de datos de usuario de Google y pulsa **Crear**.
3. En el menú de la izquierda entra en **Público** (*Audience*) → **Usuarios de prueba** → **Agregar usuarios** y añade tu Gmail y el de cada persona que vaya a probar (hasta 100). Mientras la app esté «en prueba», **solo esas cuentas** pueden entrar con Google.
4. (Opcional, recomendable) En **Desarrollo de la marca** (*Branding*) añade:
   - Página principal: `https://sonora-musica-amber.vercel.app`
   - Política de privacidad: `https://sonora-musica-amber.vercel.app/privacidad`
   - Condiciones del servicio: `https://sonora-musica-amber.vercel.app/terminos`

No toques **Acceso a datos** (*Data Access*): Sonora solo pide tu nombre, tu correo y tu foto (`openid`, `email`, `profile`), que no necesitan revisión de Google.

## Paso 3. Crear el cliente web

1. En el menú de la izquierda: **Clientes** (*Clients*) → **Crear cliente**.
2. **Tipo de aplicación**: *Aplicación web*. **Nombre**: `Sonora web`.
3. **Orígenes de JavaScript autorizados** → *Agregar URI*:
   ```
   https://sonora-musica-amber.vercel.app
   ```
   Si también quieres probar en tu ordenador, añade `http://localhost:3000`.
4. **URI de redireccionamiento autorizados** → *Agregar URI*:
   ```
   https://sonora-musica-amber.vercel.app/api/auth/callback/google
   ```
   Para tu ordenador, añade también `http://localhost:4000/api/auth/callback/google`.
   Cópialas **exactamente**: con `https`, sin barra al final. Un carácter distinto da el error `redirect_uri_mismatch`.
5. Pulsa **Crear**. Aparece una ventana con el **ID de cliente** y el **Secreto de cliente**.
   - Pulsa **Descargar JSON** y guárdalo en un lugar seguro (por ejemplo, tu gestor de contraseñas). Google **ya no vuelve a mostrar el secreto completo**; si lo pierdes, tendrás que crear otro.

## Paso 4. Ponerlos en Railway

1. Entra en **https://railway.com** (con GitHub o con el enlace que te llega al correo) y abre el proyecto **«ethicode»**, que es el de Sonora.
2. Arriba, abre **Settings** del proyecto → **Shared Variables** (variables compartidas del entorno *production*).
3. Pulsa **New Variable** dos veces:

   | Nombre | Valor |
   |--------|-------|
   | `GOOGLE_CLIENT_ID` | el ID de cliente |
   | `GOOGLE_CLIENT_SECRET` | el secreto de cliente |

   Sin comillas ni espacios.
4. Guarda. Si Railway muestra un aviso de **cambios pendientes**, pulsa **Deploy**. El servicio `sonora-api` **ya tiene enlazadas** esas dos variables (lo dejé preparado), así que se vuelve a desplegar solo con ellas.

Para tu ordenador, ponlas en `apps/api/.env` y reinicia `npm run dev:api`:

```
GOOGLE_CLIENT_ID=…
GOOGLE_CLIENT_SECRET=…
```

## Paso 5. Comprobar que funciona

1. Espera 2–3 minutos a que termine el despliegue de `sonora-api` (en Railway, el cuadro del servicio vuelve a verde).
2. Abre **https://sonora-musica-amber.vercel.app/api/config**. Debe decir `"googleSignIn":true`.
3. Abre **https://sonora-musica-amber.vercel.app/login**: aparece **«Continuar con Google»**.
4. Entra con una cuenta que añadiste como usuario de prueba.
   - Cuenta nueva: Sonora te lleva a elegir tu @usuario.
   - Si ya tenías cuenta con ese mismo Gmail y lo verificaste, entras en ella.

## Si algo falla

| Lo que ves | Por qué | Qué hacer |
|------------|---------|-----------|
| No aparece el botón de Google | La API no tiene las dos variables | Revisa los nombres exactos en *Shared Variables* y que `sonora-api` se haya vuelto a desplegar. `/api/config` debe decir `true` |
| `Error 400: redirect_uri_mismatch` | La URI de redirección no coincide | Cópiala tal cual del paso 3.4 |
| `Error 403: access_denied` o «app no verificada» | Tu cuenta no es usuario de prueba | Añádela en *Público → Usuarios de prueba* |
| «El acceso con Google no está disponible ahora» | Secreto incorrecto o el cliente se borró | Crea un secreto nuevo en el cliente y cámbialo en Railway |

## Más adelante: abrirlo a todo el mundo

Mientras la app esté en **prueba**, solo entran los usuarios de prueba. Para abrirlo a todo el mundo:

1. Usa un dominio propio (por ejemplo `musica.kikisait0.me`). `vercel.app` no es tuyo y Google no deja verificarlo.
2. Añádelo en **Branding → Dominios autorizados**, cambia las URIs del paso 3 por las del dominio nuevo y actualiza `API_URL` y `WEB_URL` en Railway.
3. En **Público**, pulsa **Publicar aplicación**. Con los permisos básicos que usa Sonora no hace falta pasar la revisión de Google.
