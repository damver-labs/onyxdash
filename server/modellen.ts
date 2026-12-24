// Eigen 3D-modellen (.glb) voor auto, printer en NAS. Ze staan in de gegevensmap en zijn alleen na inloggen op te halen.
import { createReadStream, createWriteStream, mkdirSync, statSync } from 'node:fs';
import { open, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { FastifyInstance } from 'fastify';

export const SOORTEN = ['auto', 'printer', 'nas'];
const MAX = 100 * 1024 * 1024;
class Fout extends Error {}

// Een .glb begint met "glTF", versie 2 en zijn eigen lengte. Klopt dat niet, dan is het een ander bestand of een halve upload.
async function controleer(pad: string) {
  const f = await open(pad), kop = Buffer.alloc(12);
  try {
    const { bytesRead } = await f.read(kop, 0, 12, 0);
    if (bytesRead < 12 || kop.toString('latin1', 0, 4) !== 'glTF' || kop.readUInt32LE(4) !== 2) throw new Fout('Dit is geen .glb-bestand. Kies een 3D-model in het formaat GLB.');
    if (kop.readUInt32LE(8) !== (await f.stat()).size) throw new Fout('Het bestand is niet compleet. Probeer het opnieuw.');
  } finally { await f.close(); }
}

export function registerModellen(app: FastifyInstance, data: string) {
  const map = join(data, 'modellen'), pad = (s: string) => join(map, `${s}.glb`);
  mkdirSync(map, { recursive: true });
  const info = (s: string) => { try { const i = statSync(pad(s)); return { versie: Math.round(i.mtimeMs), grootte: i.size }; } catch { return null; } };

  app.get('/api/modellen', async () => Object.fromEntries(SOORTEN.map((s) => [s, info(s)])));
  app.register(async (f) => {
    f.addContentTypeParser('model/gltf-binary', (_r, stroom, klaar) => klaar(null, stroom));
    f.addHook('preHandler', async (r, reply) => {
      if (!SOORTEN.includes((r.params as { soort: string }).soort)) return reply.code(404).send({ error: 'Onbekend soort model' });
    });
    f.get<{ Params: { soort: string } }>('/api/modellen/:soort', async (r, reply) => {
      if (!info(r.params.soort)) return reply.code(404).send({ error: 'Nog geen eigen model' });
      return reply.header('content-type', 'model/gltf-binary').header('cache-control', 'private, max-age=31536000, immutable').send(createReadStream(pad(r.params.soort)));
    });
    f.put<{ Params: { soort: string } }>('/api/modellen/:soort', async (r, reply) => {
      if (typeof (r.body as NodeJS.ReadableStream | null)?.pipe !== 'function') return reply.code(415).send({ error: 'Kies een 3D-model in het formaat GLB.' });
      const tijdelijk = join(map, `${randomUUID()}.deel`);
      let n = 0;
      const teller = new Transform({ transform(stuk, _e, door) { n += stuk.length; door(n > MAX ? new Fout('Het model is te groot. Het maximum is 100 MB.') : null, stuk); } });
      try {
        await pipeline(r.body as NodeJS.ReadableStream, teller, createWriteStream(tijdelijk));
        await controleer(tijdelijk);
        await rename(tijdelijk, pad(r.params.soort));
      } catch (e) {
        await rm(tijdelijk, { force: true });
        if (e instanceof Fout) return reply.code(400).send({ error: e.message });
        throw e;
      }
      return info(r.params.soort);
    });
    f.delete<{ Params: { soort: string } }>('/api/modellen/:soort', async (r) => { await rm(pad(r.params.soort), { force: true }); return { ok: true }; });
  });
}
