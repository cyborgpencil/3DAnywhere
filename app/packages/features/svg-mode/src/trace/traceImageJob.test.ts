import { createFakeComputeWorker, createJobManager } from '@3da/compute';
import { describe, expect, it } from 'vitest';
import {
  TRACE_IMAGE_JOB_KIND,
  createTraceImageJobRunner,
  runTraceImageComputeJob,
} from './traceImageJob';
import { TRACE_PRESET_DEFAULTS, type TraceWorkerInput } from './traceTypes';

function makeTestInput(): TraceWorkerInput {
  const w = 40;
  const h = 40;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i += 1) {
    rgba[i * 4] = 255;
    rgba[i * 4 + 1] = 255;
    rgba[i * 4 + 2] = 255;
    rgba[i * 4 + 3] = 255;
  }
  for (let y = 10; y <= 30; y += 1) {
    for (let x = 10; x <= 30; x += 1) {
      const o = (y * w + x) * 4;
      rgba[o] = 10;
      rgba[o + 1] = 10;
      rgba[o + 2] = 10;
    }
  }
  return {
    rgba,
    width: w,
    height: h,
    placement: {
      imageId: 'img-job',
      rasterWidth: w,
      rasterHeight: h,
      widthMm: w,
      heightMm: h,
      centerMm: { x: 0, y: 0 },
      rotationDeg: 0,
    },
    boundaryMm: [
      { x: -18, y: -18 },
      { x: 18, y: -18 },
      { x: 18, y: 18 },
      { x: -18, y: 18 },
    ],
    excludePolysMm: [],
    params: { ...TRACE_PRESET_DEFAULTS.logo, preset: 'logo', putOn: 'same' },
  };
}

describe('traceImageJob (@3da/compute)', () => {
  it('runs trace jobs with progress and caches identical inputs', async () => {
    const compute = createJobManager({ cacheMaxEntries: 8 });
    compute.registerWorker(TRACE_IMAGE_JOB_KIND, () =>
      createFakeComputeWorker({ [TRACE_IMAGE_JOB_KIND]: runTraceImageComputeJob }),
    );
    const runner = createTraceImageJobRunner(compute);
    const progressEvents: number[] = [];

    const first = await runner.run(makeTestInput(), (p) => progressEvents.push(p.done)).promise;
    expect(first.shapeCount).toBe(1);
    expect(progressEvents.length).toBeGreaterThan(0);

    const second = await runner.run(makeTestInput()).promise;
    expect(second).toEqual(first);
    compute.dispose();
  });
});
