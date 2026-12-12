# Sonora — Términos de los proveedores de música

> 12/12/2026 · Lectura de las páginas oficiales. **No es asesoría legal**: antes de lanzar, confírmalo por escrito con cada proveedor y con alguien de leyes.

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
