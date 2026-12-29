// node art/optimize.mjs in.glb out.glb : WebP textures and Meshopt compression
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, textureCompress, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer'; import sharp from 'sharp'; import fs from 'node:fs';
const [i, o] = process.argv.slice(2); await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const d = await io.read(i);
await d.transform(dedup(), prune({ keepAttributes: true, keepLeaves: true, keepExtras: true }), textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 82, resize: [1024, 1024] }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizeTexcoord: 14 }));
await io.write(o, d); console.log(o, (fs.statSync(o).size / 1e6).toFixed(2) + ' MB');
