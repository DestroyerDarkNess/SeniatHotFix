
(() => {
  const api = globalThis.__SENIAT_HOTFIX__ ||= {};

  function waitForBody(document, signal) {
    if (document.body) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const onReady = () => {
        document.removeEventListener('DOMContentLoaded', onReady);
        signal?.removeEventListener('abort', onAbort);
        resolve();
      };
      const onAbort = () => {
        document.removeEventListener('DOMContentLoaded', onReady);
        reject(new Error('Captcha cancelado.'));
      };
      document.addEventListener('DOMContentLoaded', onReady, { once: true });
      signal?.addEventListener('abort', onAbort, { once: true });
      if (signal?.aborted) onAbort();
    });
  }

  api.showCaptcha = async ({ document, imageUrl, error, signal }) => {
    await waitForBody(document, signal);
    if (signal?.aborted) throw new Error('Captcha cancelado.');
    const previousFocus = document.activeElement;
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = `
      dialog { border: 0; border-radius: 12px; padding: 24px; max-width: min(420px, 90vw);
        font: 16px system-ui; color: #172b4d; box-shadow: 0 12px 42px #0004; }
      dialog::backdrop { background: #0009; }
      form { display: grid; gap: 12px; } img { max-width: 100%; min-height: 48px; }
      input { padding: 10px; font: inherit; } button { padding: 9px 14px; cursor: pointer; }
      .actions { display: flex; gap: 8px; flex-wrap: wrap; }
      .error { color: #a41624; min-height: 1em; }
    `;
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-labelledby', 'seniat-captcha-title');
    const form = document.createElement('form');
    const title = document.createElement('h2');
    title.id = 'seniat-captcha-title';
    title.textContent = 'Verificación para enviar el código';
    const description = document.createElement('p');
    description.textContent = 'Escribe los caracteres que aparecen en la imagen del SENIAT.';
    const image = document.createElement('img');
    image.alt = 'Captcha del SENIAT: escribe los caracteres que ves';
    if (imageUrl) image.src = imageUrl;
    const label = document.createElement('label');
    label.textContent = 'Código de la imagen';
    label.htmlFor = 'seniat-captcha-answer';
    const input = document.createElement('input');
    input.id = 'seniat-captcha-answer';
    input.required = true;
    input.autocomplete = 'off';
    input.setAttribute('aria-invalid', 'false');
    const message = document.createElement('p');
    message.id = 'seniat-captcha-error';
    message.className = 'error';
    message.setAttribute('aria-live', 'polite');
    message.textContent = error || '';
    if (error) input.setAttribute('aria-describedby', message.id);
    const actions = document.createElement('div');
    actions.className = 'actions';
    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.textContent = 'Verificar y continuar';
    submit.disabled = !imageUrl;
    const refresh = document.createElement('button');
    refresh.type = 'button';
    refresh.textContent = 'Generar otra imagen';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Cancelar';
    actions.append(submit, refresh, cancel);
    form.append(title, description, image, label, input, message, actions);
    dialog.append(form);
    shadow.append(style, dialog);
    document.body.append(host);

    try {
      return await new Promise((resolve) => {
        const finish = (action) => resolve({ action, code: input.value.trim() });
        form.addEventListener('submit', (event) => {
          event.preventDefault();
          if (imageUrl && input.value.trim()) finish('submit');
        });
        input.addEventListener('invalid', () => input.setAttribute('aria-invalid', 'true'));
        input.addEventListener('input', () => {
          input.setAttribute('aria-invalid', input.matches(':user-invalid') ? 'true' : 'false');
        });
        refresh.addEventListener('click', () => finish('refresh'));
        cancel.addEventListener('click', () => finish('cancel'));
        dialog.addEventListener('cancel', (event) => {
          event.preventDefault();
          finish('cancel');
        });
        signal?.addEventListener('abort', () => finish('cancel'), { once: true });
        dialog.showModal();
        input.focus();
        if (signal?.aborted) finish('cancel');
      });
    } finally {
      dialog.close();
      host.remove();
      previousFocus?.focus?.();
    }
  };
})();
