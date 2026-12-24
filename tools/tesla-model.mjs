// Maakt van het Sketchfab-model (29 MB) een lichte webversie voor de Tesla-tegel. Namen en openingsanimaties blijven heel.
//   npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer sharp   (in een losse map)
//   node tesla-model.mjs Tesla_Model_Y_Standard_2025.glb web/public/modellen/modely.glb
// Bron: "Tesla Model Y Standard (2025)" van geyges op Sketchfab, licentie Free Standard.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, resample, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [, , bron, doel] = process.argv;
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(bron), root = doc.getRoot();
for (const m of root.listMeshes()) for (const p of m.listPrimitives()) if (/^Hidden/.test(p.getMaterial()?.getName() ?? '')) p.dispose();
for (const m of root.listMeshes()) if (!m.listPrimitives().length) m.dispose();
await doc.transform(
  dedup(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.55, error: 0.0004 }), resample(), prune({ keepLeaves: false, keepAttributes: true }) /* TEXCOORD_1 is nodig voor de wrap */,
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 82 }),
  meshopt({ encoder: MeshoptEncoder, level: 'high' }),
);
await io.write(doel, doc);
console.log(root.listMeshes().reduce((a, m) => a + m.listPrimitives().reduce((b, p) => b + (p.getIndices()?.getCount() ?? 0) / 3, 0), 0), 'driehoeken');
