// Text that Zoom renders on the server, in the HTML itself: the tab title and the hidden
// "skip to content" / accessibility links at the top of every portal page.
export const PAGE_URL = /^https:\/\/(?:[\w-]+\.)*zoom\.(?:us|com)\//;

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Replaces an element's text only when it is exactly a key of the map: >text<
// A space in the key also matches a non-breaking space (Zoom's titles have one before the |).
export function translatePage(html, map) {
  let out = html;
  for (const [ru, uk] of Object.entries(map)) {
    if (typeof uk !== 'string' || uk === '' || /[<>&]/.test(uk)) continue;
    out = out.replace(new RegExp(`>${escape(ru).replaceAll(' ', '[ \\u00a0]')}<`, 'g'), () => `>${uk}<`);
  }
  return out;
}

export async function buildPageResponse(original, url, map) {
  if (original.status !== 200 || !PAGE_URL.test(url)) return original;
  if (!/^text\/html\b/i.test(original.headers.get('content-type') ?? '')) return original;
  let text;
  try { text = await original.clone().text(); } catch { return original; }
  const html = translatePage(text, map);
  if (html === text) return original;
  const headers = new Headers(original.headers);
  headers.delete('content-length');
  headers.delete('content-encoding');
  headers.set('content-type', 'text/html; charset=utf-8');
  return new Response(html, { status: 200, headers });
}
