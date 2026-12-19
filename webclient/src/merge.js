const PLACEHOLDER = /\$\{[^}]*\}|\{\{[^}]*\}\}|\{\d+\}|%[sd]|<\/?[a-zA-Z][^>]*>/g;

export function placeholders(s) {
  return (s.match(PLACEHOLDER) ?? []).sort();
}

const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

export function mergeLocale(zoomRu, uk) {
  const missing = [];
  const walk = (node, path) => {
    if (typeof node === 'string') {
      const t = uk[path];
      if (typeof t === 'string' && t !== '' && same(placeholders(t), placeholders(node))) return t;
      missing.push(path);
      return node;
    }
    if (Array.isArray(node)) return node.map((v, i) => walk(v, path ? `${path}.${i}` : String(i)));
    if (node && typeof node === 'object') {
      return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, walk(v, path ? `${path}.${k}` : k)]));
    }
    return node;
  };
  return { merged: walk(zoomRu, ''), missing };
}
