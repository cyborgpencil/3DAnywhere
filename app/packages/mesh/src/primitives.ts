import { createPolygonMesh } from './polygonMesh';
import type { PolygonMesh } from './types';

type Builder = {
  readonly positions: number[];
  readonly offsets: number[];
  readonly indices: number[];
};

function newBuilder(): Builder {
  return { positions: [], offsets: [0], indices: [] };
}

function addVertex(b: Builder, x: number, y: number, z: number): number {
  b.positions.push(x, y, z);
  return b.positions.length / 3 - 1;
}

function addFace(b: Builder, ...corners: number[]): void {
  b.indices.push(...corners);
  b.offsets.push(b.indices.length);
}

function finish(b: Builder): PolygonMesh {
  return createPolygonMesh(
    Float32Array.from(b.positions),
    Uint32Array.from(b.offsets),
    Uint32Array.from(b.indices),
  );
}

/** A flat grid in the XY plane, centred on the origin, `cells x cells` quads facing +Z. */
export function createPlaneMesh(sizeMm: number, cells = 1): PolygonMesh {
  const n = Math.max(1, Math.floor(cells));
  const b = newBuilder();
  for (let j = 0; j <= n; j += 1) {
    for (let i = 0; i <= n; i += 1) addVertex(b, (i / n - 0.5) * sizeMm, (j / n - 0.5) * sizeMm, 0);
  }
  const at = (i: number, j: number): number => j * (n + 1) + i;
  for (let j = 0; j < n; j += 1) {
    for (let i = 0; i < n; i += 1)
      addFace(b, at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
  }
  return finish(b);
}

/** A closed box of quads, centred on the origin, each side split into `cells x cells` quads. */
export function createCubeMesh(
  sizeXMm: number,
  sizeYMm: number,
  sizeZMm: number,
  cells = 1,
): PolygonMesh {
  const n = Math.max(1, Math.floor(cells));
  const b = newBuilder();
  const lookup = new Map<string, number>();
  const vertex = (i: number, j: number, k: number): number => {
    const key = `${String(i)},${String(j)},${String(k)}`;
    let id = lookup.get(key);
    if (id === undefined) {
      id = addVertex(b, (i / n - 0.5) * sizeXMm, (j / n - 0.5) * sizeYMm, (k / n - 0.5) * sizeZMm);
      lookup.set(key, id);
    }
    return id;
  };
  const side = (fixed: 'x' | 'y' | 'z', at: number, flip: boolean): void => {
    for (let u = 0; u < n; u += 1) {
      for (let v = 0; v < n; v += 1) {
        const p = (a: number, c: number): number =>
          fixed === 'x' ? vertex(at, a, c) : fixed === 'y' ? vertex(a, at, c) : vertex(a, c, at);
        const quad = [p(u, v), p(u + 1, v), p(u + 1, v + 1), p(u, v + 1)];
        addFace(b, ...(flip !== (fixed === 'y') ? quad : quad.reverse()));
      }
    }
  };
  side('x', 0, false);
  side('x', n, true);
  side('y', 0, false);
  side('y', n, true);
  side('z', 0, false);
  side('z', n, true);
  return finish(b);
}

/** A closed cylinder along Z (side quads plus two n-gon caps), centred on the origin. */
export function createCylinderMesh(
  diameterMm: number,
  heightMm: number,
  segments = 24,
): PolygonMesh {
  const n = Math.max(3, Math.floor(segments));
  const r = diameterMm / 2;
  const b = newBuilder();
  const bottom: number[] = [];
  const top: number[] = [];
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    bottom.push(addVertex(b, Math.cos(a) * r, Math.sin(a) * r, -heightMm / 2));
    top.push(addVertex(b, Math.cos(a) * r, Math.sin(a) * r, heightMm / 2));
  }
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    addFace(b, bottom[i] ?? 0, bottom[j] ?? 0, top[j] ?? 0, top[i] ?? 0);
  }
  addFace(b, ...[...bottom].reverse());
  addFace(b, ...top);
  return finish(b);
}

/** A UV sphere: quads between rings and triangle fans at the two poles. */
export function createSphereMesh(diameterMm: number, rings = 12, segments = 24): PolygonMesh {
  const nr = Math.max(2, Math.floor(rings));
  const ns = Math.max(3, Math.floor(segments));
  const r = diameterMm / 2;
  const b = newBuilder();
  const south = addVertex(b, 0, 0, -r);
  const ringStart: number[] = [];
  for (let k = 1; k < nr; k += 1) {
    const phi = -Math.PI / 2 + (k / nr) * Math.PI;
    ringStart.push(b.positions.length / 3);
    for (let i = 0; i < ns; i += 1) {
      const a = (i / ns) * Math.PI * 2;
      addVertex(
        b,
        Math.cos(phi) * Math.cos(a) * r,
        Math.cos(phi) * Math.sin(a) * r,
        Math.sin(phi) * r,
      );
    }
  }
  const north = addVertex(b, 0, 0, r);
  for (let i = 0; i < ns; i += 1)
    addFace(b, south, (ringStart[0] ?? 0) + ((i + 1) % ns), (ringStart[0] ?? 0) + i);
  for (let k = 0; k + 1 < ringStart.length; k += 1) {
    const lo = ringStart[k] ?? 0;
    const hi = ringStart[k + 1] ?? 0;
    for (let i = 0; i < ns; i += 1) {
      const j = (i + 1) % ns;
      addFace(b, lo + i, lo + j, hi + j, hi + i);
    }
  }
  const last = ringStart[ringStart.length - 1] ?? 0;
  for (let i = 0; i < ns; i += 1) addFace(b, north, last + i, last + ((i + 1) % ns));
  return finish(b);
}
