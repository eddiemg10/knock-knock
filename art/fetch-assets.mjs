// Downloads the CC0 source models (Poly Haven, repackaged by the npm package fitout-assets)
// and unpacks them to art/.cache/raw as plain GLB files that Blender can read.
// Usage: node art/fetch-assets.mjs   (needs the devDependencies in art/package.json)
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dequantize, textureCompress } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer'; import sharp from 'sharp';
const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, 'node_modules/fitout-assets/models'), out = path.join(here, '.cache/raw');
fs.mkdirSync(out, { recursive: true });
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
await Promise.all(fs.readdirSync(src).filter(f => f.endsWith('.js') && !f.includes('-lite')).map(async f => {
  const b64 = (await import(pathToFileURL(path.join(src, f)))).default.replace(/^data:[^,]*,/, '');
  const doc = await io.readBinary(new Uint8Array(Buffer.from(b64, 'base64')));
  await doc.transform(dequantize(), textureCompress({ encoder: sharp, targetFormat: 'png' }));
  for (const e of doc.getRoot().listExtensionsUsed()) if (/meshopt|webp|quant/i.test(e.extensionName)) e.dispose();
  await io.write(path.join(out, f.replace('.js', '.glb')), doc);
}));
console.log('unpacked to', out);
