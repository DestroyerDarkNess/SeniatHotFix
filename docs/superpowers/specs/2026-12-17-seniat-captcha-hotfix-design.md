# Hotfix del captcha de recuperación SENIAT

## Propósito

Permitir que una persona complete el captcha que exige el servidor al solicitar el código OTP de recuperación, aunque el frontend actual no lo muestre en ese paso.

## Evidencia local y límites

- En `other/contribuyentes.seniat.gob.ve/assets/index-w-yCYL2j.js`, `gg` envía un `captchaToken` opcional en `/api/user/password-recovery/identify`; `_g` envía únicamente `recoveryToken` y `channel` a `/api/user/password-recovery/otp`.
- El portal utiliza captcha **de imagen propio**, no Turnstile ni reCAPTCHA: `GET /api/captcha/token`, `GET /api/captcha?token=...`, `POST /api/captcha` con `{token, code}`. El frontend existente usa el token de ese flujo después de verificar el código.
- `other/contribuyentes.seniat.gob.ve/config.js` fija `API_URL` en `https://apicontri.seniat.gob.ve`; el documento de recuperación corresponde a `https://contribuyentes.seniat.gob.ve/auth/forgot-password/password`.
- Los archivos `other/*` son una copia de referencia ignorada por Git, no código del portal que debamos modificar.

## Enfoques

1. **Elegido: extensión MV3 con script de página y diálogo de captcha.** Interceptar únicamente el POST de OTP, mostrar la imagen, recibir el texto escrito por la persona, verificarlo mediante los endpoints propios y añadir su token a la solicitud pendiente. No alterar el bundle ni otros endpoints.
2. Editar el bundle compilado: permitiría reutilizar la UI de React, pero es frágil y modificaría una copia ajena, no la aplicación publicada.
3. Ejecutar un widget invisible de un proveedor externo: descartado porque la copia inspeccionada no incluye ese proveedor y no reemplaza la lectura humana del captcha de imagen.

## Comportamiento y restricciones

- El script MAIN se carga en `document_start` solo en el origen del portal; intercepta `fetch` y XHR asíncrono, comprueba origen exacto, ruta exacta y método POST. La API se toma de `window.__ENV__.API_URL` cuando esté disponible y se restringe al origen observado de `apicontri.seniat.gob.ve`.
- Las llamadas propias de captcha usan transportes nativos conservados antes de envolverlos, para evitar recursión. Se muestran el código, una opción de refrescar, errores accesibles, cancelar y un estado de espera; no se envía OTP al cancelar o si la verificación falla.
- Solo se modifica JSON de objeto con `recoveryToken` y `channel` cuando no tenga `captchaToken`. Solicitudes ajenas o ya completas pasan intactas. Cada intento obtiene un captcha nuevo; no se reutilizan tokens entre envíos ni se registran tokens, códigos, credenciales o cuerpos de petición.
- La interfaz temporal se retira y se revoca cualquier URL de imagen al terminar. Las peticiones XHR síncronas no se bloquean para esperar interacción: pasan sin modificación. Un XHR abortado antes de terminar el captcha no debe enviarse después.
- No se elude el captcha ni se automatiza su resolución; no se garantiza aceptación por el backend sin validar el flujo real en el portal. La extensión debe fallar de modo visible y sin transmitir OTP sin token si no puede completarse.

## Entregables y aceptación

Extensión cargable sin empaquetar en `src/`, pruebas locales con Node (`node:test`) y `README.md` en la raíz con instalación/limitaciones. Verificar con pruebas que se muestra un captcha al solicitar OTP, que el envío se retiene hasta la verificación manual y que el payload lleva el token; probar también cancelación, error, refresco, XHR/fetch y peticiones no afectadas. Validación real del servidor solo con una cuenta de prueba autorizada y una persona que resuelva el captcha.
