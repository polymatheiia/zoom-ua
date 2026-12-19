#!/usr/bin/env python3
"""
Build webclient/data/uk.json: Ukrainian strings for Zoom's web client, keyed by
the dot-path of each key in Zoom's ru-RU.json (same scheme as src/merge.js).

1. Fetch Zoom's en-US.json and ru-RU.json (cached under data/src/).
2. Seed from work/winlang/map.json (the Windows translation), matched by Russian text.
3. Translate the rest with `claude -p` in batches (resumable), English as the source.
4. Write data/uk.json and data/uk.todo.json (keys still untranslated).

Usage:
    python3 build_uk_json.py [--version 7.2.10.13179] [--limit N] [--no-translate]
"""

import argparse
import json
import re
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DATA = HERE.parent / 'data'
SRC = DATA / 'src'
PROGRESS = HERE / '.uk_progress.json'
MAP_JSON = ROOT / 'work' / 'winlang' / 'map.json'
LOCALES = 'https://st1.zoom.us/web_client/{version}/locales/{lang}.json'

PLACEHOLDER = re.compile(r'\$\{[^}]*\}|\{\{[^}]*\}\}|\{\d+\}|%[sd]|</?[a-zA-Z][^>]*>')
BATCH = 40


def placeholders(s):
    return sorted(PLACEHOLDER.findall(s))


def check_placeholders(src, tr):
    return placeholders(src) == placeholders(tr)


def flatten(obj, prefix=''):
    out = {}
    if isinstance(obj, str):
        out[prefix] = obj
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            out.update(flatten(v, f'{prefix}.{i}' if prefix else str(i)))
    elif isinstance(obj, dict):
        for k, v in obj.items():
            out.update(flatten(v, f'{prefix}.{k}' if prefix else k))
    return out


def norm(s):
    return re.sub(r'\s+', ' ', s).strip()


def seed_from_map(ru_flat, map_json):
    by_ru = {}
    for v in map_json.values():
        if v.get('status') in ('mapped', 'translated') and v.get('uk') and v.get('ru'):
            by_ru.setdefault(norm(v['ru']), v['uk'])
    out = {}
    for key, ru in ru_flat.items():
        uk = by_ru.get(norm(ru))
        if uk and check_placeholders(ru, uk):
            out[key] = uk
    return out


def fetch(version, lang):
    SRC.mkdir(parents=True, exist_ok=True)
    f = SRC / f'{version}-{lang}.json'
    if not f.exists():
        req = urllib.request.Request(LOCALES.format(version=version, lang=lang),
                                     headers={'Referer': 'https://app.zoom.us/', 'User-Agent': 'Mozilla/5.0'})
        f.write_bytes(urllib.request.urlopen(req, timeout=60).read())
    return json.loads(f.read_text(encoding='utf-8'))


def system_prompt():
    sys.path.insert(0, str(ROOT))
    from translate_new import SYSTEM_PROMPT  # same glossary and register as the desktop translation
    return SYSTEM_PROMPT + (
        '\n\nWEB CLIENT EXTRA: strings may contain i18n placeholders such as {{name}}, {{count}}, {0}, '
        'and HTML tags; keep every one exactly as in the source. Input items are {"id","EN","RU"}.')


def translate_batch(batch, en_flat, ru_flat, prompt_sys, model):
    items = [{'id': i, 'EN': en_flat.get(k, ''), 'RU': ru_flat[k]} for i, k in batch]
    prompt = ('Translate these Zoom web client UI strings to Ukrainian. EN is the source, RU is a reference. '
              'Return ONLY a JSON array [{"id":N,"uk":"..."}].\n\n' + json.dumps(items, ensure_ascii=False))
    r = subprocess.run(['claude', '-p', '--model', model, '--system-prompt', prompt_sys],
                       input=prompt, capture_output=True, text=True, timeout=240)
    text = re.sub(r'\s*```$', '', re.sub(r'^```(?:json)?\s*', '', r.stdout.strip()))
    return {x['id']: x['uk'] for x in json.loads(text)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--version', default='7.2.10.13179')
    ap.add_argument('--limit', type=int, default=0)
    ap.add_argument('--model', default='haiku')
    ap.add_argument('--no-translate', action='store_true')
    a = ap.parse_args()

    en_flat = flatten(fetch(a.version, 'en-US'))
    ru_flat = flatten(fetch(a.version, 'ru-RU'))
    uk = seed_from_map(ru_flat, json.loads(MAP_JSON.read_text(encoding='utf-8')))
    print(f'keys {len(ru_flat)}; seeded from Windows map: {len(uk)}')

    # strings with no letters (numbers, symbols) need no translation
    for k, v in ru_flat.items():
        if k not in uk and not re.search(r'[A-Za-zА-Яа-яЇїІіЄєҐґ]', PLACEHOLDER.sub('', v)):
            uk[k] = v

    progress = json.loads(PROGRESS.read_text()) if PROGRESS.exists() else {}
    for k, v in progress.items():
        if k in ru_flat and k not in uk and check_placeholders(ru_flat[k], v):
            uk[k] = v

    todo = [k for k in ru_flat if k not in uk]
    if a.limit:
        todo = todo[:a.limit]
    print(f'to translate: {len(todo)}')
    if todo and not a.no_translate:
        prompt_sys = system_prompt()
        for n in range(0, len(todo), BATCH):
            batch = list(enumerate(todo[n:n + BATCH], start=n))
            for attempt in range(3):
                try:
                    res = translate_batch(batch, en_flat, ru_flat, prompt_sys, a.model)
                    ok = 0
                    for i, k in batch:
                        v = res.get(i)
                        if isinstance(v, str) and v and check_placeholders(ru_flat[k], v):
                            uk[k] = progress[k] = v
                            ok += 1
                    print(f'  batch {n // BATCH + 1}/{(len(todo) + BATCH - 1) // BATCH}: {ok}/{len(batch)} ok', flush=True)
                    break
                except Exception as e:  # retry whole batch
                    print(f'  batch error ({e}); retry {attempt + 1}/3', flush=True)
                    time.sleep(10 * (attempt + 1))
            PROGRESS.write_text(json.dumps(progress, ensure_ascii=False))
            time.sleep(2)

    DATA.mkdir(exist_ok=True)
    (DATA / 'uk.json').write_text(json.dumps(dict(sorted(uk.items())), ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    left = sorted(k for k in ru_flat if k not in uk)
    (DATA / 'uk.todo.json').write_text(json.dumps(left, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(f'uk.json: {len(uk)} keys; still untranslated: {len(left)}')


if __name__ == '__main__':
    main()
