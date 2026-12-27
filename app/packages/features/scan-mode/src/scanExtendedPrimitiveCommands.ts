import {
  addAxisCommand,
  addPlaneCommand,
  addPointCommand,
  addSketchDimensionCommand,
  addSketchEntityCommand,
  createSketchCommand,
  upsertScanReFeatureCommand,
  type Command,
  type IdGenerator,
  type NodeId,
  type ProjectDocument,
  type Vec3,
} from '@3da/core';
import type {
  FittedConePrimitive,
  FittedSpherePrimitive,
  FittedTorusPrimitive,
} from './scanExtendedPrimitives';
import { makeBasisFromNormal } from './scanPrimitivesMath';

function makeSphereSketchCommands(
  sketchId: NodeId,
  centerEntityId: NodeId,
  circleId: NodeId,
  fit: FittedSpherePrimitive,
  nextId: IdGenerator,
): readonly Command[] {
  return [
    addSketchEntityCommand(sketchId, {
      id: centerEntityId,
      kind: 'point',
      xMm: 0,
      yMm: 0,
      construction: false,
    }),
    addSketchEntityCommand(sketchId, {
      id: circleId,
      kind: 'circle',
      centerPointId: centerEntityId,
      diameterMm: fit.diameterMm,
      construction: false,
    }),
    addSketchDimensionCommand(sketchId, {
      id: nextId(),
      kind: 'diameter',
      entityIds: [circleId],
      value: fit.diameterMm,
      locked: true,
      reference: false,
      labelOffsetMm: { x: fit.radiusMm + 4, y: 4 },
    }),
  ];
}

/** Emits native Parts `PointNode` (center) + equatorial `PlaneNode` + circle `SketchNode` for a sphere. */
export function buildPrimitiveSphereCommands(
  doc: ProjectDocument,
  scanId: NodeId,
  fit: FittedSpherePrimitive,
  nextId: IdGenerator,
  name = 'Fitted Sphere',
): { readonly commands: readonly Command[]; readonly nodeIds: readonly NodeId[] } {
  const pointId = nextId();
  const planeId = nextId();
  const sketchId = nextId();
  return {
    nodeIds: [pointId, planeId, sketchId],
    commands: [
      addPointCommand({
        id: pointId,
        kind: 'point',
        name: `${name} Center`,
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        positionMm: fit.centerMm,
        source: { kind: 'coordinates', positionMm: fit.centerMm },
      }),
      addPlaneCommand({
        id: planeId,
        kind: 'plane',
        name: `${name} Equator`,
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        originMm: fit.centerMm,
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
        source: { kind: 'free' },
        fixedPlacement: true,
      }),
      createSketchCommand({
        id: sketchId,
        name: `${name} Sketch`,
        parentId: doc.activeComponentId,
        planeId,
        activate: false,
      }),
      ...makeSphereSketchCommands(sketchId, nextId(), nextId(), fit, nextId),
      upsertScanReFeatureCommand({
        id: nextId(),
        kind: 'scan-primitive-sphere',
        name,
        scanId,
        suppressed: false,
        params: {
          pointId,
          planeId,
          sketchId,
          diameterMm: fit.diameterMm,
          rmsErrorMm: fit.rmsErrorMm,
        },
      }),
    ],
  };
}

/** Emits native Parts `AxisNode` + apex `PointNode` from a fitted cone primitive. */
export function buildPrimitiveConeCommands(
  doc: ProjectDocument,
  scanId: NodeId,
  fit: FittedConePrimitive,
  nextId: IdGenerator,
  name = 'Fitted Cone',
): { readonly commands: readonly Command[]; readonly nodeIds: readonly NodeId[] } {
  const axisId = nextId();
  const apexId = nextId();
  const endPt: Vec3 = {
    x: fit.originMm.x + fit.axis.x * Math.max(10, fit.heightMm),
    y: fit.originMm.y + fit.axis.y * Math.max(10, fit.heightMm),
    z: fit.originMm.z + fit.axis.z * Math.max(10, fit.heightMm),
  };
  return {
    nodeIds: [axisId, apexId],
    commands: [
      addAxisCommand({
        id: axisId,
        kind: 'axis',
        name: `${name} Axis`,
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        originMm: fit.originMm,
        direction: fit.axis,
        source: { kind: 'two-points', pointA: fit.originMm, pointB: endPt },
      }),
      addPointCommand({
        id: apexId,
        kind: 'point',
        name: `${name} Apex`,
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        positionMm: fit.apexMm,
        source: { kind: 'coordinates', positionMm: fit.apexMm },
      }),
      upsertScanReFeatureCommand({
        id: nextId(),
        kind: 'scan-primitive-cone',
        name,
        scanId,
        suppressed: false,
        params: {
          axisId,
          apexId,
          halfAngleDeg: fit.halfAngleDeg,
          heightMm: fit.heightMm,
          rmsErrorMm: fit.rmsErrorMm,
        },
      }),
    ],
  };
}

/** Emits native Parts `AxisNode` + center `PointNode` + mid-plane `PlaneNode` from a fitted torus. */
export function buildPrimitiveTorusCommands(
  doc: ProjectDocument,
  scanId: NodeId,
  fit: FittedTorusPrimitive,
  nextId: IdGenerator,
  name = 'Fitted Torus',
): { readonly commands: readonly Command[]; readonly nodeIds: readonly NodeId[] } {
  const axisId = nextId();
  const centerId = nextId();
  const planeId = nextId();
  const basis = makeBasisFromNormal(fit.axis);
  const endPt: Vec3 = {
    x: fit.centerMm.x + basis.normal.x * Math.max(10, fit.majorRadiusMm),
    y: fit.centerMm.y + basis.normal.y * Math.max(10, fit.majorRadiusMm),
    z: fit.centerMm.z + basis.normal.z * Math.max(10, fit.majorRadiusMm),
  };
  return {
    nodeIds: [axisId, centerId, planeId],
    commands: [
      addAxisCommand({
        id: axisId,
        kind: 'axis',
        name: `${name} Axis`,
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        originMm: fit.centerMm,
        direction: basis.normal,
        source: { kind: 'two-points', pointA: fit.centerMm, pointB: endPt },
      }),
      addPointCommand({
        id: centerId,
        kind: 'point',
        name: `${name} Center`,
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        positionMm: fit.centerMm,
        source: { kind: 'coordinates', positionMm: fit.centerMm },
      }),
      addPlaneCommand({
        id: planeId,
        kind: 'plane',
        name: `${name} Plane`,
        parentId: doc.activeComponentId,
        visible: true,
        locked: false,
        originMm: fit.centerMm,
        normal: basis.normal,
        xAxis: basis.xAxis,
        source: { kind: 'free' },
        fixedPlacement: true,
      }),
      upsertScanReFeatureCommand({
        id: nextId(),
        kind: 'scan-primitive-torus',
        name,
        scanId,
        suppressed: false,
        params: {
          axisId,
          centerId,
          planeId,
          majorRadiusMm: fit.majorRadiusMm,
          minorRadiusMm: fit.minorRadiusMm,
          rmsErrorMm: fit.rmsErrorMm,
        },
      }),
    ],
  };
}
