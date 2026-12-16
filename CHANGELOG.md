# Registro de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Versiones con [SemVer](https://semver.org/lang/es/): MAYOR cuando cambia el contrato de la API de forma incompatible, MENOR con funciones nuevas, PARCHE con correcciones. Cada versión es una etiqueta `vX.Y.Z` en `main`; el detalle está en el historial de commits.

## [3.5.0] — 2026-12-16

### Añadido
- Etiqueta «Solo tú» con candado en las publicaciones privadas (solo la ve quien publicó), también en la vista previa al publicar.

## [3.4.0] — 2026-12-16

### Añadido
- Visibilidad «Solo yo»: una publicación privada que solo ve quien la hizo (no sale en Explorar, en el perfil para otras personas ni avisa a quien se menciona). Se puede elegir al publicar y al editar.

### Corregido
- El menú desplegable de la letra no se abría: ahora la lista cae bajo el botón.

## [3.3.0] — 2026-12-16

### Añadido
- Carrusel en las publicaciones: de 1 a 10 fotos, vídeos o GIF (como máximo 8 fotos o GIF y 2 vídeos), que se suben al elegirlos, se ordenan y se quitan antes de publicar. En el muro se pasan deslizando, con flechas, puntos y contador.

### Cambiado
- El diálogo para editar una publicación es más grande y reparte el contenido en dos columnas.
- La letra (tipografía) de la publicación se elige en un menú desplegable que muestra cada una.

## [3.2.0] — 2026-12-16

### Añadido
- Recortar la foto de perfil y la portada antes de subirlas: arrastrar para centrar y acercar con la barra, la rueda, los botones o pellizcando (también con el teclado).
- Space: editar solo el texto de una nota, un encabezado o un pie ya puestos (lápiz en modo edición).
- Space: mantener presionada una ficha entra al modo edición. En escritorio se arrastra en el mismo gesto; en el móvil la ficha queda levantada y se arrastra con el siguiente toque, y las demás se acomodan al moverla.
- Fotos reales del lienzo de Explorar y de un Space en la presentación.

## [3.1.0] — 2026-12-16

### Añadido
- Barra de navegación inferior en el móvil (Inicio, Explorar, Publicar, Avisos con su contador y Perfil), respetando la zona del iPhone; el reproductor queda encima.
- Bienvenida para cuentas nuevas en el inicio: tres pasos con su avance (primera canción, seguir a 3 personas y armar el Space) que desaparece al completarlos o con «Ahora no».
- Sugerencias de personas en Avisos cuando aún no hay avisos.

### Cambiado
- En el móvil la cabecera solo lleva el logo, la búsqueda y el menú de la cuenta.

## [3.0.0] — 2026-12-16

### Añadido
- Tipografías a elegir (8) en publicaciones, notas y encabezados del Space y nombre del perfil; presentación en Bebas Neue.
- Enlaces cortos `/p/<código>` y perfiles en `/@usuario`.
- «Nota» musical (me gusta con sonido) en los comentarios, con aviso al autor.
- Escuchar la canción del estado en un modal con portada y onda.
- Compartir el perfil: tarjeta con fondos, foto y enlace; WhatsApp, Historias, Telegram, X y menú del sistema.
- Sincronizador de letra escuchando el fragmento de 30 s.
- Insignias como sticker de las publicaciones.
- Fondo de la página del perfil: degradado, foto, vídeo o GIF.
- Motivos de reporte «Derechos de autor» y «Menor de edad»; procedimiento de aviso, retirada y contraaviso en los Términos (§3.1).
- Interruptor `LYRICS_ENABLED` para apagar las letras.
- `NOTICE`, inventario de licencias de terceros y dictamen de normas (`docs/AUDITORIA_NORMAS.md`).

### Cambiado
- Los Términos y el aviso pasan a la versión `2026-12-16.1` (hay que volver a aceptarlos).
- Requisitos no funcionales reescritos con método de verificación.

### Seguridad
- Hardening de los módulos v3 (migración 0031) y límites `comment.like` y `status.play`.
- Exportación de datos completa con lo nuevo.

## [2.0.0] — 2026-12-15
- Separación en API, web y contrato; comentarios, avisos, medios, Space, letras, insignias, panel de la cuenta dueña, MFA, passkeys, dominio propio, copias diarias y guarda de origen de la API.

## [1.0.0] — 2026-12-13
- MVP: publicar canciones, feed, perfiles públicos y privados, grupos de audiencia, moderación.
