import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LOCALE_URL, buildLocaleResponse } from '../src/interceptor.js';

const json = (o, init = {}) => new Response(JSON.stringify(o), { status: 200, ...init });

test('LOCALE_URL matches 7.2.10 and 7.3.1 versions, not en-US.json', () => {
  const base = 'https://st1.zoom.us/web_client';
  assert.ok(LOCALE_URL.test(`${base}/7.2.10.13179/locales/ru-RU.json`));
  assert.ok(LOCALE_URL.test(`${base}/7.3.1.20000/locales/ru-RU.json?v=1`));
  assert.ok(LOCALE_URL.test('https://st2.zoom.us/web_client/7.2.10.13179/locales/ru-RU.json'));
  assert.ok(!LOCALE_URL.test(`${base}/7.2.10.13179/locales/en-US.json`));
  assert.ok(!LOCALE_URL.test('https://evil.com/web_client/7.2.10.13179/locales/ru-RU.json'));
});

test('merges a Response body and sets a JSON content type', async () => {
  const res = await buildLocaleResponse(json({ a: 'один', b: 'два' }), { a: 'один-uk' }, () => {});
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^application\/json/);
  assert.deepEqual(await res.json(), { a: 'один-uk', b: 'два' });
});

test('keeps the CORS header and drops content-length and content-encoding', async () => {
  const original = json({ a: 'один' }, { headers: { 'access-control-allow-origin': '*', 'content-length': '999', 'content-encoding': 'br' } });
  const res = await buildLocaleResponse(original, { a: 'один-uk' }, () => {});
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.equal(res.headers.get('content-length'), null);
  assert.equal(res.headers.get('content-encoding'), null);
});

test('returns original on non-JSON body, body still readable', async () => {
  const original = new Response('<html>oops</html>', { status: 200 });
  const res = await buildLocaleResponse(original, { a: 'x' }, () => {});
  assert.equal(res, original);
  assert.equal(await res.text(), '<html>oops</html>');
});

test('returns original on 403', async () => {
  const original = new Response('Forbidden', { status: 403 });
  assert.equal(await buildLocaleResponse(original, {}, () => {}), original);
});

test('calls onMissing with the missing keys', async () => {
  let got;
  await buildLocaleResponse(json({ a: 'один', n: { b: 'два' } }), { a: 'один-uk' }, (k) => { got = k; });
  assert.deepEqual(got, ['n.b']);
});
