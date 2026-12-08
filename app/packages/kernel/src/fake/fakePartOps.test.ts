import { describe, expect, it } from 'vitest';
import type {
  CircularPatternFeature,
  DirectEditFeature,
  ExtrudeFeature,
  ShellFeature,
} from '@3da/core';
import { createFakeKernel } from './fakeKernel';

const PROFILE = {
  id: 'sk-1',
  closed: true,
  areaMm2: 400,
  boundsMm: { minX: 0, maxX: 20, minY: 0, maxY: 20 },
  loopsMm: [
    {
      pointsMm: [
        { x: 0, y: 0 },
        { x: 20, y: 0 },
        { x: 20, y: 20 },
        { x: 0, y: 20 },
      ],
    },
  ],
};

const EXTRUDE: ExtrudeFeature = {
  id: 'ex-1',
  name: 'Extrude 1',
  suppressed: false,
  kind: 'extrude',
  sketchId: 'sk-1',
  profileId: null,
  distanceMm: 20,
  direction: 'positive',
};

describe('FakeKernel Schema 7 solid & direct-edit ops', () => {
  it('replays Shell, CircularPattern new-bodies, DirectEdit, and broken-ref recovery', async () => {
    const kernel = createFakeKernel();
    const shell: ShellFeature = {
      id: 'sh-1',
      name: 'Shell 1',
      suppressed: false,
      kind: 'shell',
      bodyId: 'ex-1',
      thicknessMm: 2,
      direction: 'inside',
      openFaces: [{ kind: 'face', featureId: 'ex-1', role: 'cap:end' }],
    };
    const rShell = await kernel.rebuild({
      features: [EXTRUDE, shell],
      profiles: { 'sk-1': PROFILE },
    });
    expect(rShell.shapes[0]?.volumeMm3 ?? 0).toBeLessThan(8000);

    const circ: CircularPatternFeature = {
      id: 'cp-1',
      name: 'Circular 1',
      suppressed: false,
      kind: 'circular-pattern',
      bodyId: 'ex-1',
      axis: { kind: 'base', axis: 'z' },
      count: 4,
      totalAngleDeg: 360,
      result: 'new-bodies',
    };
    const rCirc = await kernel.rebuild({
      features: [EXTRUDE, circ],
      profiles: { 'sk-1': PROFILE },
    });
    expect(rCirc.shapes).toHaveLength(4);

    const de: DirectEditFeature = {
      id: 'pe-1',
      name: 'Push/Pull 1',
      suppressed: false,
      kind: 'direct-edit',
      bodyId: 'ex-1',
      mode: 'push-pull',
      face: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
      distanceMm: 8,
    };
    const rDe = await kernel.rebuild({ features: [EXTRUDE, de], profiles: { 'sk-1': PROFILE } });
    expect(rDe.featureReports[1]?.status).toBe('ok');
    expect(rDe.shapes[0]?.volumeMm3 ?? 0).toBeGreaterThan(8000);

    const broken = await kernel.rebuild({
      features: [EXTRUDE, { ...de, face: { kind: 'face', featureId: 'ex-1', role: 'side:gone' } }],
      profiles: { 'sk-1': PROFILE },
    });
    expect(broken.featureReports[1]).toMatchObject({
      status: 'warning',
      message: 'Original face missing · Re-pick face',
    });
  });
});
