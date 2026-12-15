import { describe, expect, it } from 'vitest';
import {
  MAX_WORKSPACE_MEASUREMENTS,
  createDefaultWorkspace,
  normalizeWorkspaceForDraw,
  normalizeWorkspaceModeForDraw,
  parseWorkspace,
  toWorkspaceJson,
  withoutSessionOnlyFields,
} from './workspace';

describe('workspace section (schema 2)', () => {
  it('reads nothing as null and a full section unchanged', () => {
    expect(parseWorkspace(undefined)).toBeNull();
    expect(parseWorkspace('x')).toBeNull();
    const full = {
      ...createDefaultWorkspace('part'),
      sketchTool: { id: 'sketch.line', lockedParams: { length: 20 } },
      toolPanel: {
        tool: 'revolve',
        draft: { angleDeg: 90, axis: ['a', 1] },
        editingFeatureId: 'f1',
      },
      camera: {
        position: { x: 1, y: 2, z: 3 },
        target: { x: 0, y: 0, z: 0 },
        up: { x: 0, y: 0, z: 1 },
        projection: 'orthographic' as const,
        zoom: 2,
      },
      viewLock: 'left',
      ghostedIds: ['s1'],
    };
    expect(parseWorkspace(JSON.parse(JSON.stringify(full)))).toEqual(full);
  });

  it('falls back field by field on damaged input', () => {
    const parsed = parseWorkspace({
      mode: 'bogus',
      sketchTool: { id: '' },
      toolPanel: { tool: 5 },
      camera: { position: { x: 1 }, zoom: -1 },
      selection: { level: 7, bodyFeatureIds: ['ok', 3], xray: 'yes' },
      panels: { outliner: 'true', outlinerDocked: false },
    });
    expect(parsed).toMatchObject({
      mode: 'sketch',
      sketchTool: null,
      toolPanel: null,
      camera: null,
      selection: { level: 'body', bodyFeatureIds: ['ok'], xray: false },
      panels: { outliner: false, outlinerDocked: false, features: false },
    });
  });

  it('keeps a hostile draft plain: prototype keys, undefined fields and bad numbers are dropped', () => {
    const hostile: unknown = JSON.parse(
      '{"toolPanel":{"tool":"hole","draft":{"__proto__":{"polluted":true},"diameterMm":6,"constructor":1},"editingFeatureId":null}}',
    );
    const parsed = parseWorkspace(hostile);
    expect(parsed?.toolPanel?.draft).toEqual({ diameterMm: 6 });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(toWorkspaceJson({ a: undefined, b: Number.NaN, c: [1, undefined], d: () => 1 })).toEqual(
      {
        b: null,
        c: [1, null],
        d: null,
      },
    );
  });

  it('cuts deep nesting, long arrays, long strings and excess ids', () => {
    let deep: unknown = 'leaf';
    for (let i = 0; i < 20; i += 1) deep = { next: deep };
    let json = toWorkspaceJson(deep);
    let levels = 0;
    while (typeof json === 'object' && json !== null && !Array.isArray(json)) {
      json = (json as { next: typeof json }).next;
      levels += 1;
    }
    expect(levels).toBeLessThanOrEqual(8);
    expect(toWorkspaceJson(Array.from({ length: 5000 }, (_, i) => i))).toHaveLength(1000);
    const longStr = 'a'.repeat(300);
    expect(toWorkspaceJson(longStr)).toHaveLength(200);
    const capped = parseWorkspace({
      viewLock: longStr,
      sketchTool: { id: longStr, lockedParams: {} },
      selection: {
        bodyFeatureIds: Array.from({ length: 700 }, (_, i) => `b${String(i)}`),
        sketchEntityIds: [longStr, 'ok'],
        outlinerNodeId: longStr,
      },
    });
    expect(capped?.viewLock).toBeNull();
    expect(capped?.sketchTool).toBeNull();
    expect(capped?.selection.bodyFeatureIds).toHaveLength(500);
    expect(capped?.selection.sketchEntityIds).toEqual(['ok']);
    expect(capped?.selection.outlinerNodeId).toBeNull();
  });

  it('preserves registered ModeId values and sanitizes per-mode modeStates', () => {
    const hostile: unknown = JSON.parse(
      '{"mode":"mesh","modeStates":{"mesh":{"selectionLevel":"face"},"cam":{"tool":"pocket"},"bogus":{"x":1},"__proto__":{"polluted":true}}}',
    );
    const parsed = parseWorkspace(hostile);
    expect(parsed?.mode).toBe('mesh');
    expect(parsed?.modeStates).toEqual({
      mesh: { selectionLevel: 'face' },
      cam: { tool: 'pocket' },
    });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
describe('workspace measurements', () => {
  const m = (id: string, n: number, extra: Record<string, unknown> = {}) => ({
    id,
    n,
    a: { x: 0, y: 0, z: 0 },
    b: { x: 3, y: 4, z: 0 },
    visible: true,
    ...extra,
  });

  it('is absent when none are saved and round-trips a saved list', () => {
    expect(parseWorkspace({ mode: 'part' })?.measurements).toBeUndefined();
    expect(parseWorkspace({ mode: 'part', measurements: [] })?.measurements).toBeUndefined();
    const list = [m('m1', 1), m('m3', 3, { visible: false })];
    const parsed = parseWorkspace(JSON.parse(JSON.stringify({ mode: 'part', measurements: list })));
    expect(parsed?.measurements).toEqual(list);
  });

  it('drops damaged, duplicate and oversized entries', () => {
    const parsed = parseWorkspace({
      mode: 'part',
      measurements: [
        m('m1', 1),
        m('m1', 2),
        m('', 3),
        m('m4', 0),
        m('m5', 1.5),
        m('m6', 6, { a: { x: 'no', y: 0, z: 0 } }),
        m('m7', 7, { b: null }),
        m('m8', 8, { visible: 'x' }),
        'junk',
        null,
      ],
    });
    expect(parsed?.measurements?.map((i) => i.id)).toEqual(['m1', 'm8']);
    expect(parsed?.measurements?.[1]?.visible).toBe(true);
  });

  it('caps the list length', () => {
    const many = Array.from({ length: MAX_WORKSPACE_MEASUREMENTS + 20 }, (_, i) =>
      m('m' + String(i + 1), i + 1),
    );
    const parsed = parseWorkspace({ mode: 'part', measurements: many });
    expect(parsed?.measurements).toHaveLength(MAX_WORKSPACE_MEASUREMENTS);
    expect(parseWorkspace({ mode: 'part', measurements: 'x' })?.measurements).toBeUndefined();
  });

  it('is left out of the workspace written into a project file', () => {
    const ws = { ...createDefaultWorkspace('part'), measurements: [m('m1', 1)] };
    expect(withoutSessionOnlyFields(ws).measurements).toBeUndefined();
    expect('measurements' in withoutSessionOnlyFields(ws)).toBe(false);
    const plain = createDefaultWorkspace('part');
    expect(withoutSessionOnlyFields(plain)).toBe(plain);
  });

  it('normalizes legacy sketch and svg workspaces onto draw only when drawMode is enabled', () => {
    expect(normalizeWorkspaceModeForDraw('sketch', false)).toBe('sketch');
    expect(normalizeWorkspaceModeForDraw('svg', false)).toBe('svg');
    expect(normalizeWorkspaceModeForDraw('sketch', true)).toBe('draw');
    expect(normalizeWorkspaceModeForDraw('svg', true)).toBe('draw');
    expect(normalizeWorkspaceModeForDraw('part', true)).toBe('part');

    const legacy = {
      ...createDefaultWorkspace('svg'),
      modeStates: {
        sketch: { tool: 'line' },
        svg: { activePanel: 'trace' },
        part: { extrudeDepthMm: 10 },
      },
    };
    expect(normalizeWorkspaceForDraw(legacy, false)).toBe(legacy);
    const normalized = normalizeWorkspaceForDraw(legacy, true);
    expect(normalized.mode).toBe('draw');
    expect(normalized.modeStates).toEqual({
      draw: { activePanel: 'trace', tool: 'line' },
      part: { extrudeDepthMm: 10 },
    });
  });
});
