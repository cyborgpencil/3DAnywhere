import type { ProjectDocument, SketchNode, Vec3Mm } from '@3da/core';
import {
  extract3DSketchCurvesAndProfiles,
  sampleArc3DPoints,
  sampleSpline3DPoints,
  type ExtractedCoplanarProfile3D,
} from '@3da/sketch';
import type { KernelCurve3D, KernelProfile2D, ProfileAxisLineMm, ProfileLoopMm } from '@3da/kernel';

function toKernelCurve3D(
  curve: ReturnType<typeof extract3DSketchCurvesAndProfiles>['curves3d'][number],
): KernelCurve3D {
  return {
    id: curve.id,
    closed: curve.closed,
    segments: curve.segments.map((seg) => {
      if (seg.kind === 'spline') {
        // Sample cubic curves to C2 points so 'control' and 'through' both sweep identically.
        const pts: Vec3Mm[] = sampleSpline3DPoints(seg.pointsMm, {
          mode: seg.mode,
          segmentsPerSpan: 6,
        });
        return { kind: 'spline', pointsMm: pts, mode: 'through' } as const;
      }
      if (seg.kind === 'arc3') {
        const midCheck = sampleArc3DPoints(seg.startMm, seg.midMm, seg.endMm, 4);
        if (midCheck.length < 2) {
          return { kind: 'line', startMm: seg.startMm, endMm: seg.endMm } as const;
        }
      }
      return seg;
    }),
  };
}

function profileRecordFromCoplanar(
  prof: ExtractedCoplanarProfile3D,
  axisLinesMm: Record<string, ProfileAxisLineMm>,
): KernelProfile2D {
  const loop: ProfileLoopMm = {
    pointsMm: prof.pointsMm,
    startMm: prof.startMm,
    segmentsMm: prof.segmentsMm,
  };
  return {
    id: prof.id,
    closed: true,
    boundsMm: prof.boundsMm,
    areaMm2: prof.areaMm2,
    loopsMm: [loop],
    axisLinesMm,
    planeOriginMm: prof.frame.origin,
    planeNormal: prof.frame.normal,
    planeXAxis: prof.frame.xAxis,
  };
}

/** Builds `KernelProfile2D` records (coplanar closed loops + `curves3dMm` sweep paths) for a 3D sketch. */
export function build3DSketchKernelProfiles(
  _doc: ProjectDocument,
  sketch: SketchNode,
): Record<string, KernelProfile2D> {
  const { coplanarProfiles, curves3d } = extract3DSketchCurvesAndProfiles(sketch);
  const kernelCurves = curves3d.map(toKernelCurve3D);
  const records: Record<string, KernelProfile2D> = {};
  for (const prof of coplanarProfiles) {
    records[prof.id] = profileRecordFromCoplanar(prof, {});
  }
  const firstCoplanar = coplanarProfiles[0];
  if (firstCoplanar) {
    records[sketch.id] = {
      ...profileRecordFromCoplanar(firstCoplanar, {}),
      id: sketch.id,
      curves3dMm: kernelCurves,
    };
  } else {
    records[sketch.id] = {
      id: sketch.id,
      closed: false,
      boundsMm: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
      areaMm2: 0,
      loopsMm: [],
      axisLinesMm: {},
      curves3dMm: kernelCurves,
      planeOriginMm: { x: 0, y: 0, z: 0 },
      planeNormal: { x: 0, y: 0, z: 1 },
      planeXAxis: { x: 1, y: 0, z: 0 },
    };
  }
  return records;
}
