import type { NodeId } from './ids';
import type { BasePlaneName, PlaneNode, ProjectDocument, Vec3 } from './types';

/** The three opposite-side base planes (same origin, mirrored normal). */
export type OppositeBasePlaneName = 'XY-' | 'XZ-' | 'YZ-';

/** One of the six sketch base planes: the three document planes plus their opposite sides. */
export type SketchBasePlaneChoice = BasePlaneName | OppositeBasePlaneName;

export type SketchBasePlaneInfo = {
  readonly plane: SketchBasePlaneChoice;
  /** View-cube face the plane normal points toward (the face you look at it from). */
  readonly face: 'Top' | 'Bottom' | 'Back' | 'Front' | 'Right' | 'Left';
  readonly label: string;
  readonly testSlug: string;
  readonly normal: Vec3;
  readonly xAxis: Vec3;
  /** The coplanar plane facing the other way. */
  readonly opposite: SketchBasePlaneChoice;
};

/**
 * Six base planes (2026-12-08, `design/sketch-part-batch2` spb2-01). The first three are the
 * document planes; the opposite ones are created on first use as locked `free` plane nodes.
 * Frames follow `y = normal x xAxis`; the opposites keep the cube face's screen orientation
 * (Bottom: y = -Y, Front: y = +Z, Left: x = -Y and y = +Z).
 */
export const SKETCH_BASE_PLANES: readonly SketchBasePlaneInfo[] = [
  {
    plane: 'XY',
    face: 'Top',
    label: 'Top · XY',
    testSlug: 'xy',
    normal: { x: 0, y: 0, z: 1 },
    xAxis: { x: 1, y: 0, z: 0 },
    opposite: 'XY-',
  },
  {
    plane: 'XY-',
    face: 'Bottom',
    label: 'Bottom · XY−',
    testSlug: 'xy-bottom',
    normal: { x: 0, y: 0, z: -1 },
    xAxis: { x: 1, y: 0, z: 0 },
    opposite: 'XY',
  },
  {
    plane: 'XZ',
    face: 'Back',
    label: 'Back · XZ',
    testSlug: 'xz',
    normal: { x: 0, y: 1, z: 0 },
    xAxis: { x: 1, y: 0, z: 0 },
    opposite: 'XZ-',
  },
  {
    plane: 'XZ-',
    face: 'Front',
    label: 'Front · XZ−',
    testSlug: 'xz-front',
    normal: { x: 0, y: -1, z: 0 },
    xAxis: { x: 1, y: 0, z: 0 },
    opposite: 'XZ',
  },
  {
    plane: 'YZ',
    face: 'Right',
    label: 'Right · YZ',
    testSlug: 'yz',
    normal: { x: 1, y: 0, z: 0 },
    xAxis: { x: 0, y: 1, z: 0 },
    opposite: 'YZ-',
  },
  {
    plane: 'YZ-',
    face: 'Left',
    label: 'Left · YZ−',
    testSlug: 'yz-left',
    normal: { x: -1, y: 0, z: 0 },
    xAxis: { x: 0, y: -1, z: 0 },
    opposite: 'YZ',
  },
];

export function sketchBasePlaneInfo(plane: SketchBasePlaneChoice): SketchBasePlaneInfo {
  const info = SKETCH_BASE_PLANES.find((p) => p.plane === plane);
  if (!info) throw new Error(`Unknown base plane "${plane}".`);
  return info;
}

export function isOppositeBasePlane(plane: SketchBasePlaneChoice): plane is OppositeBasePlaneName {
  return plane === 'XY-' || plane === 'XZ-' || plane === 'YZ-';
}

function oppositePlaneName(plane: OppositeBasePlaneName): string {
  return `${plane.slice(0, 2)}\u2212 Plane`;
}

/** Finds an existing opposite-side base plane node under the active component. */
export function findOppositeBasePlaneId(
  doc: ProjectDocument,
  plane: OppositeBasePlaneName,
): NodeId | undefined {
  const name = oppositePlaneName(plane);
  for (const node of Object.values(doc.nodes)) {
    if (
      node.kind === 'plane' &&
      node.parentId === doc.activeComponentId &&
      node.source.kind === 'free' &&
      node.locked &&
      node.name === name
    ) {
      return node.id;
    }
  }
  return undefined;
}

/** Builds the locked plane node for an opposite-side base plane. */
export function buildOppositeBasePlaneNode(
  doc: ProjectDocument,
  plane: OppositeBasePlaneName,
  id: NodeId,
): PlaneNode {
  const info = sketchBasePlaneInfo(plane);
  return {
    id,
    kind: 'plane',
    name: oppositePlaneName(plane),
    parentId: doc.activeComponentId,
    visible: true,
    locked: true,
    originMm: { x: 0, y: 0, z: 0 },
    normal: info.normal,
    xAxis: info.xAxis,
    source: { kind: 'free' },
  };
}
