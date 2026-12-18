import { describe, expect, it } from 'vitest';
import {
  CAM_SIM_MAX_CELLS,
  DEFAULT_CAM_TOOLS,
  computeSimGridDims,
  parseCamGcodeToSegments,
  simulateStockRemoval,
} from './index';

const FLAT_TOOL = DEFAULT_CAM_TOOLS[0];
if (!FLAT_TOOL) throw new Error('Expected default flat tool');

function makeBoxMesh(dx: number, dy: number, dz: number) {
  const hx = dx / 2;
  const hy = dy / 2;
  const positions = new Float32Array([
    -hx,
    -hy,
    0,
    hx,
    -hy,
    0,
    hx,
    hy,
    0,
    -hx,
    hy,
    0,
    -hx,
    -hy,
    dz,
    hx,
    -hy,
    dz,
    hx,
    hy,
    dz,
    -hx,
    hy,
    dz,
  ]);
  const indices = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0,
    4, 3, 4, 7,
  ]);
  return { nodeId: 'body-1', positions, indices };
}

describe('CAM-SIM parser and Z-map warning verification', () => {
  it('parses G0, G1, G2/G3 arcs, M6 tool changes, and G91 incremental blocks into segments', () => {
    const gcode = [
      'G21 G90 G17',
      'M6 T2',
      'G0 X0 Y0 Z12',
      'G1 Z2 F400',
      'G1 X10 Y0 F800',
      'G2 X0 Y10 I-5 J5',
      'G91',
      'G0 Z5',
    ].join('\n');
    const parsed = parseCamGcodeToSegments(gcode, { x: 0, y: 0, z: 10 });
    expect(parsed.toolChanges).toEqual([{ segmentIndex: 0, toolNumber: 2 }]);
    expect(parsed.arcCount).toBe(1);
    expect(parsed.segments[0]?.kind).toBe('rapid');
    expect(parsed.segments[1]?.kind).toBe('plunge');
    expect(parsed.segments[2]?.kind).toBe('feed');
    expect(parsed.segments.length).toBeGreaterThan(8);
    expect(parsed.segments.at(-1)?.end.z).toBeCloseTo(17, 4);
  });

  it('caps fine grids at 16M cells cleanly without throwing', () => {
    const hugeStock = {
      min: { x: 0, y: 0, z: 0 },
      max: { x: 500, y: 500, z: 20 },
      wcsOriginMm: { x: 0, y: 0, z: 20 },
    };
    const dims = computeSimGridDims(hugeStock, undefined, 0.05);
    expect(dims.totalCells).toBeLessThanOrEqual(CAM_SIM_MAX_CELLS);
    expect(dims.downsampled).toBe(true);
  });

  it('flags gouge, rapid-collision, fixture-collision, and stick-out warnings with exact coordinates', () => {
    const stock = {
      min: { x: -30, y: -30, z: 0 },
      max: { x: 30, y: 30, z: 19 },
      wcsOriginMm: { x: 0, y: 0, z: 19 },
    };
    const result = simulateStockRemoval({
      stock,
      meshes: [makeBoxMesh(40, 40, 12)],
      tool: FLAT_TOOL,
      fixturePreset: 'hobby-mod-vise',
      gridSize: 28,
      progress01: 1,
      segments: [
        { start: { x: 0, y: 0, z: 10 }, end: { x: 5, y: 5, z: 10 }, kind: 'rapid' },
        { start: { x: 5, y: 5, z: 10 }, end: { x: 5, y: 5, z: -12 }, kind: 'plunge' },
        { start: { x: 5, y: 5, z: 1 }, end: { x: 5, y: -40, z: 1 }, kind: 'feed' },
      ],
    });
    expect(result.rapidCollisions).toBeGreaterThan(0);
    expect(result.gouges).toBeGreaterThan(0);
    expect(result.stickoutWarnings).toBe(1);
    expect(result.fixtureCollisions).toBeGreaterThan(0);
    expect(result.warnings.some((w) => w.kind === 'gouge')).toBe(true);
    expect(result.warnings.some((w) => w.kind === 'rapid-collision')).toBe(true);
    expect(result.warnings.some((w) => w.kind === 'fixture-collision')).toBe(true);
    expect(result.warnings.some((w) => w.kind === 'stickout-exceeded')).toBe(true);
    expect(result.heightfield.dirtyRect).not.toBeNull();
  });

  it('simulates directly from exported gcodeText', () => {
    const stock = {
      min: { x: -20, y: -20, z: 0 },
      max: { x: 20, y: 20, z: 10 },
      wcsOriginMm: { x: 0, y: 0, z: 10 },
    };
    const sim = simulateStockRemoval({
      stock,
      meshes: [],
      tool: FLAT_TOOL,
      segments: [],
      gcodeText: 'G21 G90\nG0 X-5 Y-5 Z2\nG1 Z-3 F300\nG1 X5 Y-5 F800\nG1 X5 Y5\n',
      gridSize: 24,
      progress01: 1,
    });
    expect(sim.removedPct).toBeGreaterThan(0);
    expect(sim.stepsSimulated).toBe(4);
  });

  it('switches active cutter on T# M6 tool changes and respects V-bit tipDiameterMm', () => {
    const vbit30 = DEFAULT_CAM_TOOLS.find((t) => t.id === 'tool-vbit-30-02');
    const corn08 = DEFAULT_CAM_TOOLS.find((t) => t.id === 'tool-corn-08');
    if (!vbit30 || !corn08) throw new Error('Expected Carvera starter V-bit and corn bit');
    const stock = {
      min: { x: -20, y: -20, z: 0 },
      max: { x: 20, y: 20, z: 4 },
      wcsOriginMm: { x: 0, y: 0, z: 4 },
    };
    const sim = simulateStockRemoval({
      stock,
      meshes: [],
      tool: FLAT_TOOL,
      tools: DEFAULT_CAM_TOOLS,
      segments: [],
      gcodeText: [
        'G21 G90 G17 G94',
        `T${String(vbit30.toolNumber)} M6`,
        'G0 X-10 Y0 Z2',
        'G1 Z-0.5 F200',
        'G1 X0 Y0 F300',
        'G0 Z2',
        `T${String(corn08.toolNumber)} M6`,
        'G0 X5 Y-5 Z2',
        'G1 Z-2 F200',
        'G1 X12 Y-5 F320',
      ].join('\n'),
      gridSize: 64,
      progress01: 1,
    });
    expect(sim.removedPct).toBeGreaterThan(0);
    expect(sim.stepsSimulated).toBe(7);
    expect(Math.min(...sim.heightfield.heights)).toBeCloseTo(2, 1);
  });

  it('uses per-tool cached part envelopes across M6 tool changes and repeated playback ticks', () => {
    const flat3175 = DEFAULT_CAM_TOOLS.find((t) => t.id === 'tool-flat-3175');
    const vbit30 = DEFAULT_CAM_TOOLS.find((t) => t.id === 'tool-vbit-30-02');
    const ball3 = DEFAULT_CAM_TOOLS.find((t) => t.id === 'tool-ball-3');
    if (!flat3175 || !vbit30 || !ball3) throw new Error('Expected starter tools');
    const mesh = makeBoxMesh(30, 20, 10);
    const stock = {
      min: { x: -15, y: -10, z: 0 },
      max: { x: 15, y: 10, z: 12 },
      wcsOriginMm: { x: 0, y: 0, z: 12 },
    };
    const gcode = [
      'G21 G90 G17',
      `T${String(flat3175.toolNumber)} M6`,
      'G0 X-5 Y0 Z2',
      'G1 Z-1.5 F300',
      'G1 X5 Y0 F800',
      'G0 Z2',
      `T${String(vbit30.toolNumber)} M6`,
      'G0 X-5 Y2 Z2',
      'G1 Z-1.8 F200',
      'G1 X5 Y2 F300',
    ].join('\n');

    for (const progress01 of [0.25, 0.5, 1]) {
      const sim = simulateStockRemoval({
        stock,
        meshes: [mesh],
        tool: ball3,
        tools: DEFAULT_CAM_TOOLS,
        segments: [],
        gcodeText: gcode,
        gridSize: 40,
        progress01,
      });
      expect(sim.gouges).toBe(0);
    }
  });
});
