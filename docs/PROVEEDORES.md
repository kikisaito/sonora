# Sonora — Términos de los proveedores de música

> 12/12/2026, con GIPHY (14/12) y LRCLIB (16/12) · Lectura de las páginas oficiales. **No es asesoría legal**: antes de lanzar, confírmalo por escrito con cada proveedor y con alguien de leyes.

## Resumen

**Sonora tal como está diseñada choca con los términos de los dos proveedores.** El problema no es el código, sino el *tipo de uso*: una red social con base de datos propia y reproductor propio.

| Uso de Sonora | Deezer | Apple (iTunes Search API) |
|---------------|--------|---------------------------|
| Buscar canciones | ✅ Permitido | ✅ Permitido (≈ 20 peticiones/min) |
| Guardar IDs, títulos, artistas y portadas en nuestra BD | ❌ Prohíbe "extraer contenido para formar una base de datos separada" y "cualquier copia local" (Términos III.4) | ⚠️ No lo dice para los metadatos; prohíbe guardar o cachear las previews |
| Reproducir la preview de 30 s en nuestro propio reproductor | ❌ Los Términos (III.3) solo permiten el audio "a través del Deezer Widget". Las Guidelines sí mencionan exponer extractos de 30 s: hay contradicción y hay que preguntar | ❌ Las previews solo pueden usarse **para promocionar la compra** en su tienda, junto a la insignia "Download on iTunes", y "no con fines de entretenimiento" |
| Mostrar portadas junto a fotos de usuarios | ⚠️ Prohíbe "combinar el contenido con imágenes" (III.2) | ⚠️ Solo en páginas que promocionan ese contenido, junto a la insignia |
| App gratuita | ⚠️ Solo fines "privados, personales y no comerciales" **descritos y aprobados en tu solicitud** (III.1) | ⚠️ "No para entretenimiento independiente" |
| Monetizar | ❌ Necesita un acuerdo escrito con Deezer | ❌ No para promocionar otros bienes o servicios |
| IA o LLM con el contenido | ❌ Prohibido (III.8) | — |

Fuentes: <https://developers.deezer.com/termsofuse> (actualizado el 27/10/2026), <https://developers.deezer.com/guidelines> y <https://performance-partners.apple.com/search-api>. No se leyeron las guías de marca de Deezer (deezerbrand.com), que los términos incorporan.

## Lo que ya hace el código para reducir el riesgo

- **Éxitos para Explorar** (v3.12): cuando hay pocas publicaciones, el lienzo muestra la lista pública de éxitos de Deezer (`/chart/0/tracks`, sin clave) con la etiqueta «Éxito en Deezer», sin reproducir su audio, y la ficha enlaza a la canción completa en Deezer. Se pide como mucho una vez por hora para todo Sonora.
- **Atribución y enlace** en cada post: "Vista previa de Deezer · Escuchar en Deezer" o "Vista previa cortesía de iTunes · Escuchar en Apple Music" (Apple exige el texto "provided courtesy of iTunes").
- **No se guarda audio**, solo la URL de la preview, que se vuelve a pedir al proveedor cuando caduca.
- Las previews se reproducen en *streaming* desde el CDN del proveedor; nunca pasan por nuestros servidores.
- Las recomendaciones no usan IA ni LLM: son SQL sobre la actividad de la app.

Esto **no** resuelve los conflictos de fondo de la tabla.

## Opciones

| Opción | Qué implica | Esfuerzo | Riesgo legal |
|--------|-------------|----------|--------------|
| **A. Pedir aprobación a Deezer** | Registrar Sonora como app y describir el uso (red social, previews de 30 s, base de datos de publicaciones). Si lo aprueban por escrito, se mantiene el diseño | Bajo (un trámite) | Depende de la respuesta |
| **B. Reproductores oficiales embebidos** | Sustituir nuestro `<audio>` por el *widget* de Deezer o el *embed* de Apple Music / Spotify en cada post. Se pierde el reproductor global y la cola, pero es el uso que los proveedores permiten. Los metadatos que guardamos se reducirían a lo mínimo (ID de la pista) | Medio | Bajo |
| **C. Modo promocional de Apple** | Añadir la insignia "Download on iTunes" junto a cada preview y hacerse *Performance Partner*. Encaja mal con una red social ("no para entretenimiento") | Bajo | Medio-alto |
| **D. Música con licencia propia** | Catálogos que permiten este uso (por ejemplo, artistas independientes que suben sus propias previews con licencia). Cambia el producto | Alto | Bajo |

**Recomendación técnica:** hacer **A** cuanto antes (cuesta poco y aclara la contradicción del widget) y tener preparada **B** como plan de respaldo, porque es la vía que los dos proveedores admiten explícitamente.

## Opción B implementada: `PLAYER_MODE=embed`

**Estado:** lista y probada; **desactivada por defecto** (`PLAYER_MODE=preview`). Para activarla basta con poner `PLAYER_MODE=embed` en el entorno y reiniciar.

| | `preview` (por defecto) | `embed` |
|---|---|---|
| Dónde suena | Nuestro `<audio>` y la barra del reproductor (cola, siguiente) | El **widget oficial de Deezer** o el **embed de Apple Music** dentro de cada post |
| URLs de previews | Salen del servidor (`/api/posts/:id/play`, búsqueda al publicar) | **No salen nunca**: `/play` responde 403 y la búsqueda las devuelve vacías |
| Muro | Botón de play en cada tarjeta | Botón que abre el reproductor oficial; el iframe se crea **solo al pulsar** (un muro con decenas de iframes sería lento y avisaría al proveedor de cada visita) |
| Página del post | Tarjeta con play | Reproductor oficial abierto (sin reproducción automática) |
| Publicar | Escuchar la preview de cada resultado | Al elegir la canción aparece su reproductor oficial |
| Reproducciones | Cuentan tras 5 s escuchados | **Aproximación:** cuentan si el reproductor queda abierto 5 s (no podemos saber si está sonando dentro del iframe) |
| CSP | `frame-src 'none'` | `frame-src` solo `https://widget.deezer.com` y `https://embed.music.apple.com` |

**Seguridad del iframe:**
- La URL se construye en el servidor solo con piezas validadas (ids numéricos y país de dos letras) sobre un host fijo; nunca se copia una URL recibida.
- El cliente vuelve a comprobar el origen.
- `sandbox`: el iframe ejecuta sus scripts y puede abrir el proveedor en otra pestaña, pero no puede navegar nuestra página.
- `tests/modules/embed.test.ts` cubre 10 URLs manipuladas.

**Lo que el modo embed NO resuelve:** seguimos guardando en nuestra BD títulos, artistas, portadas y géneros, porque el muro, la búsqueda, los géneros y "Para ti" dependen de esos datos. Los términos de Deezer (III.4) prohíben formar una base de datos separada con su contenido. Si Deezer no aprueba el uso (opción A), habría que reducir lo guardado al id de la pista y pedir el resto al proveedor al mostrarlo. Es un cambio grande que afecta a búsqueda, géneros y recomendaciones.

**Verificado en el navegador:** el widget de Deezer carga y suena dentro de nuestro iframe (con `sandbox` y la CSP estricta), en el muro, en la página del post y al publicar. El embed de Apple Music solo está cubierto por las pruebas: la demo no tiene canciones de iTunes.

## GIPHY (GIF en publicaciones, comentarios y Space)

| Condición de GIPHY | Cómo la cumple Sonora |
|--------------------|-----------------------|
| La clave de la API no se expone | La búsqueda la hace la API (`modules/gifs`); el navegador nunca ve `GIPHY_API_KEY` |
| Atribución «Powered by GIPHY» | En el buscador, y una etiqueta «GIPHY» sobre cada GIF mostrado |
| No descargar ni volver a alojar los GIF | Solo se guardan el id y la URL de su CDN (`media*.giphy.com`); el GIF se carga desde GIPHY |
| Contenido apto | Búsquedas con `rating=pg-13` |
| Límites de la clave gratuita (beta: pocas peticiones por hora) | Caché en memoria de 10 min por búsqueda y por id, y límite `gif.search` de 30 por minuto y usuario. Para más tráfico hay que pedir a GIPHY la clave de producción |

Seguridad: el cliente solo envía el **id** del GIF; la API lo consulta a GIPHY y guarda la URL que GIPHY devuelve, tras comprobar que es `https://media*.giphy.com`. La BD repite esa comprobación con un `CHECK`. Sin `GIPHY_API_KEY`, el buscador no aparece (`/api/config` → `gifs: false`).

## LRCLIB (letras sincronizadas)

Las letras salen de [LRCLIB](https://lrclib.net), una base de letras sincronizadas gratuita, sin clave y aportada por la comunidad. Módulo `lyrics` de la API.

- **Riesgo aceptado (decisión del 16/12/2026):** las letras tienen derechos de autor y LRCLIB no tiene licencia de las editoriales. Para reducirlo, una publicación **solo muestra las líneas de su fragmento de 30 s** (nunca la letra completa), con atribución y enlace a LRCLIB, y la canción completa sigue enlazada al proveedor. Quien publica ve la letra completa solo para elegir dónde empieza. Si Sonora crece, la alternativa con licencia es Musixmatch (de pago para letras sincronizadas).
- **Qué se envía:** título, artista, álbum y duración de la canción. Ningún dato de personas.
- **Llamadas:** solo con `fetchJson` (tiempo límite, tamaño máximo y cortacircuitos). Se guarda la letra por canción en `song_lyrics`; si no hay, se vuelve a buscar pasada una semana. Varias peticiones a la vez por la misma canción hacen una sola búsqueda.
- **Sincronización:** Deezer e iTunes no dicen en qué parte de la canción empieza su vista previa, así que quien publica toca la línea que suena al empezar su publicación (`posts.lyrics_offset_ms`). Es opcional: sin marcarla, la publicación no tiene letra.
- **Texto de terceros:** se limpia (controles, bidi, invisibles) y se acota a 400 líneas de 200 caracteres.
