# SENIAT Recovery Captcha Hotfix

Extensión para Chrome/Edge que corrige, desde el navegador, el bloqueo del captcha al solicitar el código de recuperación de contraseña en `contribuyentes.seniat.gob.ve`.

**Versión afectada identificada:** Portal del Contribuyente **0.8.1**, según `APP_VERSION: "0.8.1"` definida en `config.js`. 

## ¿Cuál es el bug?

En el paso 2 de recuperación de contraseña, el portal solicita un código de verificación, pero no muestra el captcha que el servidor exige para enviarlo. La petición de OTP omite `captchaToken`; el servidor responde `CAPTCHA_REQUIRED` y la persona queda atrapada en ese paso sin una forma de completar la verificación.

![Paso 2 de recuperación: el portal muestra «Por seguridad, debe completar el captcha para continuar», pero no ofrece una imagen ni un campo para introducirlo.](SSERROR.png)

*Captura del fallo real: tras pulsar «Enviar código», aparece el error de captcha requerido y el formulario permanece en el paso 2 sin mostrar cómo completarlo. Los datos de la cuenta aparecen ocultos en la captura.*

En **«Olvidé mi contraseña» → «¿Dónde quieres recibir el código?» (paso 2 de 4)**, al pulsar **«Enviar código»**, el frontend llama a `POST /api/user/password-recovery/otp`. La función `_g` del bundle inspeccionado (`server/contribuyentes.seniat.gob.ve/assets/index-w-yCYL2j.js`) construye el cuerpo **solo con** `recoveryToken` y `channel`:

```json
{ "recoveryToken": "...", "channel": "EMAIL" }
```

**Por qué no aparece el captcha:** en el código del flujo de recuperación, la lógica que prepara la imagen y obtiene el token (`Ey`/`Ty`) está conectada al envío del **paso 1** (`de` llama a `_.prepare()` y `_.afterFailure()`). En cambio, el manejador del **paso 2** (`fe`) se limita a llamar a `_g(y, T)`; no llama al preparador del captcha, no maneja `CAPTCHA_REQUIRED` mostrando ese campo y no pasa un token a `_g`. Por eso la pantalla solo puede mostrar el mensaje de error, pero no los controles necesarios para resolverlo.

Además, `_g` omite `captchaToken` en el cuerpo. Cuando el backend lo exige en esa operación, responde `400` con `code: "CAPTCHA_REQUIRED"` y **«Por seguridad, debe completar el captcha para continuar.»**. Repetir el clic vuelve a enviar la solicitud sin token y reproduce el bloqueo que se ve en la imagen.

El portal usa un **captcha de imagen propio**, no Cloudflare Turnstile ni Google reCAPTCHA. Su flujo es `GET /api/captcha/token` para obtener el identificador, `GET /api/captcha?token=...` para obtener la imagen y `POST /api/captcha` con `{ "token": "...", "code": "..." }` para verificar lo escrito por la persona. `config.js` apunta la API a `https://apicontri.seniat.gob.ve`.

## ¿Cómo lo soluciona la extensión?

Un script cargado al inicio en el contexto de la página intercepta **únicamente** el POST de OTP al origen de API esperado, tanto si la aplicación usa `fetch` como si usa XHR asíncrono. Antes de enviarlo:

1. Solicita un captcha nuevo y muestra su imagen en un diálogo.
2. La persona escribe el código; la extensión lo verifica con la API del propio portal. Si falla, permite intentarlo con otra imagen; si cancela, no envía el OTP.
3. Cuando la verificación tiene éxito, añade el `captchaToken` al JSON original y deja continuar la petición:

```json
{ "recoveryToken": "...", "channel": "EMAIL", "captchaToken": "..." }
```

No altera otros endpoints ni modifica el bundle del portal. No resuelve ni elude el captcha automáticamente. Esta solución es un **hotfix del lado del usuario**: la corrección definitiva corresponde al frontend del SENIAT, que debería presentar el captcha y enviar su token en el paso 2.

## Demostración en video

https://github.com/user-attachments/assets/ec755b94-d979-47af-8472-6d6d0e564f99

El video muestra cómo aparece el captcha al solicitar el código, cómo se resuelve manualmente y cómo continúa la recuperación. Si el visor de Markdown no reproduce archivos MP4, abre el enlace para verlo o descargarlo.

## Instalación

1. Descargue la extension [Descargar aqui](https://github.com/DestroyerDarkNess/SeniatHotFix/archive/refs/heads/main.zip) y descomprima el archivo `SeniatHotFix-main.zip`
2. Abra una nueva pestaña en su navegador e ingrese a esta url: `chrome://extensions` o `edge://extensions` dependiendo de su navegador.
3. Active **Modo de desarrollador** y elija **Cargar descomprimida** .
4. Seleccione la carpeta `src/` dentro de los archivos descomprimidos y recargue la página del portal Seniat.
5. En el proceso «Olvidé mi contraseña», elija el canal de envío del código y resuelva manualmente el captcha presentado. Como en el video mostrado arriba.

No se guardan códigos, contraseñas ni tokens y la extensión no intenta resolver o eludir el captcha. Solo intercepta las peticiones POST de OTP al origen API configurado por el portal; no modifica el código almacenado en `other/`.

Pruebas locales: `node --test tests/*.test.js` desde la carpeta del proyecto. 
