import { describe, expect, it } from 'vitest';
import {
  createDocument,
  createDocumentStore,
  updateFeatureCommand,
  type HoleFeature,
} from '@3da/core';
import {
  applyHoleDraft,
  buildHoleUpdatePatch,
  defaultHoleDraft,
  draftFromHoleFeature,
  face2DToWorldPoint,
  formatHoleSummary,
  HOLE_DEFAULTS,
  validateHoleDraft,
  worldPointToFace2D,
  type HoleFacePlane,
} from './index';

describe('Hole feature module', () => {
  it('provides M6 clearance defaults and validates all hole types', () => {
    expect(HOLE_DEFAULTS.holeType).toBe('simple');
    expect(HOLE_DEFAULTS.diameterMm).toBe(6.4);
    expect(HOLE_DEFAULTS.depthMode).toBe('through');

    const empty = defaultHoleDraft();
    expect(validateHoleDraft(empty)).toEqual({
      ok: false,
      reason: 'Hover and click any face to place a hole.',
    });

    const onTop = defaultHoleDraft({
      face: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
      targetBodyId: 'ex-1',
      faceLabel: 'Extrude 1 · top face',
      facePlane: {
        originMm: { x: 0, y: 0, z: 10 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
      },
    });
    expect(validateHoleDraft(onTop).ok).toBe(false);

    const validSimple = { ...onTop, pointsMm: [{ x: 10, y: 15 }] };
    expect(validateHoleDraft(validSimple)).toEqual({ ok: true });
    expect(formatHoleSummary(validSimple, 'mm', 0.01)).toBe('Ø 6.40 mm · through');

    const badCb = {
      ...validSimple,
      holeType: 'counterbore' as const,
      counterboreDiameterMm: 5,
    };
    expect(validateHoleDraft(badCb).ok).toBe(false);

    const goodCb = { ...badCb, counterboreDiameterMm: 11, counterboreDepthMm: 4 };
    expect(validateHoleDraft(goodCb)).toEqual({ ok: true });
    expect(formatHoleSummary(goodCb, 'mm', 0.01)).toContain("C'bore Ø 11.00 mm");

    const badCs = {
      ...validSimple,
      holeType: 'countersink' as const,
      countersinkDiameterMm: 12,
      countersinkAngleDeg: 180,
    };
    expect(validateHoleDraft(badCs).ok).toBe(false);

    const goodCs = { ...badCs, countersinkAngleDeg: 90 };
    expect(validateHoleDraft(goodCs)).toEqual({ ok: true });
    expect(formatHoleSummary(goodCs, 'mm', 0.01)).toContain("C'sink Ø 12.00 mm × 90°");

    const goodCdrill = {
      ...validSimple,
      holeType: 'counterdrill' as const,
      counterboreDiameterMm: 11,
      counterboreDepthMm: 3,
      countersinkAngleDeg: 82,
    };
    expect(validateHoleDraft(goodCdrill)).toEqual({ ok: true });
    expect(formatHoleSummary(goodCdrill, 'mm', 0.01)).toContain("C'drill Ø 11.00 mm × 82°");
    expect(validateHoleDraft({ ...goodCdrill, counterboreDepthMm: 0 }).ok).toBe(false);
  });

  it('round-trips world points to 2D face-plane coordinates across oriented planes', () => {
    const planes: HoleFacePlane[] = [
      {
        originMm: { x: 0, y: 0, z: 10 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
      },
      {
        originMm: { x: 40, y: 15, z: 5 },
        normal: { x: 1, y: 0, z: 0 },
        xAxis: { x: 0, y: 1, z: 0 },
      },
      {
        originMm: { x: 5, y: -3, z: 2 },
        normal: { x: 0, y: Math.SQRT1_2, z: Math.SQRT1_2 },
        xAxis: { x: 1, y: 0, z: 0 },
      },
    ];
    const sample2d = { x: 12.5, y: -7.25 };
    for (const plane of planes) {
      const world = face2DToWorldPoint(plane, sample2d);
      const back = worldPointToFace2D(plane, world);
      expect(back.x).toBeCloseTo(sample2d.x, 6);
      expect(back.y).toBeCloseTo(sample2d.y, 6);
    }
  });

  it('commits Hole N in one undo step without adding BodyNodes and supports updateFeatureCommand', () => {
    let seq = 0;
    const nextId = (): string => {
      seq += 1;
      return `id-${String(seq)}`;
    };
    const doc = createDocument({ idGenerator: nextId });
    const store = createDocumentStore(doc);
    const bodyCountBefore = Object.values(store.getDocument().nodes).filter(
      (n) => n.kind === 'body',
    ).length;

    const draft = {
      ...defaultHoleDraft({
        face: { kind: 'face', featureId: 'ex-1', role: 'cap:end' },
        targetBodyId: 'ex-1',
        faceLabel: 'Extrude 1 · top face',
        facePlane: {
          originMm: { x: 0, y: 0, z: 10 },
          normal: { x: 0, y: 0, z: 1 },
          xAxis: { x: 1, y: 0, z: 0 },
        },
      }),
      pointsMm: [
        { x: 10, y: 10 },
        { x: 30, y: 20 },
      ],
    };

    const applied = applyHoleDraft(store, draft, nextId);
    expect(applied).not.toBeNull();
    expect(applied?.name).toBe('Hole 1');
    const comp = store.getDocument().nodes[store.getDocument().activeComponentId];
    expect(comp?.kind).toBe('component');
    const holes = comp?.kind === 'component' ? comp.features.filter((f) => f.kind === 'hole') : [];
    expect(holes).toHaveLength(1);
    expect(holes[0]?.pointsMm).toEqual([
      { x: 10, y: 10 },
      { x: 30, y: 20 },
    ]);
    const bodyCountAfter = Object.values(store.getDocument().nodes).filter(
      (n) => n.kind === 'body',
    ).length;
    expect(bodyCountAfter).toBe(bodyCountBefore);

    const hydrated = draftFromHoleFeature(holes[0] as HoleFeature, 'Extrude 1 · top face', null);
    const updatedDraft = {
      ...hydrated,
      holeType: 'counterbore' as const,
      counterboreDiameterMm: 12,
      counterboreDepthMm: 5,
      depthMode: 'distance' as const,
      distanceDepthMm: 8,
    };
    store.dispatch(
      updateFeatureCommand(
        store.getDocument().activeComponentId,
        applied?.featureId ?? '',
        buildHoleUpdatePatch(updatedDraft),
      ),
    );
    const compEdited = store.getDocument().nodes[store.getDocument().activeComponentId];
    const editedHole = compEdited?.kind === 'component' ? compEdited.features[0] : undefined;
    expect(editedHole?.kind).toBe('hole');
    if (editedHole?.kind === 'hole') {
      expect(editedHole.holeType).toBe('counterbore');
      expect(editedHole.depth).toBe(8);
      expect(editedHole.counterboreDiameterMm).toBe(12);
    }

    store.undo();
    const compUndoneEdit = store.getDocument().nodes[store.getDocument().activeComponentId];
    const undoneEdit =
      compUndoneEdit?.kind === 'component' ? compUndoneEdit.features[0] : undefined;
    if (undoneEdit?.kind === 'hole') {
      expect(undoneEdit.holeType).toBe('simple');
      expect(undoneEdit.depth).toBe('through');
    }

    store.undo();
    const compUndoneAdd = store.getDocument().nodes[store.getDocument().activeComponentId];
    expect(compUndoneAdd?.kind === 'component' ? compUndoneAdd.features : []).toHaveLength(0);
  });
});
