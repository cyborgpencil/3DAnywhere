import {
  addNodeCommand,
  addSketchEntityCommand,
  createSketchCommand,
  removeSketchEntityCommand,
  updatePlaneCommand,
  upsertScanReFeatureCommand,
  type Command,
  type IdGenerator,
  type NodeId,
  type PlaneNode,
  type ProjectDocument,
  type ScanTransform,
  type SketchEntity,
  type Vec2Mm,
  type Vec3,
} from '@3da/core';
import { transformPositionsByScan } from './scanAlignment';
import {
  chainSegments,
  douglasPeucker,
  intersectTriFrame,
  resolveSliceFrame,
  slicePointSlabFrame,
  unprojectFromFrame,
  type SliceSeg2,
} from './scanSliceMath';
import type {
  ScanPointCloudData,
  ScanSliceContourSet,
  ScanSliceFrame,
  ScanSliceOptions,
  ScanSliceResult,
} from './scanTypes';

export { resolveSliceFrame };

function sliceSingleCloud(
  cloud: ScanPointCloudData,
  frame: ScanSliceFrame,
  tol: number,
  flip: boolean,
  transform?: ScanTransform,
  triangleFilter?: ReadonlySet<number>,
): {
  readonly loops2D: readonly (readonly Vec2Mm[])[];
  readonly loops3D: readonly (readonly Vec3[])[];
  readonly openChains2D: readonly (readonly Vec2Mm[])[];
  readonly openChains3D: readonly (readonly Vec3[])[];
} {
  let rawClosed: readonly (readonly Vec2Mm[])[];
  let rawOpen: readonly (readonly Vec2Mm[])[] = [];
  if (cloud.mesh && cloud.mesh.indices.length >= 3) {
    const pos = transformPositionsByScan(cloud.mesh.positions, transform);
    const idx = cloud.mesh.indices;
    const segs: SliceSeg2[] = [];
    const triCount = Math.floor(idx.length / 3);
    for (let tri = 0; tri < triCount; tri += 1) {
      if (triangleFilter && !triangleFilter.has(tri)) continue;
      const t = tri * 3;
      const i0 = (idx[t] ?? 0) * 3;
      const i1 = (idx[t + 1] ?? 0) * 3;
      const i2 = (idx[t + 2] ?? 0) * 3;
      const seg = intersectTriFrame(
        [pos[i0] ?? 0, pos[i0 + 1] ?? 0, pos[i0 + 2] ?? 0],
        [pos[i1] ?? 0, pos[i1 + 1] ?? 0, pos[i1 + 2] ?? 0],
        [pos[i2] ?? 0, pos[i2 + 1] ?? 0, pos[i2 + 2] ?? 0],
        frame,
      );
      if (seg) segs.push(seg);
    }
    const chained = chainSegments(segs);
    rawClosed = chained.closedLoops;
    rawOpen = chained.openChains;
  } else {
    const pos = transformPositionsByScan(cloud.positions, transform);
    const span = Math.max(
      2,
      cloud.boundsMm.maxX - cloud.boundsMm.minX,
      cloud.boundsMm.maxY - cloud.boundsMm.minY,
      cloud.boundsMm.maxZ - cloud.boundsMm.minZ,
    );
    rawClosed = slicePointSlabFrame(pos, frame, Math.max(1.5, span * 0.06));
  }
  const loops2D = rawClosed.map((loop) => {
    const simplified = douglasPeucker(loop, tol);
    const oriented = flip ? [...simplified].reverse() : simplified;
    return oriented.length >= 3 ? oriented : loop;
  });
  const openChains2D = rawOpen.map((chain) => {
    const simplified = douglasPeucker(chain, tol);
    return simplified.length >= 2 ? simplified : chain;
  });
  return {
    loops2D,
    loops3D: loops2D.map((loop) => loop.map((p) => unprojectFromFrame(p, frame))),
    openChains2D,
    openChains3D: openChains2D.map((chain) => chain.map((p) => unprojectFromFrame(p, frame))),
  };
}

/** Extracts closed loops and open chains at `options` plane from a single scan. */
export function computeSectionSlice(
  cloud: ScanPointCloudData,
  options: ScanSliceOptions,
  transform?: ScanTransform,
  triangleFilter?: ReadonlySet<number>,
): ScanSliceResult {
  const frame = resolveSliceFrame(options);
  const tol = options.simplifyTolMm ?? 0.35;
  const res = sliceSingleCloud(cloud, frame, tol, options.flip, transform, triangleFilter);
  return {
    plane: options.plane,
    offsetMm: options.offsetMm,
    flip: options.flip,
    loops2D: res.loops2D,
    loops3D: res.loops3D,
    openChains2D: res.openChains2D,
    openChains3D: res.openChains3D,
    frame,
    sourceMode: options.sourceMode ?? 'world',
    datumPlaneId: options.datumPlaneId ?? null,
    includeAllVisibleScans: options.includeAllVisibleScans ?? false,
    selectionSetId: options.selectionSetId ?? null,
  };
}

/** Slices multiple visible scans simultaneously onto a single shared plane frame. */
export function computeMultiScanSectionSlice(
  entries: readonly {
    readonly scanId: NodeId;
    readonly cloud: ScanPointCloudData;
    readonly transform?: ScanTransform | undefined;
    readonly colorHex?: string | undefined;
    readonly triangleFilter?: ReadonlySet<number> | undefined;
  }[],
  options: ScanSliceOptions,
): ScanSliceResult {
  const frame = resolveSliceFrame(options);
  const tol = options.simplifyTolMm ?? 0.35;
  const loops2D: (readonly Vec2Mm[])[] = [];
  const loops3D: (readonly Vec3[])[] = [];
  const openChains2D: (readonly Vec2Mm[])[] = [];
  const openChains3D: (readonly Vec3[])[] = [];
  const scanContours: ScanSliceContourSet[] = [];
  for (const e of entries) {
    const res = sliceSingleCloud(e.cloud, frame, tol, options.flip, e.transform, e.triangleFilter);
    loops2D.push(...res.loops2D);
    loops3D.push(...res.loops3D);
    openChains2D.push(...res.openChains2D);
    openChains3D.push(...res.openChains3D);
    scanContours.push({
      scanId: e.scanId,
      colorHex: e.colorHex,
      loops3D: res.loops3D,
      openChains3D: res.openChains3D,
    });
  }
  return {
    plane: options.plane,
    offsetMm: options.offsetMm,
    flip: options.flip,
    loops2D,
    loops3D,
    openChains2D,
    openChains3D,
    frame,
    scanContours,
    sourceMode: options.sourceMode ?? 'world',
    datumPlaneId: options.datumPlaneId ?? null,
    includeAllVisibleScans: options.includeAllVisibleScans ?? true,
    selectionSetId: options.selectionSetId ?? null,
  };
}

function buildPolylineEntities(
  pts: readonly Vec2Mm[],
  closed: boolean,
  nextId: IdGenerator,
): SketchEntity[] {
  const out: SketchEntity[] = [];
  const ptIds: NodeId[] = [];
  for (const p of pts) {
    const pid = nextId();
    ptIds.push(pid);
    out.push({ id: pid, kind: 'point', xMm: p.x, yMm: p.y, construction: false });
  }
  const limit = closed ? ptIds.length : ptIds.length - 1;
  for (let i = 0; i < limit; i += 1) {
    const startPointId = ptIds[i];
    const endPointId = ptIds[(i + 1) % ptIds.length];
    if (!startPointId || !endPointId) continue;
    out.push({ id: nextId(), kind: 'line', startPointId, endPointId, construction: false });
  }
  return out;
}

function buildEntitiesFromSlice(slice: ScanSliceResult, nextId: IdGenerator): SketchEntity[] {
  const out: SketchEntity[] = [];
  for (const loop of slice.loops2D) {
    if (loop.length >= 3) out.push(...buildPolylineEntities(loop, true, nextId));
  }
  for (const chain of slice.openChains2D ?? []) {
    if (chain.length >= 2) out.push(...buildPolylineEntities(chain, false, nextId));
  }
  return out;
}

function makeSliceFeatureRecordCmd(
  featureId: string,
  sketchName: string,
  scanId: NodeId,
  planeId: NodeId,
  sketchId: NodeId,
  slice: ScanSliceResult,
): Command {
  return upsertScanReFeatureCommand({
    id: featureId,
    kind: 'scan-section-slice',
    name: sketchName,
    scanId,
    suppressed: false,
    params: {
      plane: slice.plane,
      offsetMm: slice.offsetMm,
      flip: slice.flip,
      sourceMode: slice.sourceMode ?? 'world',
      datumPlaneId: slice.datumPlaneId ?? null,
      includeAllVisibleScans: slice.includeAllVisibleScans ?? false,
      selectionSetId: slice.selectionSetId ?? null,
      sketchId,
      planeId,
    },
  });
}

/**
 * Builds commands creating a PlaneNode + SketchNode with closed loops and open chains,
 * plus a linked `scan-section-slice` RE feature record when `link` is provided.
 */
export function buildSliceSketchCommands(
  doc: ProjectDocument,
  slice: ScanSliceResult,
  nextId: IdGenerator,
  sketchName = 'Scan Slice Sketch',
  link?: { readonly scanId: NodeId; readonly featureId?: NodeId | undefined },
): { readonly commands: readonly Command[]; readonly sketchId: NodeId; readonly planeId: NodeId } {
  const planeId = nextId();
  const sketchId = nextId();
  const frame =
    slice.frame ??
    resolveSliceFrame({ plane: slice.plane, offsetMm: slice.offsetMm, flip: slice.flip });
  const basePlaneNode = Object.values(doc.nodes).find(
    (n): n is PlaneNode =>
      n.kind === 'plane' &&
      n.parentId === doc.activeComponentId &&
      n.source.kind === 'base' &&
      n.source.plane === slice.plane,
  );
  const isArbitrary = slice.sourceMode === 'datum-plane' || slice.sourceMode === 'picked-normal';
  const planeNode: PlaneNode = {
    id: planeId,
    kind: 'plane',
    name: isArbitrary
      ? `Slice Plane ${slice.offsetMm.toFixed(1)} mm`
      : `${slice.plane} Slice ${slice.offsetMm.toFixed(1)} mm`,
    parentId: doc.activeComponentId,
    visible: false,
    locked: false,
    originMm: frame.originMm,
    normal: frame.normal,
    xAxis: frame.xAxis,
    fixedPlacement: isArbitrary ? true : undefined,
    source:
      !isArbitrary && Math.abs(slice.offsetMm) < 1e-4 && basePlaneNode
        ? basePlaneNode.source
        : {
            kind: 'offset',
            referencePlaneId: isArbitrary ? undefined : basePlaneNode?.id,
            offsetMm: slice.offsetMm,
          },
  };
  const commands: Command[] = [
    addNodeCommand(planeNode),
    createSketchCommand({
      id: sketchId,
      parentId: doc.activeComponentId,
      planeId,
      name: sketchName,
      activate: true,
    }),
    ...buildEntitiesFromSlice(slice, nextId).map((e) => addSketchEntityCommand(sketchId, e)),
  ];
  if (link) {
    commands.push(
      makeSliceFeatureRecordCmd(
        link.featureId ?? nextId(),
        sketchName,
        link.scanId,
        planeId,
        sketchId,
        slice,
      ),
    );
  }
  return { sketchId, planeId, commands };
}

/** Updates an existing linked slice PlaneNode + SketchNode entities in one undoable batch. */
export function buildUpdateLinkedSliceSketchCommands(
  doc: ProjectDocument,
  featureId: string,
  scanId: NodeId,
  planeId: NodeId,
  sketchId: NodeId,
  slice: ScanSliceResult,
  nextId: IdGenerator,
): readonly Command[] {
  const sketch = doc.nodes[sketchId];
  if (sketch?.kind !== 'sketch') return [];
  const frame =
    slice.frame ??
    resolveSliceFrame({ plane: slice.plane, offsetMm: slice.offsetMm, flip: slice.flip });
  return [
    updatePlaneCommand(planeId, {
      originMm: frame.originMm,
      normal: frame.normal,
      xAxis: frame.xAxis,
      name: `${slice.plane} Slice ${slice.offsetMm.toFixed(1)} mm`,
    }),
    ...Object.keys(sketch.entities).map((eid) => removeSketchEntityCommand(sketchId, eid)),
    ...buildEntitiesFromSlice(slice, nextId).map((e) => addSketchEntityCommand(sketchId, e)),
    makeSliceFeatureRecordCmd(featureId, sketch.name, scanId, planeId, sketchId, slice),
  ];
}
