import { placeholders } from './merge.js';

// Portal pages (sign-in, chat, meetings, ...) load their Russian strings as small
// ES modules: https://st1.zoom.us/fe-static/<app>/locales/ru-RU.<hash>.js
export const PORTAL_LOCALE_URL = /^https:\/\/st\d+\.zoom\.us\/fe-static\/([^/]+)\/(?:locales|chunks)\/ru-RU\.[\w-]+\.js(\?.*)?$/;

export const portalApp = (url) => PORTAL_LOCALE_URL.exec(url)?.[1] ?? null;

const ICU = /\{[A-Za-z_]\w*\}|%\d+\$?[sd]?/g;
const ph = (s) => [...placeholders(s), ...(s.match(ICU) ?? [])].sort();
const samePh = (a, b) => { const x = ph(a), y = ph(b); return x.length === y.length && x.every((v, i) => v === y[i]); };

const ID = /[A-Za-z_$][\w$]*/y;
const NUM = /-?\d+(?:\.\d+)?/y;

// Minimal reader for the object literal `{"ru-RU":{a:{b:"text"}}}`. Returns the
// string-value spans [{ path, start, end, value }] or null on anything unexpected.
export function readStrings(src, from) {
  let i = from;
  const out = [];
  const ws = () => { while (/\s/.test(src[i] ?? '')) i++; };
  const str = () => {
    const q = src[i];
    if (q !== '"' && q !== "'" && q !== '`') return null;
    const start = i++;
    let body = '';
    while (i < src.length && src[i] !== q) {
      const c = src[i];
      if (c === '\\') {
        const n = src[i + 1];
        body += n === "'" || n === '`' ? n : c + n;
        i += 2;
        continue;
      }
      if (c === '\n') { if (q !== '`') return null; body += '\\n'; i++; continue; }
      if (q === '`' && c === '$' && src[i + 1] === '{') return null;
      body += c === '"' ? '\\"' : c;
      i++;
    }
    if (i >= src.length) return null;
    i++;
    let value;
    try { value = JSON.parse(`"${body}"`); } catch { return null; }
    return { start, end: i, value };
  };
  const key = () => {
    ws();
    const s = str();
    if (s) return s.value;
    ID.lastIndex = i;
    const m = ID.exec(src);
    if (!m) return null;
    i += m[0].length;
    return m[0];
  };
  const value = (path) => {
    ws();
    const c = src[i];
    if (c === '{') {
      i++;
      ws();
      if (src[i] === '}') { i++; return true; }
      for (;;) {
        const k = key();
        if (k === null) return false;
        ws();
        if (src[i++] !== ':') return false;
        if (!value(path === null ? [k] : [...path, k])) return false;
        ws();
        if (src[i] === ',') { i++; ws(); if (src[i] === '}') { i++; return true; } continue; }
        if (src[i] === '}') { i++; return true; }
        return false;
      }
    }
    if (c === '[') return false;
    if (c === '"' || c === "'" || c === '`') {
      const s = str();
      if (!s) return false;
      out.push({ path: path.join('.'), ...s });
      return true;
    }
    NUM.lastIndex = i;
    const m = NUM.exec(src);
    if (m) { i += m[0].length; return true; }
    return false;
  };
  return value(null) ? out : null;
}

// Zoom's current shape: const e=JSON.parse(`{...json...}`);export{e as default};
const JSON_MODULE = /^(\s*(?:const|var|let)\s+[\w$]+\s*=\s*JSON\.parse\(`)([^`]*)(`\)[\s\S]*)$/;

// Template-literal body -> string. Only \\, \` and \$ escapes are understood; anything else is refused.
function cookTemplate(body) {
  let bad = false;
  const out = body.replace(/\\([\s\S])|\$\{/g, (m, c) => {
    if (c === '\\' || c === '`' || c === '$') return c;
    bad = true;
    return m;
  });
  return bad ? null : out;
}
const rawTemplate = (s) => s.replace(/[\\`]/g, '\\$&').replace(/\$\{/g, '\\${');

function transformJsonModule(m, uk, app) {
  const cooked = cookTemplate(m[2]);
  if (cooked === null) return null;
  let data;
  try { data = JSON.parse(cooked); } catch { return null; }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) return null;
  const root = /^ru-RU\./;
  const seen = {};
  const missing = [];
  const walk = (node, path) => {
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      const p = path ? `${path}.${k}` : k;
      if (v !== null && typeof v === 'object' && !Array.isArray(v)) { out[k] = walk(v, p); continue; }
      if (typeof v !== 'string') { out[k] = v; continue; }
      const id = `${app}::${p.replace(root, '')}`;
      seen[id] = v;
      const t = uk[id];
      if (typeof t === 'string' && t !== '' && samePh(t, v)) out[k] = t;
      else { out[k] = v; missing.push(id); }
    }
    return out;
  };
  const translated = walk(data, '');
  const changed = JSON.stringify(translated) !== JSON.stringify(data);
  const code = changed ? m[1] + rawTemplate(JSON.stringify(translated)) + m[3] : null;
  return { code: code ?? m[1] + m[2] + m[3], seen, missing };
}

export function transformModule(src, uk, app) {
  const j = JSON_MODULE.exec(src);
  if (j) return transformJsonModule(j, uk, app);
  const m = /^\s*(?:const|var|let)\s+[\w$]+\s*=\s*(?=\{)/.exec(src);
  if (!m) return null;
  const spans = readStrings(src, m[0].length);
  if (!spans) return null;
  const root = /^"?ru-RU"?\./;
  const seen = {};
  const missing = [];
  let out = '';
  let last = m[0].length;
  out += src.slice(0, last);
  for (const s of spans) {
    const path = s.path.replace(root, '');
    const id = `${app}::${path}`;
    seen[id] = s.value;
    const t = uk[id];
    out += src.slice(last, s.start);
    if (typeof t === 'string' && t !== '' && samePh(t, s.value)) out += JSON.stringify(t);
    else { out += src.slice(s.start, s.end); missing.push(id); }
    last = s.end;
  }
  out += src.slice(last);
  return { code: out, seen, missing };
}

export async function buildPortalResponse(original, url, uk, onSeen) {
  const app = portalApp(url);
  if (original.status !== 200 || !app) return original;
  let text;
  try { text = await original.clone().text(); } catch { return original; }
  const r = transformModule(text, uk, app);
  if (!r) return original;
  onSeen(r.seen, r.missing);
  const headers = new Headers(original.headers);
  headers.delete('content-length');
  headers.delete('content-encoding');
  headers.set('content-type', 'text/javascript; charset=utf-8');
  return new Response(r.code, { status: 200, headers });
}

// Russian text hardcoded in Zoom's shared JS bundles (fe-static/<app>/js/*.js), such as the captcha
// policy line. Matched by the literal's own text, so a new bundle hash does not matter.
export const BUNDLE_URL = /^https:\/\/st\d+\.zoom\.us\/fe-static\/([^/]+)\/js\/[\w.-]+\.js(\?.*)?$/;

const CYRILLIC = /[А-Яа-яЁё]/;
const LITERAL = /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g;
const tags = (s) => (s.match(/<[^>]+>/g) ?? []).sort().join('|');
const safeInside = (value, q) => !value.includes(q) && !value.includes('\n') && /^(?:[^\\]|\\xa0)*$/.test(value);

export function transformBundle(src, map) {
  let code = src;
  const done = new Set();
  for (const [ru, uk] of Object.entries(map)) {
    if (typeof uk !== 'string' || uk === '' || !samePh(uk, ru) || tags(uk) !== tags(ru)) continue;
    for (const q of ['"', "'", '`']) {
      if (!safeInside(uk, q)) continue;
      const needle = q + ru + q;
      if (code.includes(needle)) { code = code.split(needle).join(q + uk + q); done.add(ru); }
    }
  }
  const missing = new Set();
  for (const m of src.matchAll(LITERAL)) {
    const body = m[1] ?? m[2] ?? m[3] ?? '';
    if (CYRILLIC.test(body) && !done.has(body)) missing.add(body);
  }
  return { code, missing: [...missing] };
}

// Zoom lowercases some texts (the sign-in heading and button) and then capitalizes the first \w,
// which in JS is Latin only, so Cyrillic stayed lowercase: "вхід".
const CAPITALIZE = '.toLowerCase().replace(/(\\b\\w)/,';
const CAPITALIZE_ANY = '.toLowerCase().replace(/(\\p{L})/u,';

export async function buildBundleResponse(original, url, map, onMissing) {
  if (original.status !== 200 || !BUNDLE_URL.test(url)) return original;
  let text;
  try { text = await original.clone().text(); } catch { return original; }
  // A few texts are hardcoded in English in files with no Russian at all.
  const english = Object.keys(map).some((k) => !CYRILLIC.test(k) && text.includes(k));
  const capitalize = text.includes(CAPITALIZE);
  if (!CYRILLIC.test(text) && !english && !capitalize) return original;
  const r = transformBundle(text, map);
  if (capitalize) r.code = r.code.replaceAll(CAPITALIZE, CAPITALIZE_ANY);
  onMissing(r.missing);
  if (r.code === text) return original;
  const headers = new Headers(original.headers);
  headers.delete('content-length');
  headers.delete('content-encoding');
  headers.set('content-type', 'text/javascript; charset=utf-8');
  return new Response(r.code, { status: 200, headers });
}
