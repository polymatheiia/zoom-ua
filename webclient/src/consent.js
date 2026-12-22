// The cookie banner and its settings panel (OneTrust) load their Russian text from one JSON file.
export const CONSENT_URL = /^https:\/\/cdn\.cookielaw\.org\/consent\/[\w-]+\/[\w-]+\/ru\.json(\?.*)?$/;

const CYRILLIC = /[А-Яа-яЁё]/;
// Technical text about each single cookie, shown only in the expanded cookie list: left in Russian.
const PER_COOKIE = new Set(['description', 'thirdPartyDescription']);
const fixedParts = (s) => (s.match(/<[^>]+>|\[[A-Z_]+\]/g) ?? []).sort().join('|');

export function translateConsent(data, map) {
  const missing = new Set();
  const walk = (node, key) => {
    if (Array.isArray(node)) return node.map((v) => walk(v, key));
    if (node !== null && typeof node === 'object') {
      return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, walk(v, k)]));
    }
    if (typeof node !== 'string' || !CYRILLIC.test(node) || PER_COOKIE.has(key)) return node;
    const t = Object.hasOwn(map, node) ? map[node] : '';
    if (typeof t === 'string' && t !== '' && fixedParts(t) === fixedParts(node)) return t;
    missing.add(node);
    return node;
  };
  return { data: walk(data, ''), missing: [...missing] };
}

export async function buildConsentResponse(original, map, onMissing) {
  if (original.status !== 200) return original;
  let source;
  try { source = await original.clone().json(); } catch { return original; }
  const { data, missing } = translateConsent(source, map);
  onMissing(missing);
  const headers = new Headers(original.headers);
  headers.delete('content-length');
  headers.delete('content-encoding');
  headers.set('content-type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(data), { status: 200, headers });
}
