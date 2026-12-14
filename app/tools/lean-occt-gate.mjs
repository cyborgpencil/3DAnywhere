// Loads the committed lean OCCT build and checks a STEP round trip.
// Run from app/: node tools/lean-occt-gate.mjs
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { importSTEP, makeBaseBox, measureVolume, setOC } from 'replicad';

const jsUrl = new URL('../public/lean-occt/replicad_single.js', import.meta.url);
const wasmUrl = new URL('../public/lean-occt/replicad_single.wasm', import.meta.url);
const wasmBytes = readFileSync(wasmUrl).byteLength;
const init = (await import(jsUrl.href)).default;

const started = performance.now();
const oc = await init({ locateFile: () => wasmUrl.pathname });
const initMs = performance.now() - started;
setOC(oc);

const box = makeBaseBox(10, 20, 30);
const originalVolumeMm3 = measureVolume(box);
const stepBlob = box.blobSTEP();
const imported = await importSTEP(stepBlob);
try {
  const importedVolumeMm3 = measureVolume(imported.asShape3D());
  const relativeDifference =
    Math.abs(importedVolumeMm3 - originalVolumeMm3) / Math.max(Math.abs(originalVolumeMm3), 1e-12);
  process.stdout.write(
    `${JSON.stringify({
      wasmBytes,
      initMs: Math.round(initMs * 10) / 10,
      originalVolumeMm3,
      importedVolumeMm3,
      relativeDifference,
      stepByteSize: stepBlob.size,
    })}\n`,
  );
  if (relativeDifference > 1e-3) process.exitCode = 1;
} finally {
  imported.delete();
  box.delete();
}
