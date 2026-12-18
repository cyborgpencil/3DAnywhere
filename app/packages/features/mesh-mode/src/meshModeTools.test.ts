import { describe, expect, it, vi } from 'vitest';
import { buildMeshModeRailActions } from './meshModeTools';

describe('buildMeshModeRailActions', () => {
  it('enables Add always and gates Extrude/Boolean dynamically', () => {
    const noop = vi.fn();
    const empty = buildMeshModeRailActions({
      activeTool: null,
      meshCount: 0,
      selectedFaceCount: 0,
      selectedVertexCount: 0,
      selectedEdgeCount: 0,
      hasActiveMesh: false,
      onOpenAdd: noop,
      onOpenExtrude: noop,
      onOpenSubdivide: noop,
      onOpenMerge: noop,
      onDeleteSelected: noop,
      onOpenBoolean: noop,
    });
    expect(empty.map((a) => a.label)).toEqual([
      'Add',
      'Extrude',
      'Subdiv',
      'Merge',
      'Delete',
      'Bool',
      'Relief',
    ]);
    expect(empty.find((a) => a.id === 'mesh.add')?.enabled).toBe(true);
    expect(empty.find((a) => a.id === 'mesh.relief')?.enabled).toBe(true);
    expect(empty.find((a) => a.id === 'mesh.extrude')?.enabled).toBe(false);
    expect(empty.find((a) => a.id === 'mesh.boolean')?.enabled).toBe(false);

    const ready = buildMeshModeRailActions({
      activeTool: 'extrude',
      meshCount: 2,
      selectedFaceCount: 1,
      selectedVertexCount: 0,
      selectedEdgeCount: 0,
      hasActiveMesh: true,
      onOpenAdd: noop,
      onOpenExtrude: noop,
      onOpenSubdivide: noop,
      onOpenMerge: noop,
      onDeleteSelected: noop,
      onOpenBoolean: noop,
    });
    expect(ready.find((a) => a.id === 'mesh.extrude')?.enabled).toBe(true);
    expect(ready.find((a) => a.id === 'mesh.extrude')?.active).toBe(true);
    expect(ready.find((a) => a.id === 'mesh.boolean')?.enabled).toBe(true);
  });
});
