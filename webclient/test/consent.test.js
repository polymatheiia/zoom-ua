import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONSENT_URL, translateConsent, buildConsentResponse } from '../src/consent.js';

const URL_RU = 'https://cdn.cookielaw.org/consent/b0bfa2ae-4058-4aef-8632-a5281ce4464a/019bb81b-5811-77c7-a30f-9537d6d23d09/ru.json';

test('URL pattern matches only the Russian OneTrust text file', () => {
  assert.ok(CONSENT_URL.test(URL_RU));
  assert.ok(!CONSENT_URL.test(URL_RU.replace('ru.json', 'en.json')));
  assert.ok(!CONSENT_URL.test(URL_RU.replace('cdn.cookielaw.org', 'evil.com')));
});

test('translates matching text anywhere and leaves other values alone', () => {
  const src = { DomainData: { CloseText: 'Закрыть', Groups: [{ Name: 'Закрыть', Order: 1, On: true, X: null }], Id: 'abc' } };
  const { data, missing } = translateConsent(src, { 'Закрыть': 'Закрити' });
  assert.deepEqual(data, { DomainData: { CloseText: 'Закрити', Groups: [{ Name: 'Закрити', Order: 1, On: true, X: null }], Id: 'abc' } });
  assert.deepEqual(missing, []);
});

test('keeps Russian and reports it when a link or a [TOKEN] would be lost', () => {
  const link = '<a href=https://zoom.us>Да</a>';
  const token = '[VENDOR_NUMBER] партнеры';
  const { data, missing } = translateConsent({ link, token }, { [link]: 'Так', [token]: 'партнери' });
  assert.deepEqual(data, { link, token });
  assert.deepEqual(missing, [link, token]);
});

test('does not report per-cookie descriptions as missing', () => {
  const src = { FirstPartyCookies: [{ description: 'Описание', thirdPartyDescription: 'Описание' }], T: 'Тип' };
  assert.deepEqual(translateConsent(src, {}).missing, ['Тип']);
});

test('response: translated JSON that keeps the CORS header', async () => {
  const res = await buildConsentResponse(new Response('{"a":"Закрыть"}', { status: 200, headers: { 'content-encoding': 'gzip', 'access-control-allow-origin': '*' } }), { 'Закрыть': 'Закрити' }, () => {});
  assert.deepEqual(await res.json(), { a: 'Закрити' });
  assert.equal(res.headers.get('content-encoding'), null);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
});

test('response: original on an error status or a body that is not JSON', async () => {
  for (const r of [new Response('', { status: 404 }), new Response('nope', { status: 200 })]) {
    assert.equal(await buildConsentResponse(r, {}, () => {}), r);
  }
});
