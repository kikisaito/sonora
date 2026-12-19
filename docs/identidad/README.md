# Identidad visual de Sonora

## v2 «Vidrio» (vigente, 13/12/2026)

Dirección pedida por el cliente: **blanco y negro, con degradados y transparencias como de vidrio**, y una tipografía que encaje con eso. Referencias: apps de inspiración visual (lienzo infinito para explorar) y de perfiles musicales (espacio propio con fichas, stickers y estado).

| Elemento | Decisión |
|----------|----------|
| Color | Negro `#050505`, blanco `#FAFAFA`, grises de vidrio (blanco al 4–14 % con desenfoque). Sin color de acento: lo activo es **blanco sólido con texto negro**. El color lo ponen las portadas y, solo en su perfil, el tono que elige cada persona |
| Vidrio | `.glass` (superficies) y `.glass-strong` (barras flotantes, paneles, diálogos): degradado blanco translúcido, `backdrop-filter: blur`, borde de luz arriba. Detrás siempre hay algo que desenfocar: luces blancas del fondo o la portada desenfocada |
| Degradados | Fondo negro con luces blancas muy suaves; `.aurora` para huecos sin imagen; la **portada desenfocada** detrás del detalle, del reproductor y del perfil |
| Tipografía | **Bricolage Grotesque** (una sola familia, variable). Títulos con `.font-display`: compacta (`wdth` 82) y pesada. Texto corrido neutro. Se descarga al compilar con `next/font` y la sirve la web: el navegador nunca llama a Google |
| Logotipo | Disco de surcos con muesca, en blanco |
| Lo memorable | **Explorar**: lienzo infinito de portadas que se arrastra y se amplía, con **modo sonido** (suena lo que queda en el centro). **Perfil**: Space de fichas, collage de stickers y estado |
| Movimiento | Botones y píldoras: al pasar el cursor crecen al 105 % (los anchos, al 103 %) con un brillo blanco suave en 180 ms; al salir vuelven en 450 ms, un desvanecido pausado; al pulsar se hunden (96 %). Solo se animan color, fondo, borde, opacidad, escala y sombra: nunca `transition-all` ni desplazamientos que recalculen la página. Solo con ratón; con «reducir movimiento» el cambio se ve igual pero sin animar. Las tarjetas de canción de los muros y las fichas del Space se elevan 6 px y se iluminan (pedido del cliente, 15/12/2026); en el Space la luz es un degradado del color que eligió la persona para esa ficha (blanco si no eligió), con un halo del mismo tono. Al arrastrar una ficha del Space se comporta como una gota (se estira con la velocidad y rebota, bordes que ondulan, brillo de agua) y al soltarla salen ondas: aro blanco con el halo del color de la ficha. Todo se anima con `transform`, `border-radius` y opacidad, y nada con «reducir movimiento». **Sistema de movimiento (v3.11, `globals.css`)**: una sola familia de curvas y duraciones (`--ease-out` para lo que entra, `--ease-in` para lo que sale, `--ease-spring` para el latido; `--dur-fast` 160 ms, `--dur-base` 260 ms, `--dur-slow` 480 ms). Al cambiar de pantalla, lo viejo se apaga en 140 ms y lo nuevo sube 10 px y se enciende (React `<ViewTransition>`, solo si cambia la ruta, no la consulta). Las tarjetas del muro entran escalonadas (45 ms entre una y otra), las imágenes aparecen con un fundido, el «me gusta» late, los esqueletos llevan un brillo que los recorre, el reproductor sube al aparecer, los diálogos y menús entran con escala y fundido y salen más rápido, la pestaña activa se subraya con una línea que crece y el tutorial desliza el foco de un botón al siguiente |
| Grises | Tres niveles de texto sobre negro: 85 %, 65 % (secundario) y 55 % (terciario). Fondos de vidrio al 4 %, 7 % y 10 %; el hover siempre sube un nivel |
| Tamaños | Botones en píldora: 32 px (pequeño), 36 px (normal) y 44 px (grande); campos de 40 px. Espaciados de la escala 1, 1.5, 2, 3, 4, 6, 8 (×4 px) y radios de 22 px (paneles) y 28 px (tarjetas grandes) |
| Presentación (landing) | Vídeo propio de 12 s en bucle (vinilo con la muesca del logotipo, surcos con reflejo, ondas y partículas), dibujado en un lienzo y codificado fotograma a fotograma con WebCodecs a 30 fps exactos y 1280×720: WebM (2,5 MB) y MP4 (3,2 MB), más un póster WebP. Encima del vídeo no hay desenfoques (backdrop-filter): se recalcularían en cada fotograma. Se pausa fuera de pantalla y con «reducir movimiento». Texto que aparece al bajar, cinta de géneros y tarjetas de vidrio; sin portadas reales |
| Evitar | Etiquetas en MAYÚSCULAS, separadores «·», rótulos «fig. —», colores sueltos en componentes |

Diseño hecho con las skills *frontend-design* (Anthropic, Vercel agent-eval y open-agents).

## v1 «Surco Cartográfico» (archivada)

`filosofia.md`, `sonora-identidad.png` y `generar-lamina.py` documentan la primera identidad (tinta, hueso y bermellón con tipografía serif). El cliente la descartó: no quería esos colores y la tipografía no encajaba. Se conserva como registro.
