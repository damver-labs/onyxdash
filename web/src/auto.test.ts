import test from 'node:test';
import assert from 'node:assert/strict';
import { entiteiten, KLEUR, lak, naarStand } from './widgets/auto/stand.ts';

test('lakkleur: eigen keuze, dan de auto, dan grijs', () => {
  assert.equal(lak('ultrared', 'PearlWhiteMultiCoat'), KLEUR.ultrared[1]);
  assert.equal(lak('', 'PearlWhiteMultiCoat'), KLEUR.pearlwhite[1]);
  assert.equal(lak(undefined, 'StealthGray'), KLEUR.stealthgrey[1]);
  assert.equal(lak('', 'iets nieuws'), KLEUR.stealthgrey[1]);
});
test('stand volgt de auto; onbekend is dicht en de lampen uit', () => {
  const leeg = naarStand({});
  assert.ok(Object.values(leeg.open).every((o) => o === false) && !leeg.lampen);
  assert.equal(naarStand({ driver_front_door_open: true }).open.voorlinks, true);
  assert.equal(naarStand({ locked: false }).lampen, true);
});
test('wrap alleen van dit dashboard of via https', () => {
  assert.equal(naarStand({}, '', '/auto/w.png').wrap, '/auto/w.png');
  assert.equal(naarStand({}, '', '//kwaad.nl/w.png').wrap, '');
  assert.equal(naarStand({}, '', 'javascript:x').wrap, '');
});
test('entiteitnaam uit de naam van de auto', () => assert.equal(entiteiten('Model Y').slot, 'lock.model_y_doors'));
