import { cast, getOC, localGC, makeCompound } from 'replicad';
import type { Shape3D } from 'replicad';
import type { TopoDS_Edge, TopoDS_Face, TopoDS_Shape, TopoDS_Wire } from 'replicad-opencascadejs';
import { KernelError } from '../api/types';
import type { ImportIgesRequest, ImportIgesResult } from '../protocol/types';
import { summarizeShape, type SolidSession } from './solidSession';
import {
  igesInt,
  igesNum,
  parseIgesBytes,
  type IgesDirEntry,
  type IgesDocument,
} from './igesParser';
import {
  buildIgesBsplineSurface,
  buildIgesCurveEdges,
  getEntryTransform,
  readIgesPointOrVec,
  scaleShapeSafe,
  transformOcctShape,
} from './igesGeometry';

function edgesToWire(edges: readonly TopoDS_Edge[]): TopoDS_Wire | null {
  if (edges.length === 0) return null;
  const oc = getOC();
  const [r, gc] = localGC();
  const builder = r(new oc.BRepBuilderAPI_MakeWire());
  for (const edge of edges) builder.Add(oc.TopoDS.Edge(edge));
  builder.Build();
  if (!builder.IsDone()) {
    gc();
    return null;
  }
  const wire = builder.Wire();
  gc();
  return wire;
}

function buildSurfaceForFace(
  doc: IgesDocument,
  surfDe: number,
  outerWire: TopoDS_Wire | null,
): TopoDS_Face | null {
  const entry = doc.entries.get(surfDe);
  if (!entry) return null;
  const oc = getOC();
  const [r, gc] = localGC();
  const mat = getEntryTransform(doc, surfDe);
  const finish = (rawFace: TopoDS_Face | null): TopoDS_Face | null => {
    if (!rawFace) {
      gc();
      return null;
    }
    const transformed = oc.TopoDS.Face(transformOcctShape(rawFace, mat));
    gc();
    return transformed;
  };
  if (entry.entityType === 190 && outerWire) {
    const pt = readIgesPointOrVec(doc, igesInt(entry.params, 1));
    const n = readIgesPointOrVec(doc, igesInt(entry.params, 2));
    const pln = r(
      new oc.gp_Pln(r(new oc.gp_Pnt(pt[0], pt[1], pt[2])), r(new oc.gp_Dir(n[0], n[1], n[2]))),
    );
    return finish(r(new oc.BRepBuilderAPI_MakeFace(pln, outerWire, true)).Face());
  }
  if (entry.entityType === 108 && outerWire) {
    const a = igesNum(entry.params, 1);
    const b = igesNum(entry.params, 2);
    const c = igesNum(entry.params, 3);
    const d = igesNum(entry.params, 4);
    const pln = r(new oc.gp_Pln(a, b, c, -d));
    return finish(r(new oc.BRepBuilderAPI_MakeFace(pln, outerWire, true)).Face());
  }
  if (entry.entityType === 192 && outerWire) {
    const pt = readIgesPointOrVec(doc, igesInt(entry.params, 1));
    const axis = readIgesPointOrVec(doc, igesInt(entry.params, 2));
    const radius = igesNum(entry.params, 3, 1);
    const ax3 = r(
      new oc.gp_Ax3(
        r(new oc.gp_Pnt(pt[0], pt[1], pt[2])),
        r(new oc.gp_Dir(axis[0], axis[1], axis[2])),
      ),
    );
    const cyl = r(new oc.Geom_CylindricalSurface(ax3, Math.max(1e-6, radius)));
    return finish(r(new oc.BRepBuilderAPI_MakeFace(cyl, outerWire, true)).Face());
  }
  if (entry.entityType === 194 && outerWire) {
    const pt = readIgesPointOrVec(doc, igesInt(entry.params, 1));
    const axis = readIgesPointOrVec(doc, igesInt(entry.params, 2));
    const radius = igesNum(entry.params, 3, 1);
    const angle = (igesNum(entry.params, 4, 15) * Math.PI) / 180;
    const ax3 = r(
      new oc.gp_Ax3(
        r(new oc.gp_Pnt(pt[0], pt[1], pt[2])),
        r(new oc.gp_Dir(axis[0], axis[1], axis[2])),
      ),
    );
    const cone = r(new oc.Geom_ConicalSurface(ax3, angle, Math.max(0, radius)));
    return finish(r(new oc.BRepBuilderAPI_MakeFace(cone, outerWire, true)).Face());
  }
  if (entry.entityType === 128) {
    const surf = buildIgesBsplineSurface(entry);
    if (!surf) {
      gc();
      return null;
    }
    const face = outerWire
      ? r(new oc.BRepBuilderAPI_MakeFace(surf, outerWire, true)).Face()
      : r(new oc.BRepBuilderAPI_MakeFace(surf, 1e-6)).Face();
    surf.delete();
    return finish(face);
  }
  gc();
  return null;
}

function wireFrom142(doc: IgesDocument, de142: number): TopoDS_Wire | null {
  const e = doc.entries.get(de142);
  if (!e || e.entityType !== 142) return null;
  const c3dDe = igesInt(e.params, 4);
  const edges = buildIgesCurveEdges(doc, c3dDe, getEntryTransform(doc, de142));
  return edgesToWire(edges);
}

function buildTrimmed144Face(doc: IgesDocument, entry: IgesDirEntry): TopoDS_Face | null {
  const surfDe = igesInt(entry.params, 1);
  const outerFlag = igesInt(entry.params, 2);
  const innerCount = igesInt(entry.params, 3);
  const outer142De = igesInt(entry.params, 4);
  const outerWire = outerFlag === 1 && outer142De > 0 ? wireFrom142(doc, outer142De) : null;
  const baseFace = buildSurfaceForFace(doc, surfDe, outerWire);
  if (!baseFace) return null;
  const oc = getOC();
  const [r, gc] = localGC();
  let curFace: TopoDS_Face = baseFace;
  if (innerCount > 0) {
    const maker = r(new oc.BRepBuilderAPI_MakeFace(curFace));
    for (let i = 0; i < innerCount; i += 1) {
      const holeWire = wireFrom142(doc, igesInt(entry.params, 5 + i));
      if (holeWire) maker.Add(holeWire);
    }
    curFace = maker.Face();
  }
  const fixer = r(new oc.ShapeFix_Face(curFace));
  fixer.Perform();
  const fixed = fixer.Face();
  const out = oc.TopoDS.Face(transformOcctShape(fixed, getEntryTransform(doc, entry.de)));
  gc();
  return out;
}

function buildMsbo510Face(doc: IgesDocument, faceDe: number): TopoDS_Face | null {
  const faceEntry = doc.entries.get(faceDe);
  if (!faceEntry || faceEntry.entityType !== 510) return null;
  const surfDe = igesInt(faceEntry.params, 1);
  const loopCount = igesInt(faceEntry.params, 2);
  const wires: TopoDS_Wire[] = [];
  for (let l = 0; l < loopCount; l += 1) {
    const loopEntry = doc.entries.get(igesInt(faceEntry.params, 4 + l));
    if (!loopEntry || loopEntry.entityType !== 508) continue;
    const tupleCount = igesInt(loopEntry.params, 1);
    const loopEdges: TopoDS_Edge[] = [];
    let cursor = 2;
    for (let t = 0; t < tupleCount; t += 1) {
      const tupleType = igesInt(loopEntry.params, cursor);
      const listDe = igesInt(loopEntry.params, cursor + 1);
      const listIdx = igesInt(loopEntry.params, cursor + 2);
      const orient = igesInt(loopEntry.params, cursor + 3, 1);
      const isoCount = igesInt(loopEntry.params, cursor + 4);
      cursor += 5 + isoCount * 2;
      if (tupleType !== 0) continue;
      const edgeList = doc.entries.get(listDe);
      const edgeDe = edgeList ? igesInt(edgeList.params, 2 + (listIdx - 1) * 5) : 0;
      const oc = getOC();
      const built = buildIgesCurveEdges(doc, edgeDe);
      for (const e of built) {
        loopEdges.push(orient === 0 ? oc.TopoDS.Edge(e.Reversed()) : oc.TopoDS.Edge(e));
      }
    }
    const w = edgesToWire(loopEdges);
    if (w) wires.push(w);
  }
  const baseFace = buildSurfaceForFace(doc, surfDe, wires[0] ?? null);
  if (!baseFace) return null;
  const oc = getOC();
  const [r, gc] = localGC();
  let cur: TopoDS_Face = baseFace;
  if (wires.length > 1) {
    const maker = r(new oc.BRepBuilderAPI_MakeFace(cur));
    for (let i = 1; i < wires.length; i += 1) {
      const w = wires[i];
      if (w) maker.Add(w);
    }
    cur = maker.Face();
  }
  const out = oc.TopoDS.Face(transformOcctShape(cur, getEntryTransform(doc, faceDe)));
  gc();
  return out;
}

function buildExtrudedOrRevolvedShape(doc: IgesDocument, entry: IgesDirEntry): TopoDS_Shape | null {
  const oc = getOC();
  const [r, gc] = localGC();
  if (entry.entityType === 122) {
    const wire = edgesToWire(buildIgesCurveEdges(doc, igesInt(entry.params, 1)));
    if (!wire) {
      gc();
      return null;
    }
    const dx = igesNum(entry.params, 2);
    const dy = igesNum(entry.params, 3);
    const dz = igesNum(entry.params, 4);
    const shape = r(
      new oc.BRepPrimAPI_MakePrism(wire, r(new oc.gp_Vec(dx, dy, dz)), false, true),
    ).Shape();
    const out = transformOcctShape(shape, getEntryTransform(doc, entry.de));
    gc();
    return out;
  }
  if (entry.entityType === 120) {
    const axisEntry = doc.entries.get(igesInt(entry.params, 1));
    const genWire = edgesToWire(buildIgesCurveEdges(doc, igesInt(entry.params, 2)));
    if (!axisEntry || !genWire) {
      gc();
      return null;
    }
    const ax0 = [
      igesNum(axisEntry.params, 1),
      igesNum(axisEntry.params, 2),
      igesNum(axisEntry.params, 3),
    ] as const;
    const ax1 = [
      igesNum(axisEntry.params, 4),
      igesNum(axisEntry.params, 5),
      igesNum(axisEntry.params, 6),
    ] as const;
    const vec = [ax1[0] - ax0[0], ax1[1] - ax0[1], ax1[2] - ax0[2]] as const;
    const angle = Math.abs(igesNum(entry.params, 4, Math.PI * 2) - igesNum(entry.params, 3, 0));
    const ax = r(
      new oc.gp_Ax1(
        r(new oc.gp_Pnt(ax0[0], ax0[1], ax0[2])),
        r(new oc.gp_Dir(vec[0], vec[1], vec[2])),
      ),
    );
    const shape = r(new oc.BRepPrimAPI_MakeRevol(genWire, ax, angle, false)).Shape();
    const out = transformOcctShape(shape, getEntryTransform(doc, entry.de));
    gc();
    return out;
  }
  gc();
  return null;
}

function sewCollectedShapes(shapes: readonly TopoDS_Shape[], tol: number): Shape3D {
  const oc = getOC();
  const [r, gc] = localGC();
  const sewing = r(new oc.BRepBuilderAPI_Sewing(Math.max(1e-3, tol), true, true, true, false));
  for (const s of shapes) sewing.Add(s);
  sewing.Perform();
  const sewed = r(sewing.SewedShape());
  const solids: Shape3D[] = [];
  const shellExp = r(
    new oc.TopExp_Explorer(
      sewed,
      oc.TopAbs_ShapeEnum.TopAbs_SHELL,
      oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
    ),
  );
  while (shellExp.More()) {
    const shell = r(oc.TopoDS.Shell(shellExp.Current()));
    const fixed = cast(r(new oc.ShapeFix_Solid()).SolidFromShell(shell)) as unknown as Shape3D;
    solids.push(fixed);
    shellExp.Next();
  }
  gc();
  if (solids.length === 1 && solids[0]) return solids[0];
  if (solids.length > 1) return makeCompound(solids) as unknown as Shape3D;
  return cast(sewed) as unknown as Shape3D;
}

/** Imports an ASCII IGES file into real OCCT B-Rep solid shapes inside `SolidSession`. */
export function runImportIges(session: SolidSession, request: ImportIgesRequest): ImportIgesResult {
  const parsed = parseIgesBytes(request.bytes);
  const collected: TopoDS_Shape[] = [];
  const referencedInMsbo = new Set<number>();
  for (const entry of parsed.entries.values()) {
    if (entry.entityType !== 186) continue;
    const shell = parsed.entries.get(igesInt(entry.params, 1));
    if (!shell || shell.entityType !== 514) continue;
    const n = igesInt(shell.params, 1);
    for (let i = 0; i < n; i += 1) {
      const faceDe = igesInt(shell.params, 2 + i * 2);
      referencedInMsbo.add(faceDe);
      const face = buildMsbo510Face(parsed, faceDe);
      if (face) collected.push(transformOcctShape(face, getEntryTransform(parsed, entry.de)));
    }
  }
  for (const entry of parsed.entries.values()) {
    if (entry.entityType === 144 && !referencedInMsbo.has(entry.de)) {
      const f = buildTrimmed144Face(parsed, entry);
      if (f) collected.push(f);
    } else if (entry.entityType === 120 || entry.entityType === 122) {
      const s = buildExtrudedOrRevolvedShape(parsed, entry);
      if (s) collected.push(s);
    } else if (entry.entityType === 128 && collected.length === 0) {
      const f = buildSurfaceForFace(parsed, entry.de, null);
      if (f) collected.push(f);
    }
  }
  if (collected.length === 0) {
    throw new KernelError(
      'invalid-input',
      'The IGES file did not contain supported solid or surface geometry.',
    );
  }
  const built = sewCollectedShapes(collected, parsed.modelTolMm);
  const scaleFactor = request.unitScale ?? parsed.unitScaleMm;
  const scaled = scaleShapeSafe(built, scaleFactor);
  const summary = summarizeShape(session, scaled, null);
  return { shapes: [summary] };
}
