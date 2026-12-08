import { describe, expect, it } from 'vitest';
import {
  addAxisCommand,
  addPlaneCommand,
  addPointCommand,
  createDocument,
  findBasePlaneId,
} from '@3da/core';
import { sketchToSvg } from '@3da/io';
import {
  collectVisibleConstructionVisuals,
  resolveAddAxisDraft,
  resolveAddPlaneDraft,
  resolveAddPointDraft,
} from './constructHelpers';

describe('construct helpers and non-exporting guarantee (C26, C31)', () => {
  it('resolves offset and angled plane drafts and builds live preview sheets', () => {
    const doc = createDocument({ name: 'PlaneDraft' });
    const xyId = findBasePlaneId(doc, 'XY') ?? '';
    const offRes = resolveAddPlaneDraft(
      doc,
      {
        mode: 'offset',
        fromId: xyId,
        offsetMm: 20,
        hingeId: 'base:x',
        angleDeg: 45,
        name: 'Plane 1',
      },
      null,
      null,
    );
    expect(offRes.errorMessage).toBeNull();
    expect(offRes.frame.origin).toEqual({ x: 0, y: 0, z: 20 });
    expect(offRes.previews).toHaveLength(2);

    const angRes = resolveAddPlaneDraft(
      doc,
      {
        mode: 'angle',
        fromId: xyId,
        offsetMm: 20,
        hingeId: 'base:x',
        angleDeg: 45,
        name: 'Plane 2',
      },
      null,
      null,
    );
    expect(angRes.errorMessage).toBeNull();
    expect(angRes.frame.normal.y).toBeCloseTo(-Math.SQRT1_2, 5);
  });

  it('resolves axis and point drafts and rejects degenerate inputs', () => {
    const doc = createDocument({ name: 'ConstructDraft' });
    const xyId = findBasePlaneId(doc, 'XY') ?? '';
    const xzId = findBasePlaneId(doc, 'XZ') ?? '';

    const badAxis = resolveAddAxisDraft(
      doc,
      {
        method: 'two-points',
        pointA: { x: 1, y: 1, z: 1 },
        pointB: { x: 1, y: 1, z: 1 },
        lineId: '',
        cylinderLabel: null,
        planeAId: xyId,
        planeBId: xzId,
        name: 'Axis 1',
      },
      null,
    );
    expect(badAxis.errorMessage).toContain('coincide');

    const ixAxis = resolveAddAxisDraft(
      doc,
      {
        method: 'plane-intersection',
        pointA: { x: 0, y: 0, z: 0 },
        pointB: { x: 40, y: 0, z: 0 },
        lineId: '',
        cylinderLabel: null,
        planeAId: xyId,
        planeBId: xzId,
        name: 'Axis 1',
      },
      null,
    );
    expect(ixAxis.errorMessage).toBeNull();
    expect(Math.abs(ixAxis.pose?.direction.x ?? 0)).toBeCloseTo(1, 5);

    const ptRes = resolveAddPointDraft(
      doc,
      {
        method: 'intersection',
        coords: { x: 0, y: 0, z: 0 },
        pointA: { x: 0, y: 0, z: 0 },
        pointB: { x: 10, y: 10, z: 10 },
        centerId: '',
        planeId: xyId,
        axisId: 'base:z',
        name: 'Point 1',
      },
      null,
    );
    expect(ptRes.errorMessage).toBeNull();
    expect(ptRes.positionMm).toEqual({ x: 0, y: 0, z: 0 });
  });

  it('collects visible construction visuals and excludes plane/axis/point nodes from SVG export', () => {
    let doc = createDocument({ name: 'NonExport' });
    const xyId = findBasePlaneId(doc, 'XY') ?? '';
    doc = addPlaneCommand({
      id: 'pl-vis',
      kind: 'plane',
      name: 'Plane 1',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      originMm: { x: 0, y: 0, z: 20 },
      normal: { x: 0, y: 0, z: 1 },
      xAxis: { x: 1, y: 0, z: 0 },
      source: { kind: 'offset', referencePlaneId: xyId, offsetMm: 20 },
    }).apply(doc).nextDoc;
    doc = addAxisCommand({
      id: 'ax-vis',
      kind: 'axis',
      name: 'Axis 1',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      originMm: { x: 0, y: 0, z: 0 },
      direction: { x: 1, y: 0, z: 0 },
    }).apply(doc).nextDoc;
    doc = addPointCommand({
      id: 'pt-vis',
      kind: 'point',
      name: 'Point 1',
      parentId: doc.activeComponentId,
      visible: true,
      locked: false,
      positionMm: { x: 5, y: 5, z: 5 },
    }).apply(doc).nextDoc;

    const vis = collectVisibleConstructionVisuals(doc, null);
    expect(vis.planes).toHaveLength(1);
    expect(vis.lines).toHaveLength(1);
    expect(vis.points).toHaveLength(1);

    const activeSketchId = doc.activeSketchId;
    const sketchNode = activeSketchId ? doc.nodes[activeSketchId] : undefined;
    if (sketchNode?.kind === 'sketch') {
      const svg = sketchToSvg(sketchNode);
      expect(svg).not.toContain('Plane 1');
      expect(svg).not.toContain('Axis 1');
      expect(svg).not.toContain('Point 1');
    }
  });
});
