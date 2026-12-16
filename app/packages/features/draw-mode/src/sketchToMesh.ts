import type { SketchNode, Vec2Mm, Vec3Mm } from '@3da/core';
import { fromTriangles, type PolygonMesh } from '@3da/mesh';
import {
  buildProfileRegions,
  detectOpenChainPolylinesMm,
  detectSketchProfiles,
  thickenOpenPolylineMm,
} from '@3da/sketch';
import { cleanClosedLoop, signedArea2D, triangulatePolygonWithHoles } from './polygonTriangulate';

export type SketchPlaneFrame = {
  readonly origin: Vec3Mm;
  readonly normal: Vec3Mm;
  readonly xAxis: Vec3Mm;
  readonly yAxis: Vec3Mm;
};

export type SketchToMeshOptions = {
  readonly thicknessMm?: number | undefined;
  readonly openPathWidthMm?: number | undefined;
};

type MeshAccumulator = {
  readonly coords: number[];
  readonly indices: number[];
};

function pushPlanePoint(
  coords: number[],
  frame: SketchPlaneFrame,
  u: number,
  v: number,
  z: number,
): number {
  const idx = coords.length / 3;
  coords.push(
    frame.origin.x + frame.xAxis.x * u + frame.yAxis.x * v + frame.normal.x * z,
    frame.origin.y + frame.xAxis.y * u + frame.yAxis.y * v + frame.normal.y * z,
    frame.origin.z + frame.xAxis.z * u + frame.yAxis.z * v + frame.normal.z * z,
  );
  return idx;
}

function appendLoopWalls(
  indices: number[],
  botStart: number,
  topStart: number,
  count: number,
): void {
  for (let i = 0; i < count; i += 1) {
    const next = (i + 1) % count;
    const b0 = botStart + i;
    const b1 = botStart + next;
    const t0 = topStart + i;
    const t1 = topStart + next;
    indices.push(b0, b1, t1, b0, t1, t0);
  }
}

function appendExtrudedRegion(
  acc: MeshAccumulator,
  frame: SketchPlaneFrame,
  outerRaw: readonly Vec2Mm[],
  holesRaw: readonly (readonly Vec2Mm[])[],
  thicknessMm: number,
): void {
  const tri = triangulatePolygonWithHoles(outerRaw, holesRaw);
  if (tri.triangles.length < 3 || tri.vertices.length < 3) return;
  const botStart = acc.coords.length / 3;
  for (const p of tri.vertices) pushPlanePoint(acc.coords, frame, p.x, p.y, 0);
  const topStart = acc.coords.length / 3;
  for (const p of tri.vertices) pushPlanePoint(acc.coords, frame, p.x, p.y, thicknessMm);

  for (let i = 0; i + 2 < tri.triangles.length; i += 3) {
    const a = tri.triangles[i] as number;
    const b = tri.triangles[i + 1] as number;
    const c = tri.triangles[i + 2] as number;
    // Top cap (+normal, CCW); bottom cap (reversed winding facing -normal).
    acc.indices.push(topStart + a, topStart + b, topStart + c);
    acc.indices.push(botStart + a, botStart + c, botStart + b);
  }

  let loopOffset = 0;
  const outerLen = tri.outerLoop.length;
  appendLoopWalls(acc.indices, botStart + loopOffset, topStart + loopOffset, outerLen);
  loopOffset += outerLen;
  for (const hole of tri.holeLoops) {
    appendLoopWalls(acc.indices, botStart + loopOffset, topStart + loopOffset, hole.length);
    loopOffset += hole.length;
  }
}

/**
 * Tessellates closed profile regions of a `SketchNode` (or thickens open paths when no closed
 * profile exists) into a watertight extruded `@3da/mesh` `PolygonMesh`.
 */
export function buildPolygonMeshFromSketch(
  sketch: SketchNode,
  planeFrame: SketchPlaneFrame,
  options: SketchToMeshOptions = {},
): PolygonMesh | null {
  const thickness =
    options.thicknessMm !== undefined && options.thicknessMm > 0 ? options.thicknessMm : 4;
  const openWidth =
    options.openPathWidthMm !== undefined && options.openPathWidthMm > 0
      ? options.openPathWidthMm
      : 2;

  const analysis = detectSketchProfiles(sketch);
  const regions = buildProfileRegions(analysis.profiles);
  const acc: MeshAccumulator = { coords: [], indices: [] };

  if (regions.length > 0) {
    for (const region of regions) {
      appendExtrudedRegion(
        acc,
        planeFrame,
        region.outer.polygonMm,
        region.holes.map((h) => h.polygonMm),
        thickness,
      );
    }
  } else {
    const chains = detectOpenChainPolylinesMm(sketch);
    for (const pts of chains) {
      const outline = thickenOpenPolylineMm(pts, openWidth);
      if (!outline) continue;
      const clean = cleanClosedLoop(outline);
      if (clean.length < 3 || Math.abs(signedArea2D(clean)) < 1e-6) continue;
      appendExtrudedRegion(acc, planeFrame, clean, [], thickness);
    }
  }

  if (acc.indices.length < 3 || acc.coords.length < 9) return null;
  return fromTriangles(new Float32Array(acc.coords), new Uint32Array(acc.indices));
}
