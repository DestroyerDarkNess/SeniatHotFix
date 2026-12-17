const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

test('loads only the portal in MAIN before the application and needs no Chrome API permissions', () => {
  const root = path.join(__dirname, '..', 'src');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, []);
  assert.deepEqual(manifest.content_scripts[0].matches, ['https://contribuyentes.seniat.gob.ve/*']);
  assert.equal(manifest.content_scripts[0].world, 'MAIN');
  assert.equal(manifest.content_scripts[0].run_at, 'document_start');
  assert.deepEqual(manifest.content_scripts[0].js, ['captcha-dialog.js', 'captcha.js', 'interceptor.js']);
  for (const file of manifest.content_scripts[0].js) {
    assert.ok(fs.existsSync(path.join(root, file)), `${file} must exist`);
  }
});
