import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PORTAL_LOCALE_URL, portalApp, transformModule, buildPortalResponse } from '../src/jslocale.js';

const SRC = 'const e={"ru-RU":{common:{continue:"Продолжить",hello:"Привет, {name}!"},a:{"b-c":"Строка \\"x\\""}}};export{e as default};';

test('URL pattern matches locales and chunks, not other hosts or languages', () => {
  assert.equal(portalApp('https://st1.zoom.us/fe-static/fe-signup-login-active-v3/locales/ru-RU.E4TEx8da.js'), 'fe-signup-login-active-v3');
  assert.equal(portalApp('https://st1.zoom.us/fe-static/fe-frame-popups/chunks/ru-RU.Qdkh__jD.js'), 'fe-frame-popups');
  assert.equal(portalApp('https://st1.zoom.us/fe-static/x/locales/en-US.abc.js'), null);
  assert.equal(portalApp('https://evil.com/fe-static/x/locales/ru-RU.abc.js'), null);
  assert.ok(!PORTAL_LOCALE_URL.test('https://st1.zoom.us/fe-static/x/locales/ru-RU.abc.js.map'));
});

test('replaces translated strings in place and reports the rest', () => {
  const uk = { 'x::common.continue': 'Продовжити', 'x::common.hello': 'Привіт, {name}!', 'x::a.b-c': 'Рядок "x"' };
  const r = transformModule(SRC, uk, 'x');
  assert.deepEqual(r.missing, []);
  assert.equal(r.code, 'const e={"ru-RU":{common:{continue:"Продовжити",hello:"Привіт, {name}!"},a:{"b-c":"Рядок \\"x\\""}}};export{e as default};');
  assert.equal(r.seen['x::common.hello'], 'Привет, {name}!');
});

test('keeps Russian when untranslated or when a placeholder is lost', () => {
  const r = transformModule(SRC, { 'x::common.hello': 'Привіт!' }, 'x');
  assert.deepEqual(r.missing.sort(), ['x::a.b-c', 'x::common.continue', 'x::common.hello']);
  assert.equal(r.code, SRC);
});

test('returns null for unexpected shapes', () => {
  assert.equal(transformModule('export default fn()', {}, 'x'), null);
  assert.equal(transformModule('const e={"ru-RU":{a:[1,2]}};export{e as default};', {}, 'x'), null);
  assert.equal(transformModule("const e={\"ru-RU\":{a:`t${x}`}};", {}, "x"), null);
});

test('response: rewritten JS, javascript content type, original on 404 or odd body', async () => {
  const url = 'https://st1.zoom.us/fe-static/x/locales/ru-RU.h.js';
  let seen;
  const res = await buildPortalResponse(new Response(SRC, { status: 200, headers: { 'content-length': '1', 'content-encoding': 'br' } }), url, { 'x::common.continue': 'Продовжити' }, (s, m) => { seen = [s, m]; });
  assert.match(res.headers.get('content-type'), /^text\/javascript/);
  assert.equal(res.headers.get('content-encoding'), null);
  assert.match(await res.text(), /continue:"Продовжити"/);
  assert.equal(Object.keys(seen[0]).length, 3);
  const bad = new Response('nope', { status: 200 });
  assert.equal(await buildPortalResponse(bad, url, {}, () => {}), bad);
  const nf = new Response('', { status: 404 });
  assert.equal(await buildPortalResponse(nf, url, {}, () => {}), nf);
});

test('reads single-quoted and template strings that contain quotes and newlines', () => {
  const src = "const e={\"ru-RU\":{a:'Это \"да\"',b:`строка\nдве`,c:'it\\'s'}};export{e as default};";
  const r = transformModule(src, {}, 'x');
  assert.deepEqual(r.seen, { 'x::a': 'Это "да"', 'x::b': 'строка\nдве', 'x::c': "it's" });
  assert.equal(r.code, src);
});

// Shape Zoom serves since 2026-12: JSON inside a template literal, so a JSON \" is written \\" in the file.
const JSON_SRC = 'const e=JSON.parse(`{"common":{"continue":"Продолжить","hello":"Привет, {name}!"},"a":{"link":"<a href=\\\\"x\\\\">Нажмите</a>","n":3,"list":["x"]}}`);export{e as default};';

test('JSON.parse template shape: replaces strings, keeps the wrapper and the escaping', () => {
  const uk = { 'x::common.continue': 'Продовжити', 'x::a.link': '<a href="x">Натисніть</a>' };
  const r = transformModule(JSON_SRC, uk, 'x');
  assert.deepEqual(r.missing, ['x::common.hello']);
  assert.equal(r.seen['x::a.link'], '<a href="x">Нажмите</a>');
  assert.equal(r.code, 'const e=JSON.parse(`{"common":{"continue":"Продовжити","hello":"Привет, {name}!"},"a":{"link":"<a href=\\\\"x\\\\">Натисніть</a>","n":3,"list":["x"]}}`);export{e as default};');
});

test('JSON.parse template shape: untouched when nothing is translated, null on odd escapes', () => {
  assert.equal(transformModule(JSON_SRC, {}, 'x').code, JSON_SRC);
  assert.equal(transformModule('const e=JSON.parse(`{"a":"\\n"}`);export{e as default};', {}, 'x'), null);
  assert.equal(transformModule('const e=JSON.parse(`{"a":"${x}"}`);', {}, 'x'), null);
});
