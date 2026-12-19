import { mergeLocale } from './merge.js';

export const LOCALE_URL = /^https:\/\/st\d+\.zoom\.us\/web_client\/[^/]+\/locales\/ru-RU\.json(\?.*)?$/;

export async function buildLocaleResponse(original, uk, onMissing) {
  if (original.status !== 200) return original;
  let data;
  try {
    data = await original.clone().json();
  } catch {
    return original;
  }
  const { merged, missing } = mergeLocale(data, uk);
  onMissing(missing);
  const headers = new Headers(original.headers);
  headers.delete('content-length');
  headers.delete('content-encoding');
  headers.set('content-type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(merged), { status: 200, headers });
}
