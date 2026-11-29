import { createDefaultCamera, findBasePlaneId } from '@3da/core';
import { screenToSketch } from '@3da/ui';
import { describe, expect, it } from 'vitest';
import { createAppRuntime } from './runtime';
import { CANVAS_PX_PER_MM, getActivePlaneFrame, projectCanvasToSketch } from './sketchProjection';
import { createSketchOnBasePlane, finishActiveSketch } from './sketchViewCubeHandlers';
import { buildWorldSketchModel } from './worldSketchBuilder';

const SIZE = { width: 752, height: 835 };

describe('sketchProjection', () => {
  it('matches screenToSketch on default Top · Ortho XY', () => {
    const camera = createDefaultCamera();
    const point = { x: 400, y: 300 };
    expect(projectCanvasToSketch(point, SIZE, camera)).toEqual(
      screenToSketch(point, camera, SIZE, CANVAS_PX_PER_MM),
    );
  });

  it('reads the XY frame from the default document and world-builds no lines', () => {
    const runtime = createAppRuntime({ enableTestHarness: true });
    runtime.resetForTest({ deterministicIds: true, withActiveSketch: true });
    const frame = getActivePlaneFrame(runtime.store.getDocument());
    expect(frame.normal).toEqual({ x: 0, y: 0, z: 1 });
    const model = buildWorldSketchModel(runtime.store.getDocument());
    expect(model.lines).toHaveLength(0);
  });

  it('Finish sketch clears the active sketch; New sketch on YZ uses the YZ plane', () => {
    const runtime = createAppRuntime({ enableTestHarness: true });
    runtime.resetForTest({ deterministicIds: true, withActiveSketch: true });
    finishActiveSketch(runtime);
    expect(runtime.store.getDocument().activeSketchId).toBeNull();
    createSketchOnBasePlane(runtime, 'YZ');
    const doc = runtime.store.getDocument();
    expect(doc.activeSketchId).toBeTruthy();
    const sketch = doc.nodes[doc.activeSketchId ?? ''];
    expect(sketch?.kind).toBe('sketch');
    if (sketch?.kind === 'sketch') {
      expect(sketch.planeId).toBe(findBasePlaneId(doc, 'YZ'));
    }
    expect(getActivePlaneFrame(doc).normal).toEqual({ x: 1, y: 0, z: 0 });
  });
});
