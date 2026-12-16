#!/usr/bin/env node
/**
 * Measure exact real-browser single-threaded onnxruntime-web WASM latency (matching iOS Safari / GitHub Pages)
 * for all exported custom YOLO ONNX variants.
 */
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '/Users/leodreyfusschmidt/Desktop/Repos/laser/mobile/node_modules/@playwright/test/index.mjs';

const REPO = '/Users/leodreyfusschmidt/Desktop/Repos/laser';
const summaryPath = process.argv[2];
const outPath = process.argv[3];
if (!summaryPath || !outPath) {
  console.error('Usage: node tools/yolo_bench_browser.mjs <export_summary.json> <out.json>');
  process.exit(1);
}

const meta = JSON.parse(await fs.readFile(summaryPath, 'utf8'));
const exportDir = path.dirname(summaryPath);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.onnx': 'application/octet-stream',
};

const HTML = `<!doctype html><html><body><script type="module">
import * as ort from '/public/ort/ort.wasm.min.mjs';
ort.env.wasm.wasmPaths = '/public/ort/';
ort.env.wasm.numThreads = 1;

window.benchModel = async (url, imgsz, runs = 15) => {
  const resp = await fetch(url);
  const buf = await resp.arrayBuffer();
  const tSess = performance.now();
  const session = await ort.InferenceSession.create(new Uint8Array(buf), {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  });
  const loadMs = Math.round((performance.now() - tSess) * 10) / 10;
  const inputName = session.inputNames[0];
  const arr = new Float32Array(1 * 3 * imgsz * imgsz);
  for (let i = 0; i < arr.length; i += 89) arr[i] = 0.5;
  const tensor = new ort.Tensor('float32', arr, [1, 3, imgsz, imgsz]);

  for (let i = 0; i < 3; i++) {
    const o = await session.run({ [inputName]: tensor });
    Object.values(o).forEach((t) => t.dispose?.());
  }
  const times = [];
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    const o = await session.run({ [inputName]: tensor });
    times.push(performance.now() - t0);
    Object.values(o).forEach((t) => t.dispose?.());
  }
  await session.release?.();
  times.sort((a, b) => a - b);
  return {
    bytes: buf.byteLength,
    loadMs,
    medianMs: Math.round(times[Math.floor(times.length / 2)] * 10) / 10,
    p95Ms: Math.round(times[Math.min(times.length - 1, Math.floor(times.length * 0.95))] * 10) / 10,
  };
};
</script></body></html>`;

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url || '/', 'http://127.0.0.1');
  if (u.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(HTML);
    return;
  }
  let fp = null;
  if (u.pathname.startsWith('/public/')) {
    fp = path.join(REPO, 'mobile/public', u.pathname.slice('/public/'.length));
  } else if (u.pathname.startsWith('/exports/')) {
    fp = path.join(exportDir, u.pathname.slice('/exports/'.length));
  }
  if (!fp) { res.writeHead(404); res.end(); return; }
  try {
    const data = await fs.readFile(fp);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404); res.end();
  }
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(baseUrl);
await page.waitForFunction(() => typeof window.benchModel === 'function');

const results = [];
for (const exp of meta.exports) {
  for (const key of ['fp32_path', 'fp16_path', 'int8_dyn_path', 'int8_qdq_path']) {
    const p = exp[key];
    if (!p) continue;
    const base = path.basename(p);
    try {
      const r = await page.evaluate(
        ({ url, imgsz }) => window.benchModel(url, imgsz, 15),
        { url: `/exports/${base}`, imgsz: exp.imgsz }
      );
      results.push({ model: base, imgsz: exp.imgsz, ...r });
      console.log(
        `WASM ${base.padEnd(36)} | ${(r.bytes / 1e6).toFixed(2).padStart(5)} MB | load=${r.loadMs}ms | median=${r.medianMs}ms | p95=${r.p95Ms}ms`
      );
    } catch (err) {
      console.error(`WASM FAIL ${base}:`, err.message);
      results.push({ model: base, imgsz: exp.imgsz, error: err.message });
    }
  }
}

await fs.writeFile(outPath, JSON.stringify({ run: meta.name, results }, null, 2));
await browser.close();
server.close();
