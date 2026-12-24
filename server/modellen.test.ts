import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify from 'fastify';
import { registerModellen } from './modellen.ts';

test('eigen 3D-model: alleen een compleet .glb komt erin, en het is weer weg te halen', async () => {
  const data = mkdtempSync(join(tmpdir(), 'onyx-')), app = Fastify();
  registerModellen(app, data);
  const glb = Buffer.alloc(40); glb.write('glTF'); glb.writeUInt32LE(2, 4); glb.writeUInt32LE(40, 8);
  const zet = (soort: string, payload: Buffer) => app.inject({ method: 'PUT', url: `/api/modellen/${soort}`, headers: { 'content-type': 'model/gltf-binary' }, payload });
  assert.equal((await zet('auto', Buffer.from('<html>geen model</html>'))).statusCode, 400);
  assert.equal((await zet('auto', glb.subarray(0, 30))).statusCode, 400);
  assert.equal((await zet('..%2Fsecret', glb)).statusCode, 404);
  assert.equal((await app.inject({ method: 'PUT', url: '/api/modellen/auto', headers: { 'content-type': 'text/plain' }, payload: 'x' })).statusCode, 415);
  assert.deepEqual(readdirSync(join(data, 'modellen')), []);
  assert.equal((await zet('auto', glb)).json().grootte, 40);
  assert.deepEqual((await app.inject('/api/modellen/auto')).rawPayload, glb);
  const lijst = (await app.inject('/api/modellen')).json(); assert.ok(lijst.auto.versie); assert.equal(lijst.nas, null);
  await app.inject({ method: 'DELETE', url: '/api/modellen/auto' });
  assert.equal((await app.inject('/api/modellen/auto')).statusCode, 404);
  await app.close();
});
