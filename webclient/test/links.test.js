import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toWebClientUrl } from '../src/links.js';

const ID = '98963682420';

test('converts /j/ID?pwd= on zoom.us', () => {
  assert.equal(toWebClientUrl(`https://zoom.us/j/${ID}?pwd=abc.1`), `https://zoom.us/wc/join/${ID}?pwd=abc.1`);
});

test('keeps regional host us05web.zoom.us', () => {
  assert.equal(toWebClientUrl(`https://us05web.zoom.us/j/${ID}?pwd=abc`), `https://us05web.zoom.us/wc/join/${ID}?pwd=abc`);
});

test('keeps vanity subdomain', () => {
  assert.equal(toWebClientUrl(`https://uw-edu-pl.zoom.us/j/${ID}?pwd=abc`), `https://uw-edu-pl.zoom.us/wc/join/${ID}?pwd=abc`);
});

test('accepts an existing /wc/join/ID link', () => {
  assert.equal(toWebClientUrl(`https://zoom.us/wc/join/${ID}?pwd=abc`), `https://zoom.us/wc/join/${ID}?pwd=abc`);
});

test('converts zoommtg://zoom.us/join?confno=ID&pwd=', () => {
  assert.equal(toWebClientUrl(`zoommtg://zoom.us/join?confno=${ID}&pwd=abc`), `https://zoom.us/wc/join/${ID}?pwd=abc`);
});

test('normalizes an id with spaces to digits', () => {
  assert.equal(toWebClientUrl('zoommtg://zoom.us/join?confno=989%206368%202420&pwd=abc'), 'https://zoom.us/wc/join/98963682420?pwd=abc');
});

test('omits pwd when the link has none', () => {
  assert.equal(toWebClientUrl(`https://zoom.us/j/${ID}`), `https://zoom.us/wc/join/${ID}`);
});

test('drops query parameters other than pwd', () => {
  assert.equal(toWebClientUrl(`https://zoom.us/j/${ID}?pwd=abc&from=addon&uname=x`), `https://zoom.us/wc/join/${ID}?pwd=abc`);
});

test('rejects non-Zoom hosts, including lookalikes', () => {
  assert.equal(toWebClientUrl(`https://evil.com/j/${ID}?pwd=abc`), null);
  assert.equal(toWebClientUrl(`https://zoom.us.evil.com/j/${ID}`), null);
  assert.equal(toWebClientUrl(`https://notzoom.us/j/${ID}`), null);
});

test('rejects other schemes and junk', () => {
  for (const s of ['javascript:alert(1)', 'file:///etc/passwd', 'http://zoom.us/j/' + ID, '', 'hello', `zoommtg://evil.com/join?confno=${ID}`]) {
    assert.equal(toWebClientUrl(s), null, s);
  }
});

test('rejects Zoom pages that are not meetings', () => {
  assert.equal(toWebClientUrl('https://zoom.us/pricing'), null);
  assert.equal(toWebClientUrl('https://zoom.us/j/abc'), null);
});

test('malformed percent-encoding returns null instead of throwing', () => {
  assert.equal(toWebClientUrl('https://zoom.us/j/%E0%A4%A'), null);
});
