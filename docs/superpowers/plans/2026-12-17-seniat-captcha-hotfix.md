# SENIAT Captcha Hotfix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Presentar el captcha propio del SENIAT durante la solicitud OTP y añadir al POST el token verificado por una persona.

**Architecture:** Una extensión Manifest V3 registra en el mundo MAIN un capturador de `fetch` y XHR al inicio del documento. El flujo de captcha y su interfaz modal quedan separados del interceptor; la extensión usa los transportes originales para consultar y verificar el captcha sin interceptarse a sí misma.

**Tech Stack:** JavaScript estándar, Chrome Manifest V3, Node.js `node:test`; sin dependencias externas.

**Spec:** `docs/superpowers/specs/2026-12-17-seniat-captcha-hotfix-design.md`

## Global Constraints

- Trabajar solo en `src/`, pruebas y documentación; no modificar `other/`.
- Limitar la interceptación a POST `/api/user/password-recovery/otp` contra `https://apicontri.seniat.gob.ve`, desde `https://contribuyentes.seniat.gob.ve`.
- El captcha se resuelve manualmente mediante `GET /api/captcha/token`, `GET /api/captcha?token=...` y `POST /api/captcha` con `{token,code}`.
- Nunca registrar secretos o reutilizar tokens; sin permisos de Chrome innecesarios.
- Sin tráfico real a SENIAT en las pruebas automatizadas.

## Review Focus

- Un XHR cancelado mientras se ve el captcha no debe enviar OTP después: prueba en tarea 3.
- Un `fetch(Request)` con cuerpo JSON debe conservar los metadatos del Request al añadir el token: prueba en tarea 3.
- Un cuerpo malformado o de otro endpoint no debe activar la interfaz ni bloquear el envío: prueba en tarea 3.
- Error al cargar/verificar imagen debe permitir reintento o cancelación sin envío de OTP: prueba en tarea 2.
- Dos solicitudes OTP concurrentes no deben compartir un token de un solo uso: prueba en tarea 3.

---

### Task 1: Contrato y carga de extensión

**Files:**
- Create: `src/manifest.json`
- Create: `README.md`
- Test: `tests/manifest.test.js`

**Interfaces:**
- Produces: scripts ordenados de captura y presentación que se registran en MAIN a `document_start` solo para el portal.

- [ ] **Step 1: Write failing tests** que lean el manifest y comprueben versión 3, `world: "MAIN"`, `run_at: "document_start"`, origen específico, existencia de scripts y ausencia de permisos adicionales.
- [ ] **Step 2: Run `node --test tests/manifest.test.js`**; debe fallar por ausencia del manifest.
- [ ] **Step 3: Create `src/manifest.json`** con scripts ordenados para captcha, interfaz e interceptor, y documentar instalación, privacidad y prueba manual en `README.md`.
- [ ] **Step 4: Run `node --test tests/manifest.test.js`**; debe pasar.

### Task 2: Captcha de imagen e interfaz accesible

**Files:**
- Create: `src/captcha.js`
- Create: `src/captcha-dialog.js`
- Test: `tests/captcha.test.js`

**Interfaces:**
- Produces: `requestCaptcha({apiOrigin, transport, document, signal}) -> Promise<string>`; el diálogo recoge el código de la persona y devuelve cancelar/refrescar/confirmar sin exponer credenciales.
- Consumes: `transport` con `fetch` nativo vinculado al contexto de página; no pasar por el interceptor instalado.

- [ ] **Step 1: Write failing tests** que simulen los tres endpoints, comprueben token solo tras verificación, refresco con token nuevo, manejo de error/cancelación, limpieza de URL de imagen y cierre del diálogo.
- [ ] **Step 2: Run `node --test tests/captcha.test.js`**; debe fallar por funcionalidad ausente.
- [ ] **Step 3: Implement `requestCaptcha` and dialog** con estado por intento, imagen de Blob, etiqueta accesible, alertas de error, teclas y botones de confirmar/refrescar/cancelar, y limpieza en `finally`.
- [ ] **Step 4: Run `node --test tests/captcha.test.js`**; debe pasar.

### Task 3: Interceptores seguros de OTP

**Files:**
- Create: `src/interceptor.js`
- Test: `tests/interceptor.test.js`

**Interfaces:**
- Consumes: `requestCaptcha({apiOrigin, transport, document, signal}) -> Promise<string>` de tarea 2.
- Produces: wrappers de `window.fetch`, `XMLHttpRequest.prototype.open/send/abort` que actúan solo en un POST OTP de JSON válido y envían token fresco tras verificación.

- [ ] **Step 1: Write failing tests** para fetch con URL/options y `Request`, XHR, bypass de peticiones completas/ajenas/síncronas/no JSON, cancelación, error y concurrencia de dos OTP.
- [ ] **Step 2: Run `node --test tests/interceptor.test.js`**; debe fallar por ausencia del interceptor.
- [ ] **Step 3: Implement wrappers** preservando transportes originales, `this`, cabeceras/credenciales y semántica de Request; retener XHR asíncrono hasta resolver y nunca enviarlo tras `abort`.
- [ ] **Step 4: Run `node --test tests/interceptor.test.js` and `node --test tests/*.test.js`**; ambas ejecuciones deben pasar.
- [ ] **Step 5: Review** permisos, origen, rutas, logs, fallos y eliminación de recursos; comprobar la guía de instalación y declarar que la aceptación real con el servidor queda pendiente hasta una prueba autorizada.
