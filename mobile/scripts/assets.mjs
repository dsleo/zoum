import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHash } from 'node:crypto';
const root = process.env.ATLAS_ASSET_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const digest = data => createHash('sha256').update(data).digest('hex');
const read = p => readFile(path.join(root, p));
const json = async p => JSON.parse(await read(p));
async function verify() {
  const required = ['licenses/outfit.txt', 'edge-bundle/all.json', 'edge-bundle/canon.json', 'edge-bundle/fr.json', 'edge-bundle/observable_index.json', 'edge-bundle/stage1_objects.json', 'edge-bundle/experiences.fr.json', 'edge-bundle/stage1_embeddings.json', 'edge-bundle/stage1_embeddings.bin', 'models/efficientdet_lite0_int8.tflite', 'models/mobileclip_s0_vision_fp16.onnx', 'models/models.lock.json', 'mediapipe/vision_wasm_internal.js', 'mediapipe/vision_wasm_internal.wasm', 'ort/ort.wasm.min.mjs', 'ort/ort-wasm-simd-threaded.mjs', 'ort/ort-wasm-simd-threaded.wasm'];
  for (const p of required) { if ((await stat(path.join(root, 'public', p))).size === 0) throw new Error(`Empty runtime asset: ${p}`); }
  const lock = await json('public/models/models.lock.json');
  for (const [p, entry] of Object.entries(lock.assets)) if (digest(await read('public/' + p)) !== entry.sha256) throw new Error(`Model hash mismatch: ${p}`);
  for (const name of ['ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) if (digest(await read('public/ort/' + name)) !== digest(await read('node_modules/onnxruntime-web/dist/' + name))) throw new Error('Stale ONNX runtime: run assets:prepare');
  const meta = await json('public/edge-bundle/stage1_embeddings.json');
  const objects = await read('public/edge-bundle/stage1_objects.json');
  if (meta.manifest_sha256 !== digest(objects)) throw new Error('Embeddings do not match object manifest: run assets:prepare');
  if ((await read('public/edge-bundle/stage1_embeddings.bin')).byteLength !== meta.count * meta.dim * 4) throw new Error('Embedding matrix has incorrect dimensions');
  const { experiences } = await json('public/edge-bundle/experiences.fr.json');
  const graph = await json('public/edge-bundle/all.json');
  if (!experiences.length || experiences.length !== graph.meta.observable_count) throw new Error('Experience coverage incomplete');
  for (const e of experiences) {
    await stat(path.join(root, 'public', e.visual.asset));
    if (!e.flow || Object.keys(e.flow.sharing).length !== 5) throw new Error('Adult-first content is incomplete: rebuild the experience bundle');
  }
  if (process.env.VITE_CONTENT_MODE === 'reviewed') {
    const canon = await json('public/edge-bundle/canon.json');
    const admitted = experiences.filter(e => e.review.status === 'reviewed' && e.review.content_sha256 === e.content_sha256 && e.visual.status === 'reviewed' && (!e.flow.follow_up || e.flow.follow_up.status === 'reviewed') && canon.nodes.some(n => n.id === e.mechanism_id) && JSON.parse(objects).objects.some(c => c.object === e.object && c.recognition_review === 'validated'));
    if (!admitted.length) throw new Error('Reviewed release blocked: no fully reviewed experiences. Demo builds keep the full draft catalog.');
  }
  console.log(`Verified ${experiences.length} experiences and pinned runtime assets.`);
}
async function walk(dir) { const result = []; for (const entry of await readdir(dir, { withFileTypes: true })) { const full = path.join(dir, entry.name); if (entry.isDirectory()) result.push(...await walk(full)); else result.push(full); } return result; }
async function offlineManifest() {
  const base = path.join(root, 'dist');
  const { experiences } = await json('public/edge-bundle/experiences.fr.json');
  const usedOverlays = new Set(experiences.map(e => e.visual.asset));
  const redundantMediaPipe = new Set([
    'mediapipe/vision_wasm_module_internal.js',
    'mediapipe/vision_wasm_module_internal.wasm',
    'mediapipe/vision_wasm_nosimd_internal.js',
    'mediapipe/vision_wasm_nosimd_internal.wasm',
  ]);
  const excludedStage2 = new Set([
    'edge-bundle/stage2_embeddings.bin',
    'edge-bundle/stage2_embeddings.json',
    'edge-bundle/stage2_states.json',
  ]);
  const files = (await walk(base)).filter(p => {
    if (p.endsWith('.map') || p.endsWith('/sw.js') || p.endsWith('/offline-manifest.json')) return false;
    const rel = path.relative(base, p).split(path.sep).join('/');
    if (redundantMediaPipe.has(rel)) return false;
    if (excludedStage2.has(rel)) return false;
    if (/\.(woff|ttf)$/i.test(rel)) return false;
    if (/^overlays\/[^/]+\.svg$/i.test(rel) && !usedOverlays.has(rel)) return false;
    return true;
  }).sort();
  const assets = await Promise.all(files.map(async p => ({ url: p.endsWith('/index.html') ? './' : './' + path.relative(base, p).split(path.sep).join('/'), bytes: (await stat(p)).size, sha256: digest(await readFile(p)) })));
  const revision = digest(JSON.stringify(assets)).slice(0, 20);
  await writeFile(path.join(base, 'offline-manifest.json'), JSON.stringify({ revision, assets }, null, 2));
  console.log(`Offline pack: ${assets.length} files, ${Math.ceil(assets.reduce((n, a) => n + a.bytes, 0) / 1e6)} MB uncompressed.`);
}
try { if (process.argv[2] === 'offline') await offlineManifest(); else await verify(); }
catch (error) { console.error(`${error.message}\nPrepare with: npm run assets:prepare`); process.exitCode = 1; }
