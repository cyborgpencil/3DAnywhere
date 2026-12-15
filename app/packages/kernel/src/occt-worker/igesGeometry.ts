import { getOC, localGC, makeCircle, makeLine, makeThreePointArc } from 'replicad';
import type { Shape3D } from 'replicad';
import type {
  Geom_Curve,
  Geom_Surface,
  TopoDS_Edge,
  TopoDS_Shape,
  gp_Trsf,
} from 'replicad-opencascadejs';
import { igesInt, igesNum, type IgesDirEntry, type IgesDocument } from './igesParser';

type Vec3 = readonly [number, number, number];

function readTransformMatrix(doc: IgesDocument, de: number): readonly number[] | null {
  if (de <= 0) return null;
  const entry = doc.entries.get(de);
  if (!entry || entry.entityType !== 124) return null;
  const p = entry.params;
  return [
    igesNum(p, 1, 1),
    igesNum(p, 2, 0),
    igesNum(p, 3, 0),
    igesNum(p, 4, 0),
    igesNum(p, 5, 0),
    igesNum(p, 6, 1),
    igesNum(p, 7, 0),
    igesNum(p, 8, 0),
    igesNum(p, 9, 0),
    igesNum(p, 10, 0),
    igesNum(p, 11, 1),
    igesNum(p, 12, 0),
  ];
}

export function applyIgesMatrix(pt: Vec3, mat: readonly number[] | null): Vec3 {
  if (!mat) return pt;
  const [x, y, z] = pt;
  return [
    (mat[0] ?? 1) * x + (mat[1] ?? 0) * y + (mat[2] ?? 0) * z + (mat[3] ?? 0),
    (mat[4] ?? 0) * x + (mat[5] ?? 1) * y + (mat[6] ?? 0) * z + (mat[7] ?? 0),
    (mat[8] ?? 0) * x + (mat[9] ?? 0) * y + (mat[10] ?? 1) * z + (mat[11] ?? 0),
  ];
}

export function makeOcctTrsf(mat: readonly number[]): gp_Trsf {
  const oc = getOC();
  const trsf = new oc.gp_Trsf();
  trsf.SetValues(
    mat[0] ?? 1,
    mat[1] ?? 0,
    mat[2] ?? 0,
    mat[3] ?? 0,
    mat[4] ?? 0,
    mat[5] ?? 1,
    mat[6] ?? 0,
    mat[7] ?? 0,
    mat[8] ?? 0,
    mat[9] ?? 0,
    mat[10] ?? 1,
    mat[11] ?? 0,
  );
  return trsf;
}

export function transformOcctShape(
  shape: TopoDS_Shape,
  mat: readonly number[] | null,
): TopoDS_Shape {
  if (!mat) return shape;
  const oc = getOC();
  const [r, gc] = localGC();
  const trsf = r(makeOcctTrsf(mat));
  const transformed = r(new oc.BRepBuilderAPI_Transform(shape, trsf, true, false)).Shape();
  gc();
  return transformed;
}

export function readIgesPointOrVec(doc: IgesDocument, de: number): Vec3 {
  const e = doc.entries.get(de);
  if (!e) return [0, 0, 0];
  return [igesNum(e.params, 1), igesNum(e.params, 2), igesNum(e.params, 3)];
}

function buildBsplineCurve(entry: IgesDirEntry): Geom_Curve | null {
  const p = entry.params;
  const k = igesInt(p, 1);
  const deg = igesInt(p, 2);
  if (k < 1 || deg < 1) return null;
  const n = k + 1;
  const oc = getOC();
  const [r, gc] = localGC();
  const poles = r(new oc.NCollection_Array1_gp_Pnt(1, n));
  const weights = r(new oc.NCollection_Array1_double(1, n));
  const rawKnots: number[] = [];
  const knotStart = 7;
  const knotCount = k + deg + 2;
  for (let i = 0; i < knotCount; i += 1) rawKnots.push(igesNum(p, knotStart + i));
  const weightStart = knotStart + knotCount;
  const poleStart = weightStart + n;
  for (let i = 0; i < n; i += 1) {
    weights.SetValue(i + 1, Math.max(1e-9, igesNum(p, weightStart + i, 1)));
    const x = igesNum(p, poleStart + i * 3);
    const y = igesNum(p, poleStart + i * 3 + 1);
    const z = igesNum(p, poleStart + i * 3 + 2);
    poles.SetValue(i + 1, r(new oc.gp_Pnt(x, y, z)));
  }
  const uniqueKnots: number[] = [];
  const mults: number[] = [];
  for (const val of rawKnots) {
    const prev = uniqueKnots[uniqueKnots.length - 1];
    if (prev !== undefined && Math.abs(prev - val) < 1e-10) {
      mults[mults.length - 1] = (mults[mults.length - 1] ?? 1) + 1;
    } else {
      uniqueKnots.push(val);
      mults.push(1);
    }
  }
  const knots = r(new oc.NCollection_Array1_double(1, uniqueKnots.length));
  const multArr = r(new oc.NCollection_Array1_int(1, mults.length));
  for (let i = 0; i < uniqueKnots.length; i += 1) {
    knots.SetValue(i + 1, uniqueKnots[i] ?? 0);
    multArr.SetValue(i + 1, mults[i] ?? 1);
  }
  const curve = new oc.Geom_BSplineCurve(poles, weights, knots, multArr, deg, false, true);
  gc();
  return curve;
}

function buildArcEdges(entry: IgesDirEntry, mat: readonly number[] | null): TopoDS_Edge[] {
  const p = entry.params;
  const zt = igesNum(p, 1);
  const xc = igesNum(p, 2);
  const yc = igesNum(p, 3);
  const xs = igesNum(p, 4);
  const ys = igesNum(p, 5);
  const xe = igesNum(p, 6);
  const ye = igesNum(p, 7);
  const radius = Math.hypot(xs - xc, ys - yc);
  if (radius < 1e-7) return [];
  const startA = Math.atan2(ys - yc, xs - xc);
  let endA = Math.atan2(ye - yc, xe - xc);
  if (Math.hypot(xs - xe, ys - ye) < 1e-6) {
    const oc = getOC();
    const c = makeCircle(radius, [xc, yc, zt], [0, 0, 1]);
    return [oc.TopoDS.Edge(transformOcctShape(c.wrapped, mat))];
  }
  if (endA <= startA) endA += Math.PI * 2;
  const midA = (startA + endA) * 0.5;
  const p0 = applyIgesMatrix([xs, ys, zt], mat);
  const p1 = applyIgesMatrix([xc + radius * Math.cos(midA), yc + radius * Math.sin(midA), zt], mat);
  const p2 = applyIgesMatrix([xe, ye, zt], mat);
  const edge = makeThreePointArc([...p0], [...p1], [...p2]);
  return [edge.wrapped];
}

function buildCopiousEdges(entry: IgesDirEntry, mat: readonly number[] | null): TopoDS_Edge[] {
  const p = entry.params;
  const ip = igesInt(p, 1, 1);
  const n = igesInt(p, 2);
  if (n < 2) return [];
  const pts: Vec3[] = [];
  if (ip === 1) {
    const z = igesNum(p, 3);
    for (let i = 0; i < n; i += 1) {
      pts.push(applyIgesMatrix([igesNum(p, 4 + i * 2), igesNum(p, 5 + i * 2), z], mat));
    }
  } else {
    for (let i = 0; i < n; i += 1) {
      pts.push(
        applyIgesMatrix([igesNum(p, 3 + i * 3), igesNum(p, 4 + i * 3), igesNum(p, 5 + i * 3)], mat),
      );
    }
  }
  const edges: TopoDS_Edge[] = [];
  for (let i = 0; i + 1 < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[i + 1];
    if (!a || !b || Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-7) continue;
    edges.push(makeLine([...a], [...b]).wrapped);
  }
  return edges;
}

/** Builds OCCT edges for an IGES curve DE (110, 100, 102, 106, 126). */
export function buildIgesCurveEdges(
  doc: IgesDocument,
  de: number,
  parentMat: readonly number[] | null = null,
): TopoDS_Edge[] {
  const entry = doc.entries.get(de);
  if (!entry) return [];
  const selfMat = readTransformMatrix(doc, entry.transformDe);
  const mat = selfMat ?? parentMat;
  if (entry.entityType === 110) {
    const a = applyIgesMatrix(
      [igesNum(entry.params, 1), igesNum(entry.params, 2), igesNum(entry.params, 3)],
      mat,
    );
    const b = applyIgesMatrix(
      [igesNum(entry.params, 4), igesNum(entry.params, 5), igesNum(entry.params, 6)],
      mat,
    );
    if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-7) return [];
    return [makeLine([...a], [...b]).wrapped];
  }
  if (entry.entityType === 100) return buildArcEdges(entry, mat);
  if (entry.entityType === 106) return buildCopiousEdges(entry, mat);
  if (entry.entityType === 102) {
    const count = igesInt(entry.params, 1);
    const out: TopoDS_Edge[] = [];
    for (let i = 0; i < count; i += 1) {
      out.push(...buildIgesCurveEdges(doc, igesInt(entry.params, 2 + i), mat));
    }
    return out;
  }
  if (entry.entityType === 126) {
    const curve = buildBsplineCurve(entry);
    if (!curve) return [];
    const oc = getOC();
    const [r, gc] = localGC();
    const edge = r(new oc.BRepBuilderAPI_MakeEdge(curve)).Edge();
    const finalShape = oc.TopoDS.Edge(transformOcctShape(edge, mat));
    curve.delete();
    gc();
    return [finalShape];
  }
  return [];
}

/** Builds a NURBS Geom_Surface for IGES Type 128 Rational B-Spline Surface. */
export function buildIgesBsplineSurface(entry: IgesDirEntry): Geom_Surface | null {
  const p = entry.params;
  const k1 = igesInt(p, 1);
  const k2 = igesInt(p, 2);
  const m1 = igesInt(p, 3);
  const m2 = igesInt(p, 4);
  if (k1 < 1 || k2 < 1 || m1 < 1 || m2 < 1) return null;
  const nu = k1 + 1;
  const nv = k2 + 1;
  const uKnotCount = k1 + m1 + 2;
  const vKnotCount = k2 + m2 + 2;
  const uStart = 10;
  const vStart = uStart + uKnotCount;
  const wStart = vStart + vKnotCount;
  const pStart = wStart + nu * nv;
  const oc = getOC();
  const [r, gc] = localGC();
  const poles = r(new oc.NCollection_Array2_gp_Pnt(1, nu, 1, nv));
  const weights = r(new oc.NCollection_Array2_double(1, nu, 1, nv));
  for (let j = 0; j < nv; j += 1) {
    for (let i = 0; i < nu; i += 1) {
      const idx = j * nu + i;
      weights.SetValue(i + 1, j + 1, Math.max(1e-9, igesNum(p, wStart + idx, 1)));
      const base = pStart + idx * 3;
      poles.SetValue(
        i + 1,
        j + 1,
        r(new oc.gp_Pnt(igesNum(p, base), igesNum(p, base + 1), igesNum(p, base + 2))),
      );
    }
  }
  const compactKnots = (start: number, count: number) => {
    const vals: number[] = [];
    const mults: number[] = [];
    for (let i = 0; i < count; i += 1) {
      const val = igesNum(p, start + i);
      const prev = vals[vals.length - 1];
      if (prev !== undefined && Math.abs(prev - val) < 1e-10)
        mults[mults.length - 1] = (mults[mults.length - 1] ?? 1) + 1;
      else {
        vals.push(val);
        mults.push(1);
      }
    }
    const ka = r(new oc.NCollection_Array1_double(1, vals.length));
    const ma = r(new oc.NCollection_Array1_int(1, mults.length));
    for (let i = 0; i < vals.length; i += 1) {
      ka.SetValue(i + 1, vals[i] ?? 0);
      ma.SetValue(i + 1, mults[i] ?? 1);
    }
    return { ka, ma };
  };
  const u = compactKnots(uStart, uKnotCount);
  const v = compactKnots(vStart, vKnotCount);
  const surf = new oc.Geom_BSplineSurface(
    poles,
    weights,
    u.ka,
    v.ka,
    u.ma,
    v.ma,
    m1,
    m2,
    false,
    false,
  );
  gc();
  return surf;
}

export function getEntryTransform(doc: IgesDocument, de: number): readonly number[] | null {
  const e = doc.entries.get(de);
  return e ? readTransformMatrix(doc, e.transformDe) : null;
}

export function scaleShapeSafe(shape: Shape3D, factor: number): Shape3D {
  if (!(factor > 0) || Math.abs(factor - 1) <= 1e-6) return shape;
  return shape.scale(factor, [0, 0, 0]);
}
