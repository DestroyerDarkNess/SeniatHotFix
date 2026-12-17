const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const endpoint = 'https://apicontri.seniat.gob.ve/api/user/password-recovery/otp';

function setup(requestCaptcha) {
  const sent = [];
  class FakeXHR {
    open(method, url, async = true) { this.method = method; this.url = url; this.async = async; }
    send(body) { sent.push({ kind: 'xhr', body, xhr: this }); }
    abort() { this.aborted = true; }
  }
  const win = {
    location: { origin: 'https://contribuyentes.seniat.gob.ve' },
    __ENV__: { API_URL: 'https://apicontri.seniat.gob.ve' },
    __SENIAT_HOTFIX__: { requestCaptcha },
    document: {},
    fetch: async (input, init) => {
      const body = input instanceof Request ? await input.text() : init?.body;
      sent.push({ kind: 'fetch', input, init, body });
      return { ok: true };
    },
    XMLHttpRequest: FakeXHR
  };
  const context = {
    globalThis: win, window: win, document: {}, console, URL, Request, AbortController,
    Event
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '..', 'src', 'interceptor.js'), 'utf8'), context
  );
  return { win, sent, FakeXHR };
}

test('fetch waits for the person and adds a token only to the exact OTP POST', async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const { win, sent } = setup(() => gate);
  const task = win.fetch(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ recoveryToken: 'recovery', channel: 'SMS' })
  });
  await Promise.resolve();
  assert.equal(sent.length, 0);
  release('verified-token');
  await task;
  assert.equal(JSON.parse(sent[0].body).captchaToken, 'verified-token');
  await win.fetch(`${endpoint}/validate`, { method: 'POST', body: '{}' });
  assert.equal(sent.length, 2);
  assert.equal(sent[1].body, '{}');
});

test('fetch Request retains credentials and headers', async () => {
  const { win, sent } = setup(async () => 'human-token');
  const input = new Request(endpoint, {
    method: 'POST', credentials: 'include', headers: { 'X-Client': 'portal' },
    body: JSON.stringify({ recoveryToken: 'rec', channel: 'EMAIL' })
  });
  await win.fetch(input);
  assert.equal(sent[0].input.credentials, 'include');
  assert.equal(sent[0].input.headers.get('X-Client'), 'portal');
  assert.equal(JSON.parse(sent[0].body).captchaToken, 'human-token');
});

test('XHR waits for captcha and never sends after abort', async () => {
  let release;
  const { win, sent } = setup(() => new Promise((resolve) => { release = resolve; }));
  const xhr = new win.XMLHttpRequest();
  xhr.open('POST', endpoint);
  xhr.send(JSON.stringify({ recoveryToken: 'rec', channel: 'EMAIL' }));
  await Promise.resolve();
  assert.equal(sent.length, 0);
  xhr.abort();
  release('token');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(sent.length, 0);
});

test('XHR sends the verified token in its JSON body', async () => {
  const { win, sent } = setup(async () => 'verified-xhr');
  const xhr = new win.XMLHttpRequest();
  xhr.open('POST', endpoint);
  xhr.send('{"recoveryToken":"rec","channel":"SMS"}');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(sent.length, 1);
  assert.equal(JSON.parse(sent[0].body).captchaToken, 'verified-xhr');
});

test('unrelated, malformed, already complete and synchronous requests pass unchanged', async () => {
  let prompts = 0;
  const { win, sent } = setup(async () => { prompts++; return 'new-token'; });
  await win.fetch(endpoint, { method: 'POST', body: '{bad' });
  await win.fetch(endpoint, { method: 'POST', body: '{"captchaToken":"present","recoveryToken":"rec","channel":"SMS"}' });
  const xhr = new win.XMLHttpRequest();
  xhr.open('POST', endpoint, false);
  xhr.send('{"recoveryToken":"rec","channel":"SMS"}');
  assert.equal(prompts, 0);
  assert.equal(sent.length, 3);
});

test('cancelled captcha does not send OTP', async () => {
  const { win, sent } = setup(async () => { throw new Error('Captcha cancelado.'); });
  await assert.rejects(win.fetch(endpoint, {
    method: 'POST', body: '{"recoveryToken":"rec","channel":"SMS"}'
  }), /cancelado/);
  assert.equal(sent.length, 0);
});

test('two concurrent OTP requests receive distinct tokens', async () => {
  let sequence = 0;
  const { win, sent } = setup(async () => `token-${++sequence}`);
  await Promise.all([win.fetch(endpoint, {
    method: 'POST', body: '{"recoveryToken":"one","channel":"SMS"}'
  }), win.fetch(endpoint, {
    method: 'POST', body: '{"recoveryToken":"two","channel":"EMAIL"}'
  })]);
  assert.deepEqual(sent.map((entry) => JSON.parse(entry.body).captchaToken), ['token-1', 'token-2']);
});
