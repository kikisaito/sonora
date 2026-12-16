# Sonora — Licencias de terceros

> Inventario del 16/12/2026, obtenido de `package-lock.json` (solo dependencias de producción, sin las de desarrollo). Repetir al añadir dependencias.

## Dependencias de npm

| Licencia | Paquetes | Observación |
|---|---|---|
| MIT | 435 | Permisiva |
| Apache-2.0 | 50 | Permisiva (conservar avisos) |
| ISC | 26 | Permisiva |
| MPL-2.0 | 11 | `lightningcss` (compilador de CSS de Tailwind): solo se usa al compilar; copyleft por archivo, solo si se modifican sus archivos |
| LGPL-3.0-or-later | 10 (+4 mixtas) | `libvips` dentro de `sharp` (procesar imágenes en el servidor). Se enlaza sin modificar y no se distribuye a los usuarios: compatible con el MIT de Sonora |
| BSD-3-Clause, BSD-2-Clause, 0BSD, BlueOak-1.0.0, MIT-0, CC0 | 21 | Permisivas |
| CC-BY-4.0 | 1 | Datos de compatibilidad de navegadores: atribución en sus avisos |
| Sin declarar | 6 | Son los propios paquetes del monorepo (`@sonora/*`) |

Ninguna licencia obliga a publicar el código de Sonora bajo otra licencia.

## Tipografías (next/font, servidas desde la propia web)

| Familia | Uso | Licencia |
|---|---|---|
| Bricolage Grotesque | Letra de Sonora | SIL OFL 1.1 |
| Instrument Serif | «Revista» | SIL OFL 1.1 |
| Anton | «Póster» | SIL OFL 1.1 |
| Playfair Display | «Clásica» | SIL OFL 1.1 |
| Caveat | «Manuscrita» | SIL OFL 1.1 |
| Special Elite | «Máquina» | Apache 2.0 |
| Fredoka | «Redonda» | SIL OFL 1.1 |
| Syne | «Artística» | SIL OFL 1.1 |
| Bebas Neue | Títulos de la presentación | SIL OFL 1.1 |

## Contenidos de terceros

| Contenido | Fuente | Base de uso |
|---|---|---|
| Previews de 30 s, portadas y datos de canciones | Deezer, Apple (iTunes) | Condiciones de sus API; atribución y enlace a la canción completa (`PROVEEDORES.md`) |
| GIF | GIPHY | Condiciones de la API; «Powered by GIPHY» |
| Fragmentos de letras | LRCLIB | Base de datos comunitaria **sin licencia sobre las letras**: riesgo documentado en `AUDITORIA_NORMAS.md` y `SEGURIDAD.md §5.1`; interruptor `LYRICS_ENABLED` |
| Imágenes de `/chapas` | Varias | **En revisión**: varias parecen de terceros (memes, Nyan Cat). No están cubiertas por el MIT (ver `NOTICE`) |
| Vídeo de fondo de la presentación | Generado para Sonora | Propio |
