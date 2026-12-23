import { describe, expect, it } from 'vitest';
import { createDefaultElectronicsProjectData } from '@3da/core';
import {
  applySketchToPcb,
  extractPcbGeometryFromSketch,
  type MechanicalSketchSource,
} from './sketchToPcb';

function makeEnclosureSketch(): MechanicalSketchSource {
  const pt = (id: string, xMm: number, yMm: number, construction = false) => ({
    id,
    kind: 'point' as const,
    xMm,
    yMm,
    construction,
  });
  const ln = (id: string, a: string, b: string, construction = false) => ({
    id,
    kind: 'line' as const,
    startPointId: a,
    endPointId: b,
    construction,
  });
  return {
    id: 'sk-enc',
    name: 'Enclosure Interior',
    entities: {
      // Outer 80x50 rectangle
      p1: pt('p1', 0, 0),
      p2: pt('p2', 80, 0),
      p3: pt('p3', 80, 50),
      p4: pt('p4', 0, 50),
      l1: ln('l1', 'p1', 'p2'),
      l2: ln('l2', 'p2', 'p3'),
      l3: ln('l3', 'p3', 'p4'),
      l4: ln('l4', 'p4', 'p1'),
      // Inner connector cutout 12x8 rectangle
      c1: pt('c1', 30, 10),
      c2: pt('c2', 42, 10),
      c3: pt('c3', 42, 18),
      c4: pt('c4', 30, 18),
      cl1: ln('cl1', 'c1', 'c2'),
      cl2: ln('cl2', 'c2', 'c3'),
      cl3: ln('cl3', 'c3', 'c4'),
      cl4: ln('cl4', 'c4', 'c1'),
      // Construction line ignored
      k1: pt('k1', -20, -20, true),
      k2: pt('k2', 120, 80, true),
      kl1: ln('kl1', 'k1', 'k2', true),
      // M3 mounting holes (<= 6.5 mm)
      h1c: pt('h1c', 4, 4),
      h1: {
        id: 'h1',
        kind: 'circle',
        centerPointId: 'h1c',
        diameterMm: 3.2,
        construction: false,
      },
      h2c: pt('h2c', 76, 46),
      h2: {
        id: 'h2',
        kind: 'circle',
        centerPointId: 'h2c',
        diameterMm: 3.2,
        construction: false,
      },
      // Large circular opening (> 6.5 mm -> cutout)
      oc: pt('oc', 60, 25),
      o1: {
        id: 'o1',
        kind: 'circle',
        centerPointId: 'oc',
        diameterMm: 12,
        construction: false,
      },
    },
  };
}

describe('sketchToPcb extractor', () => {
  it('extracts closed outer outline, inner cutout, locked mounting holes, and ignores construction lines', () => {
    const sk = makeEnclosureSketch();
    const geom = extractPcbGeometryFromSketch(sk);
    expect(geom).not.toBeNull();
    expect(geom?.sourceMode).toBe('loops');
    expect(geom?.boardOutlineMm).toHaveLength(4);
    expect(geom?.mountingHoles).toHaveLength(2);
    expect(geom?.mountingHoles.every((h) => h.locked && h.drillMm === 3.2)).toBe(true);
    expect(geom?.cutouts).toHaveLength(2);

    const base = createDefaultElectronicsProjectData();
    const applied = applySketchToPcb(base, sk);
    expect(applied).not.toBeNull();
    expect(applied?.data.pcb2d.linkedSketchId).toBe('sk-enc');
    expect(applied?.data.pcb2d.mountingHoles).toHaveLength(2);
    expect(applied?.data.pcb2d.cutouts).toHaveLength(2);
  });
});
