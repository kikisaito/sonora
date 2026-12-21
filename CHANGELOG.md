# Registro de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Versiones con [SemVer](https://semver.org/lang/es/): MAYOR cuando cambia el contrato de la API de forma incompatible, MENOR con funciones nuevas, PARCHE con correcciones. Cada versión es una etiqueta `vX.Y.Z` en `main`; el detalle está en el historial de commits.

## [3.14.3] — 2026-12-20

### Corregido
- En las tarjetas de las publicaciones, el nombre de quien publicó se quedaba en una letra porque compartía fila con los botones (me gusta, comentarios, repost, guardar y «⋯»). Ahora el pie tiene dos filas: arriba la persona con su nombre completo y debajo las acciones.

## [3.14.2] — 2026-12-20

### Cambiado
- Al tocar un botón de la barra de navegación (móvil) o una sección de la cabecera, se marca al instante, y una barra fina arriba indica que la pantalla está llegando. Antes el toque no daba ninguna señal hasta que respondía el servidor (de 0,3 a 2 s).
- El perfil aparece poco a poco: primero un esqueleto con la forma de la tarjeta, después la tarjeta con un fundido, y el aura, las pegatinas, el estado, el fondo y el Space se funden al llegar en vez de saltar.
- El Space de un perfil se pide a la vez que el perfil, no después.

### Corregido
- Explorar descargaba cada portada dos veces en el móvil (a 500 y a 320 px): ahora solo la del tamaño que se ve, un 31 % menos de imágenes.
- Inicio y Perfil tardaban en pintar el muro porque cada tarjeta creaba un formateador de fechas nuevo; volver a Inicio pasa de ~1 s a ~0,3 s en un móvil lento.
- La sesión se pide desde el principio de la carga (a la vez que el JS), en lugar de después de que la app arranque.
- En el móvil, las tarjetas del muro que quedan lejos de la pantalla ya no se maquetan ni se pintan hasta acercarse.

## [3.14.1] — 2026-12-20

### Añadido
- Los éxitos de Deezer de Explorar se pueden escuchar desde su ficha. La vista previa se pide al abrirla, con la ruta nueva `GET /api/catalog/discover/:trackId/preview`. La ruta solo sirve para las canciones de la lista de éxitos y tiene su propio límite (`catalog.preview`). Los resultados se guardan 10 minutos. En el modo `embed` suena el reproductor oficial.
- Los filtros de Explorar se ven arriba en chips («Rojo ✕», «Rock ✕») y cada uno se quita con un toque.
- La primera vez, un aviso junto al botón explica que sirve para filtrar por color o género.

### Cambiado
- El botón de filtros lleva una marca de filtros para que se entienda para qué sirve.
- En el móvil, los filtros se abren en una hoja que sube desde abajo, con el nombre de cada color, géneros sin una caja que se corta y «Quitar filtros» y «Ver portadas» siempre a la vista.
- Ficha de una publicación o un éxito en Explorar: en el móvil la barra de acciones se queda fija abajo y la portada lleva su propio botón de escuchar.

### Corregido
- En el móvil, la barra de navegación tapaba la parte de abajo de la ficha que se abre en Explorar, y con ella el botón «Escuchar».
- Al elegir un color y enseguida un género en el filtro de Explorar, el segundo cambio borraba el primero.

## [3.14.0] — 2026-12-20

### Añadido
- Explorar por color: elige un color (o el tuyo con «Otro color») y Explorar muestra las portadas de ese color o de uno parecido. Se combina con el género. El color de cada portada lo calcula el worker (tarea `post-colors`, cada 5 minutos) a partir de la imagen con que se ve la publicación, y se guarda en la tabla `post_colors`.

### Cambiado
- Los filtros de Explorar (género y color) pasan de una barra ancha a un botón pequeño con el logo de Sonora que flota sobre las portadas. Se arrastra a donde estorbe menos (se recuerda) y en Ajustes, sección «Explorar», se cambian su opacidad, su color o se usa la chapa de una de tus insignias.
- Explorar avisa si no puede cargar (con «Reintentar») en lugar de quedarse en un círculo de carga.

### Seguridad
- Quinta ronda de estrés y endurecimiento (Explorar por color con 10 000 publicaciones, imágenes hostiles, dominios disfrazados, tareas en paralelo y escenarios no previstos en el navegador): [docs/RENDIMIENTO_Y_ESTRES.md](docs/RENDIMIENTO_Y_ESTRES.md).

## [3.13.0] — 2026-12-20

### Añadido
- Explorar renovado: géneros en píldoras; la barra de abajo sube cuando aparece el reproductor (ya no se tapan); sin la misma portada pegada a sí misma; con pocas publicaciones, éxitos de Deezer con su atribución y «Publicar esta canción»; título y artista al pasar el cursor o al mantener pulsado; la ficha que suena lleva una onda (y el modo sonido elige siempre una publicación); al volver estás en el mismo sitio y con el mismo zoom; portadas del tamaño justo según el zoom; inercia más natural; carga anticipada hacia donde te mueves; sin sombras mientras se mueve; teclado (Enter abre la ficha del centro) y vista de lista accesible.

## [3.12.0] — 2026-12-20

### Añadido
- Reposts: comparte en tu perfil la publicación pública de otra persona con el botón de repost (en el muro, en la publicación y en Explorar). Aparece en la nueva pestaña «Reposts» del perfil y la autora recibe un aviso. Solo publicaciones públicas de otras personas; quien mira solo ve lo que puede ver y nada de una cuenta privada que no sigue. Entra en la exportación de datos.
- Sonidos de la interfaz: un sonido corto y suave al tocar y al confirmar acciones (me gusta, guardar, compartir, publicar, enviar un comentario, errores). Se apagan en Ajustes, sección «Sonidos».
- Búsqueda personalizable: elige qué te sugiere la barra (personas, canciones, artistas, #hashtags) y si recuerda tus búsquedas; también se borra el historial. Desde Ajustes o con «Personalizar búsqueda» en la propia barra.
- Ajustes con índice: una barra pegada con cada sección que te lleva a ella con un toque y marca dónde estás (en el móvil se desliza de lado).

### Cambiado
- Las publicaciones muestran la hora: «hoy, 2:32 p. m.», «ayer, 9:10 a. m.», «3 dic, 2:32 p. m.».
- Notificaciones renovadas (web y móvil): agrupadas por fecha (nuevas, hoy, ayer, esta semana…), filtros por tipo, un icono del tipo sobre cada foto, el comentario como cita y las nuevas marcadas.
- Panel de moderación: confirmación propia con nota (en rojo lo que borra o suspende) en lugar del aviso del navegador, pestañas con cuántos reportes y solicitudes ARCO quedan (y en la dirección), filtro de reportes por motivo, registro de auditoría en palabras y legible en el móvil, y días que quedan para cada solicitud ARCO (resolver exige escribir la respuesta).
- El tutorial lleva a tu perfil en el paso del Space y enfoca la pestaña «Space».

### Corregido
- Al abrir una publicación del perfil y volver, el perfil saltaba al Space: ahora se queda en la pestaña en la que estabas.

## [3.11.0] — 2026-12-19

Movimiento más suave y cuarta ronda de estrés: [docs/RENDIMIENTO_Y_ESTRES.md](docs/RENDIMIENTO_Y_ESTRES.md#cuarta-ronda-v311-19-de-diciembre-de-2026).

### Cambiado
- Sistema de movimiento: transición suave al cambiar de pantalla, tarjetas que entran escalonadas, imágenes que aparecen con un fundido, latido al dar «me gusta», esqueletos con brillo, reproductor que sube al aparecer, diálogos y menús con curvas más elegantes, subrayado animado en «Para ti / Siguiendo», desplazamiento suave al saltar a los comentarios y el tutorial desliza el foco entre botones. Todo se apaga con «reducir movimiento».
- Responder a reproducir pasa de 120 a 88 ms y abrir el menú de una tarjeta de 144 a 104 ms.
- /api/session hace una consulta en vez de dos y la lista de géneros se guarda 10 minutos en memoria.

### Corregido
- Si la API se quedaba colgada, la app esperaba para siempre: ahora cada petición tiene un tiempo máximo (20 s, 2 min las subidas) y avisa. Una página de error HTML de un proxy ya no se confunde con «sin conexión».

### Añadido
- 8 pruebas de estrés de la API (ráfagas, cabeceras hostiles, cursores ajenos, cuenta borrada con peticiones en vuelo), 5 del cliente de la web y 7 escenarios de movimiento en el front.

## [3.10.0] — 2026-12-17

Tercera ronda de estrés y endurecimiento, con foco en la BD: [docs/RENDIMIENTO_Y_ESTRES.md](docs/RENDIMIENTO_Y_ESTRES.md#tercera-ronda-v310-17-de-diciembre-de-2026).

### Cambiado
- El tutorial visto se guarda en la cuenta: sale una sola vez tras el registro, en cualquier dispositivo.
- BD más ligera al borrar: índices en 8 claves foráneas que se recorrían enteras al borrar un post o una cuenta, 2 para las limpiezas nocturnas y fuera un índice duplicado.
- Las limpiezas nocturnas borran por tandas y cada una va por su cuenta: con mucho volumen ya no chocan con el tiempo límite.

### Corregido
- La purga de cuentas borradas se atascaba para siempre si dos de ellas se habían dado me gusta, comentado o seguido.
- Un texto con la mitad de un emoji (sustituto UTF-16 suelto) se guardaba como «�».
- Dejar pulsada la flecha → cerraba el tutorial; y si fallaba la red al guardarlo, reaparecía encima.

### Añadido
- 8 pruebas de estrés de la BD y de escenarios no previstos, 8 del tutorial en el front y una guarda que falla si una migración añade una clave foránea sin índice o un índice duplicado.

## [3.9.0] — 2026-12-17

### Añadido
- Recorrido guiado para quien acaba de registrarse: al llegar al inicio por primera vez, un tutorial de 10 pasos ilumina cada sección (Inicio, Explorar, Buscar, Publicar, Avisos, perfil y Space, la cuenta) y explica para qué sirve y cómo se escucha una canción. Funciona en el escritorio y en el móvil, con teclado (← →, Esc) y se puede saltar. Se repite cuando quieras desde «Ver el tutorial» en el menú de la cuenta.

## [3.8.0] — 2026-12-17

Segunda ronda de rendimiento y estrés: [docs/RENDIMIENTO_Y_ESTRES.md](docs/RENDIMIENTO_Y_ESTRES.md#segunda-ronda-v38-17-de-diciembre-de-2026).

### Cambiado
- El muro responde más rápido: reproducir pasa de 464 a 120 ms y abrir el menú de una tarjeta de 392 a 144 ms con 100 tarjetas (cada tarjeta escucha solo lo suyo del reproductor y el menú ya no es modal).
- Entre 17 y 27 KB menos de JS por pantalla: los diálogos de editar y reportar, los del perfil, el recortador y los del Space se descargan al abrirlos, y el editor del fondo y el selector de estilo van aparte.
- Conexión anticipada con las portadas de Deezer y el almacenamiento.

### Corregido
- Sin conexión, abrir un diálogo que aún no se había descargado tumbaba toda la app; ahora avisa y se puede reintentar.
- Un WebM truncado o manipulado podía provocar un error 500 al subirlo; los validadores de vídeo nunca lanzan.

### Añadido
- Pantalla «Algo salió mal» con reintento (antes, un fallo al pintar dejaba la app en blanco).
- Fuzzing de los validadores de vídeo e imagen (10 000 archivos mutados) y 4 escenarios de estrés del front.

## [3.7.0] — 2026-12-17

### Añadido
- Space: al arrastrar una ficha se comporta como una gota de agua (se estira con la velocidad y rebota al frenar, sus bordes ondulan y lleva un brillo de superficie) y al soltarla unas ondas se expanden desde donde cae, con el color de la ficha. Sin animación con «reducir movimiento».

### Corregido
- Los vídeos de más de 10 MB no se podían subir en producción: el proxy de la web solo guardaba los primeros 10 MB del cuerpo y el archivo llegaba cortado. Ahora acepta hasta 25 MB (la API admite vídeos de hasta 20 MB).
- Vídeos válidos de teléfonos y apps se rechazaban: ahora se aceptan todas las marcas de MP4 (por ejemplo `iso8`, `3gp4` o `XAVC`), los MP4 fragmentados y los WebM sin duración en la cabecera (grabaciones del navegador). La duración se calcula con el contenido real, así que el máximo de 60 s se sigue cumpliendo aunque la cabecera mienta.
- En la composición «Cita» no se veían el carrusel, el vídeo ni el GIF de la publicación (solo la miniatura); ahora se muestran debajo del texto.
- Space en el móvil: al reordenar con el dedo, la ficha podía quedarse levantada al soltarla.

## [3.6.1] — 2026-12-17

### Corregido
- El carrusel de fotos y vídeos se puede pasar en el perfil y en la publicación de todas las formas: deslizando con el dedo, arrastrando con el ratón (sin abrir la publicación al soltar), con la rueda o el panel táctil, con flechas siempre visibles en pantallas con ratón y con el teclado (← →).

## [3.6.0] — 2026-12-17

Auditoría de rendimiento y estrés de todos los módulos: [docs/RENDIMIENTO_Y_ESTRES.md](docs/RENDIMIENTO_Y_ESTRES.md).

### Cambiado
- El front carga menos y salta menos: portadas al tamaño justo (miniaturas de 250 px en vez de 1000 px y `srcset` en tarjetas y en Explorar), la imagen principal con prioridad, el vídeo de la presentación en versión móvil y diferido, y el inicio de sesión, el QR, el recortador y los diálogos del perfil solo se descargan al usarse.
- Inicio, Ajustes y Post ya no saltan mientras cargan (CLS de 0,68, 0,85 y 0,13 a 0, 0,05 y 0).

### Corregido
- «Me gusta» y «guardar» podían quedar distintos en pantalla y en el servidor con toques rápidos.
- Publicar y la búsqueda se salían de la pantalla en móviles pequeños.
- Las rutas con archivo respondían 500 con un cuerpo que no era multipart (ahora 422).
- Con subidas simultáneas se podía superar el tope de 30 archivos sin publicar.
- Varios workers procesaban el mismo archivo de la cola de borrado.
- Una ráfaga de 400 aperturas de un post se descartaba casi entera por un tope de cola demasiado bajo.

### Añadido
- 14 pruebas de estrés por módulo, un barrido HTTP de las 86 rutas (8 721 peticiones no previstas) y 13 escenarios de estrés del front en `scripts/estres-front`.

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
