# Estrés y medición del front

Dos scripts de Playwright para repetir la auditoría de rendimiento y el estrés del front (v3.6). El resultado de la última ejecución está en [docs/RENDIMIENTO_Y_ESTRES.md](../../docs/RENDIMIENTO_Y_ESTRES.md).

| Script | Qué hace |
|---|---|
| `medir.mjs` | Carga 8 pantallas en un móvil simulado (390×844, 4G de 9 Mb/s con 60 ms y CPU 4× más lenta), 5 veces cada una, y guarda la mediana de FCP, LCP, bloqueo del hilo (TBT), saltos (CLS), JS, imágenes y peticiones |
| `estres.mjs` | 13 escenarios: toques rápidos, triple clic al publicar, scroll de 300 publicaciones, 300 arrastres en Explorar, API caída, lenta o respondiendo basura, contenido hostil (XSS), navegación brusca, 12 fotos de golpe, ventanas de 320 y 2560 px y pérdida de conexión |

## Requisitos

- `playwright-core` (no está en las dependencias del proyecto: instálalo aparte, por ejemplo en una carpeta temporal) y Google Chrome instalado.
- La API y la web en local. Para medir, la web en modo producción (`npm run build -w @sonora/web` y `npm run start -w @sonora/web`): el modo desarrollo no es representativo. La API puede ir en `npm run dev:api` (en local, `next start` de la API se niega a arrancar con la configuración de desarrollo, a propósito).
- Una cuenta local verificada y con @usuario. La contraseña, aleatoria, en un archivo temporal que se borra al terminar. Nunca uses una cuenta real.
- Para el scroll: varias publicaciones públicas en la BD local. Las de prueba se marcan con una descripción reconocible y se borran al terminar.

## Uso

```bash
node scripts/estres-front/medir.mjs <carpeta-temporal> antes
node scripts/estres-front/estres.mjs <carpeta-temporal>
```

Variables: `CLAVE_ARCHIVO` (archivo con la contraseña; por defecto `<carpeta>/pw.txt`), `EMAIL`, `YO` (tu @usuario), `OTRO` (otro perfil), `POST_AJENO` (enlace corto de un post de otra persona) y `POST_HOSTIL` (enlace corto de un post propio con HTML en la descripción).

## Cuidado al leer las cifras

- El bloqueo del hilo (TBT) varía unos ±150 ms entre ejecuciones según la carga del equipo: compara medianas de 5 cargas y fíjate en CLS, LCP y bytes, que son estables.
- Inicia sesión **una sola vez** por ejecución (los scripts ya lo hacen): el límite por IP de la API bloquea los inicios de sesión repetidos y las pantallas se medirían sin sesión.
- En el móvil, un elemento más ancho que la pantalla no da scroll: el navegador aleja la vista. Por eso la prueba de desbordamiento compara `innerWidth` con el ancho pedido.
