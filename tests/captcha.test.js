const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function loadCaptcha(fetch, showCaptcha) {
  const revoked = [];
  const context = {
    console,
    AbortController,
    URL: {
      createObjectURL: () => 'blob:captcha',
      revokeObjectURL: (url) => revoked.push(url)
    },
    __SENIAT_HOTFIX__: { showCaptcha }
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '..', 'src', 'captcha.js'), 'utf8'),
    context
  );
  return { requestCaptcha: context.__SENIAT_HOTFIX__.requestCaptcha, revoked, fetch };
}

function response(value, ok = true) {
  return { ok, text: async () => value, blob: async () => new Blob(['image']), json: async () => value };
}

test('sends the human answer to captcha verification before returning its token', async () => {
  const calls = [];
  const fetch = async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('/token')) return response('challenge-1');
    if (url.includes('?token=')) return response(null);
    return response(true);
  };
  const { requestCaptcha, revoked } = loadCaptcha(fetch, async () => ({ action: 'submit', code: 'ABCD' }));
  const token = await requestCaptcha({
    apiOrigin: 'https://apicontri.seniat.gob.ve',
    transport: { fetch },
    document: {}
  });
  assert.equal(token, 'challenge-1');
  assert.equal(calls.length, 3);
  assert.equal(calls[1].url, 'https://apicontri.seniat.gob.ve/api/captcha?token=challenge-1');
  assert.deepEqual(JSON.parse(calls[2].options.body), { token: 'challenge-1', code: 'ABCD' });
  assert.deepEqual(revoked, ['blob:captcha']);
});

test('refreshes a rejected captcha and never reuses its token', async () => {
  const sent = [];
  let challenge = 0;
  let dialogs = 0;
  const fetch = async (url, options) => {
    if (url.endsWith('/token')) return response(`challenge-${++challenge}`);
    if (url.includes('?token=')) return response(null);
    sent.push(JSON.parse(options.body).token);
    return response(sent.length === 2, sent.length === 2);
  };
  const { requestCaptcha } = loadCaptcha(fetch, async () => {
    dialogs++;
    return dialogs === 1 ? { action: 'submit', code: 'bad' } : { action: 'submit', code: 'GOOD' };
  });
  assert.equal(await requestCaptcha({
    apiOrigin: 'https://apicontri.seniat.gob.ve', transport: { fetch }, document: {}
  }), 'challenge-2');
  assert.deepEqual(sent, ['challenge-1', 'challenge-2']);
});

test('cancelling or failing to load never produces a token', async () => {
  const fetch = async (url) => url.endsWith('/token') ? response('challenge') : response(null);
  const { requestCaptcha } = loadCaptcha(fetch, async () => ({ action: 'cancel' }));
  await assert.rejects(requestCaptcha({
    apiOrigin: 'https://apicontri.seniat.gob.ve', transport: { fetch }, document: {}
  }), /cancelad/i);
});

test('does not accept an explicit negative verification result', async () => {
  let images = 0;
  const fetch = async (url) => {
    if (url.endsWith('/token')) return response(`challenge-${++images}`);
    if (url.includes('?token=')) return response(null);
    return response({ valid: false });
  };
  let displayed = 0;
  const { requestCaptcha } = loadCaptcha(fetch, async () => {
    displayed++;
    return displayed === 1
      ? { action: 'submit', code: 'WRONG' }
      : { action: 'cancel' };
  });
  await assert.rejects(requestCaptcha({
    apiOrigin: 'https://apicontri.seniat.gob.ve', transport: { fetch }, document: {}
  }), /cancelad/i);
  assert.equal(images, 2);
});

test('offers retry after a captcha loading failure without sending OTP', async () => {
  let attempts = 0;
  const fetch = async (url) => {
    if (url.endsWith('/token')) {
      attempts++;
      return response('fresh-challenge', attempts > 1);
    }
    if (url.includes('?token=')) return response(null);
    return response(true);
  };
  const views = [];
  const { requestCaptcha } = loadCaptcha(fetch, async (view) => {
    views.push({ error: view.error, imageUrl: view.imageUrl });
    return views.length === 1
      ? { action: 'refresh' }
      : { action: 'submit', code: 'READ' };
  });
  assert.equal(await requestCaptcha({
    apiOrigin: 'https://apicontri.seniat.gob.ve', transport: { fetch }, document: {}
  }), 'fresh-challenge');
  assert.equal(views[0].imageUrl, undefined);
  assert.match(views[0].error, /otra imagen/);
  assert.equal(views[1].imageUrl, 'blob:captcha');
});
