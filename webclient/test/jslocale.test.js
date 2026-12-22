import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PORTAL_LOCALE_URL, portalApp, transformModule, buildPortalResponse, BUNDLE_URL, transformBundle, buildBundleResponse } from '../src/jslocale.js';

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

// Russian text hardcoded in Zoom's shared JS bundles (e.g. the captcha policy line). Matched by the
// literal's own text, not by file name, so a new bundle hash does not matter.
const BUNDLE = "x={captcha:{refresh:\"Обновить CAPTCHA\",n:\"{count} из {total}\"},policy:'Для защиты Zoom. <a href=\"/p\" target=\"_blank\">политика</a> Google.',other:'Для защиты Zoom. политика'};";

test('bundle URL pattern: JS under fe-static/<app>/js, not locales or other hosts', () => {
  assert.ok(BUNDLE_URL.test('https://st1.zoom.us/fe-static/fe-signup-login-active-v3/js/ui.CKfFmsm2.js'));
  assert.ok(!BUNDLE_URL.test('https://st1.zoom.us/fe-static/x/locales/ru-RU.abc.js'));
  assert.ok(!BUNDLE_URL.test('https://evil.com/fe-static/x/js/ui.abc.js'));
});

test('bundle: replaces whole literals, keeps the quote style and tags, reports Cyrillic literals left over', () => {
  const map = {
    'Обновить CAPTCHA': 'Оновити CAPTCHA',
    'Для защиты Zoom. <a href="/p" target="_blank">политика</a> Google.': 'Для захисту Zoom. <a href="/p" target="_blank">політика</a> Google.',
  };
  const r = transformBundle(BUNDLE, map);
  assert.equal(r.code, BUNDLE.replace('Обновить CAPTCHA', 'Оновити CAPTCHA').replace('Для защиты Zoom. <a href="/p" target="_blank">политика</a> Google.', 'Для захисту Zoom. <a href="/p" target="_blank">політика</a> Google.'));
  assert.deepEqual(r.missing.sort(), ['Для защиты Zoom. политика', '{count} из {total}'].sort());
});

test('bundle: refuses replacements that would break the literal or lose placeholders/tags', () => {
  const map = {
    'Обновить CAPTCHA': 'Оновити "CAPTCHA"',                       // contains the surrounding quote
    '{count} из {total}': '{count}',                               // placeholder lost
    'Для защиты Zoom. <a href="/p" target="_blank">политика</a> Google.': 'Для захисту Zoom. політика Google.', // tags lost
  };
  assert.equal(transformBundle(BUNDLE, map).code, BUNDLE);
});

test('bundle: no change when the map is empty or the text is gone', () => {
  assert.equal(transformBundle(BUNDLE, {}).code, BUNDLE);
  assert.equal(transformBundle(BUNDLE, { 'Нет такого': 'Немає такого' }).code, BUNDLE);
});

test('bundle response: rewritten, original on non-200 or when nothing changed', async () => {
  const url = 'https://st1.zoom.us/fe-static/x/js/ui.h.js';
  let missing;
  const res = await buildBundleResponse(new Response(BUNDLE, { status: 200 }), url, { 'Обновить CAPTCHA': 'Оновити CAPTCHA' }, (m) => { missing = m; });
  assert.match(await res.text(), /Оновити CAPTCHA/);
  assert.ok(missing.includes('{count} из {total}'));
  const nf = new Response('x', { status: 404 });
  assert.equal(await buildBundleResponse(nf, url, {}, () => {}), nf);
});

test('bundle: a translated literal is not reported as missing, even when its text is a substring of another literal or the translation is spelled the same', () => {
  const src = 'a={d:"Вс",e:"Всё готово",f:"Вт",g:"1 цифра",h:"Нет"};';
  const r = transformBundle(src, { 'Вс': 'Нд', 'Вт': 'Вт', '1 цифра': '1 цифра' });
  assert.equal(r.code, 'a={d:"Нд",e:"Всё готово",f:"Вт",g:"1 цифра",h:"Нет"};');
  assert.deepEqual(r.missing.sort(), ['Всё готово', 'Нет'].sort());
});

test('bundle: English text listed in the map is translated in a file that has no Russian', async () => {
  const url = 'https://st1.zoom.us/fe-static/fe-signup-login-active-v3/js/age-gating.abc.js';
  const map = { 'Use a 4-digit year.': 'Рік' };
  const res = await buildBundleResponse(new Response('a=b?"Enter":"Use a 4-digit year."', { status: 200 }), url, map, () => {});
  assert.equal(await res.text(), 'a=b?"Enter":"Рік"');
  const none = new Response('a="Enter"', { status: 200 });
  assert.equal(await buildBundleResponse(none, url, map, () => {}), none);
});

test('bundle: Zoom\'s "first letter uppercase" helper is made to work for Cyrillic', async () => {
  const url = 'https://st1.zoom.us/fe-static/fe-signup-login-active-v3/js/router-guards.abc.js';
  const src = 'function o(e){return typeof e!="string"?e:e.toLowerCase().replace(/(\\b\\w)/,t=>t.toUpperCase())}';
  const res = await buildBundleResponse(new Response(src, { status: 200 }), url, {}, () => {});
  const fn = new Function(`${await res.text()};return o`)();
  assert.equal(fn('Вхід'), 'Вхід');
  assert.equal(fn('УВІЙТИ'), 'Увійти');
  assert.equal(fn('SIGN in'), 'Sign in');
});
