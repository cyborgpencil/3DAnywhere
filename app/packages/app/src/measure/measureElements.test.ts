import { describe, expect, it } from 'vitest';
import type { MeasureElementResult } from '@3da/kernel';
import type { WorldSolidMesh } from '@3da/render';
import {
  buildMeasureElementOverlayModel,
  formatEdgeMeasureReadout,
  formatFaceMeasureReadout,
  hasKernelElements,
  measureRailTooltip,
  type MeasuredElementState,
} from './measureElements';

function makeBoxSolid(): WorldSolidMesh {
  // 60 x 40 x 10 box top face (z = 10) plus one bottom-front edge (edgeId = 7)
  const positionsMm = new Float32Array([0, 0, 10, 60, 0, 10, 60, 40, 10, 0, 40, 10]);
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const indices = new Uint32Array([0, 1, 2, 0, 2, 3]);
  const edgePositionsMm = new Float32Array([0, 0, 10, 60, 0, 10]);
  return {
    handleId: 'solid-1',
    featureId: 'ex-1',
    mesh: {
      positionsMm,
      normals,
      indices,
      triangleCount: 2,
      faceGroups: [{ start: 0, count: 2, faceId: 11 }],
      edgePositionsMm,
      edgeGroups: [{ start: 0, count: 2, edgeId: 7 }],
    },
  };
}

function makeImportedMesh(): WorldSolidMesh {
  return {
    handleId: 'imported-1',
    featureId: null,
    mesh: {
      positionsMm: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      indices: new Uint32Array([0, 1, 2]),
      triangleCount: 1,
    },
  };
}

describe('measureElements', () => {
  it('distinguishes modelled solids with kernel groups from imported STL/3MF meshes', () => {
    expect(hasKernelElements(makeBoxSolid())).toBe(true);
    expect(hasKernelElements({ ...makeBoxSolid(), handleId: 'mesh:body-1' })).toBe(false);
    expect(hasKernelElements(makeImportedMesh())).toBe(false);
    expect(measureRailTooltip(false, true, false)).toBe(
      'Edge length and face area need a modelled solid',
    );
    expect(measureRailTooltip(true, true, false)).toBe('Measure (M)');
    expect(measureRailTooltip(false, true, true)).toBe('Measure (M)');
  });

  it('formats edge length and face area/perimeter in mm and inches, including approximate values', () => {
    expect(formatEdgeMeasureReadout(60, false)).toEqual({
      pillText: 'Edge length 60.00 mm',
      valueText: '60.00 mm',
      labelText: 'Edge 60.00 mm',
    });
    expect(formatEdgeMeasureReadout(60, true)).toEqual({
      pillText: 'Edge length about 60.00 mm',
      valueText: 'about 60.00 mm',
      labelText: 'Edge about 60.00 mm',
    });
    expect(formatEdgeMeasureReadout(25.4, false, { displayUnit: 'in', precision: 0.001 })).toEqual({
      pillText: 'Edge length 1.000 in',
      valueText: '1.000 in',
      labelText: 'Edge 1.000 in',
    });

    expect(formatFaceMeasureReadout(2400, 200, false)).toEqual({
      areaValueText: '2,400.00 mm²',
      perimeterValueText: '200.00 mm',
      labelText: 'Face 2,400.00 mm²',
    });
    expect(
      formatFaceMeasureReadout(645.16, 101.6, false, { displayUnit: 'in', precision: 0.001 }),
    ).toEqual({
      areaValueText: '1.000 in²',
      perimeterValueText: '4.000 in',
      labelText: 'Face 1.000 in²',
    });
    expect(formatFaceMeasureReadout(2400, 200, true)).toEqual({
      areaValueText: 'about 2,400.00 mm²',
      perimeterValueText: 'about 200.00 mm',
      labelText: 'Face about 2,400.00 mm²',
    });
  });

  it('builds hover-only and pinned overlay models for edges and faces', () => {
    const solid = makeBoxSolid();
    const project = (p: { readonly x: number; readonly y: number; readonly z: number }) => ({
      x: 100 + p.x * 2,
      y: 200 - p.y * 2,
      visible: true,
    });

    const hoverModel = buildMeasureElementOverlayModel({
      solids: [solid],
      hovered: { kind: 'edge', handleId: 'solid-1', edgeId: 7 },
      measured: null,
      project,
    });
    expect(hoverModel?.kind).toBe('edge');
    expect(hoverModel?.hoverOnly).toBe(true);
    expect(hoverModel?.segmentsPx).toHaveLength(1);
    expect(hoverModel?.endNodesPx).toHaveLength(2);
    expect(hoverModel?.readout).toBeNull();

    const edgeMeasured: MeasuredElementState = {
      ref: { kind: 'edge', handleId: 'solid-1', edgeId: 7 },
      pending: false,
      result: { kind: 'edge', approximate: false, lengthMm: 60 } satisfies MeasureElementResult,
    };
    const edgeDone = buildMeasureElementOverlayModel({
      solids: [solid],
      hovered: null,
      measured: edgeMeasured,
      project,
    });
    expect(edgeDone?.hoverOnly).toBe(false);
    expect(edgeDone?.readout?.kind).toBe('edge');
    expect(edgeDone?.labelText).toBe('Edge 60.00 mm');

    const faceDone = buildMeasureElementOverlayModel({
      solids: [solid],
      hovered: null,
      measured: {
        ref: { kind: 'face', handleId: 'solid-1', faceId: 11 },
        pending: false,
        result: { kind: 'face', approximate: false, areaMm2: 2400, perimeterMm: 200 },
      },
      project,
    });
    expect(faceDone?.kind).toBe('face');
    expect(faceDone?.segmentsPx.length).toBe(4);
    expect(faceDone?.polygonsPx.length).toBe(2);
    expect(faceDone?.labelText).toBe('Face 2,400.00 mm²');
  });
});
