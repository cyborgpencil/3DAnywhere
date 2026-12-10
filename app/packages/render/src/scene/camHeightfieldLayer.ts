import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  Mesh,
  MeshStandardMaterial,
  RGBAFormat,
  UnsignedByteType,
  type Object3D,
} from 'three';
import { disposeObject } from './disposeObject';
import type { CamStockBoxVisual } from './camToolpathLayer';

export type CamHeightfieldDirtyRect = {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
};

export type CamHeightfieldVisualInput = {
  readonly stock: CamStockBoxVisual;
  readonly nx: number;
  readonly ny: number;
  readonly heights: Float32Array;
  readonly gougeMask?: Uint8Array | undefined;
  readonly dirtyRect?: CamHeightfieldDirtyRect | null | undefined;
};

export type CamHeightfieldLayerStats = {
  readonly rebuiltGeometry: boolean;
  readonly dirtyTexelsUpdated: number;
};

export type RetainedCamHeightfieldLayer = {
  readonly update: (input: CamHeightfieldVisualInput | null) => CamHeightfieldLayerStats;
  readonly dispose: () => void;
};

function stockKey(s: CamStockBoxVisual, nx: number, ny: number): string {
  return [
    String(nx),
    String(ny),
    s.min.x.toFixed(3),
    s.min.y.toFixed(3),
    s.min.z.toFixed(3),
    s.max.x.toFixed(3),
    s.max.y.toFixed(3),
    s.max.z.toFixed(3),
  ].join('|');
}

function buildGridTopology(
  nx: number,
  ny: number,
  stock: CamStockBoxVisual,
): { positions: Float32Array; uvs: Float32Array; indices: Uint32Array } {
  const count = nx * ny;
  const positions = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const dx = Math.max(1e-4, (stock.max.x - stock.min.x) / Math.max(1, nx - 1));
  const dy = Math.max(1e-4, (stock.max.y - stock.min.y) / Math.max(1, ny - 1));
  for (let iy = 0; iy < ny; iy += 1) {
    const v = ny > 1 ? iy / (ny - 1) : 0;
    const py = stock.min.y + iy * dy;
    for (let ix = 0; ix < nx; ix += 1) {
      const i = iy * nx + ix;
      positions[i * 3] = stock.min.x + ix * dx;
      positions[i * 3 + 1] = py;
      positions[i * 3 + 2] = stock.max.z;
      uvs[i * 2] = nx > 1 ? ix / (nx - 1) : 0;
      uvs[i * 2 + 1] = v;
    }
  }
  const indices = new Uint32Array(Math.max(0, (nx - 1) * (ny - 1) * 6));
  let k = 0;
  for (let iy = 0; iy < ny - 1; iy += 1) {
    for (let ix = 0; ix < nx - 1; ix += 1) {
      const a = iy * nx + ix;
      const b = a + 1;
      const c = a + nx;
      const d = c + 1;
      indices[k] = a;
      indices[k + 1] = b;
      indices[k + 2] = d;
      indices[k + 3] = a;
      indices[k + 4] = d;
      indices[k + 5] = c;
      k += 6;
    }
  }
  return { positions, uvs, indices };
}

function paintDirtyCells(
  input: CamHeightfieldVisualInput,
  positions: Float32Array,
  texels: Uint8Array,
  forceFull: boolean,
): number {
  const { nx, ny, heights, gougeMask, stock } = input;
  const r = forceFull || !input.dirtyRect ? null : input.dirtyRect;
  const x0 = r ? Math.max(0, Math.min(nx - 1, r.minX)) : 0;
  const x1 = r ? Math.max(x0, Math.min(nx - 1, r.maxX)) : nx - 1;
  const y0 = r ? Math.max(0, Math.min(ny - 1, r.minY)) : 0;
  const y1 = r ? Math.max(y0, Math.min(ny - 1, r.maxY)) : ny - 1;
  const hSpan = Math.max(0.05, stock.max.z - stock.min.z);
  let updated = 0;

  for (let iy = y0; iy <= y1; iy += 1) {
    for (let ix = x0; ix <= x1; ix += 1) {
      const i = iy * nx + ix;
      const z = heights[i] ?? stock.max.z;
      positions[i * 3 + 2] = z;
      const p4 = i * 4;
      if ((gougeMask?.[i] ?? 0) > 0) {
        texels[p4] = 229;
        texels[p4 + 1] = 83;
        texels[p4 + 2] = 75;
        texels[p4 + 3] = 240;
      } else {
        const ratio = Math.max(0, Math.min(1, (z - stock.min.z) / hSpan));
        const carved = stock.max.z - z > 0.02;
        texels[p4] = carved ? Math.round(46 + ratio * 65) : 138;
        texels[p4 + 1] = carved ? Math.round(170 + ratio * 26) : 148;
        texels[p4 + 2] = carved ? Math.round(180 + ratio * 22) : 164;
        texels[p4 + 3] = 220;
      }
      updated += 1;
    }
  }
  return updated;
}

/** Retained heightfield mesh + RGBA DataTexture with dirty-rectangle in-place updates. */
export function createRetainedCamHeightfieldLayer(parent: Object3D): RetainedCamHeightfieldLayer {
  let activeKey = '';
  let mesh: Mesh | null = null;
  let texels: Uint8Array | null = null;
  let texture: DataTexture | null = null;
  let posAttr: BufferAttribute | null = null;

  const clear = (): void => {
    if (mesh) {
      parent.remove(mesh);
      disposeObject(mesh);
    }
    mesh = null;
    texels = null;
    texture = null;
    posAttr = null;
    activeKey = '';
  };

  const update = (input: CamHeightfieldVisualInput | null): CamHeightfieldLayerStats => {
    if (!input || input.nx < 2 || input.ny < 2) {
      clear();
      return { rebuiltGeometry: false, dirtyTexelsUpdated: 0 };
    }
    const key = stockKey(input.stock, input.nx, input.ny);
    let rebuilt = false;
    if (!mesh || !texels || !texture || !posAttr || key !== activeKey) {
      clear();
      const topo = buildGridTopology(input.nx, input.ny, input.stock);
      const geom = new BufferGeometry();
      posAttr = new BufferAttribute(topo.positions, 3);
      geom.setAttribute('position', posAttr);
      geom.setAttribute('uv', new BufferAttribute(topo.uvs, 2));
      geom.setIndex(new BufferAttribute(topo.indices, 1));
      texels = new Uint8Array(input.nx * input.ny * 4);
      texture = new DataTexture(texels, input.nx, input.ny, RGBAFormat, UnsignedByteType);
      texture.needsUpdate = true;
      const mat = new MeshStandardMaterial({
        map: texture,
        roughness: 0.52,
        metalness: 0.14,
        transparent: true,
        opacity: 0.88,
      });
      mesh = new Mesh(geom, mat);
      mesh.name = 'cam-sim-heightfield';
      mesh.renderOrder = 3;
      parent.add(mesh);
      activeKey = key;
      rebuilt = true;
    }

    const updated = paintDirtyCells(input, posAttr.array as Float32Array, texels, rebuilt);
    posAttr.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    texture.needsUpdate = true;
    return { rebuiltGeometry: rebuilt, dirtyTexelsUpdated: updated };
  };

  return { update, dispose: clear };
}
