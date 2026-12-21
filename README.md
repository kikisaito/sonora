<div align="center">

# Sonora

**Una red social para descubrir música a través de lo que comparte la gente.**

Cada publicación es una canción, una foto, un vídeo o un GIF y un dato. Se explora en un lienzo infinito, se comenta, se sigue a personas y cada perfil tiene su propio espacio.

[Abrir Sonora](https://sonora.kikisait0.me) · [Documentación](docs/DOCUMENTACION_TECNICA.md) · [Licencia MIT](LICENSE)

![Inicio de Sonora](docs/preview/inicio.jpg)

</div>

## Vista previa

![Presentación de Sonora con su vídeo de fondo](docs/preview/landing.jpg)

| Explorar | Perfil con Space |
|----------|------------------|
| ![Explorar: lienzo infinito de portadas](docs/preview/explorar.jpg) | ![Perfil con Space y estado](docs/preview/perfil.jpg) |

| Nuevos descubrimientos | Acceso | Móvil |
|------------------------|--------|-------|
| ![Biblioteca con nuevos descubrimientos](docs/preview/biblioteca.jpg) | ![Pantalla de acceso](docs/preview/acceso.jpg) | ![Inicio en el móvil](docs/preview/movil.jpg) |

> Capturas de un entorno local con datos de demostración. Las portadas de los discos pertenecen a sus titulares y se muestran desde Deezer.

## Qué puedes hacer

- **Publicar canciones** con una foto, un vídeo corto o un GIF, un texto con hashtags y @menciones (a quien te sigue y sigues), eligiendo desde qué segundo suena y con el estilo de tarjeta que prefieras.
- **Ver la letra al ritmo** del fragmento, si quien publica la añade (se puede plegar).
- **Conversar**: comentarios con respuestas, GIF y menciones, y avisos de todo lo que pasa con tu cuenta.
- **Escuchar vistas previas** de 30 segundos (Deezer e iTunes) con un reproductor que no se corta al navegar.
- **Explorar** un lienzo infinito de portadas, con un modo en el que suena lo que queda en el centro.
- **Para ti**: recomendaciones a partir de tus gustos, tus «me gusta» y la gente con gustos parecidos.
- **Nuevos descubrimientos**: cada canción que te gusta de otra persona queda guardada para que no se te pierda.
- **Tu Space**: un mosaico en tu perfil con canciones, álbumes, artistas, fotos, GIF, vídeos y notas que acomodas arrastrando, más un estado de 24 horas.
- **Insignias**: se ganan aportando a la comunidad, avisan al conseguirlas y cada una lleva la chapa que elijas.
- **Buscar** con sugerencias mientras escribes y tus búsquedas recientes.
- **Privacidad a tu medida**: perfil privado, visibilidad por publicación (todos, seguidores, un grupo como «Amigos cercanos» o una lista de personas).
- **Tus datos son tuyos**: descarga tus datos, ejerce tus derechos ARCO y oponte a las recomendaciones personalizadas desde Ajustes.

## Tecnología

| Parte | Herramientas |
|-------|--------------|
| Web | Next.js, React, TypeScript, Tailwind CSS, shadcn/ui, TanStack Query, Zustand |
| API | Next.js (rutas de API), TypeScript, Kysely, Zod, Better Auth, pg-boss |
| Datos | PostgreSQL (migraciones en SQL puro), almacenamiento compatible con S3 |
| Servicios | Deezer e iTunes (vistas previas), GIPHY (GIF), LRCLIB (letras), Resend (correo), Google (inicio de sesión) |
| Alojamiento | Vercel (web) y Railway (API, tareas, base de datos y almacenamiento) |
| Calidad | Vitest, ESLint, GitHub Actions, CodeQL |

El proyecto es un monorepo con tres paquetes: `apps/web` (pantallas), `apps/api` (API y tareas en segundo plano) y `packages/contracts` (tipos compartidos). La web solo habla con la API por HTTP. Más detalle en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

## Seguridad y privacidad

- La privacidad se aplica en la propia base de datos: una consulta nunca devuelve una publicación que no puedas ver.
- Verificación del correo, inicio de sesión con Google, verificación en dos pasos y passkeys.
- Consentimiento expreso y trazable, y derechos ARCO conforme a la LFPDPPP.
- Análisis estático de código con CodeQL en cada cambio.

Si encuentras una vulnerabilidad, repórtala de forma responsable siguiendo [/.well-known/security.txt](apps/web/public/.well-known/security.txt). Más detalle en [docs/SEGURIDAD.md](docs/SEGURIDAD.md).

## Ejecutarlo en tu equipo

Requisitos: Node.js 24 y Docker.

```bash
npm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
npm run infra:up                       # base de datos, almacenamiento y correo de pruebas en Docker
npm run db:migrate -w @sonora/api      # crea las tablas
npm run seed:demo -w @sonora/api       # opcional: personas y publicaciones de demostración
npm run dev:api                        # API en http://localhost:4000
npm run dev:web                        # web en http://localhost:3000 (en otra terminal)
```

Los correos de verificación se pueden leer en el panel local de Mailpit (http://localhost:8025).

### Comandos útiles

| Comando | Qué hace |
|---------|----------|
| `npm test` | Pruebas de la API y de la web |
| `npm run typecheck` · `npm run lint` | Tipos y estilo |
| `npm run build` | Compila la API y la web para producción |
| `npm run test:stress -w @sonora/api` | Pruebas de concurrencia y de carga |

## Documentación

| Documento | Contenido |
|-----------|-----------|
| [Guía completa](docs/GUIA_COMPLETA.md) | Todo en un documento: lenguajes, arquitectura, infraestructura, backend, frontend y BD función por función, Docker, migraciones, cómo correrlo, dependencias, seguridad, hardening y optimizaciones |
| [Guía completa en LaTeX](docs/latex/LEEME.md) | La misma guía lista para imprimir (portada, índices, código resaltado y diagramas vectoriales); cómo compilarla con Tectonic u Overleaf y regenerarla |
| [Documentación técnica](docs/DOCUMENTACION_TECNICA.md) | Base de datos, arquitectura, módulos y frontend en un solo documento |
| [Requisitos](docs/REQUISITOS.md) | Alcance, roles e historias de usuario |
| [Diseño de la base de datos](docs/DISENO_BD.md) | Tablas, reglas de privacidad e índices |
| [Arquitectura](docs/ARQUITECTURA.md) | Cómo se conectan la web, la API y la base de datos |
| [API](docs/API.md) | Especificación de los endpoints |
| [Proveedores](docs/PROVEEDORES.md) | Deezer, iTunes, GIPHY y LRCLIB: qué se usa y con qué condiciones |
| [Configuración](docs/CONFIGURACION.md) | Variables, Google, correo y despliegue |
| [Seguridad](docs/SEGURIDAD.md) | Pruebas de seguridad y de estrés |
| [Cumplimiento](docs/CUMPLIMIENTO.md) | LFPDPPP, derechos ARCO, WCAG y seguridad |
| [Identidad visual](docs/identidad/) | Colores, tipografía y estilo |

## Licencia

El código se publica bajo la [licencia MIT](LICENSE). El nombre «Sonora» y su logotipo no forman parte de esa licencia. La música, las vistas previas y las portadas pertenecen a sus titulares y se usan según las condiciones de Deezer y Apple. Los GIF son de GIPHY y las letras de LRCLIB, con su atribución.
