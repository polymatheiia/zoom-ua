import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAGE_URL, translatePage, buildPageResponse } from '../src/page.js';

const HTML = '<title>Войти | Zoom</title><script>x={"a":"Обзор"}</script><a href="/x">Обзор</a>';
const MAP = { 'Войти | Zoom': 'Увійти | Zoom', 'Обзор': 'Огляд' };
const html = (body, init = {}) => new Response(body, { status: 200, headers: { 'content-type': 'text/html;charset=utf-8' }, ...init });

test('page URL pattern matches Zoom hosts only', () => {
  assert.ok(PAGE_URL.test('https://zoom.us/signin'));
  assert.ok(PAGE_URL.test('https://us05web.zoom.us/signup?x=1'));
  assert.ok(!PAGE_URL.test('https://evil.com/zoom.us/signin'));
  assert.ok(!PAGE_URL.test('https://notzoom.us/signin'));
});

test('replaces whole element text only, not text inside scripts', () => {
  assert.equal(translatePage(HTML, MAP), '<title>Увійти | Zoom</title><script>x={"a":"Обзор"}</script><a href="/x">Огляд</a>');
  assert.equal(translatePage('<a>Обзор всего</a>', MAP), '<a>Обзор всего</a>');
});

test('a space in the map also matches the non-breaking space Zoom puts in titles', () => {
  assert.equal(translatePage('<title>Войти\u00a0| Zoom</title>', MAP), '<title>Увійти | Zoom</title>');
});

test('a translation that contains markup is refused', () => {
  assert.equal(translatePage('<a>Обзор</a>', { 'Обзор': '<b>Огляд' }), '<a>Обзор</a>');
});

test('response: translated HTML that keeps every cookie and the security policy', async () => {
  const headers = new Headers({ 'content-type': 'text/html;charset=utf-8', 'content-encoding': 'gzip', 'content-security-policy': "default-src 'self'" });
  headers.append('set-cookie', 'a=1');
  headers.append('set-cookie', 'b=2');
  const res = await buildPageResponse(html(HTML, { headers }), 'https://zoom.us/signin', MAP);
  assert.match(await res.text(), /<title>Увійти \| Zoom</);
  assert.deepEqual(res.headers.getSetCookie(), ['a=1', 'b=2']);
  assert.equal(res.headers.get('content-security-policy'), "default-src 'self'");
  assert.equal(res.headers.get('content-encoding'), null);
});

test('response: original when there is nothing to translate, or it is not a Zoom HTML page', async () => {
  const plain = html('<p>hi</p>');
  assert.equal(await buildPageResponse(plain, 'https://zoom.us/signin', MAP), plain);
  const other = html(HTML);
  assert.equal(await buildPageResponse(other, 'https://evil.com/', MAP), other);
  const json = new Response(HTML, { status: 200, headers: { 'content-type': 'application/json' } });
  assert.equal(await buildPageResponse(json, 'https://zoom.us/x', MAP), json);
  const nf = html(HTML, { status: 404, headers: { 'content-type': 'text/html' } });
  assert.equal(await buildPageResponse(nf, 'https://zoom.us/x', MAP), nf);
});
