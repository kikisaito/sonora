# Sonora — Dictamen de conformidad con normas de software y marco legal

> Versión 0.1 (borrador para revisión crítica). 15/12/2026.
> Alcance: el repositorio `kikisaito/sonora` (API, web, contrato, BD, CI, documentación) y su operación en producción (Vercel, Railway, Postgres, almacenamiento, dominio propio).
> Método: revisión documental y de código, ejecución de las pruebas (399 funcionales, 43 de estrés), revisión del CI y de la configuración en producción. Cada afirmación cita su evidencia.

## 0. Advertencia jurídica previa

1. **Ninguna de estas normas es obligatoria por ley en México.** ISO/IEC 12207, ISO/IEC 25000, CMMI, IEEE 830 e ISO 9001 son normas voluntarias. Solo obligan si un contrato, una licitación o una evaluación académica lo exige. Sin una certificación emitida por un organismo acreditado, lo único que puede hacerse es una **declaración de conformidad del propio responsable**, sustentada en evidencias, que es lo que este dictamen documenta. Nunca debe decirse que Sonora «está certificada».
2. **Lo que sí obliga** está en la sección 7: la LFPDPPP (DOF 20/03/2025), la Ley Federal del Derecho de Autor, el Código de Comercio (consentimiento electrónico), la Ley Federal de Protección al Consumidor y las condiciones de uso de los proveedores (Deezer, Apple, GIPHY, LRCLIB, Google).
3. **Vigencia de las normas citadas:**

| Norma citada | Situación actual | Qué se usa en este dictamen |
|---|---|---|
| IEEE 830-1998 | Retirada; sustituida por **ISO/IEC/IEEE 29148:2018** | 29148, mapeando los atributos de calidad de 830 |
| ISO/IEC 12207 «17 procesos» | Ese conteo es de la edición de 1995. La vigente (**2017**) tiene 30 procesos en 4 grupos: acuerdo, habilitación organizacional, gestión técnica y técnicos | 12207:2017 |
| ISO/IEC 25000 «8 características» | Eran las de 25010:2011. **25010:2023** tiene 9: adecuación funcional, eficiencia de desempeño, compatibilidad, capacidad de interacción, fiabilidad, seguridad, mantenibilidad, flexibilidad y protección (*safety*) | 25010:2023 |
| CMMI | Vigente CMMI v3.0 (ISACA, 2023) por áreas de práctica y niveles 0–5 | v3.0, nivel de capacidad orientativo |
| ISO 9001:2015 | Vigente | Alineación, no certificación |
| MISRA C:2012 | Solo para código C (automoción y embebidos) | **No aplica**: Sonora no tiene código C. Su equivalente funcional es el conjunto de reglas de codificación segura del proyecto (TypeScript estricto, ESLint, reglas SQL y de seguridad de `AGENTS.md`) |

## 1. Resumen ejecutivo

| Norma | Conformidad | Fortalezas | Brecha principal |
|---|---|---|---|
| ISO/IEC 12207:2017 | **Parcial alta** | Procesos técnicos completos y automatizados (CI) | Gestión de configuración sin versiones etiquetadas; revisión por pares inexistente; gestión de riesgos dispersa |
| ISO/IEC 25010:2023 | **Alta** en seguridad, fiabilidad y mantenibilidad; **media** en capacidad de interacción | 442 pruebas automáticas, OWASP, estrés medido | Accesibilidad sin pruebas automáticas; sin métricas de calidad con umbrales declarados |
| ISO/IEC/IEEE 29148 (antes IEEE 830) | **Media** | Historias de usuario con criterios de aceptación; requisitos v3 con identificador | Requisitos no funcionales desactualizados (citan Supabase y RLS); funciones post-MVP sin identificador ni criterio verificable; sin matriz de trazabilidad |
| CMMI v3.0 | Nivel **2 (gestionado)** en desarrollo y verificación; nivel **1** en gestión de proyecto | Proceso repetible, documentado y verificado en CI | Sin planificación ni medición del proyecto; sin mejora de procesos registrada |
| ISO 9001:2015 | **Parcial** | Control de cambios documentado, satisfacción de seguridad y privacidad | Sin medición de la satisfacción del usuario ni registro de no conformidades |
| MISRA C:2012 | **No aplica** | — | — |

## 2. ISO/IEC 12207:2017 (procesos del ciclo de vida)

| Grupo y proceso | Evidencia | Estado |
|---|---|---|
| **Técnicos**: definición de requisitos de interesados y del sistema | `docs/REQUISITOS.md` (visión, alcance, historias HU-01…07, reglas de negocio, RF-v3) | Parcial (ver §4) |
| Definición de arquitectura y diseño | `docs/ARQUITECTURA.md`, `docs/DISENO_BD.md`, `docs/BACKEND.md`, contrato tipado `packages/contracts` | Conforme |
| Implementación e integración | Monorepo con frontera web/API forzada por ESLint y el contrato verificado en `contract.ts` | Conforme |
| Verificación | CI en cada push: tipos, lint, `npm audit`, 399 pruebas, reglas SQL, builds; CodeQL; ZAP | Conforme |
| Validación (con usuarios) | Pruebas manuales del responsable y capturas; sin pruebas con usuarios reales registradas | **Brecha** |
| Transición, operación y mantenimiento | `docs/CONFIGURACION.md`, despliegue worker→API, migraciones con dbmate, copias diarias (`worker/backup.ts`) | Conforme; restauración nunca ensayada |
| Retirada (*disposal*) | Borrado de cuenta y cola de borrado de archivos | Conforme para datos; sin plan de cierre del servicio |
| **Gestión técnica**: planificación del proyecto | `REQUISITOS.md §11` «Siguientes pasos» | **Brecha**: sin plan, hitos ni estimaciones |
| Evaluación y control | Historial de commits y planes por sesión | Brecha: sin seguimiento formal |
| Gestión de decisiones | `REQUISITOS.md §10`, lecciones en `AGENTS.md` | Parcial |
| Gestión de riesgos | `SEGURIDAD.md §5` (riesgos de seguridad aceptados) | Parcial: solo riesgos de seguridad |
| Gestión de la configuración | Git, `main` protegida, migraciones inmutables, Dependabot | Parcial: **sin versiones etiquetadas ni registro de cambios (CHANGELOG)** |
| Gestión de la información | `docs/`, copias en la carpeta del responsable | Conforme |
| Medición | Tiempos de estrés en `SEGURIDAD.md` | Parcial |
| Aseguramiento de la calidad | CI obligatorio y política de commits en `AGENTS.md` | Parcial: **sin revisión por una segunda persona** |
| **Acuerdo**: adquisición y suministro | Términos de los proveedores (`PROVEEDORES.md`) | Conforme |
| **Habilitación organizacional**: modelo de ciclo de vida, infraestructura, recursos humanos, calidad, conocimiento | `AGENTS.md` (guía), `STACK.md`, infraestructura descrita | Parcial (proyecto de una persona) |

## 3. ISO/IEC 25010:2023 (calidad del producto)

| Característica | Evidencia | Estado |
|---|---|---|
| Adecuación funcional | 399 pruebas funcionales por módulo | Alta |
| Eficiencia de desempeño | `load.stress.ts`, `v3.stress.ts` (p. ej., post por enlace corto 12 ms; feed bajo umbral) | Alta, sin presupuestos web (Core Web Vitals) medidos en producción |
| Compatibilidad | Contrato tipado, modos de reproducción `preview`/`embed` | Alta |
| Capacidad de interacción (antes usabilidad) | Identidad «Vidrio», textos en español, WCAG AA declarado en `CUMPLIMIENTO.md §1.4` | Media: **sin pruebas automáticas de accesibilidad** |
| Fiabilidad | Descarte de carga, cortacircuitos, copias diarias verificadas con `pg_restore --list` | Alta; restauración no ensayada |
| Seguridad | `SEGURIDAD.md` (OWASP, MFA, mínimo privilegio, SQLi, CSP con nonce, anti-DoS), hardening v3 | Muy alta |
| Mantenibilidad | Módulos con dueño único, TypeScript estricto, lint, 442 pruebas | Alta |
| Flexibilidad (antes portabilidad) | Docker, variables de entorno, proveedores intercambiables (`MusicProvider`) | Alta |
| Protección (*safety*) | Moderación, reportes, edad mínima 18 | Media |

## 4. ISO/IEC/IEEE 29148 (antes IEEE 830): especificación de requisitos

Atributos exigidos a cada requisito: necesario, sin ambigüedad, completo, singular, factible, verificable, correcto y trazable.

| Hallazgo | Atributo afectado | Gravedad |
|---|---|---|
| La tabla de requisitos no funcionales cita «Supabase Auth» y «RLS», que ya no son la implementación (Better Auth y reglas SQL) | Correcto, consistente | Alta |
| Las funciones añadidas tras el MVP (comentarios, avisos, insignias, letras, Space, MFA, panel, etc.) están listadas sin identificador ni criterio de aceptación | Trazable, verificable | Alta |
| Rendimiento «menos de 2,5 s en 4G» sin método de medición | Verificable | Media |
| No hay matriz requisito → prueba | Trazable | Media |
| Las historias HU-01…07 sí tienen criterios de aceptación | — | Conforme |

## 5. CMMI v3.0 (madurez orientativa)

Para un proyecto de una sola persona, el nivel 3 (definido para toda la organización) no tiene sentido práctico. Nivel alcanzado:

| Área de práctica | Nivel | Evidencia |
|---|---|---|
| Desarrollo técnico, verificación, gestión de la configuración | 2 | CI, ramas protegidas, migraciones, guía `AGENTS.md` |
| Desarrollo de requisitos | 1–2 | Ver §4 |
| Planificación y monitorización | 1 | Sin plan formal |
| Gestión de riesgos | 1 | Solo seguridad |
| Aseguramiento de calidad del proceso | 1 | Sin auditorías de proceso |

## 6. ISO 9001:2015 (gestión de la calidad)

| Cláusula | Evidencia | Estado |
|---|---|---|
| 4–5 Contexto y liderazgo | Visión y alcance en `REQUISITOS.md` | Parcial: sin política de calidad escrita |
| 6 Planificación (riesgos y oportunidades) | `SEGURIDAD.md §5` | Parcial |
| 7 Apoyo (información documentada) | `docs/`, control de versiones | Conforme |
| 8 Operación (diseño, cambios, producción) | CI, migraciones, despliegue documentado | Conforme |
| 9 Evaluación del desempeño | Métricas internas del panel de la cuenta dueña | **Brecha**: no se mide la satisfacción del usuario |
| 10 Mejora (no conformidades y acciones correctivas) | Lecciones aprendidas en `AGENTS.md`; fallos corregidos con su prueba | Parcial: sin registro formal |

## 7. Marco legal vinculante (lo que sí es obligatorio)

| Ordenamiento | Obligación | Estado | Riesgo |
|---|---|---|---|
| LFPDPPP (DOF 20/03/2025) | Aviso de privacidad, finalidades, ARCO en 20 días hábiles, consentimiento, seguridad, autoridad: Secretaría Anticorrupción y Buen Gobierno | Conforme (`/privacidad`, módulo `privacy`, exportación completa) | El aviso dice «sin analítica»: si se activa Google Analytics, **hay que modificar el aviso antes**, con nueva aceptación y banner de consentimiento para cookies no esenciales |
| Ley Federal del Derecho de Autor (con la reforma de 2020 por el T-MEC, arts. 114 Septies a 114 Octies) | Respeto a obras de terceros; los proveedores de servicios en línea quedan protegidos si retiran contenido infractor al recibir un aviso | Parcial | **Letras de canciones (LRCLIB)**: son obras protegidas y LRCLIB no otorga licencia sobre ellas. Sonora muestra solo el fragmento de 30 s y la atribución, pero eso no equivale a una licencia. Además, **falta un procedimiento formal de aviso y retirada** (*notice and takedown*) por derechos de autor en los términos |
| Código de Comercio (arts. 89 y ss.) | Consentimiento por medios electrónicos con registro | Conforme (versión aceptada y fecha) | — |
| Ley Federal de Protección al Consumidor | Información veraz y términos claros (aunque el servicio sea gratuito) | Conforme en lo esencial | Bajo |
| Condiciones de Deezer, Apple, GIPHY y Google | Atribución, solo previews, sin guardar audio, «Powered by GIPHY» | Conforme (`PROVEEDORES.md`, regla 16) | — |
| Licencias de software y tipografías | MIT del repositorio; dependencias de npm; fuentes OFL o Apache 2.0 | Conforme según lo declarado | **No hay inventario automático de licencias de dependencias** |
| Imágenes propias del catálogo (`/chapas`) | Titularidad o licencia de cada imagen | **Sin evidencia** de su origen | Verificar y documentar |

## 8. Plan de acción propuesto (borrador)

| # | Acción | Norma | Prioridad |
|---|---|---|---|
| 1 | Reescribir los requisitos no funcionales con valores medibles y método de verificación; dar identificador a todas las funciones post-MVP | 29148 | Alta |
| 2 | Matriz de trazabilidad requisito → prueba | 29148, 12207 | Alta |
| 3 | Procedimiento de aviso y retirada por derechos de autor en los Términos (correo, plazo, contraaviso) | LFDA | Alta |
| 4 | Decidir sobre las letras: quitarlas, limitarlas o buscar licencia (LyricFind o Musixmatch) | LFDA | Alta |
| 5 | Versiones etiquetadas (semver) y CHANGELOG | 12207 (configuración) | Media |
| 6 | Registro de riesgos del proyecto (no solo de seguridad) | 12207, ISO 9001 §6 | Media |
| 7 | Ensayo de restauración de la copia de seguridad, documentado | 12207 (operación), 25010 (fiabilidad) | Media |
| 8 | Pruebas automáticas de accesibilidad (axe) | 25010 (interacción) | Media |
| 9 | Plantilla de Pull Request con lista de verificación | ISO 9001 §8, CMMI | Media |
| 10 | Política de calidad y medición de satisfacción (encuesta o analítica con consentimiento) | ISO 9001 §5 y §9 | Baja |
| 11 | Inventario de licencias de dependencias en el CI | LFDA, licencias | Baja |
| 12 | Documentar el origen de las imágenes de `/chapas` | LFDA | Alta si no son propias |
