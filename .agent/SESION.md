# Estado de la sesión (traspaso desde Claude Code, 16 de diciembre de 2026)

Léelo al empezar (`/continuar` en Antigravity o en OpenCode). Resume dónde quedó el trabajo para seguir sin repetir nada.

## Versión en producción: v3.8.0

- Web: https://sonora.kikisait0.me (Vercel, se despliega sola desde `main`).
- API y worker: Railway (ver `/desplegar`). Salud: `curl -s https://sonora.kikisait0.me/api/health`.
- Última migración: `20261217000035_tope_subidas.sql`.
- Pruebas: 430 de la API y 15 de la web en verde; tipos, lint y la compilación de la web, limpios.

## Lo último que se hizo

- **v3.8, segunda ronda de rendimiento y estrés:** ver la segunda parte de `docs/RENDIMIENTO_Y_ESTRES.md`. Selectores del reproductor por tarjeta, menú «⋯» no modal, `lib/lazy-part.tsx` (carga bajo demanda que sobrevive a cortes de red; úsala en lugar de `next/dynamic`), `post-look.ts`, `backdrop-editor.tsx`, `space-dialogs.tsx`, `error.tsx` y `global-error.tsx`, validadores de vídeo que nunca lanzan y `tests/stress/fuzz.stress.ts`.

- **v3.7:** efecto de gota al arrastrar fichas del Space (y fin de arrastre con la ventana: al reordenar se perdía la captura del puntero); vídeos de más de 10 MB (límite del proxy de la web a 25 MB); más formatos de vídeo (marcas de MP4, MP4 fragmentado, WebM sin duración); carrusel visible en «Cita»; carrusel que se pasa arrastrando, con flechas fijas y teclado (v3.6.1).

- **v3.6, rendimiento y estrés:** ver `docs/RENDIMIENTO_Y_ESTRES.md`. Portadas al tamaño justo (`lib/cover.ts`), sin saltos en Inicio, Ajustes y Post, carga bajo demanda, vídeo móvil, «me gusta» con sincronización ordenada, cuadrículas con `grid-cols-1`, tope de subidas en la BD, cola de borrado con `SKIP LOCKED`, `readForm` y 14 pruebas de estrés más un barrido HTTP. Scripts del front en `scripts/estres-front`.

### v3.2 a v3.5

- **Carrusel** de 1 a 10 fotos, vídeos o GIF por publicación (como máximo 8 fotos o GIF y 2 vídeos). Tabla `post_media`, `POST /api/posts/media`, `media` en `createPost`, purga a las 24 h. Web: `media-picker.tsx` y el carrusel de `post-media.tsx`.
- **«Solo yo»**: visibilidad `private`; la tarjeta muestra «Solo tú» con candado a quien publicó.
- **Editar publicación**: diálogo más grande, en dos columnas.
- **Letra**: menú desplegable (`FontPicker` en `post-style.tsx`, Radix `Select` con `position="popper"`; sin `SelectValue` en el botón, la posición alineada no funciona).
- Antes: recorte de foto y portada, mantener presionado en el Space, marco de vidrio, barra inferior en el móvil, presentación con capturas reales.

## Pendiente (todo lo decide o lo hace la persona)

- **Google Analytics**: falta el ID `G-…`. Antes de activarlo: actualizar el aviso de privacidad, añadir la opción de rechazarlo y los orígenes en la CSP (`apps/web/src/lib/csp.ts`).
- Sustituir las imágenes de terceros de `/chapas` por propias.
- Hacer el CI una comprobación obligatoria en GitHub (lo hace la persona).
- Pruebas de accesibilidad con axe: instalar el paquete necesita su permiso.
- Prueba SUS con usuarios.
- `EDGE_SECRET` y `BACKUP_ENCRYPTION_KEY` los pone la persona (la clave de respaldos fuera de Railway).
- Variables antiguas en Railway: no borrar nada sin su permiso explícito.
- Renovar el dominio antes del 4 de marzo de 2027.
- Solo en local: `InvariantError` de «/u/[username] failed to render during instant validation» en `next dev` (no afecta a producción).

## Ideas que salieron y no se hicieron

- Cambiar las fotos o vídeos de una publicación al editarla (hoy solo texto, letra, estilo, visibilidad y línea de la letra).

## Cómo probar en local

1. `npm run infra:up`, luego `npm run dev:api` y `npm run dev:web`.
2. Crea una cuenta con `POST localhost:4000/api/auth/sign-up/email` (cabecera `origin: http://localhost:3000`) y márcala verificada y con @usuario en la BD local (`docker exec sonora-db-1 psql -U sonora -d sonora`). La contraseña, aleatoria y en un archivo temporal que borras al terminar.
3. Si el inicio de sesión da 401 repetidos, reinicia la API (límite por IP).
4. Al terminar, para los puertos 3000 y 4000.

## Documentación para la persona

Las copias en Markdown y PDF están en `Escritorio\Sonora` y `OneDrive\Escritorio\Sonora`. Si cambias `docs/`, vuelve a copiarlas allí.
