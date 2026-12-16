import { cast, getOC, Wire } from 'replicad';
import type { Vec3Mm } from '@3da/core';
import { perpAxis } from './solidHoleThreadUtils';

const MAX_TURNS_PER_HELIX_EDGE = 8;

type OpenCascadeInstance = ReturnType<typeof getOC>;

function addHelixEdgeSegment(
  oc: OpenCascadeInstance,
  wb: InstanceType<OpenCascadeInstance['BRepBuilderAPI_MakeWire']>,
  geomLine: InstanceType<OpenCascadeInstance['Geom2d_Line']>,
  geomSurf: InstanceType<OpenCascadeInstance['Geom_CylindricalSurface']>,
  u0: number,
  u1: number,
): void {
  const p0 = geomLine.Value(u0);
  const p1 = geomLine.Value(u1);
  const segMaker = new oc.GC_MakeSegment2d(p0, p1);
  const seg = segMaker.Value();
  const edgeMaker = new oc.BRepBuilderAPI_MakeEdge(seg, geomSurf);
  const edge = edgeMaker.Edge();
  try {
    wb.Add(edge);
  } finally {
    edge.delete();
    edgeMaker.delete();
    seg.delete();
    segMaker.delete();
    p0.delete();
    p1.delete();
  }
}

/**
 * Builds a G1-continuous helical spine `Wire` on a cylindrical surface split into
 * `<= 8`-turn edges so `BRepOffsetAPI_MakePipeShell` keeps full accuracy on long screws.
 */
export function buildMultiEdgeHelixWire(
  leadMm: number,
  heightMm: number,
  radiusMm: number,
  centerMm: Vec3Mm,
  axis: Vec3Mm,
  leftHand: boolean,
): Wire {
  const oc = getOC();
  const xDirVec = perpAxis(axis);
  const originPnt = new oc.gp_Pnt(centerMm.x, centerMm.y, centerMm.z);
  const zDir = new oc.gp_Dir(axis.x, axis.y, axis.z);
  const xDir = new oc.gp_Dir(xDirVec.x, xDirVec.y, xDirVec.z);
  const ax3 = new oc.gp_Ax3(originPnt, zDir, xDir);
  const p2d = new oc.gp_Pnt2d(0, 0);
  const d2d = new oc.gp_Dir2d(leftHand ? -2 * Math.PI : 2 * Math.PI, leadMm);
  const geomLine = new oc.Geom2d_Line(p2d, d2d);
  const geomSurf = new oc.Geom_CylindricalSurface(ax3, radiusMm);
  const wb = new oc.BRepBuilderAPI_MakeWire();
  try {
    const nTurns = heightMm / leadMm;
    const turnLen = Math.hypot(2 * Math.PI, leadMm);
    const nSegs = Math.max(1, Math.ceil(nTurns / MAX_TURNS_PER_HELIX_EDGE));
    for (let i = 0; i < nSegs; i += 1) {
      const t0 = (nTurns * i) / nSegs;
      const t1 = (nTurns * (i + 1)) / nSegs;
      addHelixEdgeSegment(oc, wb, geomLine, geomSurf, t0 * turnLen, t1 * turnLen);
    }
    const rawWire = wb.Wire();
    oc.BRepLib.BuildCurves3d(rawWire);
    const shaped = cast(rawWire);
    if (!(shaped instanceof Wire)) {
      throw new Error('Failed to wrap helical spine wire.');
    }
    return shaped;
  } finally {
    wb.delete();
    geomSurf.delete();
    geomLine.delete();
    d2d.delete();
    p2d.delete();
    ax3.delete();
    xDir.delete();
    zDir.delete();
    originPnt.delete();
  }
}
