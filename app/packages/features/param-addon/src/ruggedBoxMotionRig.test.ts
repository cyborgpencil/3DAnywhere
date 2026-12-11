import { describe, expect, it } from 'vitest';
import {
  applyParametricObjectCommand,
  createDocument,
  createDocumentStore,
  evaluateMotionTransforms,
  type BodyNode,
  type ProjectDocument,
} from '@3da/core';
import {
  CASE_WITH_INSERTS_DEFINITION,
  RUGGED_BOX_DEFINITION,
  resolveDefinitionValues,
} from './builtinDefinitions';
import { buildParametricPlan } from './buildParametricPlan';
import { buildRuggedBoxMotionRig, isAnimatableBoxDefinition } from './ruggedBoxMotionRig';

function docWithGeneratedBodies(latchStyle: 'clip' | 'draw' = 'clip'): {
  readonly doc: ProjectDocument;
  readonly instanceId: string;
  readonly bodyByName: ReadonlyMap<string, string>;
} {
  const baseDoc = createDocument({ name: 'Rugged Animate Test' });
  const store = createDocumentStore(baseDoc);
  const vals = {
    ...resolveDefinitionValues(RUGGED_BOX_DEFINITION, { latchStyle, nuts: false, inserts: false }),
  };
  const plan = buildParametricPlan(RUGGED_BOX_DEFINITION, vals, {
    componentId: baseDoc.activeComponentId,
    instanceId: 'inst-box-1',
  });
  if (!plan.input) throw new Error('Expected valid rugged box plan');
  store.dispatch(applyParametricObjectCommand(plan.input));
  const after = store.getDocument();
  const comp = after.nodes[after.activeComponentId];
  if (comp?.kind !== 'component') throw new Error('Expected component');

  const extraNodes: Record<string, BodyNode> = {};
  const bodyByName = new Map<string, string>();
  const newBodyNames = new Set([
    'Bottom Angle Break',
    'Bottom Edge Chamfer',
    'Bottom Shell',
    'Top Shell',
    'Latch Arm 1',
    'Latch Arm 2',
    'Latch 1 Top Screw Head',
    'Latch 2 Top Screw Head',
  ]);
  for (const feat of comp.features) {
    if (!newBodyNames.has(feat.name)) continue;
    const bodyId = `body-${feat.id}`;
    bodyByName.set(feat.name, bodyId);
    extraNodes[bodyId] = {
      id: bodyId,
      kind: 'body',
      name: feat.name,
      parentId: comp.id,
      visible: true,
      locked: false,
      sourceFeatureId: feat.id,
    };
  }
  const doc: ProjectDocument = {
    ...after,
    nodes: { ...after.nodes, ...extraNodes },
  };
  return { doc, instanceId: 'inst-box-1', bodyByName };
}

describe('ruggedBoxMotionRig', () => {
  it('recognizes Rugged Storage Box definitions only', () => {
    expect(isAnimatableBoxDefinition(RUGGED_BOX_DEFINITION.id)).toBe(true);
    expect(isAnimatableBoxDefinition(CASE_WITH_INSERTS_DEFINITION.id)).toBe(false);
  });

  it('builds a staged Clip latch & rear-hinge rig whose lid opens -105° and latches swing outward without mutating doc', () => {
    const { doc, instanceId, bodyByName } = docWithGeneratedBodies('clip');
    const inst = doc.parametricObjects?.find((item) => item.id === instanceId);
    expect(inst).toBeDefined();
    if (!inst) return;

    const rig = buildRuggedBoxMotionRig(doc, inst);
    expect(rig).not.toBeNull();
    if (!rig) return;

    expect(doc.motion).toBeUndefined();
    expect(rig.durationSec).toBe(5);
    expect(rig.joints.map((j) => j.name)).toEqual(
      expect.arrayContaining([
        'Lid Rear Hinge',
        'Latch Arm 1 Pivot',
        'Latch Arm 2 Pivot',
        'Lid Fastener 1',
        'Lid Fastener 2',
      ]),
    );

    const lidJoint = rig.joints.find((j) => j.name === 'Lid Rear Hinge');
    expect(lidJoint?.min).toBe(-105);
    expect(lidJoint?.max).toBe(0);
    expect(lidJoint?.axis).toEqual({ x: 1, y: 0, z: 0 });
    expect(lidJoint?.anchor.y).toBeGreaterThan(50);

    const latch1 = rig.joints.find((j) => j.name === 'Latch Arm 1 Pivot');
    expect(latch1?.min).toBe(-75);
    expect(latch1?.max).toBe(0);
    expect(latch1?.parentId).toBe(bodyByName.get('Top Shell'));

    const lidBodyId = bodyByName.get('Top Shell');
    const latchBodyId = bodyByName.get('Latch Arm 1');
    const lidScrewId = bodyByName.get('Latch 1 Top Screw Head');
    expect(lidBodyId && latchBodyId && lidScrewId).toBeTruthy();
    if (!lidBodyId || !latchBodyId || !lidScrewId) return;

    const evalDoc: ProjectDocument = { ...doc, motion: rig };

    // t = 0: closed
    expect(evaluateMotionTransforms(evalDoc, 0).size).toBe(0);

    // t = 1.0 s: latches fully unlatched while lid is barely starting to lift
    const atOne = evaluateMotionTransforms(evalDoc, 1.0);
    expect(atOne.get(latchBodyId)).toBeDefined();
    expect(atOne.get(lidBodyId)).toBeDefined();

    // t = 2.2 s: lid fully open (-105 deg), lid fasteners move along with lid
    const atOpen = evaluateMotionTransforms(evalDoc, 2.2);
    expect(atOpen.get(lidBodyId)).toBeDefined();
    expect(atOpen.get(lidScrewId)).toEqual(atOpen.get(lidBodyId));

    // t = 5.0 s: back to closed rest pose
    expect(evaluateMotionTransforms(evalDoc, 5.0).size).toBe(0);
  });

  it('anchors Draw latches to Bottom Shell pivot with positive outward swing', () => {
    const { doc, instanceId, bodyByName } = docWithGeneratedBodies('draw');
    const inst = doc.parametricObjects?.find((item) => item.id === instanceId);
    if (!inst) throw new Error('missing instance');
    const rig = buildRuggedBoxMotionRig(doc, inst);
    expect(rig).not.toBeNull();
    const latch1 = rig?.joints.find((j) => j.name === 'Latch Arm 1 Pivot');
    const bottomId =
      bodyByName.get('Bottom Angle Break') ??
      bodyByName.get('Bottom Edge Chamfer') ??
      bodyByName.get('Bottom Shell');
    expect(latch1?.parentId).toBe(bottomId);
    expect(latch1?.min).toBe(0);
    expect(latch1?.max).toBe(75);
  });

  it('tracks live CutFeature tip IDs for feature-backed parametric bodies when no BodyNodes exist', () => {
    const baseDoc = createDocument({ name: 'Tip Tracking Test' });
    const store = createDocumentStore(baseDoc);
    const plan = buildParametricPlan(
      RUGGED_BOX_DEFINITION,
      resolveDefinitionValues(RUGGED_BOX_DEFINITION, {
        latchStyle: 'clip',
        nuts: false,
        inserts: false,
      }),
      { componentId: baseDoc.activeComponentId, instanceId: 'inst-raw' },
    );
    if (!plan.input) throw new Error('Expected plan');
    store.dispatch(applyParametricObjectCommand(plan.input));
    const doc = store.getDocument();
    const comp = doc.nodes[doc.activeComponentId];
    if (comp?.kind !== 'component') throw new Error('Expected component');
    const inst = doc.parametricObjects?.[0];
    if (!inst) throw new Error('Expected instance');

    const rig = buildRuggedBoxMotionRig(doc, inst);
    expect(rig).not.toBeNull();
    const lidJoint = rig?.joints.find((j) => j.name === 'Lid Rear Hinge');
    const latchJoint = rig?.joints.find((j) => j.name === 'Latch Arm 1 Pivot');
    const featName = (id: string | undefined) => comp.features.find((f) => f.id === id)?.name;
    // Kernel CutFeature updates live shape.featureId to the final cut on each body:
    expect(featName(lidJoint?.parentId)).toBe('Catch Ear Hole');
    expect(featName(lidJoint?.childId)).toBe('Latch Ear Hole');
    expect(featName(latchJoint?.childId)).toBe('Latch Arm 1 Holes');
  });
});
