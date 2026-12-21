# Sonora: auditoría de rendimiento y pruebas de estrés (v3.6)

**Fecha:** 17 de diciembre de 2026
**Alcance:** rendimiento del front, estrés de cada módulo del front, de la API y de la base de datos, escenarios no previstos, corrección de lo encontrado y endurecimiento.

## Resumen

| Área | Resultado |
|---|---|
| Rendimiento del front | Saltos de diseño eliminados (Inicio 0,68 → 0; Ajustes 0,85 → 0,05; Post 0,13 → 0). Presentación de 3 MB a 1,7 MB. Imágenes de Explorar −21 % e Inicio −39 %. Unos 30 KB de JS comprimido menos en cada pantalla de la app. |
| Estrés de la API y la BD | 14 pruebas nuevas por módulo y un barrido HTTP de **86 rutas con 8 721 peticiones** no previstas. Encontraron **4 fallos reales**; los 4 están corregidos. |
| Estrés del front | 13 escenarios en un navegador real. Encontraron **3 fallos reales** (y 2 problemas de la propia prueba); los 3 están corregidos. Resultado final: 13 de 13. |
| Batería completa | 431 pruebas de la API, 58 de estrés y 18 de la web, todas en verde. |

## 1. Rendimiento del front

### Cómo se midió

- La web compilada en modo producción (el modo desarrollo no es representativo).
- Un móvil simulado de 390×844 con red 4G (9 Mb/s y 60 ms) y la CPU 4 veces más lenta: las condiciones de un teléfono de gama media.
- Cada pantalla se cargó 5 veces y se toma la mediana.
- Script: [scripts/estres-front/medir.mjs](../scripts/estres-front/medir.mjs).

**Qué se mide:**
- **LCP:** cuándo se pinta lo principal; bueno si es menos de 2,5 s.
- **TBT:** cuánto tiempo el hilo está bloqueado y la página no responde.
- **CLS:** cuánto salta el diseño mientras carga; bueno si es menos de 0,1.
- **Bytes** de JS, de imágenes y en total.

> Del primer intento hubo que descartar la medición: cada carga iniciaba sesión y, tras unas 10, el límite por IP de la API (correcto) la bloqueaba, así que parte de las pantallas «con sesión» se midieron sin ella. Ahora se inicia sesión una sola vez.

### Antes y después

| Pantalla | LCP | CLS | Imágenes | Total | JS |
|---|---|---|---|---|---|
| Presentación | 0,63 → 0,86 s | 0 → 0 | 48 → 48 KB | **3 067 → 1 727 KB** | 221 → 222 KB |
| Inicio | 1,94 → 2,72 s | **0,681 → 0** | **407 → 248 KB** | 1 007 → 821 KB | 345 → 332 KB |
| Explorar | **3,27 → 2,45 s** | 0,002 → 0,002 | **1 178 → 933 KB** | 1 731 → 1 495 KB | 336 → 322 KB |
| Post | 1,82 → 1,80 s | **0,125 → 0** | 109 → 109 KB | 759 → 705 KB | 356 → 344 KB |
| Perfil | **2,32 → 1,95 s** | 0 → 0 | 121 → 121 KB | 754 → 716 KB | 356 → 332 KB |
| Publicar | 0,44 → 0,42 s | 0 → 0 | — | 546 → 533 KB | 336 → 322 KB |
| Ajustes | **1,58 → 0,42 s** | **0,850 → 0,049** | — | 587 → 576 KB | 362 → 356 KB |

JS que puede cargar cada ruta (comprimido, del build): las pantallas de la app pasan de ~262–303 KB a ~231–267 KB.

**Cómo leer estas cifras:**
- **LCP de Inicio (1,94 → 2,72 s):** es un efecto buscado. Antes el muro se pintaba antes y luego la bienvenida lo empujaba fuera de la pantalla; ahora espera y aparece todo junto. Se cambian 0,8 s de pintado por un CLS de 0,68 a 0, que es lo que más molesta (pulsar algo que se mueve).
- **TBT:** varía unos ±150 ms entre ejecuciones según la carga del equipo. Por ejemplo, login, que no se tocó, pasó de 108 a 243 ms. Por eso no se usa para comparar.

### Hallazgos y cambios

1. **Saltos de diseño (CLS)**
   - **Inicio:** la bienvenida y las sugerencias llegaban después del muro y lo empujaban fuera de la pantalla. Ahora el muro las recibe como cabecera y aparecen a la vez que él (`PostFeed` con `header` y `wait`). Además, la bienvenida espera a terminar la hidratación: con el valor del servidor creía estar oculta.
   - **Ajustes:** el perfil aparecía cuando ya se veían las demás secciones y las empujaba. Ahora la página es un esqueleto hasta tenerlo.
   - **Post:** la foto no reservaba su alto. Las portadas (cuadradas) llevan medidas.
2. **Imágenes al tamaño justo** (`lib/cover.ts`). Deezer e iTunes sirven cualquier tamaño cambiando la ruta de la portada.
   - **Miniaturas de 36–56 px** (avisos, búsqueda, biblioteca, reproductor…): pedían la de 1000 px; ahora piden 250 px. Son 18 sitios.
   - **Tarjetas:** usan `srcset` de 250, 500 y 1000 px.
   - **Lienzo de Explorar:** tamaños de 160, 320 y 500 px según el zoom.
   - Medido: la portada de 160 px pesa 9,6 KB, la de 320 px 27 KB y la de 500 px 43 KB.
3. **La imagen principal, primero.**
   - En el post y en las 2 primeras tarjetas del muro se pide sin diferir y con `fetchPriority="high"` (antes iba en diferido).
   - En Explorar, las primeras 8 fichas.
4. **Vídeo de la presentación.**
   - Versión para móvil a 540p: 1,2 MB (WebM) en lugar de 2,6 MB.
   - Ya no se descarga al entrar, sino cuando el navegador queda libre tras pintar; mientras tanto se ve el póster.
   - Con ahorro de datos o conexión 2G/3G, no se descarga.
5. **JS que solo se descarga cuando hace falta.**
   - El cliente de Better Auth con passkeys (~16 KB comprimidos) se cargaba en todas las pantallas de la app; ahora solo al cerrar sesión.
   - El generador de QR, solo al activar la verificación en dos pasos.
   - El recortador de fotos, solo al elegir una.
   - Los diálogos del perfil (compartir, reportar, estado y canción del estado), solo al abrirlos.

## 2. Estrés de la API y de la base de datos

Las 43 pruebas de estrés existentes (contadores, unicidad, reco, ARCO, carga con 10 000 publicaciones…) siguen en verde. Se añadieron:

### 2.1 Por módulo: [tests/stress/modulos.stress.ts](../apps/api/tests/stress/modulos.stress.ts) (14 pruebas)

| Módulo | Escenario | Resultado |
|---|---|---|
| posts (carrusel) | Dos publicaciones a la vez con las mismas fotos | Correcto: solo una se las queda |
| posts (carrusel) | 40 subidas simultáneas | **Fallo:** se colaban las 40 (tope: 30). Corregido |
| posts (carrusel) | Publicar mientras la purga borra subidas viejas | Correcto: o queda en el post o se rechaza |
| posts («Solo yo») | 50 lecturas de seguidores mientras la autora cambia la visibilidad | Correcto: sin errores ni fugas |
| space | 20 guardados simultáneos del mismo Space | Correcto: queda uno completo, sin posiciones repetidas |
| moderation | 30 reportes del mismo post mientras el staff lo oculta | Correcto: un reporte por persona |
| notifications | Marcar todo como leído mientras llegan 40 me gusta | Correcto: el contador cuadra con las filas |
| search | 18 consultas raras (comodines SQL, inyección, 5 000 caracteres, emojis, bidi, byte nulo…) | Correcto: ninguna rompe ni tarda más de 1,5 s |
| badges | 20 cálculos simultáneos | Correcto: sin insignias repetidas |
| social | El mismo grupo y la misma persona, 20 veces a la vez | Correcto: una sola fila |
| users | 10 cambios de @usuario a la vez | Correcto: queda uno y nadie más los tiene |
| media | 3 workers vaciando la misma cola de borrado | **Fallo:** cada archivo se procesaba 3 veces. Corregido |
| core (paginación) | Cursores manipulados | Correcto: validación, nunca 500 |
| core (BD) | 400 aperturas simultáneas del mismo post | **Fallo:** se descartaba el 95 %. Corregido |

### 2.2 Barrido HTTP: [tests/stress/http-fuzz.stress.ts](../apps/api/tests/stress/http-fuzz.stress.ts)

Recorre **las 86 rutas** de la API, con todos sus métodos, como anónimo, usuario y staff con MFA. A cada una le envía:
- **Parámetros raros:** UUID nulo, `../../etc/passwd`, inyección SQL, 3 000 caracteres, bidi, byte nulo, `__proto__`.
- **Cuerpos malformados:** JSON roto, `null`, una lista, tipos equivocados, 5 000 niveles de anidación, contaminación de prototipo, texto plano, multipart falso.
- **Origen de la petición:** sin cabecera Origin y con un origen ajeno.

En total, 8 721 peticiones. Ninguna puede responder 500 ni filtrar pila, SQL o nombres de tablas.

- **Fallo encontrado:** las rutas con archivo (foto de perfil y portada) respondían **500** en 65 casos cuando el cuerpo no era multipart o venía mal formado. `req.formData()` lanza un error que nadie capturaba.
- **Tras corregirlo:** 0 hallazgos.

### 2.3 Correcciones en la API y la BD

1. **Tope de subidas pendientes atómico** (migración `20261217000035_tope_subidas.sql`). La comprobación en TypeScript (contar y luego insertar) tenía una carrera. Ahora la exige un trigger con un bloqueo consultivo por persona (`pg_advisory_xact_lock`), que solo serializa las subidas de esa persona.
2. **Cola de borrado sin trabajo repetido.** `processStorageDeletions` reclama su lote con `DELETE … WHERE path IN (SELECT … FOR UPDATE SKIP LOCKED) RETURNING path`. Con varios workers, cada archivo lo procesa uno solo; si el almacenamiento falla, el archivo vuelve a la cola.
3. **Descarte de carga proporcionado.** El tope absoluto de consultas en espera era 500, pero abrir un post lanza unas 8 consultas en paralelo: 400 personas a la vez lo superaban aunque cada consulta tardara 2 ms, y se descartaba el 95 %.
   - El tope pasa a 5 000, como red de seguridad.
   - El umbral del tiempo de espera estimado pasa de 1 s a 2 s. Con 1 s, la estimación para esa ráfaga rozaba el umbral y descartaba ~40 % (según la carga del equipo), aunque se servía entera en menos de 1 s. El límite duro sigue siendo 3 s para conseguir conexión, y las avalanchas de consultas lentas se siguen cortando (la prueba anti-DoS, con consultas de 300 ms, estima 6 s).
4. **Formularios mal enviados → 422.** `readForm(req)` en `http/route.ts` convierte el error de `formData()` en un error de validación. Lo usan las 5 rutas con archivo, y una prueba permanente lo comprueba.

## 3. Estrés del front

Script: [scripts/estres-front/estres.mjs](../scripts/estres-front/estres.mjs). Corre en Chrome real, con la web en modo producción. Cada escenario falla si hay errores de página o diálogos inesperados.

| Escenario | Resultado final |
|---|---|
| 30 toques seguidos en «me gusta» | Correcto (tras corregir): pantalla y servidor coinciden |
| Triple clic en «Publicar» | Correcto: una sola publicación |
| Scroll infinito de 300 publicaciones | Correcto: 220 tarjetas, memoria 10 → 35 MB |
| Explorar: 300 arrastres y 40 zooms | Correcto: unas 60 fichas montadas (virtualización), memoria 8 → 13 MB |
| API caída en 6 pantallas | Correcto: todas muestran un aviso |
| API lenta (4 s por respuesta) | Correcto: esqueletos mientras espera |
| API que responde 500 o JSON basura | Correcto: avisos, ninguna en blanco |
| Contenido hostil (`<img onerror>`, `<script>`, `javascript:`) en la descripción y el nombre | Correcto: no se ejecuta y se muestra como texto |
| 40 navegaciones bruscas con «atrás» | Correcto: sin errores |
| 12 fotos de golpe y quitarlas mientras suben | Correcto: nunca más de 8 |
| Ventana de 320×568 | Correcto (tras corregir): ninguna pantalla desborda |
| Ventana de 2560×1440 | Correcto |
| Sin conexión a mitad de uso y vuelta | Correcto: se recupera y sigue cargando |

### Fallos reales encontrados y corregidos

1. **«Me gusta» y «guardar» descuadrados con toques rápidos.**
   - **Causa:** cada toque lanzaba su petición. Llegaban desordenadas, se leía el estado de un render viejo y, si una fallaba (por ejemplo, por el límite de peticiones), se volvía al estado inicial de la tarjeta.
   - **Corrección:** la pantalla cambia al instante, pero al servidor va una sola petición a la vez y al final se envía la última intención. Si algo falla, la pantalla vuelve a lo que el servidor confirmó.
2. **Publicar se salía de la pantalla en el móvil** (529 px en una de 390). El botón y las opciones se cortaban, y «Perfil» desaparecía de la barra inferior.
   - **Causa:** una cuadrícula sin columna base se estira hasta su hijo más ancho.
3. **Búsqueda desbordada a 320 px**, por la misma causa (títulos largos con `truncate`).
   - **Corrección de 2 y 3:** se añadió `grid-cols-1`, una columna que puede encogerse, a las 15 cuadrículas con ese patrón.

### Problemas de la propia prueba (no de Sonora)

- El primer intento de navegación brusca lanzaba un `popstate` falso, que Next no reconoce, y provocaba un aviso de hidratación. Se comprobó que **ninguna** de las 14 pantallas, con sesión o sin ella, da errores de hidratación al cargarse normalmente.
- La primera versión de la prueba de desbordamiento no veía el fallo del móvil: allí el navegador aleja la vista en lugar de dar scroll. Ahora compara `innerWidth` con el ancho pedido.

## 4. Lo que queda (mejoras posibles, no fallos)

- **Muro sin virtualizar.** Con 220 tarjetas hay unos 13 000 nodos en el DOM. Funciona sin errores, pero en sesiones muy largas en móviles modestos convendría virtualizar el muro (como ya hace Explorar). Implica cambiar el diseño en columnas.
- **TBT de 250–680 ms con la CPU 4× más lenta** en las pantallas de la app, por hidratar el árbol de React. Convertir partes estáticas en componentes de servidor lo reduciría, pero la app depende de la sesión en el cliente: es un cambio de arquitectura.
- **Fotos subidas sin medidas** en las publicaciones antiguas (de una sola foto): no reservan su alto mientras cargan. Las del carrusel sí guardan ancho y alto.

## 5. Cómo repetirlo

```bash
npm run test:stress -w @sonora/api      # estrés de la API y la BD, con el barrido HTTP (~3 min)
node scripts/estres-front/medir.mjs <carpeta> etiqueta
node scripts/estres-front/estres.mjs <carpeta>
```

Requisitos y precauciones de los scripts del front: [scripts/estres-front/LEEME.md](../scripts/estres-front/LEEME.md).

---

# Segunda ronda (v3.8, 17 de diciembre de 2026)

## Resumen

| Área | Resultado |
|---|---|
| Respuesta a interacciones (INP, CPU 4× más lenta, muro de 100 tarjetas) | Reproducir **464 → 120 ms**; abrir el menú «⋯» **392 → 144 ms** (bueno: menos de 200 ms) |
| JS transferido por pantalla | Entre 17 y 27 KB comprimidos menos en todas las de la app (Inicio 335 → 317, Post 349 → 322, Perfil 335 → 317, Explorar 325 → 306, Publicar 325 → 306, Ajustes 359 → 341 KB) |
| Fuzzing de los validadores de archivos | **1 fallo real** (lectura fuera del archivo con WebM truncados), corregido; 10 000 vídeos mutados, 3 000 de bytes al azar, 300 vídeos y 60 imágenes corruptas sin errores ni cuelgues |
| Estrés del front | 17 escenarios (4 nuevos); **2 fallos reales** encontrados y corregidos. Resultado final: 17 de 17 |
| Endurecimiento | La web no tenía ninguna protección de errores: ahora tiene `error.tsx` y `global-error.tsx`; los analizadores binarios nunca lanzan; los diálogos bajo demanda sobreviven a cortes de red |
| Batería completa | 440 pruebas de la API, 65 de estrés y 18 de la web, todas en verde |

## Rendimiento

Herramientas: el analizador de paquetes de Next (`next analyze --output` y `next analyze export`, que da el tamaño de cada módulo por ruta) y una medición nueva de **respuesta a interacciones** con el Event Timing API (la mayor duración de cada interacción, como el INP de Chrome).

| Cambio | Por qué |
|---|---|
| Cada tarjeta lee del reproductor solo lo suyo (`usePlayer((s) => s.current?.id === post.id)`) | Se suscribían al estado entero: al pulsar reproducir se volvía a pintar todo el muro |
| Menú «⋯» de la tarjeta no modal (`modal={false}`) | El modal marca toda la página como oculta para lectores de pantalla y bloquea el scroll al abrirse: con 13 000 nodos costaba 392 ms. Además, el modal tiene un fallo conocido de Radix: al abrir un diálogo desde el menú, a veces la página queda inutilizable (se reprodujo en esta ronda) |
| Diálogos de editar y reportar, diálogos del perfil, recortador y diálogos del Space bajo demanda (`lib/lazy-part.tsx`) | Cada tarjeta del muro importaba el selector de estilo, de letra, de visibilidad y de la letra de la canción, y Radix Select |
| Estilos de tarjeta aparte (`post-look.ts`) y editor del fondo aparte (`backdrop-editor.tsx`) | Para que el muro y el perfil no arrastren el selector de estilo ni el editor del fondo |
| Conexión anticipada (`preconnect`) con las portadas de Deezer y el almacenamiento | DNS y TLS antes de pedir la primera imagen. Solo orígenes que la CSP ya permite |

Lo demás (pintado, bloqueo del hilo al cargar) queda dentro del ruido de la medición: el muro «Para ti» se ordena distinto en cada carga y el bloqueo varía ±150 ms con la carga del equipo.

## Estrés, fuzzing y escenarios nuevos

### API y validadores: [tests/stress/fuzz.stress.ts](../apps/api/tests/stress/fuzz.stress.ts) (7 pruebas)

| Escenario | Resultado |
|---|---|
| 10 000 vídeos MP4/MOV/WebM mutados (bits, bytes, tamaños de caja extremos, cortes, duplicados) | **Fallo:** el analizador de WebM nuevo leía fuera del archivo con WebM truncados (`RangeError`, que en una subida sería un 500). Corregido |
| 3 000 entradas de bytes al azar de todos los tamaños | Correcto tras corregir: nada lanza y cada entrada tarda menos de 50 ms |
| Una caja anidada 20 000 veces | Correcto: no agota la pila |
| 300 vídeos corruptos por la subida completa | Correcto: todos se rechazan con un error claro y no se guarda ninguno |
| 60 imágenes corruptas o disfrazadas (HTML con cabecera GIF, JPEG y PNG falsos) | Correcto: error de validación, nunca un 500 |
| Borrar una publicación mientras 30 personas le dan me gusta y la autora la edita | Correcto: errores claros y contadores que cuadran |
| Darse de baja a mitad de subidas y de una publicación | Correcto: tras la baja no puede subir ni publicar |

**Corrección:** el tamaño de cada elemento del WebM se recorta al final del archivo y, como defensa en profundidad, `sniffVideoType`, `mp4DurationSeconds`, `webmDurationSeconds` y `scrubMp4Metadata` nunca lanzan: una entrada imprevista es «no válida». Hay una prueba permanente del caso en `tests/modules/video-formatos.test.ts`.

### Front: 4 escenarios nuevos en [scripts/estres-front/estres.mjs](../scripts/estres-front/estres.mjs)

| Escenario | Resultado |
|---|---|
| 40 toques en reproducir y pausar en distintas tarjetas | Correcto: al final suena una sola |
| Abrir y cerrar 15 veces el menú y el diálogo de reportar | Correcto (ver la nota) |
| Abrir sin conexión un diálogo que aún no se ha descargado | **Fallo:** la carga bajo demanda de Next (`next/dynamic`) tumbaba toda la app («Application error») y el diálogo ya no se podía volver a abrir. Corregido con `lazyPart`: avisa, cierra y reintenta la próxima vez |
| 30 navegaciones y memoria tras liberar | Correcto: 5 → 8 MB, sin fuga |

**Sin protección de errores:** no había `error.tsx` ni `global-error.tsx`, así que cualquier fallo al pintar una pantalla dejaba la app en blanco. Ahora una pantalla que falla muestra «Algo salió mal» con «Reintentar» e «Ir al inicio», sin enseñar el mensaje del error (puede traer detalles internos).

**Nota (no corregido, sin impacto real):** si se toca «⋯» en las milésimas en que se cierra el diálogo de reportar, a veces hace falta un segundo toque. Con 300 ms entre medias (ritmo humano) no ocurre en 45 de 45 vueltas. Viene de la interacción entre el diálogo y el menú de Radix. El diálogo se abre ahora cuando el menú ya se cerró (el foco vuelve ordenado al botón).


---

# Tercera ronda (v3.10, 17 de diciembre de 2026)

Estrés, escenarios no previstos y endurecimiento de todos los módulos, con el foco en la base de datos: auditoría de producción (herramienta de Railway, solo lectura), auditoría del esquema local y registro de consultas lentas (más de 40 ms) durante toda la batería de estrés.

## Resumen

| Área | Resultado |
|---|---|
| Auditoría de la BD de producción | Sin bloqueos, sin consultas largas, caché al 100 %, 5 de 100 conexiones. **1 índice duplicado** (`profile_tiles`). Las 3 alertas «críticas» de congelación (`plays`, `pgboss.job`, `pgboss.queue_stats`) son un falso positivo: son tablas particionadas «padre», que no guardan filas y siempre marcan esa edad |
| Esquema | **26 claves foráneas sin índice**; 8 importaban (tablas que crecen o borrados de cuentas) y se indexaron. 2 limpiezas nocturnas sin índice para su filtro |
| Consultas lentas con 10 000 posts | Ninguna de la app pasó de 40 ms salvo los bloqueos provocados a propósito por las pruebas de concurrencia; lo lento fueron las inserciones masivas de preparación |
| Fallos reales | **4**: la purga de cuentas se atascaba para siempre, las limpiezas no escalaban, texto con sustitutos sueltos y dos del tutorial. Todos corregidos |
| Batería completa | 447 pruebas de la API, 73 de estrés (8 nuevas), 19 de la web, reglas SQL, 17 de 17 escenarios del front y 8 de 8 del tutorial |

## Fallos reales encontrados y corregidos

| Fallo | Causa | Corrección |
|---|---|---|
| **La purga de cuentas se atascaba para siempre** si dos cuentas borradas se habían dado me gusta, guardado, comentado o seguido | En el mismo `DELETE`, la cascada borraba el post de B y después el trigger del me gusta de A intentaba descontarlo en `post_stats`: la fila del post ya no existía y la clave foránea fallaba. Cada noche fallaría igual | Migración `…038_contadores_en_cascada`: los triggers de contadores (me gusta, guardados, comentarios, notas de comentarios, seguimientos y posts) solo tocan la fila si su padre sigue existiendo. Prueba permanente en `users.test.ts` |
| **Las limpiezas nocturnas no escalaban** | Borraban todo lo caducado en una sola sentencia: con volumen chocarían con el tiempo límite de 5 s, fallarían siempre y las tablas (impresiones, avisos, sesiones) crecerían sin límite. Además `daily-purge` las encadenaba: si fallaba una, no corrían las demás | `core/batch.ts` (`inBatches`): tandas cortas, reintento ante conflictos pasajeros (FK que acaba de desaparecer, interbloqueo) y `SKIP LOCKED` para que dos purgas se repartan el trabajo. Cada paso de `daily-purge` va por su cuenta y el fallo se registra |
| **Sustitutos UTF-16 sueltos** (`\uD800`) se guardaban como «�» en posts, comentarios y grupos | `cleanText` no los quitaba | `cleanText` los elimina sin romper los emoji completos |
| Tutorial: **dejar pulsada la flecha →** lo cerraba y lo marcaba como visto | Pasado el último paso, la flecha hacía lo mismo que «A escuchar» | La flecha avanza pero nunca cierra (solo el botón o Esc) |
| Tutorial: si **la API fallaba al guardar** «visto», reaparecía encima | Se volvía a pedir la cuenta, que seguía «pendiente» | En esa visita queda cerrado; saldrá de nuevo en la próxima |

## Optimización de la BD (migración `…037_optimiza_indices`)

- Fuera el índice duplicado `profile_tiles_user` (cada cambio del Space escribía dos índices iguales).
- Índices en las claves foráneas que se recorrían enteras al borrar un post o una cuenta: `post_impressions.post_id`, `feed_session_items.post_id`, `user_similarity.similar_user_id`, `pymk_suggestions.suggested_user_id`, `pymk_dismissed.suggested_user_id`, `moderation_log.target_post_id`, y parciales en `posts.hidden_by` y `users.suspended_by`.
- Índices para los filtros de las limpiezas: `notifications.created_at` y `users.created_at` de las cuentas sin verificar (parcial).
- Las del catálogo (canciones, artistas, géneros) quedan sin índice a propósito: el catálogo nunca se borra.
- **Guarda permanente** (`tests/modules/indices.test.ts`): falla si una migración nueva añade una clave foránea sin índice (salvo las justificadas) o un índice duplicado.

Sin aplicar, porque en Railway cambiar ajustes del servidor deja la BD fuera de su soporte: `random_page_cost` (está en 4, pensado para discos mecánicos) y `work_mem` (no hay archivos temporales, así que hoy no hace falta). Instalar `pg_stat_statements` sí está dentro del soporte y daría tiempos por consulta en producción: queda como propuesta.

## Pruebas nuevas

### API: [tests/stress/v310.stress.ts](../apps/api/tests/stress/v310.stress.ts) (8 pruebas)

| Escenario | Resultado |
|---|---|
| 18 000 impresiones y 12 000 avisos caducados, limpieza por tandas | Correcto: borra solo lo caducado |
| Purgar 300 cuentas con sus posts y me gusta, con dos purgas a la vez | **Fallo** (FK de los contadores), corregido. Ahora: 300 borradas entre las dos, nada huérfano |
| La purga diaria completa, dos veces a la vez | Correcto |
| Una consulta de 8 s | Se corta a los 5 s con un error controlado y la conexión vuelve sana |
| Texto venenoso (NUL, sustitutos sueltos, bidi, ancho cero, zalgo, 400 caracteres invisibles, plantillas, HTML) en publicar, editar, comentar, perfil, grupos, Space, búsqueda y @usuario | **Fallo** (sustitutos sueltos), corregido. Ahora: limpio o rechazado, nunca un error crudo |
| Borrar y purgar un post mientras 60 personas le dan me gusta, lo comentan y lo escuchan | Correcto: solo errores controlados y nada huérfano |
| Purgar una cuenta mientras 40 personas la siguen y dan me gusta a sus posts | Correcto |
| 30 peticiones a la vez para marcar el tutorial como visto | Correcto: una escritura, el resto limitado |

### Front: [scripts/estres-front/tutorial.mjs](../scripts/estres-front/tutorial.mjs) (8 escenarios)

Se abre solo y aguanta 50 flechas seguidas, no vuelve a salir en otro dispositivo, 10 aperturas seguidas desde el menú (nunca dos a la vez), sin conexión la primera vez (avisa y luego abre), la API falla al guardar, cambio de escritorio a móvil a mitad (el foco sigue al botón correcto y la tarjeta no se sale), trampa de foco con 50 tabulaciones y «atrás» del navegador con el tutorial abierto. Resultado final: 8 de 8 (2 fallos encontrados y corregidos, arriba). Los 17 escenarios generales (`estres.mjs`) siguen en 17 de 17.

---

# Cuarta ronda (v3.11, 19 de diciembre de 2026)

Mejoras de movimiento (que la app se sienta más fluida y elegante), optimización de los módulos, estrés y escenarios no previstos, y endurecimiento.

## Resumen

| Área | Resultado |
|---|---|
| Respuesta a interacciones (CPU 4× más lenta, muro de 100 tarjetas) | Reproducir **120 → 88 ms**, abrir el menú **144 → 104 ms**, pausar 48 → 40, me gusta 72 → 64 (mediana de 3) |
| JS inicial | **+0,4 KB** comprimidos (el sistema de movimiento es CSS; la transición entre pantallas es de React) |
| Scroll de 200 tarjetas con entrada animada | Ningún fotograma de más de 200 ms; el peor, 128 ms (con la CPU sin frenar) |
| Fallos reales | **1**: sin tiempo máximo en las peticiones de la web (una API colgada dejaba la app esperando para siempre). Corregido |
| Batería completa | 447 pruebas de la API, 81 de estrés (8 nuevas), 24 de la web (5 nuevas), reglas SQL, y en el front 17 de 17 generales, 8 de 8 del tutorial y 7 de 7 de movimiento |

Las cifras de carga (LCP, bloqueo del hilo) no se comparan con la ronda anterior: la cuenta de prueba es nueva y su inicio carga cosas distintas (bienvenida, aviso de insignia y 300 publicaciones de prueba con otra portada). El JS de arranque, que no depende de los datos, se comparó módulo a módulo con el analizador de Next.

## Movimiento

Un solo sistema en `globals.css` (curvas `--ease-out`, `--ease-in`, `--ease-in-out`, `--ease-spring` y duraciones `--dur-fast`, `--dur-base`, `--dur-slow`). Solo se animan `transform` y `opacity`, así que el navegador lo hace en la GPU sin recalcular la página. Con «reducir movimiento» no se anima nada (comprobado: 0 animaciones en marcha y ninguna tarjeta a medias).

| Dónde | Qué hace |
|---|---|
| Cambio de pantalla | React `<ViewTransition>`: lo viejo se apaga en 140 ms y lo nuevo sube 10 px y se enciende en 320 ms. Solo cuando cambia la ruta: cambiar de pestaña o escribir en la búsqueda (que cambian la consulta) no lo dispara. La cabecera, el reproductor y la barra de abajo no se mueven |
| Muro | Las tarjetas entran subiendo y aclarándose, escalonadas 45 ms; al terminar no fijan nada, así que el hover (sube 6 px) sigue igual |
| Imágenes | Aparecen con un fundido al cargar (`lib/fade-img.ts`). Las que ya están en caché, la principal de la pantalla (no retrasa el LCP) y las que fallan no se ocultan nunca: comprobado con 324 tarjetas y un 20 % de imágenes rotas |
| Me gusta | Un latido corto con rebote, solo al pulsarlo (no al cargar los que ya tenían «me gusta») |
| Diálogos y menús | Entran en 260 ms con escala y fundido y salen en 160 ms acelerando; antes, 100 ms lineales para todo |
| Esqueletos | Un brillo que los recorre, en vez del parpadeo |
| Otros | El reproductor sube al aparecer, la pestaña activa se subraya con una línea que crece, saltar a los comentarios se desplaza suave y el tutorial desliza el foco de un botón al siguiente |

Se quitaron los `transition-all` que quedaban (5), como pide la guía de identidad.

## Optimización

- `/api/session` (se pide en cada carga de la app) hace una consulta en vez de dos.
- `/api/genres` es pública y consultaba la BD en cada petición: ahora se guarda 10 minutos en memoria (los géneros solo cambian con una migración). 500 peticiones a la vez dan la misma respuesta.

## Endurecimiento

- **Tiempo máximo en cada petición de la web** (20 s; 2 min las subidas de fotos y vídeos): si la API se queda colgada, avisa «La conexión está tardando demasiado» en vez de esperar para siempre. Hecho a mano, sin `AbortSignal.any` ni `AbortSignal.timeout`, que no existen en iOS anteriores a 17.4 y habrían roto todas las peticiones allí.
- Una página de error HTML de un proxy intermedio (502) ya no se toma por «sin conexión»: se muestra «El servidor no respondió bien».

## Pruebas nuevas

### API: [tests/stress/v311.stress.ts](../apps/api/tests/stress/v311.stress.ts) (8 pruebas)

300 peticiones a la vez a `/api/session` y 500 anónimas a `/api/genres`; 8 orígenes parecidos al bueno (`null`, `localhost:3000.evil.com`, con `@`, en mayúsculas, con barra, otro puerto, https) rechazados por la protección CSRF; cookies enormes, repetidas o rotas (nunca 500); `X-HTTP-Method-Override` ignorado; consultas de 100 KB; la sesión de «Para ti» de otra persona no se puede leer; y 50 peticiones en vuelo mientras se desactiva la cuenta (200 o 401, nunca 500). Todas en verde.

### Web: [tests/api-client.test.ts](../apps/web/tests/api-client.test.ts) (5 pruebas)

Tiempo máximo de 20 s y de 2 min en las subidas, cancelar sigue siendo cancelar (sin aviso), página HTML de un proxy y errores con su código.

### Front: [scripts/estres-front/movimiento.mjs](../scripts/estres-front/movimiento.mjs) (7 escenarios)

| Escenario | Resultado |
|---|---|
| Bajar 200+ tarjetas con un 20 % de imágenes rotas, y volver con todo en caché | Ninguna imagen invisible |
| «Reducir movimiento» | 0 animaciones, todo visible, scroll sin animar |
| 30 cambios de pantalla seguidos | Ninguna transición colgada; responde al terminar |
| Hover después de la entrada | Sigue subiendo 6 px |
| 25 toques en «me gusta» | El corazón no se queda deformado y el estado cuadra |
| Scroll de 200 tarjetas | Ningún fotograma de más de 200 ms |
| 20 aperturas rápidas del diálogo de reportar | Nunca dos a la vez; la página queda libre |

---

# v3.12 (20 de diciembre de 2026): reposts, sonidos y mejoras de interfaz

| Batería | Resultado |
|---|---|
| API | 456 pruebas (9 nuevas de reposts: privacidad, cuenta suspendida, cascadas, avisos únicos, exportación y HTTP) y 81 de estrés |
| Web | 33 pruebas (sonidos, preferencias del buscador con valores manipulados, hora de las publicaciones) |
| Front en el navegador | `ux.mjs` 7 de 7, `reposts-sonidos.mjs` 6 de 6, `tutorial.mjs` 8 de 8, `movimiento.mjs` 7 de 7 y `estres.mjs` 17 de 17 |

Fallos encontrados por las pruebas y corregidos antes de publicar:

- **Índice de Ajustes**: para centrar la píldora activa se usaba `scrollIntoView`, que además movía la página entera hacia la barra pegada (la sección quedaba fuera de la vista). Ahora la barra se desplaza solo de lado. Además, las secciones de arriba que terminan de cargar empujaban la de destino: el salto la mantiene en su sitio un momento (y deja de corregir si la persona se mueve).
- **Medición de memoria del estrés de Explorar**: contaba nodos ya desmontados que el navegador aún no había liberado (21 931, falsa fuga). Recogiendo la basura antes de medir quedan unos 1 000. El script ahora la recoge siempre.

## Explorar (v3.12)

Las 10 mejoras recomendadas, probadas con [scripts/estres-front/explorar.mjs](../scripts/estres-front/explorar.mjs) (13 de 13) y con el estrés de siempre (300 arrastres y 40 zooms: unas 110 fichas montadas, memoria estable). API: [tests/modules/catalog-discover.test.ts](../apps/api/tests/modules/catalog-discover.test.ts) (5 pruebas: caché compartida, URLs ajenas descartadas, proveedor caído y límite).

- **Portadas repetidas cerca**: con muchas publicaciones del mismo álbum el lienzo parecía un eco. Primer intento (evitar el valor «crudo» de las vecinas): de 1 a 7 repetidas a los lados según la semilla, porque las vecinas también se habían movido. Ahora las columnas se deciden de izquierda a derecha (franjas de 16) y las filas de arriba abajo (franjas de 12) mirando el valor final, guardado por posición: 0 repetidas en la misma columna y de 0 a 1 a una o dos columnas por cada ~77 fichas, en tres semillas distintas.
- **Modo sonido**: si la ficha del centro era un éxito de Deezer no sonaba nada; ahora suena la publicación más cercana al centro.
- **Barra y reproductor**: hueco de 34 px en el escritorio y 18 px en el móvil (antes, en el móvil se solapaban).

---

# v3.14 (20 de diciembre de 2026): Explorar por color y botón de filtros

| Batería | Resultado |
|---|---|
| API | 468 pruebas (7 nuevas en [tests/modules/post-colors.test.ts](../apps/api/tests/modules/post-colors.test.ts)) y 91 de estrés (10 nuevas en [tests/stress/v314.stress.ts](../apps/api/tests/stress/v314.stress.ts)) |
| Web | 39 pruebas (6 nuevas: preferencias del botón con valores manipulados, color en la URL, contraste del icono) |
| Front en el navegador | `explorar.mjs` 22 de 22 (9 nuevos) y `estres.mjs` 17 de 17 |

**Estrés de la API ([v314.stress.ts](../apps/api/tests/stress/v314.stress.ts))**

| Escenario | Resultado |
|---|---|
| Explorar por color con 10 000 publicaciones, cada color de la paleta (también uno raro, con 1 de cada 500, y los neutros) | p95 entre 3 y 31 ms: no necesita límite propio |
| Paginar todo un color | Sin repetidas ni saltos; el total coincide con la BD |
| 200 peticiones HTTP a la vez con colores válidos y hostiles (vacío, `'OR 1=1`, 5 000 caracteres, emoji, bytes nulos, parámetro repetido) | Solo 200, 422 o 429; nunca un 500 ni detalles internos |
| Tres pasadas de `post-colors` a la vez | Una fila por publicación, sin errores |
| Imágenes hostiles: bomba de descompresión de 12 000 × 12 000, tipo falso, HTML, archivo vacío, 5 MB y 404 | Ninguna rompe la pasada; se apuntan sin color (se reintentan en un día) |
| Portadas de dominios ajenos o disfrazados (`dzcdn.net.evil`, `dzcdn.net@evil`, `http:`, IP de metadatos, `javascript:`) | Nunca se descargan |
| Redirección a otro sitio | No se sigue |
| Publicación borrada mientras se calcula su color | La pasada sigue; no queda fila huérfana |
| Proveedor de portadas caído (503) | El cortacircuitos corta: 30 portadas en menos de 10 s |
| Imágenes extremas (1 × 1, 1 × 4 000, transparente, escala de grises, WebP) | Siempre un color válido |

**Escenarios no previstos en el navegador (`explorar.mjs`)**: 40 cambios de color seguidos sin esperar (gana el último), preferencias del botón manipuladas en el almacenamiento (se ignoran campo por campo y el botón queda dentro de la pantalla), la ventana que encoge con el botón en la esquina, una chapa que ya no existe (vuelve al logo) y los filtros solo con teclado (Escape devuelve el foco al botón).

Fallos encontrados por las pruebas y corregidos antes de publicar:

- **Imágenes en escala de grises o con transparencia**: llegaban con 1 o 4 canales y el color salía vacío. Ahora se aplanan y se pasan a sRGB, y la decodificación tiene un tiempo máximo de 5 s.
- **Arrastrar el botón**: con un gesto rápido el puntero salía del botón antes de contar como arrastre y no se movía. Ahora se captura desde el primer toque.
- **«Quitar filtros»** quitaba el color pero dejaba el género (dos cambios seguidos se pisaban): ahora es una sola acción.
- **Explorar con la API caída** mostraba solo un círculo de carga (la barra de géneros escondía el problema en la prueba). Ahora dice «Cargando portadas…» y, si falla, avisa con «Reintentar».
- **Panel de filtros**: sobre portadas muy claras costaba leerlo; ahora tiene un fondo más opaco y no pasa de la altura de la pantalla.

Intermitente, sin relación con estos cambios: la prueba de la v3.10 «un post que se borra y se purga mientras 60 personas lo usan» falló 1 vez de 9 ejecuciones en la tanda completa de estrés (las otras 8, incluidas 6 seguidas, pasaron).

# v3.14.2 (20 de diciembre de 2026): el móvil y la navegación se sentían lentos

Medido como en las rondas anteriores: web compilada (`next start`), móvil de 390 × 844 con la CPU 4× más lenta y 4G (9 Mb/s, 60 ms). Para la navegación, además, 400 ms de latencia, que es lo que tarda un móvil normal en ir y volver del servidor. El bloqueo del hilo (TBT) varió casi el doble entre ejecuciones, incluso en pantallas que no se tocaron, así que se comparan las cifras estables: imágenes, cascada de peticiones y tiempos de navegación.

## Qué pasaba

| Hallazgo | Cómo se vio | Efecto |
|---|---|---|
| Cada tarjeta formateaba su hora con `toLocaleString(locale, opciones)`, que crea un `Intl.DateTimeFormat` nuevo en cada llamada | Perfil de CPU de la carga de Inicio: la función más cara de la app (~107 ms con 20 tarjetas) | Pintar el muro (al abrir Inicio y al volver a él) tardaba más de lo necesario |
| Explorar descargaba cada portada dos veces, a 500 px y a 320 px | Registro de red: 18 portadas de 500 px y 19 de 320 px | El primer render suponía una pantalla de 1200 × 800 con zoom 1; al medir el móvil, el zoom bajaba a 0,62 y el `srcset` pedía otra |
| La sesión se pedía después de hidratar (~1,07 s) y hasta tenerla no se pedía nada más | Cascada de Inicio | Un viaje de ida y vuelta entero antes de pedir el muro |
| Las tarjetas lejanas del muro se maquetaban igual que las visibles | Traza: 439 ms solo en dar forma al texto | En una columna (móvil) solo se ven una o dos |
| Cada navegación espera al servidor antes de cambiar de pantalla, sin ninguna señal | `navegacion.mjs`: 650–1 100 ms con 400 ms de latencia; en producción, 0,3 s con la función caliente y 2,3 s fría (`curl` a `/explorar` con `RSC: 1`) | El toque parecía no hacer nada |
| El perfil mostraba «Cargando…», luego todo de golpe, y el Space esperaba al perfil para pedirse | Tira de capturas cada 300–800 ms | Dos viajes seguidos y saltos visibles |

**Por qué cada navegación va al servidor.** Todas las pantallas de la app son dinámicas: la CSP usa un nonce por petición y el layout raíz llama a `connection()`. La guía de Next lo confirma: con nonce no hay prerenderizado parcial, así que no existe un «App Shell» que el router pueda pintar sin preguntar. Se probaron dos cosas que **no** sirven en esta situación: `<Link prefetch>` completo (cada página cargada provocaba 5 renderizados más en el servidor y la navegación seguía esperando) y `app/(app)/loading.tsx` (la barra salía a la vez que la pantalla nueva, ~785 ms). La alternativa que lo resolvería de raíz (CSP con hashes y `experimental.sri`) cambia la política de seguridad: queda como decisión aparte.

## Cambios

| Cambio | Dónde |
|---|---|
| Formateadores de fecha creados una vez y reutilizados (mismo texto, comprobado en pruebas) | `apps/web/src/lib/time.ts` |
| Las fichas de Explorar no se pintan hasta conocer el tamaño real (`useLayoutEffect`, antes de pintar: sin parpadeo) | `components/explore/explore-canvas.tsx` |
| Con cookie de sesión, el `<head>` precarga `/api/session` (`preload` de React, `as: "fetch"` con credenciales); `useMe()` reutiliza esa respuesta | `app/layout.tsx` |
| Muro en una columna: `content-visibility: auto` en las tarjetas (con `contain-intrinsic-size: auto`, que recuerda el alto real) | `globals.css` (`.feed-columns`) |
| Al tocar un botón de la barra inferior o de la cabecera, se marca activo al instante (`useLinkStatus`) | `mobile-nav.tsx`, `app-shell.tsx` |
| Barra fina arriba mientras llega la pantalla de cualquier enlace interno; solo aparece si la espera pasa de 150 ms | `components/app/nav-progress.tsx` |
| Perfil: esqueleto con la forma de la tarjeta, Space pedido a la vez que el perfil y fundidos para la tarjeta, el aura, las pegatinas, el estado, el fondo elegido y el Space | `app/(app)/u/[username]/page.tsx` |

## Resultados

| Medida | Antes | Después |
|---|---|---|
| Inicio: lo principal pintado (LCP) | 3,30 s | 2,74–2,76 s |
| Inicio: `/api/session` termina | 1,16 s | 0,21–0,23 s (sin segunda petición) |
| Explorar: imágenes descargadas | 1 763 KB (37 portadas) | 1 214–1 223 KB (19 portadas) |
| Volver a Inicio desde Perfil (60 ms de latencia) | 850–1 160 ms | 270–300 ms |
| Respuesta visible al tocar la barra | 650–1 100 ms (al cambiar la pantalla) | 0–14 ms (el botón), barra a los 150 ms |
| Perfil | «Cargando…» y todo de golpe; Space en un segundo viaje | Esqueleto a los ~0,9 s y la tarjeta con fundido; perfil y Space a la vez |

Comprobado además: los 24 escenarios de `explorar.mjs` siguen correctos y las pruebas de la web incluyen que las fechas salen exactamente igual que con `toLocale…String`.

## Lo que queda

- **El primer toque a cada pantalla sigue esperando al servidor** (en producción 0,3 s, o hasta ~2 s si la función de Vercel está fría). Quitarlo exige cambiar la CSP de nonce a hashes (`experimental.sri`) para que Next pueda prerenderizar; es un cambio de seguridad que hay que decidir aparte.
- **Hidratación**: con la CPU 4× más lenta, la app tarda ~1 s en hidratarse (JS de arranque ~365 KB). Reducirlo pasa por mover partes estáticas a componentes de servidor.
- **Tipografía**: Bricolage Grotesque variable (pesos, anchura y tamaño óptico) pesa 129 KB y se precarga. Quitar el eje de tamaño óptico la aligeraría, pero cambia el aspecto de la identidad.

