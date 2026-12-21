# Estrés y medición del front

Scripts de Playwright para repetir la auditoría de rendimiento y el estrés del front (v3.6 y v3.8). El resultado de la última ejecución está en [docs/RENDIMIENTO_Y_ESTRES.md](../../docs/RENDIMIENTO_Y_ESTRES.md).

| Script | Qué hace |
|---|---|
| `medir.mjs` | Carga 8 pantallas en un móvil simulado (390×844, 4G de 9 Mb/s con 60 ms y CPU 4× más lenta), 5 veces cada una, y guarda la mediana de FCP, LCP, bloqueo del hilo (TBT), saltos (CLS), JS, imágenes y peticiones |
| `interacciones.mjs` | Con un muro de unas 100 tarjetas y la CPU 4× más lenta, mide la respuesta a reproducir, pausar, me gusta, abrir el menú «⋯» y cambiar de pestaña (la mayor duración de cada interacción, como el INP de Chrome), mediana de 3 |
| `explorar.mjs` | 24 escenarios de Explorar (v3.12 a v3.14.1): barra y reproductor sin solaparse (escritorio y móvil), botón de filtros (género y color, arrastre, ajustes, hoja del móvil sobre la barra de navegación, 40 cambios seguidos, preferencias manipuladas, ventana que encoge, chapa que no existe y solo teclado), chips de filtros y aviso de la primera vez, filtro por color, portadas repetidas cerca, éxitos de Deezer (que suenan), «Escuchar» siempre a la vista en la ficha en un móvil pequeño, información al pasar el cursor y al mantener pulsado, posición al volver, portadas según el zoom, inercia y sombras, teclado, vista de lista y onda del modo sonido |
| `navegacion.mjs` | Cada toque de la barra inferior del móvil (CPU 4× más lenta y `LAT` ms de latencia, 400 por defecto), dos vueltas: cuándo se marca el botón, cuándo sale la barra de progreso, cuándo cambia la dirección y cuándo hay contenido (v3.14.2) |
| `ux.mjs` | 7 escenarios de la v3.12: pestaña del perfil al volver de un post, hora en las publicaciones, índice de Ajustes (y el enlace `#busqueda`), buscador personalizado, notificaciones, panel de moderación (con `SOLO=moderación` y `ESPERA_MS`: el staff se marca en la BD tras entrar) y el paso del Space del tutorial |
| `reposts-sonidos.mjs` | 6 escenarios: compartir y verlo en «Reposts», 15 toques seguidos, sin botón en lo propio, pestaña vacía, sonidos encendidos y apagados, y sin Web Audio |
| `movimiento.mjs` | 7 escenarios del sistema de movimiento (v3.11): ninguna imagen se queda invisible (200 tarjetas, 20 % rotas, caché), «reducir movimiento», 30 cambios de pantalla seguidos, el hover tras la entrada, 25 «me gusta» con latido, fotogramas largos al bajar 200 tarjetas y 20 aperturas rápidas de un diálogo |
| `tutorial.mjs` | 8 escenarios del recorrido guiado (v3.10): se abre solo y aguanta 50 flechas, no vuelve a salir en otro dispositivo, 10 aperturas seguidas, sin conexión, la API falla al guardar, cambio de tamaño a mitad, trampa de foco y «atrás» del navegador. Necesita una cuenta con `users.tour_seen_at` vacío |
| `estres.mjs` | 17 escenarios: toques rápidos, triple clic al publicar, scroll de 300 publicaciones, 300 arrastres en Explorar, API caída, lenta o respondiendo basura, contenido hostil (XSS), navegación brusca, 12 fotos de golpe, ventanas de 320 y 2560 px, pérdida de conexión, ráfagas en reproducir y pausar, menú y diálogo 15 veces, diálogo bajo demanda sin conexión y fugas de memoria |

## Requisitos

- `playwright-core` (no está en las dependencias del proyecto: instálalo aparte, por ejemplo en una carpeta temporal) y Google Chrome instalado.
- La API y la web en local. Para medir, la web en modo producción (`npm run build -w @sonora/web` y `npm run start -w @sonora/web`): el modo desarrollo no es representativo. La API puede ir en `npm run dev:api` (en local, `next start` de la API se niega a arrancar con la configuración de desarrollo, a propósito).
- Una cuenta local verificada y con @usuario. La contraseña, aleatoria, en un archivo temporal que se borra al terminar. Nunca uses una cuenta real.
- Para el scroll: varias publicaciones públicas en la BD local. Las de prueba se marcan con una descripción reconocible y se borran al terminar.

## Uso

```bash
node scripts/estres-front/medir.mjs <carpeta-temporal> antes
node scripts/estres-front/interacciones.mjs <carpeta-temporal> antes
node scripts/estres-front/estres.mjs <carpeta-temporal>
node scripts/estres-front/tutorial.mjs <carpeta-temporal>
node scripts/estres-front/movimiento.mjs <carpeta-temporal>
node scripts/estres-front/ux.mjs <carpeta-temporal>
node scripts/estres-front/explorar.mjs <carpeta-temporal>
LAT=400 node scripts/estres-front/navegacion.mjs <carpeta-temporal>
node scripts/estres-front/reposts-sonidos.mjs <carpeta-temporal>
```

Variables: `CLAVE_ARCHIVO` (archivo con la contraseña; por defecto `<carpeta>/pw.txt`), `EMAIL`, `YO` (tu @usuario), `OTRO` (otro perfil), `POST_AJENO` (enlace corto de un post de otra persona), `POST_HOSTIL` (enlace corto de un post propio con HTML en la descripción) y `FOTOS_DIR` (carpeta con las fotos de prueba, si el script se ejecuta fuera del repositorio).

## Cuidado al leer las cifras

- El bloqueo del hilo (TBT) varía unos ±150 ms entre ejecuciones según la carga del equipo: compara medianas de 5 cargas y fíjate en CLS, LCP y bytes, que son estables.
- Inicia sesión **una sola vez** por ejecución (los scripts ya lo hacen): el límite por IP de la API bloquea los inicios de sesión repetidos y las pantallas se medirían sin sesión.
- En el móvil, un elemento más ancho que la pantalla no da scroll: el navegador aleja la vista. Por eso la prueba de desbordamiento compara `innerWidth` con el ancho pedido.
