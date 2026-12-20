// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { createDocument } from '@3da/core';
import { buildBottomTimelineProps } from '../bottomTimelineWiring';
import { computeMoveEditBasePivot, useMoveEditPreview } from './moveGizmoEditPreview';
import { resolveTransformTargetLabel } from './moveGizmoEdit';
import type { AppRuntime } from '../runtime';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function createMockRuntime(initialPreview: { readonly tone: 'add'; readonly meshes: [] } | null) {
  let current = initialPreview;
  const set = vi.fn((next: typeof initialPreview) => {
    current = next;
  });
  const clearPreview = vi.fn();
  const runtime = {
    model: {
      externalToolPreview: {
        get: () => current,
        set,
        subscribe: () => () => undefined,
      },
      rebuild: {
        clearPreview,
        preview: vi.fn(() => Promise.resolve(undefined)),
      },
    },
  } as unknown as AppRuntime;
  return { runtime, set, clearPreview, getCurrent: () => current };
}

function EditPreviewHarness(props: {
  readonly runtime: AppRuntime;
  readonly open: boolean;
  readonly editingFeatureId: string | null;
}) {
  useMoveEditPreview({
    runtime: props.runtime,
    doc: createDocument({ name: 'Preview test' }),
    open: props.open,
    editingFeatureId: props.editingFeatureId,
    origDeltaMm: { x: 0, y: 0, z: 0 },
    origRotationDeg: { x: 0, y: 0, z: 0 },
    deltaMm: { x: 0, y: 0, z: 0 },
    rotationDeg: { x: 0, y: 0, z: 0 },
    priorMeshes: [],
  });
  return null;
}

describe('moveGizmoEditPreview ownership and parametric timeline CTA', () => {
  it('preserves unrelated externalToolPreview when useMoveEditPreview is inactive', () => {
    const foreignPreview = { tone: 'add' as const, meshes: [] as [] };
    const { runtime, set, getCurrent } = createMockRuntime(foreignPreview);
    const container = document.createElement('div');
    const root = createRoot(container);

    act(() => {
      root.render(<EditPreviewHarness runtime={runtime} open={false} editingFeatureId={null} />);
    });
    expect(set).not.toHaveBeenCalled();
    expect(getCurrent()).toBe(foreignPreview);

    act(() => {
      root.unmount();
    });
    expect(set).not.toHaveBeenCalled();
    expect(getCurrent()).toBe(foreignPreview);
  });

  it('skips parametric-owned sketches in Sketch fallback CTA and passes instanceId to Edit Params', () => {
    const base = createDocument({ name: 'Hook CTA test' });
    const comp = base.nodes[base.activeComponentId];
    if (comp?.kind !== 'component') throw new Error('missing component');
    const capSketch = {
      id: 'sk-cap-5',
      kind: 'sketch' as const,
      name: 'End B Cap 5 Sketch',
      parentId: comp.id,
      visible: false,
      locked: false,
      planeId: comp.childIds[0] ?? 'pl-xy',
      layers: [],
      activeLayerId: 'layer-1',
      entities: {},
      dimensions: {},
      constraints: {},
    };
    const doc = {
      ...base,
      activeSketchId: null,
      nodes: {
        ...base.nodes,
        [comp.id]: { ...comp, childIds: [...comp.childIds, capSketch.id] },
        [capSketch.id]: capSketch,
      },
      parametricObjects: [
        {
          id: 'inst-hook',
          definitionId: 'hook-gen',
          name: 'Parametric Hook',
          componentId: comp.id,
          values: {},
          ownedPlaneIds: [],
          ownedSketchIds: [capSketch.id],
          ownedFeatureIds: ['f-sweep'],
          updatedAt: 1,
        },
      ],
    };
    const openParamPanel = vi.fn();

    const sketchModeData = buildBottomTimelineProps({
      doc,
      uiMode: 'sketch',
      timeline: {
        features: [],
        rollback: { mode: 'end' },
        selectedFeatureId: null,
        editingFeatureId: null,
        featureStatuses: {},
        onSelect: vi.fn(),
        onEdit: vi.fn(),
        onSuppress: vi.fn(),
        onRollbackAfter: vi.fn(),
        onMove: vi.fn(),
      },
      selectedSolids: [],
      solids: [],
      canHole: false,
      canFillet: false,
      canSplit: false,
      canExtrude: false,
      newSketchOpen: false,
      onExtrudeTap: vi.fn(),
      onAddSketch: vi.fn(),
      openSketchById: vi.fn(),
      onSelectModePart: vi.fn(),
      openParamPanel,
    });
    expect(sketchModeData.contextActions.map((a) => a.id)).toEqual(['new-sketch']);

    const partModeData = buildBottomTimelineProps({
      doc,
      uiMode: 'part',
      timeline: {
        features: [],
        rollback: { mode: 'end' },
        selectedFeatureId: null,
        editingFeatureId: null,
        featureStatuses: {},
        onSelect: vi.fn(),
        onEdit: vi.fn(),
        onSuppress: vi.fn(),
        onRollbackAfter: vi.fn(),
        onMove: vi.fn(),
      },
      selectedSolids: [],
      solids: [],
      canHole: false,
      canFillet: false,
      canSplit: false,
      canExtrude: false,
      newSketchOpen: false,
      onExtrudeTap: vi.fn(),
      onAddSketch: vi.fn(),
      openSketchById: vi.fn(),
      onSelectModePart: vi.fn(),
      openParamPanel,
    });
    const editBtn = partModeData.contextActions.find((a) => a.id === 'edit-param');
    expect(editBtn).toBeDefined();
    editBtn?.onAction();
    expect(openParamPanel).toHaveBeenCalledWith('hook-gen', 'inst-hook');
  });

  it('computes edit base pivot and transform target label for imported bodies with featureId null', () => {
    const base = createDocument({ name: 'Imported label test' });
    const comp = base.nodes[base.activeComponentId];
    if (comp?.kind !== 'component') throw new Error('missing component');
    const doc = {
      ...base,
      nodes: {
        ...base.nodes,
        'body-imp': {
          id: 'body-imp',
          kind: 'body' as const,
          name: 'Imported Bracket',
          parentId: comp.id,
          visible: true,
          locked: false,
          sourceFeatureId: null,
        },
      },
    };
    const solids = [
      {
        handleId: 'mesh:body-imp',
        featureId: null,
        bodyId: 'body-imp',
        mesh: {
          positionsMm: new Float32Array([2, 0, 0, 12, 10, 10]),
          normals: new Float32Array([0, 0, 1, 0, 0, 1]),
          indices: new Uint32Array([0, 1, 0]),
          triangleCount: 1,
        },
      },
    ];
    expect(resolveTransformTargetLabel(doc, solids, ['mesh:body-imp'])).toBe('Imported Bracket');
    const editInfo = computeMoveEditBasePivot(
      solids,
      {
        id: 'mv-imp',
        kind: 'move',
        name: 'Move 1 · Imported Bracket',
        suppressed: false,
        targetKind: 'solid',
        targetIds: ['body-imp'],
        deltaMm: { x: -8, y: 0, z: 0 },
      },
      doc,
    );
    expect(editInfo.handles).toEqual(['mesh:body-imp']);
    expect(editInfo.basePivotMm.x).toBeCloseTo(15, 5);
  });
});
