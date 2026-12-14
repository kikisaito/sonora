# Sonora — Matriz de cumplimiento del material didáctico

> 14/12/2026. Cada requisito del material de las asignaturas **7A-Ética y Legislación en TI** (José Pablo Vázquez Cruz) y **263 7A Seguridad Informática** (M.C. José Alonso Macías Montoya), con dónde y cómo lo cumple Sonora. Las pruebas citadas están en `apps/api/tests`.

## 1. Ética y Legislación en TI

### 1.1 «Información que debe de tener su aviso de privacidad» y Guía para el Aviso de Privacidad (INAI)

| # | Requisito | Cómo lo cumple Sonora | Dónde |
|---|-----------|-----------------------|-------|
| 1 | Identidad, domicilio y canal de privacidad del responsable | Sección 1 del aviso; datos en un solo archivo | `/privacidad`, `apps/web/src/lib/legal.ts` |
| 2 | Clasificación de los datos recabados (cuenta con contraseña hasheada, uso, técnicos, pago) | Sección 2: cuenta, perfil, uso, técnicos, consentimiento; sin datos de pago ni sensibles | `/privacidad` |
| 3 | Finalidades primarias y secundarias, con mecanismo de rechazo | Sección 3. La secundaria (novedades por correo) es una casilla **desmarcada**; se cambia en Ajustes en cualquier momento | `/privacidad`, onboarding, Ajustes → Privacidad |
| 4 | Transferencias y encargados (infraestructura, analítica, correo) | Sección 4: Vercel, Railway, correo, Google, Deezer/Apple, HIBP; sin analítica | `/privacidad` |
| 5 | Derechos ARCO y procedimiento (correo, identidad, plazo 15–20 días hábiles) | Sección 5 + formulario en Ajustes. Plazo de **20 días hábiles** calculado y mostrado; identidad = sesión iniciada | `/privacidad`, módulo `privacy`, `privacy.test.ts` |
| 6 | Revocación del consentimiento y opciones para limitar el uso | Sección 6; derecho «Revocar mi consentimiento», perfil privado, visibilidad por post, oposición al perfilado | `/privacidad`, Ajustes |
| 7 | Cookies necesarias y analíticas, y cómo desactivarlas | Sección 7: una cookie de sesión HttpOnly; sin cookies analíticas | `/privacidad` |
| 8 | Medidas de seguridad (HTTPS/TLS, acceso autenticado, respaldos) | Sección 8 | `/privacidad`, SEGURIDAD.md |
| 9 | Menores de edad | Sección 9: solo 18+; casilla obligatoria de mayoría de edad registrada | `/privacidad`, onboarding |
| 10 | Modificaciones al aviso (aviso en la interfaz o correo) | Al subir la versión, un diálogo obliga a aceptar la nueva antes de seguir; queda registrado | `TermsUpdateDialog`, `PRIVACY_DOCS_VERSION` |
| 11 | Aviso simplificado en el punto de recogida | Texto bajo el formulario de registro con enlace al integral | `/register` |
| 12 | Autoridad garante | Sección 12 | `/privacidad` |

### 1.2 «Información requerida para los Términos y Condiciones con Descargo de Responsabilidad»

| # | Requisito | Dónde en `/terminos` |
|---|-----------|----------------------|
| 1 | Descargo: sin asesoría, sin garantía de actualización, exclusión por decisiones (adaptado a una red social de música) | §1 |
| 2 | Licencia limitada, no exclusiva, revocable e intransferible del servicio; prohibición de scraping, abuso, reventa y fines ilícitos. El código es MIT (`LICENSE`) | §2 |
| 3 | Propiedad intelectual de la plataforma; contenido de terceros diferenciado | §3 (música de Deezer/Apple, contenido del usuario) |
| 4 | «Tal cual» (AS IS) y exclusión de daños indirectos | §4 |
| 5 | Elegibilidad por edad y custodia de credenciales | §5 |
| 6 | Cumplimiento de la LFPDPPP y tratamiento de datos | §7 |
| 7 | Ley aplicable y tribunales / mediación | §8 |
| 8 | Derecho a modificar con notificación in-app o por correo | §9 |

### 1.3 Unidad 3 (Datos personales y propiedad intelectual) — requisitos de software

| Requisito del material | Implementación | Prueba |
|------------------------|----------------|--------|
| Privacidad desde el diseño; minimización | Solo se piden nombre, correo y contraseña; el resto es opcional. No se piden fecha de nacimiento ni CURP (solo una declaración de mayoría de edad) | — |
| **Checkboxes independientes y no premarcados** | Registro: aceptación obligatoria. Onboarding: términos+aviso (obligatoria), mayoría de edad (obligatoria) y novedades (opcional), todas desmarcadas | `privacy.test.ts` |
| **Trazabilidad del consentimiento: fecha, hora, IP y versión** | Tabla `consent_records`: propósito, otorgado o retirado, versión, **IP cifrada (AES-256-GCM)**, navegador, `clock_timestamp()`. No se puede modificar (trigger) | `privacy.test.ts` |
| Exportación para Acceso/portabilidad (JSON o PDF) | `GET /api/me/export` → JSON con todos los datos; botón en Ajustes | `privacy.test.ts` |
| Lógica de borrado (cancelación) en BD, respaldos y logs | Borrado lógico de 30 días y purga definitiva (CASCADE en todas las tablas personales, incluidos consentimientos y ARCO); los logs no llevan datos personales; las copias de seguridad rotan | DISENO_BD.md, `deploy/backup.sh` |
| Cifrado en tránsito y en reposo (AES-256) | HTTPS/HSTS; AES-256-GCM (`core/crypto.ts`) para IP de consentimientos y textos de solicitudes ARCO | `privacy.test.ts` (alteración detectada) |
| Logs sin datos personales (PII leakage) | `securityLog` solo con ids y tipo de evento | SEGURIDAD.md §3 A09 |
| RBAC | Usuario / admin / dev; staff solo con MFA, comprobado también en SQL | `search-moderation.test.ts` |
| Tareas de depuración (cron jobs) | Worker diario: cuentas, posts, sesiones, impresiones, estados, archivos huérfanos | BACKEND.md (worker) |
| Terceros que cumplen normativa | Listados como encargados en el aviso | `/privacidad` §4 |
| Transparencia algorítmica | El aviso y Ajustes explican qué usa «Para ti»; oposición al perfilado; registro de auditoría de moderación | Ajustes, BACKEND.md (`reco`) |
| Derecho de autor / propiedad industrial (LFDA, LFPPI) | Código bajo licencia MIT; marca (nombre y logotipo) reservada (§3 de los términos); atribución a Deezer/Apple en cada post | `LICENSE`, PROVEEDORES.md |

### 1.4 Estándares WCAG (nivel AA)

| Principio | Implementación |
|-----------|----------------|
| Perceptible | `alt` en todas las imágenes; contraste AA: textos y placeholders con opacidad ≥ 55 % sobre negro (≥ 4.5:1) y títulos grandes ≥ 45 % (≥ 3:1) |
| Operable | Navegación por teclado, enlace «Saltar al contenido» (2.4.1), foco visible, vídeos sin reproducción automática con «reducir movimiento» |
| Comprensible | `lang="es"`, mensajes de error en español asociados a los formularios (`role="alert"`), etiquetas en todos los campos |
| Robusto | HTML semántico, roles ARIA (tabs, dialog, alert), componentes accesibles (Radix/shadcn) |

## 2. Seguridad Informática

| Material | Requisito | Implementación |
|----------|-----------|----------------|
| Plantilla de reporte final | Repositorio, despliegue y licencia (`LICENSE` en la raíz) | `LICENSE` (MIT: el código puede reutilizarse con fines académicos; la marca queda reservada) |
| Plantilla de reporte final | Especificación de endpoints | `docs/API.md` (generada desde las rutas) |
| Plantilla de reporte final | Cifrado (AES-256), OWASP Top 10, RBAC, sanitización | `core/crypto.ts`; SEGURIDAD.md §3; `safeText`/Zod en toda entrada |
| U4 — Auditoría de código (CodeQL) | SAST | `.github/workflows/codeql.yml` (security-extended, cada push y cada lunes). Primer análisis: 2 avisos, ambos revisados: vista previa de imagen local (se añadió una comprobación `blob:`) y SHA-1 que exige la API de Have I Been Pwned (falso positivo, documentado) |
| Plantilla (pruebas con OWASP ZAP) | DAST | `.github/workflows/zap.yml` (baseline pasivo, solo manual y contra nuestro entorno). Resultado del 14/12/2026: 61 comprobaciones superadas, 0 fallos y 7 avisos analizados (SEGURIDAD.md §15) |
| U3 — Enumeración web | Cabeceras HSTS, CSP, X-Frame-Options, X-Content-Type-Options; sin rutas expuestas | Verificadas (SEGURIDAD.md §11, §14); la API responde 404 fuera de `/api`; `robots.txt` |
| U3 — Hacking ético / GRC | Política de divulgación responsable | `/.well-known/security.txt` (RFC 9116) |
| U3 — Laboratorio de phishing | Correos que no pueden confundirse con phishing | Aviso en todos los correos («nunca te pediremos tu contraseña»), DMARC/SPF/DKIM (CONFIGURACION.md §3) |
| Credenciales filtradas (HIBP) | Rechazar contraseñas filtradas | k-anonimato con Have I Been Pwned (SEGURIDAD.md §11) |
| U1 — AAA, menor privilegio, defensa en profundidad | Autenticación, autorización y auditoría en capas | MFA/passkeys, RBAC en SQL, rol `sonora_app` sin DDL, proxy + route + BD (SEGURIDAD.md §7–§9) |
| U1 — Respaldos | Copias periódicas fuera del servidor | `deploy/backup.sh` |
| U2 — SIEM / Syslog | Telemetría centralizable | Una línea JSON por evento de seguridad (lista para un recolector); nuevos eventos: consentimientos, exportación, ARCO |
| U2 — Gestión de riesgos | Activos, amenazas y mitigaciones | SEGURIDAD.md §5 (riesgos aceptados y pendientes) |
| U4 — OSINT (Sherlock) | Enumeración de usuarios | Perfiles solo con sesión; registro y recuperación responden igual exista o no el correo; límites por IP y usuario |
