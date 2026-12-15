import { describe, expect, it } from 'vitest';
import { createId } from '@3da/core';
import {
  BUILTIN_PARAMETRIC_DEFINITIONS,
  buildParametricGhostMeshes,
  buildParametricPlan,
  findParametricDefinitionById,
} from './index';

function meshBoundsExtent(meshes: ReturnType<typeof buildParametricGhostMeshes>): {
  readonly dx: number;
  readonly dy: number;
  readonly dz: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const m of meshes) {
    for (let i = 0; i < m.positionsMm.length; i += 3) {
      const x = m.positionsMm[i] ?? 0;
      const y = m.positionsMm[i + 1] ?? 0;
      const z = m.positionsMm[i + 2] ?? 0;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }
  }
  return {
    dx: Number.isFinite(maxX - minX) ? maxX - minX : 0,
    dy: Number.isFinite(maxY - minY) ? maxY - minY : 0,
    dz: Number.isFinite(maxZ - minZ) ? maxZ - minZ : 0,
  };
}

function buildPlanFor(id: string, overrides: Record<string, number | string | boolean> = {}) {
  const def = findParametricDefinitionById(BUILTIN_PARAMETRIC_DEFINITIONS, id);
  if (!def) throw new Error(`Unknown parametric definition "${id}"`);
  return buildParametricPlan(def, overrides, {
    componentId: createId(),
    displayUnit: 'mm',
  });
}

describe('buildParametricGhostMeshes', () => {
  it('returns an empty list for null or undefined plans', () => {
    expect(buildParametricGhostMeshes(null)).toEqual([]);
    expect(buildParametricGhostMeshes(undefined)).toEqual([]);
  });

  it('builds non-empty watertight-indexed ghost meshes for core built-in definitions', () => {
    const cases: Array<{ id: string; overrides?: Record<string, number | string | boolean> }> = [
      { id: 'bolt' },
      { id: 'nut' },
      { id: 'l-bracket' },
      { id: 'case-with-inserts' },
      { id: 'organizer-bin' },
      { id: 'rugged-box' },
      { id: 'hook' },
      { id: 'hook', overrides: { stockShape: 'round' } },
      {
        id: 'hook',
        overrides: {
          stockShape: 'round',
          stockThickness: 8,
          endASweepDeg: 210,
          endBSweepDeg: 95,
          endBTipStyle: 'flat',
        },
      },
      {
        id: 'hook',
        overrides: { endARadius: 16, endBRadius: 8, endBSweepDeg: 90, endBTipStyle: 'flat' },
      },
      {
        id: 'hook',
        overrides: { endADirection: 'left', endBDirection: 'left', endBAngleDeg: 90 },
      },
      {
        id: 'hook',
        overrides: {
          stockShape: 'round',
          endADirection: 'left',
          endBDirection: 'left',
          endAAngleDeg: 30,
          endBAngleDeg: 120,
        },
      },
      { id: 'parametric-enclosure', overrides: { doorStyle: 'Single' } },
      { id: 'parametric-enclosure', overrides: { doorStyle: 'Sliding' } },
    ];
    for (const c of cases) {
      const plan = buildPlanFor(c.id, c.overrides);
      expect(plan.valid).toBe(true);
      const meshes = buildParametricGhostMeshes(plan.input);
      expect(meshes.length).toBeGreaterThan(0);
      const totalTriangles = meshes.reduce((sum, m) => sum + m.triangleCount, 0);
      expect(totalTriangles).toBeGreaterThan(0);
      for (const m of meshes) {
        expect(m.positionsMm.length % 3).toBe(0);
        expect(m.normals.length).toBe(m.positionsMm.length);
        expect(m.indices.length).toBe(m.triangleCount * 3);
      }
    }
  });

  it('updates ghost mesh bounds live when parameters change', () => {
    const basePlan = buildPlanFor('l-bracket', { legA: 100, legB: 100, width: 50 });
    const widerPlan = buildPlanFor('l-bracket', { legA: 160, legB: 100, width: 50 });
    expect(basePlan.valid).toBe(true);
    expect(widerPlan.valid).toBe(true);
    const baseExtent = meshBoundsExtent(buildParametricGhostMeshes(basePlan.input));
    const widerExtent = meshBoundsExtent(buildParametricGhostMeshes(widerPlan.input));
    expect(widerExtent.dx).toBeGreaterThan(baseExtent.dx + 40);
  });
});
