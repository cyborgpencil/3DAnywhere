import { createDocument } from '@3da/core';
import type { KernelMeshData } from '@3da/kernel';
import type { WorldSolidMesh } from '@3da/render';
import { describe, expect, it } from 'vitest';
import type { BodyMeshView } from './rebuildController';
import {
  activeToolPreviewFromPartSessions,
  buildToolPreviewSpec,
  findActiveToolPreviewSession,
  resolveDisplaySolids,
} from './toolPreviewResolver';

const DUMMY_MESH: KernelMeshData = {
  handleId: 'h-dummy',
  positionsMm: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
  normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
  indices: new Uint32Array([0, 1, 2]),
  triangleCount: 1,
  boundingBoxMm: { min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 0 } },
};

const VIEW_A: BodyMeshView = { handleId: 'h-a', featureId: 'f-a', mesh: DUMMY_MESH };
const VIEW_B: BodyMeshView = { handleId: 'h-b', featureId: 'f-b', mesh: DUMMY_MESH };

const COMMITTED: WorldSolidMesh[] = [
  { handleId: 'h-committed', featureId: 'f-1', mesh: DUMMY_MESH, preview: false },
];
const PREVIEW: WorldSolidMesh[] = [
  { handleId: 'h-preview', featureId: 'f-2', mesh: DUMMY_MESH, preview: true },
];

describe('toolPreviewResolver', () => {
  it('picks the active session across any tool and returns null when none are open', () => {
    expect(
      findActiveToolPreviewSession([
        { open: false, editingFeatureId: null, tone: null },
        { open: false, editingFeatureId: null, tone: null },
      ]),
    ).toBeNull();

    const revolveActive = { open: true, editingFeatureId: 'rev-1', tone: 'remove' as const };
    expect(
      findActiveToolPreviewSession([
        { open: false, editingFeatureId: null, tone: null },
        revolveActive,
      ]),
    ).toEqual(revolveActive);

    expect(
      activeToolPreviewFromPartSessions({
        extrude: { draft: null, editingFeatureId: null, toolPreviewTone: null },
        revolve: { open: true, editingFeatureId: 'rev-2', toolPreviewTone: 'add' },
        fillet: { draft: null, editingFeatureId: null, toolPreviewTone: null },
        hole: { draft: null, editingFeatureId: null, toolPreviewTone: null },
        split: { open: false, editingFeatureId: null, toolPreviewTone: null },
        boolean: { open: false, editingFeatureId: null, toolPreviewTone: null },
      }),
    ).toEqual({ open: true, editingFeatureId: 'rev-2', tone: 'add' });

    expect(
      activeToolPreviewFromPartSessions({
        extrude: { draft: null, editingFeatureId: null, toolPreviewTone: null },
        revolve: { open: false, editingFeatureId: null, toolPreviewTone: null },
        fillet: { draft: {}, editingFeatureId: 'fil-1', toolPreviewTone: 'add' },
        hole: { draft: null, editingFeatureId: null, toolPreviewTone: null },
        split: { open: false, editingFeatureId: null, toolPreviewTone: null },
        boolean: { open: false, editingFeatureId: null, toolPreviewTone: null },
      }),
    ).toEqual({ open: true, editingFeatureId: 'fil-1', tone: 'add' });

    expect(
      activeToolPreviewFromPartSessions({
        extrude: { draft: null, editingFeatureId: null, toolPreviewTone: null },
        revolve: { open: false, editingFeatureId: null, toolPreviewTone: null },
        fillet: { draft: null, editingFeatureId: null, toolPreviewTone: null },
        hole: { draft: {}, editingFeatureId: 'hole-1', toolPreviewTone: 'add' },
        split: { open: false, editingFeatureId: null, toolPreviewTone: null },
        boolean: { open: false, editingFeatureId: null, toolPreviewTone: null },
      }),
    ).toEqual({ open: true, editingFeatureId: 'hole-1', tone: 'add' });

    expect(
      activeToolPreviewFromPartSessions({
        extrude: { draft: null, editingFeatureId: null, toolPreviewTone: null },
        revolve: { open: false, editingFeatureId: null, toolPreviewTone: null },
        fillet: { draft: null, editingFeatureId: null, toolPreviewTone: null },
        hole: { draft: null, editingFeatureId: null, toolPreviewTone: null },
        split: { open: true, editingFeatureId: 'split-1', toolPreviewTone: 'add' },
        boolean: { open: false, editingFeatureId: null, toolPreviewTone: null },
      }),
    ).toEqual({ open: true, editingFeatureId: 'split-1', tone: 'add' });

    expect(
      activeToolPreviewFromPartSessions({
        extrude: { draft: null, editingFeatureId: null, toolPreviewTone: null },
        revolve: { open: false, editingFeatureId: null, toolPreviewTone: null },
        fillet: { draft: null, editingFeatureId: null, toolPreviewTone: null },
        hole: { draft: null, editingFeatureId: null, toolPreviewTone: null },
        split: { open: false, editingFeatureId: null, toolPreviewTone: null },
        boolean: { open: true, editingFeatureId: 'bool-1', toolPreviewTone: 'add' },
      }),
    ).toEqual({ open: true, editingFeatureId: 'bool-1', tone: 'add' });
  });

  it('builds a ToolPreviewSpec only when active and tone is non-null', () => {
    expect(buildToolPreviewSpec(null, [VIEW_A])).toBeNull();
    expect(
      buildToolPreviewSpec({ open: true, editingFeatureId: null, tone: null }, [VIEW_A]),
    ).toBeNull();
    expect(buildToolPreviewSpec({ open: true, editingFeatureId: null, tone: 'add' }, null)).toEqual(
      { meshes: [], tone: 'add' },
    );
    expect(
      buildToolPreviewSpec({ open: true, editingFeatureId: 'f-1', tone: 'remove' }, [
        VIEW_A,
        VIEW_B,
      ]),
    ).toEqual({ meshes: [DUMMY_MESH, DUMMY_MESH], tone: 'remove' });
    expect(
      buildToolPreviewSpec(
        {
          open: true,
          editingFeatureId: null,
          tone: 'add',
          meshes: [VIEW_A],
          offsetMm: { x: 15, y: 0, z: 0 },
        },
        [VIEW_B],
      ),
    ).toEqual({ meshes: [DUMMY_MESH], tone: 'add', offsetMm: { x: 15, y: 0, z: 0 } });
  });

  it('resolves display solids for closed, new-feature, and re-edit tool states', () => {
    const doc = createDocument({ name: 'Part.3da', idGenerator: () => 'id-1' });
    const toSolids = (
      _d: typeof doc,
      views: readonly BodyMeshView[],
      preview: boolean,
    ): WorldSolidMesh[] =>
      views.map((v) => ({ handleId: v.handleId, featureId: v.featureId, mesh: v.mesh, preview }));

    expect(
      resolveDisplaySolids({
        doc,
        preview: [VIEW_B],
        imported: [],
        committedSolids: COMMITTED,
        previewSolids: PREVIEW,
        activeToolPreview: null,
        toSolids,
      }),
    ).toBe(PREVIEW);

    // New feature keeps committed solids opaque while the translucent tool body renders on top.
    expect(
      resolveDisplaySolids({
        doc,
        preview: [VIEW_B],
        imported: [],
        committedSolids: COMMITTED,
        previewSolids: PREVIEW,
        activeToolPreview: { open: true, editingFeatureId: null, tone: 'add' },
        toSolids,
      }),
    ).toBe(COMMITTED);

    // Re-editing uses rebuilt preview solids as opaque once ready, falling back to committed before ready.
    expect(
      resolveDisplaySolids({
        doc,
        preview: null,
        imported: [],
        committedSolids: COMMITTED,
        previewSolids: PREVIEW,
        activeToolPreview: { open: true, editingFeatureId: 'f-1', tone: 'remove' },
        toSolids,
      }),
    ).toBe(COMMITTED);

    expect(
      resolveDisplaySolids({
        doc,
        preview: [VIEW_B],
        imported: [],
        committedSolids: COMMITTED,
        previewSolids: PREVIEW,
        activeToolPreview: { open: true, editingFeatureId: 'f-1', tone: 'remove' },
        toSolids,
      }),
    ).toEqual([{ handleId: 'h-b', featureId: 'f-b', mesh: DUMMY_MESH, preview: false }]);
  });
});
