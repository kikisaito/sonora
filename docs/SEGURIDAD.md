# Sonora — Seguridad

> Versión 1.6 · 14/12/2026 · Cumplimiento LFPDPPP (consentimiento trazable, ARCO, cifrado AES-256), SAST/DAST, estrés de los módulos nuevos y optimización (§15)
> Versión 1.6 · 15/12/2026 (hardening de lo nuevo al final) · antes 1.5 · 14/12/2026 · Hardening de API, web y Docker; subidas de fotos, GIFs y vídeos (§14)
> Versión 1.4 · 13/12/2026 · Web y API separadas: CORS, CSRF por origen de la web, CSP propia de cada app (§13)
> Versión 1.3 · 13/12/2026 · CSP con nonce, bloqueo por cuenta, contraseñas filtradas y passkeys (§11); nginx y MFA verificados en real
> Versión 1.2 · 12/12/2026 · Anti-DoS (§7), inyección SQL en profundidad y mínimo privilegio (§8), MFA (§9)
> Pruebas de estrés y de seguridad por módulo, hardening según **OWASP Top 10 (2021)** y ASVS 4.0, y resultado tras repetir las pruebas.

## 1. Resumen

| | Antes del hardening | Después |
|---|---|---|
| Pruebas de seguridad (`tests/security`, 38) | 22 ✅ · **16 ❌** (15 hallazgos reales + 1 error de la propia prueba) | **38 ✅** |
| Pruebas de estrés (`npm run test:stress`, 19) | 17 ✅ · **2 ❌** | **19 ✅** |
| Pruebas funcionales (91) | 91 ✅ | **91 ✅** |
| Anti-DoS (`tests/security/dos.test.ts`, 16) — v1.1 | **0 ✅ · 16 ❌** | **16 ✅** |
| Inyección SQL y mínimo privilegio (`sql-injection.test.ts`, 7) — v1.2 | 4 ✅ · **3 ❌** | **7 ✅** |
| MFA (`mfa.test.ts`, 12) — v1.2 | no existía | **12 ✅** |
| CSP, bloqueo por cuenta, contraseñas filtradas, passkeys (18) — v1.3 | no existían | **18 ✅** |
| Separación web/API: CORS (5) y CSP de la web (4) — v1.4 | no existían | **9 ✅** |
| Space del perfil y estado (15) — v1.5 | no existían | **15 ✅** |
| Total | — | **248 / 248** (225 de la API + 4 de la web en `npm test`, más 19 de estrés) |

Desde la v1.2, **toda la batería se ejecuta con un usuario de base de datos de mínimo privilegio**, el mismo modelo que en producción.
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
| Cookies | `httpOnly`, `SameSite=Lax` y `Secure` cuando la app va por https; orígenes de confianza = la web (`WEB_URL`), para CSRF y para los retornos de correos y Google |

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
| ~~La CSP permite `'unsafe-inline'` en scripts~~ | ✅ **Resuelto en v1.3**: nonce por petición (§11) | — |
| La CSP permite `'unsafe-inline'` en **estilos** | Las librerías de UI inyectan estilos en tiempo de ejecución | Aceptado: inyectar CSS es mucho menos grave que inyectar JS |
| Los límites de login van por IP de `x-forwarded-for` | Depende de que el proxy de producción fije esa cabecera | Configurar el proxy para sobrescribirla; si no hay proxy, desactivar esa cabecera en Better Auth |
| ~~Sin bloqueo por cuenta en el paso de la contraseña~~ | ✅ **Resuelto en v1.3** (§11) | — |
| Alguien puede bloquear 15 min la cuenta de otra persona fallando a propósito | Es el coste de cualquier bloqueo por cuenta | Aceptado: sigue pudiendo entrar con passkey o Google, o restablecer la contraseña |
| MFA opcional para usuarios normales | Decisión de producto (fricción) | Animar a activarlo o exigirlo a cuentas con muchos seguidores |
| ~~Sin passkeys~~ / ~~sin comprobar contraseñas filtradas~~ | ✅ **Resueltos en v1.3** (§11) | — |
| La ceremonia completa de passkey (huella/cara) no está automatizada | Necesita un autenticador real o virtual | Probarla a mano en Chrome con un dispositivo real antes de lanzar |
| Un staff que entra con passkey no pasa por el TOTP | La passkey ya es un factor fuerte (dispositivo + huella/PIN) | Aceptado; sus poderes siguen exigiendo `two_factor_enabled` en la BD |
| Una URL firmada sigue valiendo hasta 2 h aunque el autor restrinja el post | Es el precio de poder cachear | Bajar el TTL o firmar al vuelo si hace falta revocación inmediata |
| Slowloris y ataques volumétricos | No se pueden frenar desde Next.js | Requisitos de despliegue de §7: CDN/WAF y nginx |
| Los límites por IP son por instancia | Están en memoria para que rechazar sea barato | Con varias instancias, el límite global lo pone nginx/CDN |
| Los logs solo salen por consola (JSON, una línea por evento) | Railway los guarda y permite buscarlos, pero no hay alertas | Configurar alertas en Railway (o un recolector) para `rate_limited` y `unhandled_error` |
| El limitador de iTunes es por proceso | Suficiente con una instancia | Pasarlo a Postgres si hay varias instancias |
| Recalcular recomendaciones cuesta unos 100 ms por usuario | Bien para menos de 10 000 usuarios | Lotes más grandes o cálculo incremental si crece |

### 5.1 Riesgos del proyecto que no son de seguridad (16/12/2026)

| Riesgo | Probabilidad / impacto | Respuesta |
|---|---|---|
| Letras de LRCLIB: son obras protegidas y LRCLIB no da licencia | Media / alto (reclamo de una editora) | Solo el fragmento de cada post, con atribución; interruptor `LYRICS_ENABLED=false` para apagarlas al instante; decisión pendiente sobre el selector (ver `AUDITORIA_NORMAS.md`) |
| Imágenes de `/chapas` de origen ajeno (memes, Nyan Cat) | Media / medio | Sustituirlas por imágenes propias o con licencia libre (pendiente de decisión) |
| Un proveedor cambia sus condiciones o su API (Deezer, iTunes, GIPHY, LRCLIB) | Media / medio | Proveedores intercambiables (`MusicProvider`), modo `embed` y apagado de GIF y letras sin desplegar |
| Una sola persona mantiene todo | Alta / alto | Documentación completa (`docs/`, `AGENTS.md`), CI y pruebas que permiten que otra persona continúe |
| Fin de las capas gratuitas o subida de precios del alojamiento | Media / medio | Imágenes Docker listas para moverse (`CONFIGURACION.md §8`) |
| Caducidad del dominio (renovación automática desactivada) | Baja / alto | Renovar antes del 04/03/2027 |
| Contenido infractor subido por usuarios | Media / medio | Reportes con motivo «Derechos de autor» y procedimiento de aviso y retirada (Términos §3.1) |

## 7. Denegación de servicio (DoS / DDoS)

Se añadió en la v1.1. La protección tiene **dos niveles**, y el código solo puede cubrir uno de ellos:

| Ataque | Ejemplo | Quién lo frena |
|--------|---------|----------------|
| **Volumétrico (L3/L4)** | Gigabits de tráfico basura, SYN flood | **Solo la infraestructura**: una CDN/WAF con protección DDoS (Cloudflare u otra) delante del servidor. Ningún código lo para: la red se satura antes de llegar a la app |
| **Conexiones lentas** | *Slowloris*: cabeceras o cuerpos enviados gota a gota | **El proxy inverso** (`deploy/nginx.conf.example`). Verificado en vivo: Next.js guarda el cuerpo antes de ejecutar el proxy y el servidor de Node espera hasta 300 s |
| **Aplicación (L7)** | Miles de peticiones HTTP válidas, consultas caras, abuso de una cuenta | **El código** (lo que sigue) |

### Capas en el código

| Capa | Dónde | Qué hace | Coste de rechazar |
|------|-------|----------|-------------------|
| 1. Límite por IP | `apps/api/src/proxy.ts` + `core/ip-guard.ts` | Cubo de fichas por IP: API 120 de ráfaga y 10/s; login 10 y 1 cada 5 s; registro 5. IPv6 agrupada por /64. Tabla acotada (100 000 IPs, LRU) | Microsegundos, sin BD |
| 2. Límite global del proceso | `core/ip-guard.ts` | 5 000 de ráfaga y 1 500/s en total: con muchas IPs a la vez responde **503** en vez de colapsar | Microsegundos |
| 3. Tamaño del cuerpo | `apps/api/src/proxy.ts` + `proxyClientMaxBodySize` | 413 si el cuerpo pasa de 1 MB (11 MB en subidas) | Sin leer el cuerpo |
| 4. Límites por usuario | `core/rate-limit.ts` | Por acción (§3). **Una vez superado, el rechazo sale de memoria**: una inundación no escribe en Postgres | Memoria |
| 5. Descarte de carga | `core/db.ts` | Si la **espera estimada** por una conexión (cola × duración media ÷ conexiones) pasa de 1 s, responde **503** al instante. Consultas de 5 s como máximo; 3 s como máximo esperando conexión | Sin consulta |
| 6. Operaciones caras | `modules/feed` | El ranking de "Para ti" (~300 ms) se reutiliza durante 1 minuto, las aperturas simultáneas comparten un cálculo y hay como máximo 6 por minuto. Antes, una sola cuenta podía pedir 240 por minuto | — |
| 7. Cortacircuitos | `catalog/providers/types.ts` | Tras 5 fallos seguidos de Deezer o iTunes no se les llama durante 30 s: se falla al instante en vez de esperar el tiempo límite. Respuestas de más de 2 MB se descartan | Sin red |

### Hallazgos de la línea base anti-DoS (antes: 0 de 16)

- No había **ningún límite por IP** ni límite global.
- **200 consultas lentas a la vez dejaban 6 s en cola a todo el mundo**, sin descartar ninguna.
- Los límites por usuario **escribían en Postgres en cada rechazo**: bajo una inundación, la defensa atacaba a la propia BD.
- Una cuenta podía recalcular "Para ti" 240 veces por minuto (unos 80 s de CPU de BD por minuto).
- Con Deezer caído, cada búsqueda esperaba el tiempo límite de los dos proveedores.

**Error de diseño detectado al probar:** el primer descarte de carga usaba un tope fijo de 40 peticiones en cola, y bloqueaba ráfagas **legítimas** (50 "me gusta" simultáneos). Se cambió por el criterio de espera estimada: 200 consultas de 5 ms no se descartan; 35 de 300 ms sí.

### Verificación en vivo (servidor de producción en local)

| Prueba | Resultado |
|--------|-----------|
| 400 peticiones a la API desde una IP | 173 cortadas con 429 |
| Otra IP durante el ataque | 200 en **3 ms** |
| Cuerpo real de 3 MB a una ruta normal | **413 en 6 ms** |
| 30 intentos de login seguidos | 20 cortados por el proxy con 429 |
| Cuerpo anunciado de 50 MB que nunca llega | Conexión ocupada hasta que el cliente se rinde → **lo corta nginx** (`client_body_timeout 10s`) |

### Requisitos de despliegue (obligatorios)

1. **CDN/WAF con protección DDoS** delante (Cloudflare u otra). Si se usa Cloudflare: `CLIENT_IP_HEADER=cf-connecting-ip` y aceptar tráfico solo desde sus IPs.
2. **Proxy inverso** con la configuración de `deploy/nginx.conf.example`: tiempos de cabecera y cuerpo de 10 s, 11 MB máximo, 30 conexiones y 20 peticiones por segundo por IP.
3. El proxy **sobrescribe** `X-Forwarded-For` con la IP real. Si solo la añadiera, un atacante podría falsear su IP y saltarse el límite.
4. Postgres **no expuesto a internet**; solo la app y el worker se conectan.
5. Si hay varias instancias de la app, los límites por IP son por instancia: el límite efectivo se multiplica. El límite de nginx/CDN sigue siendo el global.

## 8. Inyección SQL (en profundidad) y mínimo privilegio

### Pruebas
- **27 cargas maliciosas** de todas las familias del OWASP Testing Guide (WSTG-INPV-05): tautologías, `UNION` para extraer emails y hashes, consultas apiladas (`DROP`, `DELETE`, `INSERT`, `UPDATE users SET role`), **ciegas por tiempo** (`pg_sleep`), por errores, comentarios, `$$` y escapes de Postgres, comodines, URL-encoding, comillas de ancho completo y bytes nulos.
- Contra **10 puntos de entrada**: búsqueda, hashtag, género, cursores de Explorar y de Para ti, perfil, disponibilidad y cambio de @usuario, detalle de post y reporte.
- Se comprueba que: ningún dato cambia (recuento de tablas, nadie asciende a dev), la respuesta nunca trae emails ni hashes, **ninguna tarda** (un `pg_sleep` ejecutado se notaría) y no hay errores internos.
- **Segundo orden**: el texto malicioso se guarda en nombre, bio, grupo y descripción, y después se reutiliza en lecturas y búsquedas. Vuelve como texto y no rompe nada.

**Resultado de la línea base:** las 27 técnicas fallaron en los 10 puntos de entrada. Todas las consultas usan parámetros (Kysely y `sql``` con `${}`).

### Auditoría estática (`sql-injection.test.ts`)
Recorre `apps/api/src/` y falla si encuentra `sql.raw`, `sql.lit`, `sql.id`, `sql.ref`, consultas a mano (`pool.query` con plantillas), nombres de tabla interpolados o SQL concatenado con `+`. La única excepción posible es una línea marcada con `// sql-safe: <motivo>`.
- **Hallazgo:** `interactions` construía el nombre de la tabla (`likes`/`saves`) con interpolación. Era seguro por el tipo, pero es el patrón que acaba rompiéndose. Ahora se elige entre dos literales fijos.

### Mínimo privilegio en la BD (`..._least_privilege_role.sql`)
Si alguna vez se colara una inyección, el daño quedaría limitado a los datos que el usuario podría tocar de todas formas:

| Rol | Puede | No puede |
|-----|-------|----------|
| **`sonora_app`** (la app y el worker) | `SELECT`, `INSERT`, `UPDATE` y `DELETE` de datos; ejecutar funciones | `DROP`, `ALTER`, `CREATE`, `TRUNCATE`; modificar o borrar `moderation_log`; cambiar a otro rol |
| **Dueño del esquema** | Todo | — (solo se usa para migraciones) |

- El mantenimiento de particiones (que crea y borra tablas) se hace con funciones `SECURITY DEFINER` con `search_path` fijo: solo reciben un número.
- **Las 164 pruebas se ejecutan conectadas como un usuario miembro de `sonora_app`** (`tests/global-setup.ts`). Así se demuestra que la app funciona con mínimo privilegio, y no solo que el rol existe.
- **Hallazgo de la línea base:** el rol no existía; la app se conectaba como dueña del esquema.

En producción:
```sql
CREATE ROLE sonora_web LOGIN PASSWORD '<aleatoria>' IN ROLE sonora_app;
```
`DATABASE_URL` de la app y del worker usa `sonora_web`. Las migraciones se ejecutan aparte con la credencial del dueño, por ejemplo `DATABASE_URL=<dueño> npm run db:migrate -w @sonora/api`.

## 9. Verificación en dos pasos (MFA)

| Aspecto | Implementación |
|---------|----------------|
| Factor | **TOTP** (RFC 6238: 6 dígitos, 30 s) con cualquier app autenticadora (Google Authenticator, Authy, 1Password…) |
| Respaldo | **10 códigos de un solo uso**, mostrados al activar el MFA |
| Almacenamiento | Secreto y códigos de respaldo **cifrados** en la BD (tabla `two_factors`) |
| Activación | Exige la **contraseña** y confirmar un código; hasta entonces no queda activo |
| Login | Con MFA activo, la contraseña sola **no da sesión**: devuelve `twoFactorRedirect` y hace falta el código |
| Fuerza bruta | **Capa 1:** cada reto de login caduca tras pocos fallos (hay que volver a meter la contraseña). **Capa 2:** 10 fallos sumando varios logins bloquean la cuenta 15 minutos, incluso con el código correcto. **Capa 3:** límites por IP (proxy y Better Auth, 5 por minuto) |
| Política | **Opcional para usuarios. Obligatorio para admin y dev** |
| Staff sin MFA | `requireStaff` lo rechaza y además **la BD** no le concede poderes: `is_staff`, `can_moderate_user` y la rama de staff de `can_view_post` exigen `two_factor_enabled`. Un Viewer falsificado con `mfa: true` no sirve. `getMyAccount().mustEnableMfa` avisa a la app para que se lo pida |

Endpoints (Better Auth): `/api/auth/two-factor/enable`, `/verify-totp`, `/verify-backup-code`, `/generate-backup-codes` y `/disable`.

## 10. Verificación con el flujo real (v1.3)

| Qué | Cómo | Resultado |
|-----|------|-----------|
| MFA de punta a punta | En el navegador: Ajustes → activar (QR, 10 códigos de respaldo) → cerrar sesión → login → `/mfa` con el código TOTP | ✅ Sin código no hay sesión (`/api/me` → 401); con el código, sesión y `mfaEnabled: true` |
| nginx (`deploy/nginx.conf.example`) | nginx real en Docker delante de la app | ✅ Configuración válida. Slowloris (cuerpo anunciado que no llega): **cortado a los 10 s**. Cuerpo de 20 MB: **413 en 3 ms**. 200 peticiones de golpe desde una IP: 178 × 200 y 22 × 429. 30 logins: 25 × 429. `X-Forwarded-For` sobrescrito con la IP real |
| Bloqueo por cuenta | 11 logins fallidos por HTTP, cada uno desde una IP distinta | ✅ Los 10 primeros 401; el 11.º **429** |
| CSP en producción | Imagen Docker en modo producción | ✅ Nonce distinto en cada petición, **0 scripts sin nonce**, sin `'unsafe-eval'`, proceso como usuario sin privilegios |
| Copia de seguridad | `deploy/backup.sh` contra la BD local | ✅ 212 KB, `pg_restore --list` la lee (56 tablas con datos) |

## 11. Endurecimiento v1.3

| Medida | Implementación | Pruebas |
|--------|----------------|---------|
| **CSP con nonce** | `apps/web/src/proxy.ts` genera un nonce por petición de página; Next lo aplica a sus `<script>`. `script-src 'self' 'nonce-…' 'strict-dynamic'`, sin `'unsafe-inline'`. La API recibe `default-src 'none'`. El HTML ya no se precompila (requisito de los nonces) | `apps/web/tests/csp.test.ts` (4) |
| **Bloqueo por cuenta** | 10 contraseñas fallidas en 15 min bloquean ese email 15 min, vengan de las IP que vengan. Cuenta también emails que no existen (no revela qué cuentas hay) y guarda el email como hash. Un login correcto reinicia el contador | `lockout.test.ts` (5) |
| **Contraseñas filtradas** | Al registrarse, cambiar o restablecer: consulta a Have I Been Pwned por rangos (k-anonimato: solo sale el prefijo de 5 caracteres del SHA-1, con relleno). **Falla abierto** (2 s de límite): un tercero caído no impide registrarse. `PASSWORD_BREACH_CHECK`, activo por defecto solo en producción | `breach.test.ts` (5) |
| **Passkeys** | Plugin oficial `@better-auth/passkey`. Registrar exige sesión reciente; dominio y origen salen de `WEB_URL` (la ceremonia ocurre en la web). La app no puede cambiar el dueño de una passkey; se borran con la cuenta | `passkeys.test.ts` (5) |

## 13. Separación web/API (v1.4)

La web y la API son aplicaciones distintas en orígenes distintos (ver [ARQUITECTURA.md](ARQUITECTURA.md) §4).

| Medida | Implementación | Pruebas |
|--------|----------------|---------|
| **CORS** | `apps/api/src/proxy.ts`: `Access-Control-Allow-Origin` solo para `WEB_URL` exacto, con credenciales; nunca `*`. Preflight respondida en el proxy. Otro origen no recibe cabeceras y el navegador bloquea la lectura | `apps/api/tests/security/cors.test.ts` (5) |
| **CSRF** | Además de CORS, toda petición que cambia datos debe traer `Origin` = `WEB_URL`; si no, 403 «Origen no permitido» | `tests/api/api.test.ts` |
| **La API no sirve pantallas** | Fuera de `/api`, 404. CSP `default-src 'none'` en todas sus respuestas | `cors.test.ts`, `platform.test.ts` |
| **La web no toca datos** | ESLint prohíbe en la web `kysely`, `pg`, `pg-boss`, `sharp`, `nodemailer` y cualquier import de `apps/api` o `server/` | `npm run lint` (CI) |
| **Contrato** | La API comprueba en compilación que sus respuestas encajan con `@sonora/contracts` | `npm run typecheck` (CI) |
| **CSP de la web** | `connect-src 'self' <API>`; imágenes del almacenamiento (`MEDIA_ORIGIN`) y de los proveedores; iframes solo de los reproductores oficiales | `apps/web/tests/csp.test.ts` (4) |

**Verificado en el navegador** (web en :3000, API en :4000): sesión por cookie entre orígenes, muro, me gusta (POST con preflight 204), reproducción y registro completo (el correo lleva a la API, verifica, abre sesión y vuelve a `/onboarding` de la web). Con `curl` desde un origen ajeno: preflight sin cabeceras CORS y POST con 403. Imágenes Docker de producción de las dos apps: API 404 fuera de `/api`, CORS solo para la web, web con CSP apuntando a la API, procesos sin root.

## 14. Hardening v1.5 (API, web y Docker)

Revisión de todos los módulos al añadir fotos, GIFs y vídeos al Space y estilos a las publicaciones.

### Fallos encontrados y corregidos

| # | Dónde | Problema | Corrección | Prueba |
|---|-------|----------|------------|--------|
| 1 | Web: `login` y `mfa` | **Redirección abierta** (OWASP A01): `?next=//otro.com` pasaba la comprobación «empieza por /» y llevaba a otro dominio tras entrar | `safeNext()` solo acepta rutas del propio sitio | `apps/web/tests/safe-next.test.ts` |
| 2 | API: proxy | Las fotos de perfil y portada (`/api/me/avatar`, `/api/me/banner`) tenían el límite de 1 MB en vez de 10 MB: la lista de rutas de subida no las incluía | Límite por **ruta exacta**; un prefijo ya no hereda el límite grande | `dos.test.ts` |
| 3 | API: proxy | Un cuerpo troceado sin `Content-Length` esquivaba el límite (se leía sin medir) | 411 si llega `Transfer-Encoding` sin longitud | `dos.test.ts` |
| 4 | API: vídeos | Los vídeos de iPhone llevan la **ubicación GPS** y el modelo del teléfono; al no recodificarlos se publicarían | `scrubMp4Metadata`: vacía las cajas `udta`/`meta` sin mover bytes | `space-media.test.ts` |
| 5 | Web: publicar | Cada render creaba una URL temporal nueva para la foto y nunca se liberaba | Una por foto, liberada al cambiarla | (revisión) |
| 6 | Docker local | Postgres, almacenamiento y correo escuchaban en **todas** las interfaces: cualquiera en tu red podía conectarse a la BD con la contraseña de desarrollo | Puertos solo en `127.0.0.1` y `no-new-privileges` | `docker compose ps` |
| 7 | Imágenes Docker | El worker hacía `chown` de todo el código al usuario de la app: si alguien comprometía el proceso, podía reescribirlo | El código es de root y de solo lectura para la app; solo `.next/cache` es escribible | verificado con `docker run` |

### Subidas nuevas (fotos, GIFs y vídeos)

- Tipo decidido **por el contenido** (primeros bytes), nunca por la extensión ni por el tipo que declara el navegador. SVG, HTML y cualquier otra cosa se rechazan.
- GIF → WebP animado con tope de 300 fotogramas y 150 Mpx en total (contra animaciones-bomba).
- Vídeo: MP4/MOV/WebM, 20 MB, 60 s (duración leída de `mvhd`), metadatos borrados.
- Cuota: 48 archivos por persona y 30 subidas por hora; los que no usa ninguna ficha se borran a las 24 h.
- La BD comprueba con un trigger que el archivo de una ficha es **de su dueño** y del tipo correcto, aunque alguien se salte la API.
- Bucket privado y URLs firmadas de 2 h; `publicUrl` solo firma rutas con forma conocida (`space/<uuid>/<uuid>.(webp|mp4|mov|webm)`).
- Colores y emojis: solo `#rrggbb` y un único emoji (`Intl.Segmenter`); nunca texto libre dentro de CSS.

### Cabeceras y CSP

- Web: `Cross-Origin-Resource-Policy: same-origin` y `X-DNS-Prefetch-Control: off`, además de HSTS, `nosniff`, `X-Frame-Options: DENY`, COOP y `Permissions-Policy`.
- CSP de la web: `media-src` incluye el bucket (vídeos del Space) y nada más que los proveedores.

### Imágenes Docker

| Imagen | Usuario | Código | npm/npx | Parches |
|--------|---------|--------|---------|---------|
| API | `sonora` (sin root, sin home) | solo lectura | **eliminados** | `apk upgrade` |
| Web | `sonora` | solo lectura | **eliminados** | `apk upgrade` |
| Worker | `sonora` | solo lectura | se quedan (Railway migra con `npx dbmate` antes de cada despliegue) | `apk upgrade` |

### Revisado sin cambios

`npm audit`: 0 vulnerabilidades. La API ya rechazaba peticiones que cambian datos sin `Origin` de la web, respondía `Cache-Control: no-store`, ocultaba la cabecera `X-Powered-By` y limitaba cada consulta a 5 s (`statement_timeout`). Las cookies de sesión siguen siendo `HttpOnly`, `SameSite=Lax` y `Secure` en https.

## 12. Cómo repetir las pruebas

```bash
npm run infra:up
npm test                               # API (274, usuario de mínimo privilegio) y web (6)
npm run test:stress -w @sonora/api     # concurrencia + carga (19; ~1 min)
npm audit --omit=dev
docker compose exec -T db-test psql -U sonora -d sonora_test -v ON_ERROR_STOP=1 < apps/api/db/tests/rules_smoke.sql
```

## 15. v1.6: privacidad, SAST/DAST, estrés y optimización

Aplicación del material de **Ética y Legislación en TI** y **Seguridad Informática**. Matriz completa en [CUMPLIMIENTO.md](CUMPLIMIENTO.md).

### Medidas nuevas

| Medida | Implementación | Pruebas |
|--------|----------------|---------|
| Consentimiento expreso y trazable | Casillas separadas y desmarcadas; `consent_records` con versión, IP cifrada, navegador y `clock_timestamp()`; no se puede modificar | `privacy.test.ts` |
| Cifrado en reposo | AES-256-GCM (`core/crypto.ts`), IV aleatorio, detección de alteraciones. Clave: `DATA_ENCRYPTION_KEY` o derivada con HKDF de `BETTER_AUTH_SECRET` | `privacy.test.ts` |
| Derechos ARCO | Exportación JSON (5/h), solicitudes cifradas con plazo de 20 días hábiles (hora de México), máximo 5 abiertas por persona, panel del staff con MFA | `privacy.test.ts` |
| Oposición al perfilado | Sin afinidades ni similitud; nadie usa sus datos para perfilar a otros; «Para ti» sin personalizar | `privacy.test.ts` |
| Reaceptación al cambiar los documentos | Diálogo que no se puede cerrar; registro del consentimiento | navegador |
| SAST / DAST | CodeQL (security-extended) en cada push; OWASP ZAP baseline manual | `.github/workflows` |
| Divulgación responsable | `/.well-known/security.txt`, `robots.txt`, `LICENSE` | — |
| Anti-phishing | Aviso en todos los correos | — |
| WCAG AA | Contraste ≥ 4.5:1, «Saltar al contenido», casillas con etiqueta | navegador |

### Fallos encontrados por las pruebas de estrés (y corregidos)

| # | Escenario | Problema | Corrección |
|---|-----------|----------|------------|
| 1 | 10 solicitudes ARCO simultáneas | El tope de 5 abiertas se comprobaba y se insertaba por separado: se podía superar | Bloqueo por persona (`pg_advisory_xact_lock`) en la misma transacción |
| 2 | Oponerse al perfilado mientras el worker recalcula | Podían quedar afinidades calculadas después de oponerse | El cálculo bloquea la fila de preferencias (`FOR SHARE`) y comprueba dentro de la transacción |
| 3 | 20 cambios de preferencias simultáneos | El historial salía desordenado: `now()` es la hora de inicio de la transacción | `clock_timestamp()` y orden por `id` (migración 0020) |
| 4 | 60 000 me gusta en una sentencia | El trigger de descubrimientos repetía la comprobación de cuenta activa: se pasaba del tiempo máximo | Se quitó el trigger redundante (likes ya lo comprueba) |
| 5 | Diálogo de reaceptación (navegador) | El botón «Aceptar» quedaba oculto por la regla que ocultaba la X | Corregido |
| 6 | Plazo ARCO mostrado en domingo | Se contaba en UTC y se mostraba en hora de México | Vence al final del día hábil en hora de México |

### Estrés nuevo (`npm run test:stress`, 25 casos, todos en verde)

50 me gusta simultáneos al mismo post (50 descubrimientos), 10 posts de la misma canción con me gusta simultáneos (1 descubrimiento), 20 cambios de preferencias a la vez, 10 solicitudes ARCO a la vez, oposición durante el recálculo. Carga con 1 000 solicitudes ARCO y 60 000 me gusta.

### Optimización de consultas (10 000 posts, 60 000 me gusta)

| Consulta | Antes | Después | Cambio |
|----------|------:|--------:|--------|
| Para ti: ranking | 310 ms | 134 ms | `is_discoverable` antes de `can_view_post` (la función solo corre para lo no público) y las 5 señales calculadas una vez con joins en vez de 5 subconsultas por candidato |
| Recalcular 50 usuarios | 5 854 ms | 4 217 ms | La similitud solo lee interacciones con mis canciones y de quienes coinciden (antes, todas las de todo el mundo) |
| Nuevos descubrimientos | — | 7 ms | Índice `(user_id, discovered_at DESC, song_id DESC)` |
| Exportar mis datos | — | 7 ms | Consultas por `user_id` con índices existentes, en paralelo |
| Panel ARCO (1 000) | — | 1 ms | Índice parcial de abiertas por vencimiento |

### Reporte externo de pruebas (14/12/2026)

| Hallazgo | Riesgo | Corrección |
|----------|--------|------------|
| El correo viajaba en la URL (`/check-email?email=…`) | Datos personales en el historial, los logs de servidores y proxies y la cabecera Referer | Se pasa por `sessionStorage` de la pestaña; ninguna URL lleva datos personales |
| Errores 401 en la consola al abrir la web sin sesión | Ruido y peticiones inútiles (`/api/me`, muro, sugerencias) | `GET /api/session` responde 200 con `null`; los muros y las sugerencias esperan a saber que hay sesión |
| El correo de verificación no llega | El registro con email no se puede completar en el entorno de pruebas | El servidor de correo desplegado es Mailpit (captura los correos, no los entrega). Falta configurar un SMTP real (CONFIGURACION.md §3 y §7) |

### OWASP ZAP baseline sobre producción (14/12/2026)

Escaneo pasivo (`.github/workflows/zap.yml`, lanzado a mano) contra https://sonora-musica-amber.vercel.app con el commit `ce607fd`: **61 comprobaciones superadas, 0 fallos, 7 avisos**, todos revisados:

| Aviso | Análisis | Decisión |
|-------|----------|----------|
| CSP: Wildcard Directive | Los comodines son subdominios concretos de los proveedores (`*.dzcdn.net`, `*.mzstatic.com`, `*.apple.com`, `*.googleusercontent.com`) para portadas y audio. Scripts solo con nonce, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri` y `form-action` definidos | Aceptado |
| Cross-Domain Misconfiguration | Vercel añade `Access-Control-Allow-Origin: *` a las páginas de la web. Con `*` el navegador nunca envía cookies y el HTML no lleva datos de usuarios. La API (donde están los datos) no devuelve esa cabecera a otros orígenes (comprobado con un `Origin` ajeno) | Aceptado |
| Cross-Origin-Embedder-Policy ausente | COEP `require-corp` bloquearía las portadas y el audio de Deezer y Apple, que no envían `Cross-Origin-Resource-Policy` | Aceptado (incompatible con los proveedores) |
| Re-examine Cache-control / Retrieved from Cache / Storable and Cacheable Content | Páginas públicas (acceso, legales, estáticos) servidas por la CDN. Las respuestas con datos personales de la API llevan `cache-control: no-store` | Informativo |
| Modern Web Application | Informativo (aplicación de una sola página) | — |

### Revisión de seguridad tras abrir la app a más personas (14/12/2026)

Revisión como atacante, sin cuenta (contra producción) y con cuenta (en local, con el mismo código, para no crear cuentas falsas en producción).

| Qué se probó | Resultado |
|--------------|-----------|
| API sin sesión (feed, perfiles, posts, comentarios, «le gusta a», `/me/*`, staff) | Todo responde 401; solo `/api/session`, `/api/config` y `/api/health` son públicos y no llevan datos de nadie |
| Bucket de imágenes sin firma (listar, leer) | 403: es privado; las imágenes solo se ven con URL firmada |
| Secretos en el JavaScript público y mapas de código | Ninguno (aparece el *nombre* `BETTER_AUTH_SECRET` en la librería, sin valor); los `.map` no se sirven |
| Archivos sensibles (`/.env`, recorridos de ruta) | 404 |
| Cabeceras | HSTS con preload, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, CSP con nonce |
| CORS desde otro origen hacia la API | Sin `Access-Control-Allow-Origin`: el navegador bloquea la lectura |
| Comentarios, notificaciones, Space, descubrimientos | Solo con acceso al post o al perfil (`can_view_post` / `can_view_profile`); los archivos del Space tienen que ser tuyos; borrar comentarios ajenos responde «no encontrado» |
| Recuperar contraseña e inicio de sesión | Misma respuesta exista o no el correo; `redirectTo` a otro dominio se rechaza (403) |
| **Alta con un correo ya registrado** | **Hallazgo corregido**: el usuario falso que devolvía Better Auth tenía un id con otro formato que el de los reales, así que se podía saber si un correo tenía cuenta. Ahora el alta responde siempre `{ token: null, user: null }` (`auth/signup-privacy.ts`), con tiempos equivalentes (89 frente a 97 ms), y la prueba de `platform.test.ts` compara el cuerpo completo |
| Dependencias (`npm audit`, también las de desarrollo) | 0 vulnerabilidades |
| Secretos en el historial de git | Ninguno; solo `.env.example` con valores de desarrollo |
| Cuentas de demostración en producción | No se crean; la purga del despliegue confirma 0 |
| Contraseñas | Hash scrypt de Better Auth con sal aleatoria por usuario (`sal:hash`, comprobado en la BD); nunca se guardan ni se pueden recuperar en claro. Al registrarse se rechazan las filtradas (HIBP) |
| **Límites en todas las acciones** | **Hallazgo corregido**: 14 acciones de «deshacer» no tenían límite (quitar me gusta o guardado, descartar sugerencia, quitar seguidor, aceptar/rechazar solicitudes, grupos, quitar estado, avatar o portada, desactivar cuenta). Ahora cada una usa el límite de su familia (`interaction`, `follow`, `group`, `profile`); prueba en `dos.test.ts` |

### Verificación en dos pasos para cuentas creadas con Google (15/12/2026)

Las cuentas creadas con Google no tienen contraseña de Sonora, y Better Auth pedía una para activar la verificación en dos pasos: el staff que entra con Google no podía activarla. Ahora `twoFactor({ allowPasswordless: true })`: Better Auth **solo** omite la contraseña si la cuenta no tiene ninguna; las que sí tienen la siguen necesitando (prueba en `mfa.test.ts`). Ajustes oculta el campo y el cambio de contraseña en esas cuentas (`MyAccount.hasPassword`).

### IP real del visitante detrás de Vercel → Railway (15/12/2026)

**Hallazgo (registros de producción):** Better Auth avisaba de que no podía determinar la IP del cliente y usaba **un solo contador por ruta para todo el mundo**: 5 intentos de inicio de sesión por minuto entre todas las personas, y cualquiera podía agotarlos para bloquear a las demás. Nuestro limitador propio usaba la última entrada de `x-forwarded-for`, que detrás de Vercel es la IP de Vercel (pocas IP compartidas).

**Causa:** la web reenvía `/api/*` a Railway. Railway pone en `X-Real-IP` a quien se conecta (Vercel) y `x-forwarded-for` llega con dos entradas (visitante y Vercel); Better Auth descarta las cabeceras con más de una IP si no se le dan proxies de confianza.

**Corrección:** la IP sale, en orden, de `x-vercel-forwarded-for` (la pone Vercel con la IP real y no deja que el cliente la invente) y de `x-real-ip` (la pone Railway; sirve si se llama a la API directamente). Lo usan `core/ip-guard.ts` (`clientIp`, `clientIpHeaders`) y Better Auth (`advanced.ipAddress.ipAddressHeaders`). Configurable con `CLIENT_IP_HEADER` (lista separada por comas). Prueba en `dos.test.ts`.

**Riesgo que queda:** quien llame directamente a la dirección de Railway (sin pasar por Vercel) puede inventar `x-vercel-forwarded-for` y repartir sus intentos entre IP falsas. Sigue frenado por el bloqueo por cuenta (10 fallos → 15 min) y por los límites por usuario. Para cerrarlo del todo: que la API solo acepte peticiones de Vercel con un secreto compartido (transformación de cabeceras de Vercel) o un dominio propio para la API detrás de Cloudflare.


### Hardening de lo nuevo: vídeos, GIF, respuestas, insignias y métricas (15/12/2026)

Revisión módulo por módulo de lo añadido el 14 y 15/12, con escenarios no previstos, entradas hostiles y concurrencia (`tests/modules/hardening-nuevo.test.ts`, 18 casos; `name-change.test.ts`).

| # | Módulo | Hallazgo | Corrección |
|---|--------|----------|------------|
| 1 | media (vídeos) | La duración de un MP4 se leía solo de `mvhd`: un archivo con esa cabecera manipulada (5 s) y una pista de 10 min pasaba el límite de 60 s | Se toma la mayor entre `mvhd` y el `mdhd` de cada pista; se rechazan los MP4 fragmentados (`moof`/`mvex`, su duración no está en la cabecera) y los de duración 0 |
| 2 | media (vídeos) | Los **WebM no tenían ningún límite de duración** | `webmDurationSeconds` lee Segment › Info › Duration × TimecodeScale; un WebM sin duración se rechaza con un mensaje que sugiere MP4 |
| 3 | media | Robustez de los analizadores | 3500 archivos mutados o aleatorios: nunca cuelgan ni lanzan, y nunca devuelven una duración no finita (< 5 s en total) |
| 4 | gifs | 25 personas buscando lo mismo a la vez hacían 25 llamadas a GIPHY (la clave gratuita admite ~100 por hora) | Las peticiones iguales en curso se comparten (una sola llamada); nuevo tope por persona `gif.search.hour` (150/h) además del de 30/min |
| 5 | badges | Cada visita a un perfil contaba **todos** los comentarios y posts de esa persona | Se cuenta solo hasta 10 (el umbral más alto): el coste no crece con la actividad |
| 6 | auth (2FA) | Con `allowPasswordless`, en una cuenta de Google una **sesión robada** bastaba para quitar el segundo factor, ver el secreto TOTP o generar códigos de respaldo | `auth/two-factor-fresh.ts` (hook `before`): en cuentas sin contraseña, esas rutas exigen una sesión creada hace menos de 10 min; si no, 403 `STALE_SESSION` y `securityLog` |
| 7 | web | Un cambio de nombre o de foto de otra persona no se veía hasta recargar (la web no volvía a pedir datos al volver a la pestaña) | `refetchOnWindowFocus` activado (los muros no, para no reordenarse); la configuración pública se renueva cada 5 min |

Verificado sin cambios: responder mientras se borra el comentario nunca deja respuestas huérfanas y el contador cuadra; 50 comentarios a la vez; respuestas en un post privado que no ves, con un `parentId` de otro post, inventado o mal formado; borrar el post con su hilo; dar la misma insignia 15 veces a la vez (queda una); un `Viewer` falsificado no da insignias ni escribiendo directo en la tabla (trigger); el panel de métricas frena a partir de 20 por minuto. La API ya devolvía el nombre nuevo en posts, comentarios, avisos, perfil y búsqueda (`name-change.test.ts`).

### Revisión de 23 amenazas comunes y huecos cerrados (16/12/2026)

Se repasó una lista de 23 amenazas frecuentes (clave expuesta, phishing, troyano, inyección SQL, DDoS, fuerza bruta, backdoor, bucket público, fuga de datos, robo de cookies, contraseñas débiles, secuestro de sesión, ransomware, MITM, clickjacking, bots, paquete infectado, admin sin contraseña, RLS, suplantación, zero-day…). Comprobado en código y en producción: ninguna clave en git, `npm audit` sin vulnerabilidades, HSTS con `preload`, `X-Frame-Options: DENY`, CSP con nonce, cookies `httpOnly` + `Secure` + `SameSite`. Huecos encontrados y cerrados:

| # | Hueco | Corrección |
|---|-------|------------|
| 1 | **Sin copias de seguridad de la BD** en producción (Railway solo las hace en el plan Pro) | Tarea `db-backup` del worker: `pg_dump` (cliente de Postgres 18 en la imagen) cada día a las 03:30 UTC y al arrancar si la última tiene más de 23 h; se comprueba con `pg_restore --list` y se guarda en el almacenamiento privado (`backups/`, nunca se sirve). Se conservan 14 días y siempre las 3 más nuevas. Probado con la imagen real del worker |
| 2 | La dirección directa de Railway permitía saltarse Vercel (DDoS) e inventar `x-vercel-forwarded-for` | `core/edge-guard.ts`: con `EDGE_SECRET`, la API rechaza (403) lo que no trae la cabecera `x-sonora-edge`, que solo añade la web al reenviar `/api/*` (`lib/edge.ts`). Excepciones: `/api/health`, preflight y subidas multipart (siguen protegidas por sesión, origen, tamaño y frecuencia). Comparación en tiempo constante |
| 3 | Nadie avisaba de dependencias vulnerables nuevas | `.github/dependabot.yml`: npm semanal (agrupado), GitHub Actions y Docker mensual |
| 4 | El buzón de pruebas (`sonora-mail`, Mailpit) seguía encendido en producción | `SMTP_HOST` pasa a ser opcional (en producción el correo sale por Resend; el worker no envía correos) y el servicio `sonora-mail` se borró de Railway el 16/12/2026 |

Pendiente por decisión: CAPTCHA en el registro (Cloudflare Turnstile; requiere cuenta) e insignia de cuenta verificada.

## Hardening de Sonora v3 (migración 0031)

| Riesgo | Medida | Prueba |
|---|---|---|
| Dos publicaciones con el mismo enlace corto | `posts_short_id_guard` genera otro código si el azar repite uno | `hardening-v3`: colisión forzada |
| Cambiar o «robar» el enlace de una publicación | El código no se puede modificar después de crearse | `hardening-v3` |
| Adivinar enlaces cortos | ~59 bits de azar y cada intento cuenta en el límite `feed` | `sonora-v3`, `hardening-v3` |
| Llenar de avisos a alguien dando y quitando la nota | La clave de `comment_likes` permite un solo aviso por persona y comentario; al quitarla se borra; límite propio `comment.like` (150/h) | `hardening-v3` |
| Notas a comentarios de publicaciones en la papelera | `comment_likes_check` exige que la publicación siga publicada | `hardening-v3` |
| Carreras (muchas notas a la vez) | Clave primaria + `ON CONFLICT DO NOTHING`; el contador solo sube con inserciones reales | 20 en paralelo de la misma persona = 1 |
| Abuso del proveedor con la canción del estado | Límite propio `status.play` (30/min) | `hardening-v3` |
| Fondo con datos sobrantes o CSS inyectado | Validación estricta (#rrggbb, rangos) y el trigger vacía los campos que no tocan al tipo | `hardening-v3` |
| Borrar un archivo usado como fondo bloqueaba el borrado | El trigger permite quedarse sin archivo (el perfil se ve sin fondo); la limpieza diaria no borra archivos en uso | `hardening-v3` |
| Insignia o chapa falsificadas desde la web | El servidor solo toma el id, comprueba que la insignia sea tuya y pone la chapa real | `hardening-v3` |
| Derecho de acceso incompleto | La exportación incluye notas dadas, fondo del perfil, archivos del Space, tipografías y enlaces cortos | `hardening-v3` |
| Rendimiento del fondo con vídeo o GIF | Se pinta a 1/4 y se amplía (blur 4 veces menor); el vídeo se pausa con la pestaña oculta, con «reducir movimiento» o con ahorro de datos | Revisión manual |

### Estrés de Sonora v3 (`tests/stress/v3.stress.ts`)

Volumen: 1 000 usuarios, 10 000 posts con enlace corto, 3 000 comentarios en un post viral y 20 000 notas. Medido en local (Postgres 18 en Docker):

| Prueba | Tiempo | Límite |
|---|---|---|
| Sembrar 10 000 posts (cada uno genera su enlace corto) | 1,1 s | 60 s |
| Sembrar 20 000 notas (privacidad, contador y aviso por fila) | 8,9 s | 120 s |
| Abrir un post por su enlace corto | 12 ms | 300 ms |
| Primera página de comentarios del post viral | 8 ms | 300 ms |
| Dar y quitar la nota en un comentario con 1 000 notas | 11 ms | 200 ms |
| Avisos de quien recibió miles de notas | 5 ms | 400 ms |
| Exportar los datos de una persona | 10 ms | 2,5 s |
| Perfil con fondo | 6 ms | 300 ms |

Concurrencia: 100 notas simultáneas al mismo comentario (contador exacto), dar y quitar alternado en paralelo (contador = filas), borrar el comentario mientras llegan 50 notas, 50 publicaciones a la vez (50 enlaces distintos), 20 cambios de fondo a la vez (una fila coherente) y 50 personas escuchando el mismo estado.

Escenarios inesperados: Deezer caído o devolviendo basura al escuchar un estado, GIPHY caído al poner un GIF de fondo (se conserva el fondo anterior) y una cuenta suspendida a mitad de una ráfaga de notas. En todos, cualquier fallo es un error con código conocido, nunca un error crudo.

Observación: una sentencia que inserta miles de notas de golpe supera el `statement_timeout` (cada fila comprueba la privacidad y crea un aviso). En la app las notas llegan de una en una, así que no afecta; las siembras masivas van por tandas.

## Revisión externa de Antigravity (16/12/2026)

Hallazgos de una revisión independiente hecha con el agente de Antigravity, corregidos y probados en `tests/security/antigravity-hallazgos.test.ts`:

| # | Hallazgo | Corrección |
|---|---|---|
| 1 | La excepción multipart de `edge-guard` valía para cualquier ruta, y `x-vercel-forwarded-for` se creía aunque la petición no pasara por la web (IP inventada para saltarse los límites) | La excepción solo vale para las 4 rutas de subida (`UPLOAD_PATHS`). Con `EDGE_SECRET`, las cabeceras de IP de Vercel solo cuentan si la petición trae el secreto; si no, se usa `x-real-ip` |
| 2 | Copias de la BD sin cifrar y contraseña de la BD en los argumentos de `pg_dump` (visible en la lista de procesos) | La conexión va en variables `PG*` del proceso. Las copias se cifran con AES-256-GCM (`.dump.enc`, `BACKUP_ENCRYPTION_KEY`); se descifran con `npm run backup:decrypt -w @sonora/api -- <archivo>`. Ciclo completo ensayado |
| 3 | `EDGE_SECRET` y `DATA_ENCRYPTION_KEY` opcionales sin aviso; sin rotación de la clave de cifrado | `EDGE_SECRET` se valida (≥ 32 caracteres) y su ausencia, la de `DATA_ENCRYPTION_KEY` y la de `BACKUP_ENCRYPTION_KEY` se avisan al arrancar (exigirlas tumbaría la API hasta configurarlas). Rotación: se lee con la clave actual, `DATA_ENCRYPTION_KEY_PREVIOUS` y la derivada de `BETTER_AUTH_SECRET` |
| 4 | `Transfer-Encoding` junto a `Content-Length` y longitudes negativas | Cualquier `Transfer-Encoding` se rechaza (411) y `Content-Length` debe ser un entero no negativo |
| 5 | Borrar la cuenta sin sesión reciente; aceptar términos y reactivar sin límite por usuario | Borrar la cuenta exige haber entrado hace menos de 10 min; límite `account` (10/h) en las tres acciones |
| 6 | `deleteComment` comprobaba el rol de staff sin el MFA en TypeScript | Ahora exige también `viewer.mfa` (además de la regla SQL) |

Pendiente, con decisión de la persona: hacer del CI un check obligatorio en `main` y ejecutar ZAP de forma periódica.
