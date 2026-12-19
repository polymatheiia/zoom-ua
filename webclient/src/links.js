const hostOk = (h) => h === 'zoom.us' || h === 'zoom.com' || h.endsWith('.zoom.us') || h.endsWith('.zoom.com');
const cleanId = (s) => {
  const id = (s ?? '').replace(/\s+/g, '');
  return /^\d{9,11}$/.test(id) ? id : null;
};

export function toWebClientUrl(input) {
  let u;
  try {
    u = new URL(String(input).trim());
  } catch {
    return null;
  }
  if (!hostOk(u.hostname.toLowerCase())) return null;

  let id = null;
  if (u.protocol === 'zoommtg:') {
    if (u.pathname !== '/join' && u.pathname !== 'join') return null;
    id = cleanId(u.searchParams.get('confno'));
  } else if (u.protocol === 'https:') {
    const m = u.pathname.match(/^\/(?:j|wc\/join)\/([^/]+)\/?$/);
    if (!m) return null;
    try { id = cleanId(decodeURIComponent(m[1])); } catch { return null; }
  } else {
    return null;
  }
  if (!id) return null;

  const host = u.protocol === 'zoommtg:' ? 'zoom.us' : u.hostname.toLowerCase();
  const pwd = u.searchParams.get('pwd');
  const out = new URL(`https://${host}/wc/join/${id}`);
  if (pwd) out.searchParams.set('pwd', pwd);
  return out.toString();
}
