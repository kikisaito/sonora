# Sonora — Seguridad

> Versión 1.0 · 12/12/2026
> Pruebas de estrés y de seguridad por módulo, hardening según **OWASP Top 10 (2021)** y ASVS 4.0, y resultado tras repetir las pruebas.

## 1. Resumen

| | Antes del hardening | Después |
|---|---|---|
| Pruebas de seguridad (`tests/security`, 38) | 22 ✅ · **16 ❌** (15 hallazgos reales + 1 error de la propia prueba) | **38 ✅** |
| Pruebas de estrés (`npm run test:stress`, 19) | 17 ✅ · **2 ❌** | **19 ✅** |
| Pruebas funcionales (91) | 91 ✅ | **91 ✅** |
| Total | 130 / 148 | **148 / 148** |
| `npm audit` (dependencias de producción) | 0 vulnerabilidades | 0 vulnerabilidades |

Además, el estrés destapó **un fallo que no estaba previsto en ninguna prueba**: `getProfileById("")` (un id vacío) quitaba el filtro de la consulta y **devolvía el perfil de otra persona**. Está corregido y cubierto por las pruebas.

## 2. Cómo se probó

| Suite | Archivo | Qué hace |
|-------|---------|----------|
| Validación de entradas | `tests/security/input-validation.test.ts` | Ids mal formados en **18 funciones**, cursores falsificados, cadenas de inyección SQL, bytes nulos, Unicode engañoso (bidi y ancho cero), tamaños fuera de rango |
| Control de acceso | `tests/security/access-control.test.ts` | IDOR (posts, grupos, solicitudes, sesiones de feed ajenas), escalada de privilegios, Viewer con rol falsificado, cuenta suspendida, fugas por búsqueda, hashtags, contadores, listas, sugerencias y staff |
| Plataforma | `tests/security/platform.test.ts` | Contraseñas, enumeración de cuentas, fuerza bruta, abuso, datos del proveedor, archivos maliciosos (SVG, bomba de descompresión, archivos disfrazados), bucket privado, entorno de producción, fuga de errores, cabeceras |
| Concurrencia | `tests/stress/concurrency.stress.ts` | 50 likes simultáneos, likes y unlikes cruzados, follows mientras cambia la privacidad, @usuario disputado, misma canción publicada 10 veces a la vez, 3 workers en paralelo, 20 ediciones simultáneas |
| Carga | `tests/stress/load.stress.ts` | 1 000 usuarios, 10 000 posts, 60 000 me gusta, 15 000 follows y 20 000 reproducciones; mide 17 consultas |

## 3. Hallazgos y correcciones (por categoría OWASP)

### A01 · Control de acceso roto
| Hallazgo | Corrección |
|----------|------------|
| `getProfileById("")` devolvía el perfil de otra persona (un id vacío quitaba el filtro) | `loadProfile` exige exactamente un criterio con formato válido |
| Una cuenta suspendida con un Viewer antiguo podía seguir publicando, dando me gusta, etc. | Triggers `assert_active_actor` en `posts`, `likes`, `saves`, `follows`, `reports` y `plays`, y `posts_active_editor`; `can_view_post` y `can_view_profile` exigen que **quien mira** esté activo |
| Imágenes de posts privados accesibles sin control (bucket público) | Bucket **privado** + **URLs firmadas** de 2 h (agrupadas por hora para que el navegador pueda cachearlas) |

### A03 · Inyección y entradas no validadas
| Hallazgo | Corrección |
|----------|------------|
| Un id que no es UUID producía un error crudo de Postgres (500) en 18 funciones | El cliente de BD convierte **todo** error de Postgres en `AppError` (`core/db.ts` + `fromDbError`); un UUID inválido da 404 |
| Cursores manipulados llegaban a la BD | `decodeCursor` valida longitud, alfabeto, fecha y UUID; el cursor de "Para ti" debe ser numérico |
| Bytes nulos (`\0`) provocaban 500 | `cleanText` los elimina en todos los textos de usuario |
| Nombres con caracteres invisibles o de inversión de texto (suplantación, "Trojan Source") | `safeText`/`cleanText` quitan controles bidi y de ancho cero y normalizan a NFC; un nombre solo de invisibles se rechaza |
| Inyección SQL | Sin hallazgos: todas las consultas usan parámetros (Kysely y `sql```). Las pruebas lo confirman con 6 cargas maliciosas en búsqueda, hashtags, géneros y @usuario |

### A04 · Diseño inseguro (abuso)
| Hallazgo | Corrección |
|----------|------------|
| Sin límites de frecuencia: se podía publicar, buscar o reportar sin freno, y usar el servidor para golpear a Deezer/iTunes | `core/rate-limit.ts`: ventana fija en Postgres por usuario y acción (tabla de límites abajo) |
| Consultas sin tiempo máximo | `statement_timeout` de 10 s e `idle_in_transaction_session_timeout` de 30 s en el pool |
| Carreras: 10 publicaciones simultáneas de una canción nueva creaban 10 canciones; un artista nuevo se duplicaba | Bloqueos de transacción (`pg_advisory_xact_lock`) por pista y por artista, en orden fijo para evitar interbloqueos |

**Límites por usuario** (`LIMITS` en `core/rate-limit.ts`):

| Acción | Máximo |
|--------|--------|
| Publicar | 15 por hora |
| Editar o borrar posts | 60 por hora |
| Me gusta y guardar | 300 por hora |
| Reproducciones | 600 por hora |
| Seguir y dejar de seguir | 100 por hora |
| Gestionar grupos | 120 por hora |
| Reportar | 20 por hora |
| Buscar (app y catálogo) | 60 por minuto |
| Subir fotos | 30 por hora |
| Editar perfil | 60 por hora |
| Feeds | 240 por minuto |

### A05 · Configuración insegura
| Hallazgo | Corrección |
|----------|------------|
| Sin cabeceras de seguridad | `next.config.ts`: CSP, HSTS, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, COOP; sin `X-Powered-By`. **Verificado con el servidor en marcha** |
| Errores con nombres de tablas y columnas | `fromDbError` sustituye los mensajes de las restricciones por textos genéricos; `toHttpError` devuelve solo un `errorId` en los errores 500 |

### A02 · Fallos criptográficos y secretos
| Hallazgo | Corrección |
|----------|------------|
| La app arrancaría en producción con el secreto de ejemplo y sin https | `checkProductionEnv`: en producción exige un secreto de 32 o más caracteres que no sea el de ejemplo, URLs https, SSL en la BD y SMTP no local; si no, **no arranca** |
| Cookies | `httpOnly`, `SameSite=Lax` y `Secure` cuando la app va por https; orígenes de confianza = `APP_URL` (CSRF) |

### A07 · Fallos de identificación y autenticación
| Hallazgo | Corrección |
|----------|------------|
| Contraseñas de 8 caracteres | Mínimo **12** (ASVS 2.1.1), máximo 128 |
| Sin límite de intentos de login | Límites de Better Auth en Postgres por IP: login 5 por minuto, registro 5 cada 10 min, recuperar contraseña y reenviar verificación 3 cada 10 min |
| Enumeración de cuentas al registrarse | Sin hallazgo: Better Auth responde igual si el email ya existe |

### A08/A10 · Datos externos no confiables
| Hallazgo | Corrección |
|----------|------------|
| Se guardaban URLs del proveedor sin validar (`javascript:`, `http:`, dominios ajenos) | `sanitizeTrack`: solo https de `dzcdn.net`, `deezer.com`, `apple.com` y `mzstatic.com`; sin preview segura, la pista cuenta como no disponible |
| Textos enormes del proveedor (5 000 caracteres) | Se limpian y recortan (título y álbum 300, artista 200, género 60); máximo 10 artistas y 5 géneros |
| Ids de pista arbitrarios en las URLs del proveedor | Solo dígitos (1–20) |
| Avatar externo con cualquier URL | Solo https de dominios conocidos |

### Archivos subidos
| Hallazgo | Corrección |
|----------|------------|
| SVG y archivos disfrazados llegaban a sharp | Se comprueban los *magic bytes* (JPEG, PNG, WebP, GIF, AVIF) antes de procesar |
| Imágenes gigantes | Límite de 25 Mpx y 10 MB; errores de decodificación → 422 |
| Rutas manipuladas | `publicUrl` solo firma rutas con el formato esperado (`posts/<uuid>/<uuid>.webp`) |

### A09 · Registro y monitorización
`core/log.ts` emite una línea JSON por evento de seguridad: `rate_limited`, `moderation_denied`, `role_change_denied`, `unverified_account_purged_on_google_login`, `unexpected_storage_path` y `unhandled_error` (con `errorId`). Nunca registra contraseñas, tokens ni contenido de posts. La auditoría de moderación sigue en `moderation_log`, que no se puede modificar.

## 4. Rendimiento tras el hardening

El hardening añade una consulta por acción (límite de frecuencia) y la firma de URLs. Aun así, los tiempos se mantuvieron o mejoraron, con 10 000 posts y 60 000 me gusta:

| Consulta | Antes | Después | Límite |
|----------|------:|--------:|-------:|
| Explorar (1ª página) | 11 ms | 7 ms | 250 |
| Siguiendo | 15 ms | 10 ms | 400 |
| Para ti: abrir sesión | 379 ms | 332 ms | 3 000 |
| Para ti: página siguiente | 12 ms | 11 ms | 250 |
| Detalle de post | 7 ms | 4 ms | 150 |
| Búsqueda global | 6 ms | 5 ms | 600 |
| Recalcular 50 usuarios (worker) | 6 030 ms | 5 239 ms | 30 000 |

## 5. Riesgos que quedan (aceptados o pendientes)

| Riesgo | Por qué queda | Qué haría |
|--------|---------------|-----------|
| La CSP permite `'unsafe-inline'` en scripts | Next.js lo necesita si no se usan *nonces* | Añadir un middleware con nonce por petición cuando exista el frontend |
| Los límites de login van por IP de `x-forwarded-for` | Depende de que el proxy de producción fije esa cabecera | Configurar el proxy para sobrescribirla; si no hay proxy, desactivar esa cabecera en Better Auth |
| Sin bloqueo por cuenta tras varios fallos (solo por IP) | Better Auth no lo trae | Contador de fallos por email con espera progresiva |
| Sin segundo factor (MFA) | Fuera del MVP | Plugin `twoFactor` de Better Auth, al menos para admin y dev |
| No se comprueban contraseñas filtradas | Requiere un servicio externo | Plugin `haveIBeenPwned` (k-anonimato) |
| Una URL firmada sigue valiendo hasta 2 h aunque el autor restrinja el post | Es el precio de poder cachear | Bajar el TTL o firmar al vuelo si hace falta revocación inmediata |
| El usuario de la BD es dueño del esquema | Cómodo en local | En producción: un rol solo con DML para la app y otro para migraciones |
| Los logs solo salen por consola | No hay alojamiento elegido | Enviarlos a un recolector con alertas para `rate_limited` y `unhandled_error` |
| El limitador de iTunes es por proceso | Suficiente con una instancia | Pasarlo a Postgres si hay varias instancias |
| Recalcular recomendaciones cuesta unos 100 ms por usuario | Bien para menos de 10 000 usuarios | Lotes más grandes o cálculo incremental si crece |

## 6. Cómo repetir las pruebas

```bash
npm run infra:up
npm test               # funcionales + seguridad (129)
npm run test:stress    # concurrencia + carga (19; ~1 min)
npm audit --omit=dev
docker compose exec -T db-test psql -U sonora -d sonora_test -v ON_ERROR_STOP=1 < db/tests/rules_smoke.sql
```
