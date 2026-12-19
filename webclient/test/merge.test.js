import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeLocale, placeholders } from '../src/merge.js';

test('placeholders lists {{x}}, {n}, %s, %d and tags, sorted', () => {
  assert.deepEqual(placeholders('Hi {{name}}, <b>{0}</b> %s %d'), ['%d', '%s', '<b>', '</b>', '{0}', '{{name}}'].sort());
});

test('uses uk when placeholders match', () => {
  const { merged, missing } = mergeLocale({ a: { b: 'Привет, {{name}}' } }, { 'a.b': 'Привіт, {{name}}' });
  assert.equal(merged.a.b, 'Привіт, {{name}}');
  assert.deepEqual(missing, []);
});

test('falls back to ru when uk drops {{name}}', () => {
  const { merged, missing } = mergeLocale({ a: 'Привет, {{name}}' }, { a: 'Привіт' });
  assert.equal(merged.a, 'Привет, {{name}}');
  assert.deepEqual(missing, ['a']);
});

test('keeps non-string values and nesting (arrays, numbers, null)', () => {
  const ru = { n: 5, z: null, t: true, arr: ['один', 2, { k: 'два' }], o: { p: 'x' } };
  const { merged } = mergeLocale(ru, { 'arr.0': 'один-uk', 'o.p': 'x-uk' });
  assert.deepEqual(merged, { n: 5, z: null, t: true, arr: ['один-uk', 2, { k: 'два' }], o: { p: 'x-uk' } });
});

test('lists keys with no uk entry in missing', () => {
  const { missing } = mergeLocale({ a: 'один', b: { c: 'два' } }, { a: 'один-uk' });
  assert.deepEqual(missing, ['b.c']);
});

test('does not mutate its input', () => {
  const ru = { a: { b: 'один' } };
  const copy = structuredClone(ru);
  mergeLocale(ru, { 'a.b': 'один-uk' });
  assert.deepEqual(ru, copy);
});

test('falls back to ru when uk renames ${userName}', () => {
  const { merged, missing } = mergeLocale({ a: 'Вы добавили ${userName}' }, { a: 'Ви додали ${name}' });
  assert.equal(merged.a, 'Вы добавили ${userName}');
  assert.deepEqual(missing, ['a']);
});
