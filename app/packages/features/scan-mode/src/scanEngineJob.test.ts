import { describe, expect, it } from 'vitest';
import {
  ComputeJobCancelledError,
  createFakeComputeWorker,
  createJobManager,
  isComputeJobCancelledError,
} from '@3da/compute';
import { buildSampleScanPly } from './scanParsers';
import { SCAN_COMPUTE_JOB_KIND, createScanJobRunner, runScanComputeJob } from './scanEngineJob';

describe('scanEngineJob', () => {
  it('runs ScanComputeEngine jobs via JobManager and reports progress', async () => {
    const manager = createJobManager({ cancelTerminateMs: 20 });
    manager.registerWorker(SCAN_COMPUTE_JOB_KIND, () =>
      createFakeComputeWorker({
        [SCAN_COMPUTE_JOB_KIND]: runScanComputeJob,
      }),
    );
    const runner = createScanJobRunner(manager);
    const seen: number[] = [];
    const out = await runner.run(
      'parse:sample',
      { op: 'parse', fileName: 'sample.ply', bytes: buildSampleScanPly(), units: 'mm' },
      (p) => {
        seen.push(p.done);
      },
    ).promise;

    expect(out.op).toBe('parse');
    if (out.op === 'parse') {
      expect(out.result.cloud.pointCount).toBe(300);
    }
    expect(seen.length).toBeGreaterThanOrEqual(1);
    manager.dispose();
  });

  it('rejects cancelled Scan reconstruct jobs cleanly', async () => {
    const manager = createJobManager({ cancelTerminateMs: 10 });
    manager.registerWorker(SCAN_COMPUTE_JOB_KIND, () =>
      createFakeComputeWorker({
        [SCAN_COMPUTE_JOB_KIND]: async (input, ctx) => {
          await new Promise((r) => setTimeout(r, 30));
          return runScanComputeJob(input, ctx);
        },
      }),
    );
    const runner = createScanJobRunner(manager);
    const handle = runner.run('recon:1', {
      op: 'reconstruct',
      positions: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 10]),
      boundsMm: { minX: 0, minY: 0, minZ: 0, maxX: 10, maxY: 10, maxZ: 10 },
      options: { method: 'sdf', targetFaces: 100, depth: 4 },
    });
    handle.cancel();
    await expect(handle.promise).rejects.toSatisfy(
      (err: unknown) => err instanceof ComputeJobCancelledError || isComputeJobCancelledError(err),
    );
    manager.dispose();
  });
});
