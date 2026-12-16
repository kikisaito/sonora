# Sonora — Autoevaluación de alineación con normas de software y marco legal

> Versión 1.0, 16/12/2026. Sustituye al borrador 0.1, corregido tras una revisión crítica independiente (un segundo revisor verificó cada afirmación contra el código y cuestionó las calificaciones y el plan).
> Alcance: el repositorio `kikisaito/sonora` (API, web, contrato, BD, CI, documentación) y su operación en producción (Vercel, Railway, Postgres, almacenamiento, dominio propio), versión `v3.0.0`.
> Evidencia de pruebas (salida de Vitest del 16/12/2026): **403** pruebas de la API y **15** de la web, que corren en el CI en cada push; **43** de estrés, que se ejecutan a mano (`npm run test:stress -w @sonora/api`) y **no** forman parte del CI.

## 0. Advertencias

1. **Esto no es asesoría jurídica profesional ni una certificación.** Es una autoevaluación documentada con fines académicos y de mejora. No sustituye la opinión de un abogado con cédula ni la evaluación de un organismo acreditado.
2. **Ninguna de estas normas es obligatoria por ley en México.** ISO/IEC 12207, ISO/IEC 25010, ISO/IEC/IEEE 29148, CMMI e ISO 9001 son voluntarias: solo obligan si un contrato, una licitación o una evaluación académica lo exige. Lo correcto es hablar de **«alineación autoevaluada»**, nunca de «cumple», «es conforme», «está certificada» o «es CMMI nivel N»: un nivel CMMI solo lo otorga una evaluación oficial con un evaluador líder certificado por ISACA.
3. **Lo que sí obliga** está en la sección 7 (LFPDPPP, Ley Federal del Derecho de Autor, Código Civil Federal y las condiciones de los proveedores).
4. **Vigencia de las normas citadas en el encargo:**

| Norma citada | Situación | Qué se usa aquí |
|---|---|---|
| IEEE 830-1998 | Retirada; sustituida por ISO/IEC/IEEE 29148 (2011; edición vigente 2018) | ISO/IEC/IEEE 29148:2018 |
| ISO/IEC 12207 «17 procesos en 3 grupos» | Es la edición de 1995. La de **2017** tiene 30 procesos en 4 grupos: acuerdo, habilitación organizacional, gestión técnica y técnicos | 12207:2017 |
| ISO/IEC 25000 «8 características» | Eran las de 25010:2011. **25010:2023** tiene 9: adecuación funcional, eficiencia de desempeño, compatibilidad, capacidad de interacción, fiabilidad, seguridad, mantenibilidad, flexibilidad y protección (*safety*) | 25010:2023 |
| CMMI | CMMI v3.0 (ISACA, 2023). Por área de práctica se habla de **capacidad 0–3**; los niveles 0–5 son de madurez de la organización | v3.0, capacidad orientativa |
| ISO 9001:2015 | Vigente, con la enmienda **Amd 1:2024** (cambio climático en las cláusulas 4.1 y 4.2) | 9001:2015 + Amd 1:2024 |
| MISRA C:2012 | La edición vigente es MISRA C:2023. Solo aplica a código C (automoción y sistemas embebidos) | **No aplica**: Sonora no tiene código C. Sus reglas de codificación segura se apoyan en OWASP (ASVS y Top 10), no en MISRA |

## 1. Resumen

Escala: **Con evidencia** (hay prueba verificable), **Parcial** (existe, pero incompleto o sin verificar) y **Brecha** (falta).

| Marco | Resultado | Lo más sólido | Lo que falta |
|---|---|---|---|
| ISO/IEC 12207:2017 | Parcial | Procesos técnicos documentados y verificados en el CI | El CI informa, pero no bloquea; validación con usuarios; planificación |
| ISO/IEC 25010:2023 | Con evidencia en seguridad, fiabilidad, mantenibilidad y adecuación funcional; parcial en interacción | Pruebas por módulo, OWASP, estrés medido, restauración ensayada | Accesibilidad sin prueba automática; rendimiento web sin medir en producción |
| ISO/IEC/IEEE 29148 | Parcial | Historias con criterios; requisitos no funcionales medibles (16/12); cada función ligada a su prueba | Criterios de aceptación detallados de lo añadido tras el MVP |
| CMMI v3.0 | Capacidad 1–2 según área (autoevaluado) | Solución técnica, verificación, gestión de la configuración | Planificación, monitorización, aseguramiento de la calidad del proceso |
| ISO 9001:2015 | Parcial | Información documentada, control de cambios, operación | Medición de la satisfacción; registro de no conformidades |
| MISRA C | No aplica | — | — |

## 2. ISO/IEC 12207:2017 (procesos del ciclo de vida)

| Proceso | Evidencia | Resultado |
|---|---|---|
| Definición de requisitos | `REQUISITOS.md`: HU-01…07 con criterios, P1–P9 y RF-v3 con su prueba, RNF-01…11 con su método de verificación | Parcial |
| Arquitectura y diseño | `ARQUITECTURA.md`, `DISENO_BD.md`, `BACKEND.md`, contrato tipado | Con evidencia |
| Implementación e integración | Frontera web/API forzada por ESLint; contrato verificado en `contract.ts` | Con evidencia |
| Verificación | CI en cada push (`ci.yml`): `npm audit`, tipos, lint, 403 + 15 pruebas, reglas SQL, builds. CodeQL en `main` y semanal. ZAP **solo a mano** (`zap.yml`, `workflow_dispatch`) | Parcial: el CI no es un check obligatorio |
| Validación con usuarios | Solo pruebas del responsable | Brecha |
| Transición y operación | `CONFIGURACION.md` (despliegue worker → API, migraciones), copia diaria con verificación `pg_restore --list` y **restauración completa ensayada** (§7.3) | Con evidencia |
| Mantenimiento y retirada | Borrado de cuenta y de archivos | Parcial: sin plan de cierre del servicio |
| Planificación, evaluación y control | `REQUISITOS.md §11` | Brecha |
| Gestión de riesgos | `SEGURIDAD.md §5` (seguridad) y §5.1 (proyecto) | Con evidencia |
| Gestión de la configuración | Git; `main` protegida **solo contra force-push y borrado**; migraciones inmutables; Dependabot; `CHANGELOG.md` y etiqueta `v3.0.0` | Parcial: commits directos a `main` sin check obligatorio |
| Aseguramiento de la calidad | Política de commits y reglas de `AGENTS.md`; revisión crítica independiente de este dictamen | Parcial: sin revisión por pares del código |
| Acuerdos con proveedores | `PROVEEDORES.md`, `LICENCIAS_TERCEROS.md` | Con evidencia |

## 3. ISO/IEC 25010:2023 (calidad del producto)

| Característica | Evidencia | Resultado |
|---|---|---|
| Adecuación funcional | 403 pruebas de la API por módulo | Con evidencia |
| Eficiencia de desempeño | Estrés con 1 000 usuarios y 10 000 posts: post por enlace corto 12 ms, comentarios del post viral 8 ms (`SEGURIDAD.md`) | Con evidencia (servidor); Parcial (web: LCP sin medir) |
| Compatibilidad | Contrato tipado; modos `preview` y `embed` | Con evidencia |
| Capacidad de interacción | Identidad «Vidrio», español, etiquetas ARIA, reducir movimiento | Parcial: **sin prueba automática de accesibilidad ni medición del contraste del vidrio** |
| Fiabilidad | Descarte de carga, cortacircuitos, copia diaria y restauración ensayada | Con evidencia |
| Seguridad | `SEGURIDAD.md` (OWASP, MFA, mínimo privilegio, SQLi, CSP con nonce, anti-DoS, hardening v3) | Con evidencia |
| Mantenibilidad | Módulos con dueño único, TypeScript estricto, lint | Con evidencia |
| Flexibilidad | Docker, variables de entorno, proveedores intercambiables, interruptores (`PLAYER_MODE`, `LYRICS_ENABLED`) | Con evidencia |
| Protección (*safety*) | Se refiere a daño a la vida, la salud o los bienes | Aplicabilidad limitada para una red social |

## 4. ISO/IEC/IEEE 29148 (especificación de requisitos)

| Hallazgo | Estado al 16/12 |
|---|---|
| Requisitos no funcionales desactualizados (Supabase, RLS) y sin método de verificación | **Corregido**: RNF-01…11 con su verificación |
| Funciones post-MVP sin enlace a pruebas | **Corregido**: columna «Prueba» en P1–P9 y RF-v3 |
| Criterios de aceptación detallados de P1–P9 | Pendiente (prioridad baja) |
| Rendimiento web (LCP) sin medir | Pendiente: una medición con Lighthouse en producción |

## 5. CMMI v3.0 (capacidad autoevaluada, no oficial)

| Área de práctica | Capacidad | Evidencia |
|---|---|---|
| Technical Solution | 2 | Arquitectura, contrato, módulos |
| Verification and Validation | 2 en verificación; 0–1 en validación | CI; sin pruebas con usuarios |
| Configuration Management | 1–2 | Git, migraciones, CHANGELOG y etiquetas; sin check obligatorio |
| Requirements Development and Management | 1–2 | §4 |
| Risk and Opportunity Management | 1–2 | `SEGURIDAD.md §5` y §5.1 |
| Planning / Monitor and Control | 1 | Sin plan formal |
| Process Quality Assurance | 1 | Sin auditorías del proceso |

## 6. ISO 9001:2015 + Amd 1:2024

| Cláusula | Evidencia | Resultado |
|---|---|---|
| 4 Contexto (incluido el cambio climático, Amd 1) | Visión y alcance; el clima no es pertinente para el servicio (alojamiento de terceros) | Parcial |
| 5 Liderazgo y política | Sin política escrita | Brecha menor |
| 6 Riesgos y oportunidades | `SEGURIDAD.md §5` y §5.1 | Con evidencia |
| 7 Información documentada | `docs/`, `CHANGELOG.md` | Con evidencia |
| 8 Operación | CI, migraciones, despliegue documentado | Con evidencia |
| 9 Evaluación del desempeño | Métricas del panel; sin medir la satisfacción | Brecha |
| 10 Mejora | Lecciones de `AGENTS.md`; cada fallo corregido lleva su prueba | Parcial |

## 7. Marco legal vinculante

| Ordenamiento | Obligación | Estado | Riesgo y respuesta |
|---|---|---|---|
| LFPDPPP (DOF 20/03/2025) y, en lo que no la contradiga, su Reglamento de 2011 | Aviso, finalidades, ARCO en 20 días hábiles, consentimiento, seguridad. Autoridad: Secretaría Anticorrupción y Buen Gobierno | Con evidencia (`/privacidad`, módulo `privacy`, exportación completa con lo nuevo) | **Analítica**: es una finalidad secundaria con derecho de oposición. Si se activa Google Analytics, antes hay que actualizar el aviso (finalidades, Google como destinatario, cookies y cómo desactivarlas), avisar del cambio, ofrecer la oposición en Ajustes, abrir la CSP con nonce, no enviar el id de usuario y desactivar Google Signals. Un banner previo es buena práctica, no obligación. Alternativa más proporcionada: analítica sin cookies |
| Ley Federal del Derecho de Autor (reforma DOF 01/07/2020: arts. 114 Septies y 114 Octies, aviso-retirada para proveedores de servicios en línea; infracciones de los arts. 232 Bis a 232 Quinquies) | Respetar obras ajenas; puerto seguro para el contenido **que suben los usuarios** si se retira al recibir un aviso | Con evidencia para el contenido de usuarios: Términos §3.1 (aviso, retirada, contraaviso, reincidencia) y motivo de reporte «Derechos de autor» | **Letras de LRCLIB**: las elige, guarda y sirve Sonora, así que **el puerto seguro no las cubre**. El selector entrega hoy la letra completa de la canción y `song_lyrics` la guarda entera. Mitigación actual: atribución, solo el fragmento en el post e interruptor `LYRICS_ENABLED`. **Pendiente de decisión**: (a) restringir el selector a la ventana de 30 s o (b) quitarlas. Para una presentación pública fuera del ámbito académico, la opción segura es (b). La constitucionalidad de estos artículos fue impugnada (acción 54/2020); conviene confirmar lo resuelto por la SCJN |
| LFDA y licencia del repositorio | El MIT no puede relicenciar obras ajenas | `NOTICE` excluye del MIT las chapas, la marca, las tipografías y los contenidos de terceros | **Imágenes de `/chapas`**: varias son de terceros (Nyan Cat, caras de memes). Sustituirlas por imágenes propias o con licencia libre (pendiente de decisión) |
| Código Civil Federal (arts. 1803 fr. I y 1834 Bis) | Consentimiento expreso por medios electrónicos | Con evidencia (versión aceptada y fecha registradas) | — |
| Ley Federal de Protección al Consumidor | Aplicación incierta a un servicio gratuito | Información clara en los Términos | Bajo |
| Condiciones de Deezer, Apple, GIPHY y Google | Atribución, solo previews, sin guardar audio, «Powered by GIPHY» | Con evidencia (`PROVEEDORES.md`, regla 16) | — |
| Licencias de dependencias | Respetar sus avisos | `LICENCIAS_TERCEROS.md`: todas permisivas o compatibles (LGPL de libvips solo en el servidor) | — |
| Mayoría de edad | Servicio para mayores de 18 | Declaración en el alta y cancelación (aviso §10); motivo de reporte «Menor de edad» | Proporcionado |

## 8. Plan de acción (ordenado por impacto y esfuerzo)

| # | Acción | Estado |
|---|---|---|
| 1 | Sustituir las imágenes de `/chapas` de origen ajeno y documentar el origen de cada una | **Pendiente de decisión** |
| 2 | Letras: restringir el selector a 30 s o quitarlas (el interruptor ya existe) | **Pendiente de decisión** |
| 3 | Hacer del CI un check obligatorio en `main` (implica trabajar con Pull Requests) | **Pendiente de decisión** |
| 4 | Términos: fuentes de terceros y procedimiento de aviso, retirada y contraaviso; motivos de reporte | **Hecho** (versión `2026-12-16.1`) |
| 5 | Ensayo de restauración documentado | **Hecho** (`CONFIGURACION.md §7.3`) |
| 6 | Analítica: sin cookies o, si es GA4, con el aviso y la oposición actualizados antes | **Pendiente** (esperando el ID) |
| 7 | Corregir este dictamen | **Hecho** (v1.0) |
| 8 | Requisitos no funcionales medibles y columna de pruebas | **Hecho** |
| 9 | Riesgos del proyecto que no son de seguridad | **Hecho** (`SEGURIDAD.md §5.1`) |
| 10 | Prueba automática de accesibilidad (axe) en 4–5 pantallas y medida del contraste del vidrio | Pendiente (requiere instalar `@axe-core/playwright`) |
| 11 | Prueba con 5 usuarios y cuestionario SUS | Pendiente (la hace el responsable) |
| 12 | Versión etiquetada y CHANGELOG | **Hecho** (`v3.0.0`) |
| 13 | Inventario de licencias de dependencias | **Hecho** (`LICENCIAS_TERCEROS.md`) |

## 9. Lo que no debe afirmarse en público

- Que Sonora «cumple» o «está certificada» en ISO/IEC 12207, 25010, 29148 o ISO 9001, o que «es CMMI nivel N». Solo: «alineación autoevaluada».
- Cifras de pruebas sin su fecha y su salida.
- Que las letras se usan legalmente o que las protege el aviso-retirada.
- Que las chapas son propias.
- Que la analítica es anónima o sin cookies si se activa Google Analytics.
- Que el CI impide publicar código defectuoso mientras no sea un check obligatorio.
