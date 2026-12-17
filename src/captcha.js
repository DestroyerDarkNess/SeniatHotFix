
(() => {
  const api = globalThis.__SENIAT_HOTFIX__;
  let tail = Promise.resolve();

  async function requestCaptcha({ apiOrigin, transport, document, signal }) {
    const run = async () => {
      let pendingError = '';
      for (;;) {
        if (signal?.aborted) throw new Error('Captcha cancelado.');
        let imageUrl;
        let token;
        try {
          const tokenResponse = await transport.fetch(`${apiOrigin}/api/captcha/token`, { signal });
          if (!tokenResponse.ok) throw new Error('No se pudo cargar el captcha.');
          token = (await tokenResponse.text()).trim();
          if (!token) throw new Error('El servidor no devolvió un token de captcha.');
          const imageResponse = await transport.fetch(
            `${apiOrigin}/api/captcha?token=${encodeURIComponent(token)}`, { signal }
          );
          if (!imageResponse.ok) throw new Error('No se pudo cargar la imagen.');
          imageUrl = URL.createObjectURL(await imageResponse.blob());
          const answer = await api.showCaptcha({ document, imageUrl, error: pendingError, signal });
          pendingError = '';
          if (answer.action === 'cancel' || signal?.aborted) throw new Error('Captcha cancelado.');
          if (answer.action === 'refresh') continue;
          if (answer.action !== 'submit' || !answer.code) continue;
          const verification = await transport.fetch(`${apiOrigin}/api/captcha`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token, code: answer.code }),
            signal
          });
          const result = verification.ok ? await verification.json() : false;
          const verified = result === true || result?.valid === true ||
            result?.success === true || result?.verified === true;
          if (!verification.ok || !verified) {
            pendingError = 'El código no coincide. Se generó otra imagen.';
          } else {
            return token;
          }
        } catch (cause) {
          if (signal?.aborted || cause.message === 'Captcha cancelado.') throw cause;
          pendingError = 'No se pudo verificar el captcha. Intenta con otra imagen.';
          console.debug('[SENIAT-Hotfix] No se completó la verificación del captcha.');
          if (!imageUrl) {
            const decision = await api.showCaptcha({ document, error: pendingError, signal });
            if (decision.action === 'cancel' || signal?.aborted) throw new Error('Captcha cancelado.');
            pendingError = '';
          }
        } finally {
          if (imageUrl) URL.revokeObjectURL(imageUrl);
        }
      }
    };
    const result = tail.catch(() => {}).then(run);
    tail = result.catch(() => {});
    return result;
  }

  api.requestCaptcha = requestCaptcha;
})();
