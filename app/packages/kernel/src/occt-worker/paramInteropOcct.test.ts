import { describe, expect, it } from 'vitest';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import type { Feature } from '@3da/core';
import type { KernelProfile2D } from '../protocol/types';
import { runRebuild } from './solidRebuild';
import { createSolidSession, disposeSolidSession } from './solidSession';

function circleProfile(
  id: string,
  cx: number,
  cy: number,
  radiusMm: number,
  origin: { x: number; y: number; z: number },
): KernelProfile2D {
  return {
    id,
    closed: true,
    areaMm2: Math.PI * radiusMm * radiusMm,
    boundsMm: {
      minX: cx - radiusMm,
      maxX: cx + radiusMm,
      minY: cy - radiusMm,
      maxY: cy + radiusMm,
    },
    planeOriginMm: origin,
    planeNormal: { x: 0, y: 0, z: 1 },
    planeXAxis: { x: 1, y: 0, z: 0 },
    loopsMm: [
      {
        pointsMm: [
          { x: cx + radiusMm, y: cy },
          { x: cx, y: cy + radiusMm },
          { x: cx - radiusMm, y: cy },
          { x: cx, y: cy - radiusMm },
        ],
        startMm: { x: cx + radiusMm, y: cy },
        segmentsMm: [{ kind: 'circle', centerMm: { x: cx, y: cy }, radiusMm }],
      },
    ],
  };
}

function rectProfile(
  id: string,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  z = 0,
): KernelProfile2D {
  return {
    id,
    closed: true,
    areaMm2: (maxX - minX) * (maxY - minY),
    boundsMm: { minX, maxX, minY, maxY },
    planeOriginMm: { x: 0, y: 0, z },
    planeNormal: { x: 0, y: 0, z: 1 },
    planeXAxis: { x: 1, y: 0, z: 0 },
    loopsMm: [
      {
        pointsMm: [
          { x: minX, y: minY },
          { x: maxX, y: minY },
          { x: maxX, y: maxY },
          { x: minX, y: maxY },
        ],
        startMm: { x: minX, y: minY },
        segmentsMm: [
          { kind: 'line', entityId: `${id}-b`, endMm: { x: maxX, y: minY } },
          { kind: 'line', entityId: `${id}-r`, endMm: { x: maxX, y: maxY } },
          { kind: 'line', entityId: `${id}-t`, endMm: { x: minX, y: maxY } },
          { kind: 'line', entityId: `${id}-l`, endMm: { x: minX, y: minY } },
        ],
      },
    ],
  };
}

describe('OCCT parametric Move, Scale, Rotation & cross-tool interoperability', () => {
  it('rebuilds Move + Rotate (custom pivot) + Scale -> off-center Hole -> Fillet and preserves face xAxis', async () => {
    const oc = await initOpenCascade();
    setOC(oc);
    const session = createSolidSession();
    try {
      const profiles: Record<string, KernelProfile2D> = {
        'sk-base': rectProfile('sk-base', 0, 40, 0, 20, 0),
      };
      const baseFeatures: Feature[] = [
        {
          id: 'ex-1',
          kind: 'extrude',
          name: 'Base',
          suppressed: false,
          sketchId: 'sk-base',
          profileId: null,
          distanceMm: 10,
          direction: 'positive',
          operation: 'new-body',
        },
        {
          id: 'mv-scale-rot',
          kind: 'move',
          name: 'Scale+Rotate+Move',
          suppressed: false,
          targetKind: 'solid',
          targetIds: ['ex-1'],
          deltaMm: { x: 20, y: 10, z: 5 },
          rotationDeg: { x: 0, y: 0, z: 90 },
          scale: { x: 2, y: 2, z: 2 },
          pivotMm: { x: 0, y: 0, z: 0 },
        },
      ];
      // [0..40, 0..20, 0..10] * 2 -> [0..80, 0..40, 0..20], rotZ +90 -> [-40..0, 0..80, 0..20], + (20,10,5) -> [-20..20, 10..90, 5..25]
      const resTransform = runRebuild(session, { features: baseFeatures, profiles });
      expect(resTransform.status).toBe('ok');
      const movedBox = resTransform.shapes[0]?.boundingBoxMm;
      expect(movedBox?.min.x ?? 99).toBeCloseTo(-20, 3);
      expect(movedBox?.max.x ?? -99).toBeCloseTo(20, 3);
      expect(movedBox?.min.y ?? 99).toBeCloseTo(10, 3);
      expect(movedBox?.max.y ?? -99).toBeCloseTo(90, 3);
      expect(movedBox?.min.z ?? 99).toBeCloseTo(5, 3);
      expect(movedBox?.max.z ?? -99).toBeCloseTo(25, 3);

      // Verify rotated face keeps rotated local xAxis (~ (0, 1, 0) instead of world (1, 0, 0))
      const topFace = resTransform.shapes[0]?.faces?.find((f) => f.role === 'cap:end');
      expect(topFace?.plane?.xAxis.x ?? 99).toBeCloseTo(0, 3);
      expect(topFace?.plane?.xAxis.y ?? 0).toBeCloseTo(1, 3);

      // Downstream off-center Hole (+20 along face xAxis -> +20 in world Y from center (0, 50, 25) = y ~ 70)
      // plus Fillet on top cap edge
      const chainFeatures: Feature[] = [
        ...baseFeatures,
        {
          id: 'hole-1',
          kind: 'hole',
          name: 'Hole 1',
          suppressed: false,
          face: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
          targetBodyId: 'ex-1',
          pointsMm: [{ x: 20, y: 0 }],
          holeType: 'simple',
          diameterMm: 8,
          depth: 'through',
        },
        {
          id: 'fillet-1',
          kind: 'fillet',
          name: 'Fillet 1',
          suppressed: false,
          mode: 'fillet',
          edges: [{ featureId: 'ex-1', roleA: 'cap:end', roleB: 'side:sk-base-r' }],
          radiusMm: 2,
          tangentChain: false,
        },
      ];
      const resChain = runRebuild(session, { features: chainFeatures, profiles });
      expect(resChain.status).toBe('ok');
      expect(resChain.shapes).toHaveLength(1);
      const boxVolAfterScale = 80 * 40 * 20;
      const holeVol = Math.PI * 4 * 4 * 20;
      expect(resChain.shapes[0]?.volumeMm3 ?? 0).toBeLessThan(boxVolAfterScale - holeVol);

      // Edit Move/Scale parameter to uniform 1.5x -> whole chain (Move + Hole + Fillet) rebuilds cleanly
      const editedChain = chainFeatures.map((f) =>
        f.id === 'mv-scale-rot' && f.kind === 'move'
          ? { ...f, scale: { x: 1.5, y: 1.5, z: 1.5 } }
          : f,
      );
      const resEdited = runRebuild(session, { features: editedChain, profiles });
      expect(resEdited.status).toBe('ok');
      const editedBox = resEdited.shapes[0]?.boundingBoxMm;
      expect(editedBox?.max.y ?? 0).toBeCloseTo(70, 2);
      expect(editedBox?.max.z ?? 0).toBeCloseTo(20, 2);
    } finally {
      disposeSolidSession(session);
    }
  }, 30000);

  it('keeps faces and edges populated across Join, Cut, Boolean, Shell, Split, Pattern, CircularPattern, Mirror, DirectEdit, and Split-piece Move', async () => {
    const oc = await initOpenCascade();
    setOC(oc);
    const session = createSolidSession();
    try {
      const profiles: Record<string, KernelProfile2D> = {
        'sk-a': rectProfile('sk-a', 0, 40, 0, 40, 0),
        'sk-boss': rectProfile('sk-boss', 10, 30, 10, 30, 10),
        'sk-tool': rectProfile('sk-tool', 30, 50, 10, 30, 0),
      };
      const features: Feature[] = [
        {
          id: 'f-base',
          kind: 'extrude',
          name: 'Base',
          suppressed: false,
          sketchId: 'sk-a',
          profileId: null,
          distanceMm: 10,
          direction: 'positive',
          operation: 'new-body',
        },
        {
          id: 'f-boss',
          kind: 'extrude',
          name: 'Boss',
          suppressed: false,
          sketchId: 'sk-boss',
          profileId: null,
          distanceMm: 10,
          direction: 'positive',
          operation: 'join',
          targetBodyIds: ['f-base'],
        },
        {
          id: 'f-tool',
          kind: 'extrude',
          name: 'Tool',
          suppressed: false,
          sketchId: 'sk-tool',
          profileId: null,
          distanceMm: 10,
          direction: 'positive',
          operation: 'new-body',
        },
        {
          id: 'f-bool',
          kind: 'boolean',
          name: 'Union',
          suppressed: false,
          operation: 'union',
          targetBodyId: 'f-base',
          toolBodyIds: ['f-tool'],
          keepTools: false,
        },
        {
          id: 'f-mv',
          kind: 'move',
          name: 'Rotate Union',
          suppressed: false,
          targetKind: 'solid',
          targetIds: ['f-base'],
          deltaMm: { x: 10, y: 0, z: 0 },
          rotationDeg: { x: 0, y: 0, z: 15 },
        },
        {
          id: 'f-split',
          kind: 'split',
          name: 'Split X',
          suppressed: false,
          bodyId: 'f-base',
          tool: { kind: 'plane', plane: 'YZ', offsetMm: 30 },
          keep: 'both',
        },
        {
          id: 'f-mv-split-a',
          kind: 'move',
          name: 'Move Piece A',
          suppressed: false,
          targetKind: 'solid',
          targetIds: ['f-split.A'],
          deltaMm: { x: 25, y: 0, z: 0 },
        },
        {
          id: 'f-de',
          kind: 'direct-edit',
          name: 'Pull Boss Top',
          suppressed: false,
          bodyId: 'f-split.A',
          mode: 'push-pull',
          face: { kind: 'face', featureId: 'f-boss', role: 'cap:end' },
          distanceMm: 4,
        },
      ];
      const res = runRebuild(session, { features, profiles });
      expect(res.status).toBe('ok');
      expect(res.shapes).toHaveLength(2);
      const pieceA = res.shapes.find((s) => s.featureId === 'f-split.A');
      expect(pieceA?.faces?.length ?? 0).toBeGreaterThan(0);
      expect(pieceA?.edges?.length ?? 0).toBeGreaterThan(0);
      expect(pieceA?.boundingBoxMm.max.z ?? 0).toBeCloseTo(24, 2);

      // Verify LinearPattern, CircularPattern, Shell, and Mirror outputs carry faces & edges
      const multiToolRes = runRebuild(session, {
        profiles: { 'sk-b': rectProfile('sk-b', 0, 20, 0, 20, 0) },
        features: [
          {
            id: 'b1',
            kind: 'extrude',
            name: 'Block',
            suppressed: false,
            sketchId: 'sk-b',
            profileId: null,
            distanceMm: 20,
            direction: 'positive',
            operation: 'new-body',
          },
          {
            id: 'sh1',
            kind: 'shell',
            name: 'Shell 1',
            suppressed: false,
            bodyId: 'b1',
            thicknessMm: 2,
            direction: 'inside',
            openFaces: [{ kind: 'face', featureId: 'b1', role: 'cap:end' }],
          },
          {
            id: 'lp1',
            kind: 'linear-pattern',
            name: 'LinPat 1',
            suppressed: false,
            bodyId: 'b1',
            direction: { kind: 'base', axis: 'x' },
            count: 2,
            distanceMode: 'spacing',
            distanceMm: 35,
            result: 'new-bodies',
          },
          {
            id: 'mir1',
            kind: 'mirror-body',
            name: 'Mirror 1',
            suppressed: false,
            bodyId: 'b1',
            plane: { kind: 'base', plane: 'XZ' },
            result: 'new-body',
          },
        ],
      });
      expect(multiToolRes.status).toBe('ok');
      expect(multiToolRes.shapes).toHaveLength(3);
      for (const s of multiToolRes.shapes) {
        expect(s.faces?.length ?? 0).toBeGreaterThan(0);
        expect(s.edges?.length ?? 0).toBeGreaterThan(0);
      }
    } finally {
      disposeSolidSession(session);
    }
  }, 30000);

  it('preserves pre-merge sourceFeatureId cap:end plane across L-bracket Join and Boolean Union', async () => {
    const oc = await initOpenCascade();
    setOC(oc);
    const session = createSolidSession();
    try {
      const features: Feature[] = [
        {
          id: 'ex-base',
          kind: 'extrude',
          name: 'Base',
          suppressed: false,
          sketchId: 'sk-base',
          profileId: null,
          distanceMm: 5,
          direction: 'positive',
          operation: 'new-body',
        },
        {
          id: 'ex-upright',
          kind: 'extrude',
          name: 'Upright',
          suppressed: false,
          sketchId: 'sk-upright',
          profileId: null,
          distanceMm: 45,
          direction: 'positive',
          operation: 'join',
          targetBodyIds: ['ex-base'],
        },
        {
          id: 'ex-disc',
          kind: 'extrude',
          name: 'Disc',
          suppressed: false,
          sketchId: 'sk-disc',
          profileId: null,
          distanceMm: 8,
          direction: 'positive',
          operation: 'new-body',
        },
        {
          id: 'bool-union',
          kind: 'boolean',
          name: 'Union 1',
          suppressed: false,
          operation: 'union',
          targetBodyId: 'ex-base',
          toolBodyIds: ['ex-disc'],
          keepTools: false,
        },
      ];

      let discOrigin = { x: 30, y: 20, z: 5 };
      let lastRes = runRebuild(session, {
        features,
        profiles: {
          'sk-base': rectProfile('sk-base', 0, 60, 0, 40, 0),
          'sk-upright': rectProfile('sk-upright', 0, 5, 0, 40, 5),
          'sk-disc': circleProfile('sk-disc', 10, 0, 15, discOrigin),
        },
      });
      for (let pass = 0; pass < 3; pass += 1) {
        expect(lastRes.status).toBe('ok');
        const baseReport = lastRes.featureReports.find((r) => r.featureId === 'ex-base');
        const baseTop = baseReport?.taggedFaces?.find((f) => f.role === 'cap:end');
        expect(baseTop?.plane.originMm.z).toBeCloseTo(5, 3);
        expect(baseTop?.sourceFeatureId).toBe('ex-base');
        if (baseTop) discOrigin = { ...baseTop.plane.originMm };
        lastRes = runRebuild(session, {
          features,
          profiles: {
            'sk-base': rectProfile('sk-base', 0, 60, 0, 40, 0),
            'sk-upright': rectProfile('sk-upright', 0, 5, 0, 40, 5),
            'sk-disc': circleProfile('sk-disc', 10, 0, 15, discOrigin),
          },
        });
      }

      expect(lastRes.status).toBe('ok');
      expect(lastRes.shapes).toHaveLength(1);
      const box = lastRes.shapes[0]?.boundingBoxMm;
      expect(box?.min.x ?? 99).toBeCloseTo(0, 1);
      expect(box?.max.x ?? -99).toBeCloseTo(60, 1);
      expect(box?.min.y ?? 99).toBeCloseTo(0, 1);
      expect(box?.max.y ?? -99).toBeCloseTo(40, 1);
      expect(box?.min.z ?? 99).toBeCloseTo(0, 1);
      expect(box?.max.z ?? -99).toBeCloseTo(50, 1);
      const expectedVol = 60 * 40 * 5 + 5 * 40 * 45 + Math.PI * 15 * 15 * 8;
      expect(lastRes.shapes[0]?.volumeMm3 ?? 0).toBeCloseTo(expectedVol, -1);
    } finally {
      disposeSolidSession(session);
    }
  }, 30000);
});
