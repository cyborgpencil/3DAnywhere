import { describe, expect, it } from 'vitest';
import { createDocument } from './factory';
import {
  clampJointValue,
  evaluateJointValues,
  evaluateMotionTransforms,
  evaluateTrackValue,
  identityMat4,
  isIdentityMat4,
  motionBodiesUnder,
  multiplyMat4,
  rotationAboutAxisMat4,
  translationAlongAxisMat4,
} from './motionKinematics';
import type { MotionJoint, MotionProjectData } from './motionTypes';
import type { DocumentNode, ProjectDocument, Vec3 } from './types';

function apply(m: readonly number[], p: Vec3): Vec3 {
  return {
    x: (m[0] ?? 0) * p.x + (m[4] ?? 0) * p.y + (m[8] ?? 0) * p.z + (m[12] ?? 0),
    y: (m[1] ?? 0) * p.x + (m[5] ?? 0) * p.y + (m[9] ?? 0) * p.z + (m[13] ?? 0),
    z: (m[2] ?? 0) * p.x + (m[6] ?? 0) * p.y + (m[10] ?? 0) * p.z + (m[14] ?? 0),
  };
}

function expectPoint(actual: Vec3, expected: Vec3): void {
  expect(actual.x).toBeCloseTo(expected.x, 6);
  expect(actual.y).toBeCloseTo(expected.y, 6);
  expect(actual.z).toBeCloseTo(expected.z, 6);
}

function joint(
  over: Partial<MotionJoint> & Pick<MotionJoint, 'id' | 'parentId' | 'childId'>,
): MotionJoint {
  return {
    name: over.id,
    kind: 'revolute',
    anchor: { x: 0, y: 0, z: 0 },
    axis: { x: 0, y: 0, z: 1 },
    min: null,
    max: null,
    value: 0,
    ...over,
  };
}

/** A document whose active component holds the given bodies, plus optional sub-components. */
function docWith(
  bodies: readonly string[],
  motion: MotionProjectData,
  groups: Readonly<Record<string, readonly string[]>> = {},
): ProjectDocument {
  const base = createDocument();
  const root = base.nodes[base.activeComponentId];
  if (root?.kind !== 'component') throw new Error('expected a component');
  const nodes: Record<string, DocumentNode> = { ...base.nodes };
  for (const id of bodies) {
    nodes[id] = { id, kind: 'body', name: id, sourceFeatureId: null } as unknown as DocumentNode;
  }
  for (const [id, childIds] of Object.entries(groups)) {
    nodes[id] = { ...root, id, name: id, childIds: [...childIds] };
  }
  nodes[root.id] = { ...root, childIds: [...root.childIds, ...bodies, ...Object.keys(groups)] };
  return { ...base, nodes, motion };
}

describe('motion kinematics', () => {
  it('rotates a body about an anchor and axis (right-handed)', () => {
    const m = rotationAboutAxisMat4({ x: 10, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, 90);
    expectPoint(apply(m, { x: 20, y: 0, z: 0 }), { x: 10, y: 10, z: 0 });
    expectPoint(apply(m, { x: 10, y: 0, z: 5 }), { x: 10, y: 0, z: 5 });
  });

  it('slides along a normalised axis', () => {
    const m = translationAlongAxisMat4({ x: 0, y: 2, z: 0 }, 7);
    expectPoint(apply(m, { x: 1, y: 1, z: 1 }), { x: 1, y: 8, z: 1 });
    expect(isIdentityMat4(identityMat4())).toBe(true);
    expect(isIdentityMat4(m)).toBe(false);
  });

  it('multiplies column-major matrices with the right operand applied first', () => {
    const rot = rotationAboutAxisMat4({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, 90);
    const move = translationAlongAxisMat4({ x: 1, y: 0, z: 0 }, 5);
    expectPoint(apply(multiplyMat4(move, rot), { x: 1, y: 0, z: 0 }), { x: 5, y: 1, z: 0 });
    expectPoint(apply(multiplyMat4(rot, move), { x: 1, y: 0, z: 0 }), { x: 0, y: 6, z: 0 });
  });

  it('clamps limits, holds fixed joints still and interpolates keys linearly with held ends', () => {
    const hinge = joint({ id: 'j', parentId: 'a', childId: 'b', min: 0, max: 85, value: 30 });
    expect(clampJointValue(hinge, -10)).toBe(0);
    expect(clampJointValue(hinge, 120)).toBe(85);
    expect(clampJointValue({ ...hinge, kind: 'fixed' }, 40)).toBe(0);
    const track = {
      jointId: 'j',
      keys: [
        { t: 1, value: 10 },
        { t: 3, value: 50 },
      ],
    };
    expect(evaluateTrackValue(hinge, undefined, 2)).toBe(30);
    expect(evaluateTrackValue(hinge, track, 0)).toBe(10);
    expect(evaluateTrackValue(hinge, track, 2)).toBe(30);
    expect(evaluateTrackValue(hinge, track, 9)).toBe(50);
    expect(evaluateTrackValue(hinge, { jointId: 'j', keys: [] }, 1)).toBe(30);
  });

  it('moves only the child body, none at rest, and lets a live pose override the keys', () => {
    const motion: MotionProjectData = {
      durationSec: 5,
      joints: [
        joint({ id: 'j1', parentId: 'base', childId: 'arm', anchor: { x: 10, y: 0, z: 0 } }),
      ],
      tracks: [
        {
          jointId: 'j1',
          keys: [
            { t: 0, value: 0 },
            { t: 2, value: 90 },
          ],
        },
      ],
    };
    const doc = docWith(['base', 'arm'], motion);
    expect(evaluateMotionTransforms(doc, 0).size).toBe(0);
    const at1 = evaluateMotionTransforms(doc, 1);
    expect([...at1.keys()]).toEqual(['arm']);
    expectPoint(apply(at1.get('arm') ?? [], { x: 20, y: 0, z: 0 }), {
      x: 10 + 10 * Math.cos(Math.PI / 4),
      y: 10 * Math.sin(Math.PI / 4),
      z: 0,
    });
    const overridden = evaluateMotionTransforms(doc, 0, { j1: 90 });
    expectPoint(apply(overridden.get('arm') ?? [], { x: 20, y: 0, z: 0 }), { x: 10, y: 10, z: 0 });
    expect(evaluateJointValues(doc.motion, 1).get('j1')).toBeCloseTo(45, 9);
  });

  it('chains joints: a grandchild inherits its parent joint and adds its own', () => {
    const motion: MotionProjectData = {
      durationSec: 5,
      joints: [
        joint({ id: 'j1', parentId: 'base', childId: 'arm', value: 90 }),
        joint({
          id: 'j2',
          kind: 'slider',
          parentId: 'arm',
          childId: 'tip',
          axis: { x: 1, y: 0, z: 0 },
          value: 5,
        }),
      ],
      tracks: [],
    };
    const doc = docWith(['base', 'arm', 'tip'], motion);
    const m = evaluateMotionTransforms(doc, 0);
    expectPoint(apply(m.get('arm') ?? [], { x: 10, y: 0, z: 0 }), { x: 0, y: 10, z: 0 });
    // The slide runs along the arm's own, already turned, +X axis (world +Y).
    expectPoint(apply(m.get('tip') ?? [], { x: 10, y: 0, z: 0 }), { x: 0, y: 15, z: 0 });
  });

  it('moves every body of a component together and resolves the most specific joint', () => {
    const motion: MotionProjectData = {
      durationSec: 5,
      joints: [
        joint({
          id: 'outer',
          kind: 'slider',
          parentId: 'base',
          childId: 'unit',
          axis: { x: 1, y: 0, z: 0 },
          value: 4,
        }),
        joint({
          id: 'inner',
          kind: 'slider',
          parentId: 'plate',
          childId: 'pin',
          axis: { x: 0, y: 0, z: 1 },
          value: 3,
        }),
      ],
      tracks: [],
    };
    const doc = docWith(['base', 'plate', 'pin'], motion, { unit: ['plate', 'pin'] });
    expect(motionBodiesUnder(doc, 'unit')).toEqual(['plate', 'pin']);
    const m = evaluateMotionTransforms(doc, 0);
    expectPoint(apply(m.get('plate') ?? [], { x: 0, y: 0, z: 0 }), { x: 4, y: 0, z: 0 });
    expectPoint(apply(m.get('pin') ?? [], { x: 0, y: 0, z: 0 }), { x: 4, y: 0, z: 3 });
  });

  it('skips a joint loop instead of hanging', () => {
    const motion: MotionProjectData = {
      durationSec: 5,
      joints: [
        joint({
          id: 'a',
          kind: 'slider',
          parentId: 'y',
          childId: 'x',
          axis: { x: 1, y: 0, z: 0 },
          value: 1,
        }),
        joint({
          id: 'b',
          kind: 'slider',
          parentId: 'x',
          childId: 'y',
          axis: { x: 1, y: 0, z: 0 },
          value: 1,
        }),
      ],
      tracks: [],
    };
    const doc = docWith(['x', 'y'], motion);
    expect(() => evaluateMotionTransforms(doc, 0)).not.toThrow();
  });
});
