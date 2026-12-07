import { describe, expect, it } from 'vitest';
import { createDefaultWorkspace, parseWorkspace, toWorkspaceJson } from './workspace';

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
