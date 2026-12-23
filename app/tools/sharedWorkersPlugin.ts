import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

export type SharedWorkerEntry = {
  readonly name: string;
  readonly entry: string;
};

const pkgWorker = (relPath: string): string =>
  fileURLToPath(new URL(`../packages/${relPath}`, import.meta.url));

/** ES module workers built inside the main Rolldown graph so vendor/feature chunks are shared instead of duplicated per worker. */
export const SHARED_MODULE_WORKERS: readonly SharedWorkerEntry[] = [
  { name: 'bvhPick.worker', entry: pkgWorker('render/src/scene/bvhPick.worker.ts') },
  { name: 'camEngine.worker', entry: pkgWorker('features/cam-mode/src/camEngine.worker.ts') },
  { name: 'camSimGpu.worker', entry: pkgWorker('features/cam-mode/src/camSimGpu.worker.ts') },
  {
    name: 'planegcsSolver.worker',
    entry: pkgWorker('sketch/src/solver/planegcs-worker/planegcsSolver.worker.ts'),
  },
  { name: 'scanEngine.worker', entry: pkgWorker('features/scan-mode/src/scanEngine.worker.ts') },
  {
    name: 'markerDetect.worker',
    entry: pkgWorker('features/photo-calibration/src/markerWorker.ts'),
  },
  {
    name: 'cncSimulation.worker',
    entry: pkgWorker('features/svg-outputs/src/cncSimulation.worker.ts'),
  },
  {
    name: 'traceImage.worker',
    entry: pkgWorker('features/svg-mode/src/trace/traceImage.worker.ts'),
  },
  {
    name: 'meshBoolean.worker',
    entry: pkgWorker('features/mesh-mode/src/meshBoolean.worker.ts'),
  },
  {
    name: 'pcbAutorouter.worker',
    entry: pkgWorker('features/electronics-mode/src/worker/pcbAutorouter.worker.ts'),
  },
  {
    name: 'spiceSim.worker',
    entry: pkgWorker('features/electronics-mode/src/worker/spiceSim.worker.ts'),
  },
];

const WORKER_URL_RE =
  /new\s+Worker\(\s*new\s+URL\(\s*(['"])([^'"]+)\1\s*,\s*import\.meta\.url\s*,?\s*\)/g;

/** Normalizes a module/file path for cross-platform lookup (strips query/hash and normalizes slashes). */
export function normalizeWorkerPath(filePath: string): string {
  const clean = (filePath.split(/[?#]/, 1)[0] ?? '').replaceAll('\\', '/');
  return process.platform === 'win32' ? clean.toLowerCase() : clean;
}

/** Rewrites matching `new Worker(new URL('./...worker.ts', import.meta.url))` calls to Rollup chunk URL tokens. */
export function rewriteSharedWorkerUrls(
  code: string,
  importerPath: string,
  refByAbsPath: ReadonlyMap<string, string>,
): string | null {
  if (!code.includes('new Worker')) {
    return null;
  }
  const cleanImporter = importerPath.split(/[?#]/, 1)[0] ?? '';
  if (cleanImporter.length === 0) {
    return null;
  }
  const baseDir = dirname(cleanImporter);
  WORKER_URL_RE.lastIndex = 0;
  const out = code.replace(WORKER_URL_RE, (full, _quote: string, relSpec: string) => {
    const absTarget = normalizeWorkerPath(resolve(baseDir, relSpec));
    const refId = refByAbsPath.get(absTarget);
    if (refId === undefined) {
      return full;
    }
    return `new Worker(import.meta.ROLLUP_FILE_URL_${refId}`;
  });
  return out === code ? null : out;
}

/** Vite build plugin that emits listed ES module workers as chunks in the main build so they share chunks without duplicating vendor libs. */
export function sharedModuleWorkersPlugin(entries: readonly SharedWorkerEntry[]): Plugin {
  const refByAbsPath = new Map<string, string>();
  return {
    name: '3da-shared-module-workers',
    apply: 'build',
    enforce: 'pre',
    buildStart() {
      refByAbsPath.clear();
      for (const entry of entries) {
        const refId = this.emitFile({
          type: 'chunk',
          id: entry.entry,
          name: entry.name,
        });
        refByAbsPath.set(normalizeWorkerPath(entry.entry), refId);
      }
    },
    transform(code, id) {
      const rewritten = rewriteSharedWorkerUrls(code, id, refByAbsPath);
      if (rewritten === null) {
        return null;
      }
      return { code: rewritten, map: null };
    },
  };
}
