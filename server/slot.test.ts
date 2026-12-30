// Zonder inlog mag geen enkele schrijfwijze van een /api-adres gegevens geven.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { get } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 39417;
const haal = (path: string) => new Promise<{ code: number; json: boolean }>((ok, mis) => {
  get({ host: '127.0.0.1', port: PORT, path }, (r) => { r.resume(); ok({ code: r.statusCode!, json: /json/.test(r.headers['content-type'] ?? '') }); }).on('error', mis);
});

test('api zonder inlog blijft dicht, hoe je het adres ook schrijft', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'slot-'));
  const p = spawn(process.execPath, [join(import.meta.dirname, 'index.ts')], { env: { ...process.env, PORT: String(PORT), DATA_DIR: dir }, stdio: 'ignore' });
  try {
    for (let i = 0; ; i++) {
      try { assert.equal((await haal('/api/health')).code, 200); break; } catch (e) { if (i > 60) throw e; await new Promise((r) => setTimeout(r, 150)); }
    }
    assert.equal((await haal('/api/auth/state')).code, 200);
    for (const u of ['/api/layout', '/%61pi/layout', '/a%70i/layout?x=1', '/api/%6cayout', '/%61pi/integrations', '/%61pi/widget/native', '/api/widget/native/x', '/%61pi/modellen']) assert.equal((await haal(u)).code, 401, u);
    for (const u of ['//api/layout', '/API/layout', '/api%2Flayout', '/;/api/layout']) { const r = await haal(u); assert.ok(r.code >= 400 || !r.json, u); }
  } finally { p.kill(); }
});
