import test from 'node:test';
import assert from 'node:assert/strict';
import { vloer, type Gast } from './widgets/iso.ts';

const g = (vmid: number, name: string): Gast => ({ vmid, name, type: 'lxc', status: 'running', mem: vmid, maxmem: 1, cpu: 0, disk: 0, maxdisk: 0, uptime: 0 });
test('elke gast staat precies een keer op de vloer en platen overlappen niet', () => {
  const v = vloer(['docker', 'wiki', 'website', 'hassio', 'emqx', 'adguard', 'iets-nieuws', 'nginx', 'slskd'].map((n, i) => g(100 + i, n)));
  assert.equal(new Set(v.flatMap((x) => x.gasten.map((y) => y.vmid))).size, 9);
  for (const a of v) for (const b of v) if (a !== b) assert.ok(a.x + a.b <= b.x || b.x + b.b <= a.x || a.y + a.d <= b.y || b.y + b.d <= a.y, `${a.groep} raakt ${b.groep}`);
  assert.ok(v.some((x) => x.groep === 'Overig'));
  assert.deepEqual(vloer([]), []);
});
