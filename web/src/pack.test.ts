import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pack } from './pack.ts';

test('tegels schuiven omhoog in hun eigen kolom, zonder overlap', () => {
  const out = pack([
    { i: 'a', x: 0, y: 0, w: 8, h: 4 },
    { i: 'b', x: 6, y: 0, w: 6, h: 3 },
    { i: 'c', x: 0, y: 9, w: 4, h: 2 },
    { i: 'd', x: 8, y: 20, w: 4, h: 2 },
  ]);
  const by = Object.fromEntries(out.map((b) => [b.i, b]));
  assert.deepEqual([by.a.x, by.a.y], [0, 0]);
  assert.deepEqual([by.b.x, by.b.y], [6, 4], 'b past niet naast a, dus eronder, in zijn eigen kolom');
  assert.deepEqual([by.c.x, by.c.y], [0, 4], 'c schuift omhoog tot onder a');
  assert.deepEqual([by.d.x, by.d.y], [8, 7], 'd blijft rechts, ook al is links eerder plek');
  for (const p of out) for (const q of out) if (p !== q) {
    const overlap = p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
    assert.ok(!overlap, `${p.i} en ${q.i} overlappen`);
  }
});

test('te brede tegel wordt op 12 kolommen gezet', () => {
  const [b] = pack([{ i: 'x', x: 3, y: 0, w: 20, h: 1 }]);
  assert.deepEqual([b.x, b.w], [0, 12]);
});
