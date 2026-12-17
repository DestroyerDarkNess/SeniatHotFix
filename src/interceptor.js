
(() => {
  const page = globalThis;
  const api = page.__SENIAT_HOTFIX__;
  if (!api || api.installed) return;
  api.installed = true;
  const originalFetch = page.fetch;
  const originalOpen = page.XMLHttpRequest.prototype.open;
  const originalSend = page.XMLHttpRequest.prototype.send;
  const originalAbort = page.XMLHttpRequest.prototype.abort;
  const transport = { fetch: originalFetch.bind(page) };
  const requests = new WeakMap();
  const allowedApiOrigin = 'https://apicontri.seniat.gob.ve';
  const otpPath = '/api/user/password-recovery/otp';

  function isOtp(method, url) {
    try {
      const target = new URL(url, page.location.origin);
      const configured = new URL(page.__ENV__?.API_URL || allowedApiOrigin);
      return method.toUpperCase() === 'POST' &&
        configured.origin === allowedApiOrigin &&
        target.origin === allowedApiOrigin && target.pathname === otpPath;
    } catch {
      return false;
    }
  }

  function parseBody(body) {
    if (typeof body !== 'string') return null;
    try {
      const parsed = JSON.parse(body);
      if (parsed && !Array.isArray(parsed) && typeof parsed === 'object' &&
          typeof parsed.recoveryToken === 'string' &&
          typeof parsed.channel === 'string' && !parsed.captchaToken) {
        return parsed;
      }
    } catch {
      return null;
    }
    return null;
  }

  page.fetch = async function (input, init) {
    const method = init?.method || (input instanceof Request ? input.method : 'GET');
    const url = input instanceof Request ? input.url : input;
    if (!isOtp(method, url)) return originalFetch.call(this, input, init);
    const body = init?.body ?? (input instanceof Request ? await input.clone().text() : undefined);
    const parsed = parseBody(body);
    if (!parsed) return originalFetch.call(this, input, init);
    const token = await api.requestCaptcha({
      apiOrigin: allowedApiOrigin, transport, document: page.document,
      signal: init?.signal || (input instanceof Request ? input.signal : undefined)
    });
    const nextBody = JSON.stringify({ ...parsed, captchaToken: token });
    console.debug('[SENIAT-Hotfix] Captcha verificado para OTP (fetch).');
    if (input instanceof Request) {
      return originalFetch.call(this, new Request(input, { ...init, body: nextBody }));
    }
    return originalFetch.call(this, input, { ...init, body: nextBody });
  };

  page.XMLHttpRequest.prototype.open = function (method, url, async = true, ...rest) {
    requests.set(this, { method, url, async, aborted: false, controller: null });
    return originalOpen.call(this, method, url, async, ...rest);
  };

  page.XMLHttpRequest.prototype.abort = function (...args) {
    const state = requests.get(this);
    if (state) {
      state.aborted = true;
      state.controller?.abort();
    }
    return originalAbort.apply(this, args);
  };

  page.XMLHttpRequest.prototype.send = function (body) {
    const state = requests.get(this);
    const parsed = state?.async && isOtp(state.method, state.url) && parseBody(body);
    if (!parsed) return originalSend.call(this, body);
    const controller = new AbortController();
    state.controller = controller;
    api.requestCaptcha({
      apiOrigin: allowedApiOrigin, transport, document: page.document, signal: controller.signal
    }).then((token) => {
      if (state.aborted || requests.get(this) !== state) return;
      console.debug('[SENIAT-Hotfix] Captcha verificado para OTP (XHR).');
      originalSend.call(this, JSON.stringify({ ...parsed, captchaToken: token }));
    }).catch(() => {
      if (state.aborted || requests.get(this) !== state) return;
      console.debug('[SENIAT-Hotfix] OTP cancelado: no se envió la solicitud.');
      this.dispatchEvent(new Event('error'));
    });
    return undefined;
  };
})();
