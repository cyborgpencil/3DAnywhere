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
import type {
  CamHeightfieldDirtyRect,
  CamHeightfieldVisualInput,
  CamOverlaySpec,
  CamStockBoxVisual,
  RenderLookSpec,
} from '@3da/core';
import { paintRenderModeHeightfieldCells } from './camHeightfieldRenderShading';
import { disposeObject } from './disposeObject';
import { renderLookSignature, resolveRenderFinishProfile } from './renderModeLook';

export type { CamHeightfieldDirtyRect, CamHeightfieldVisualInput };

export type CamHeightfieldLayerStats = {
  readonly rebuiltGeometry: boolean;
  readonly dirtyTexelsUpdated: number;
};

export type RetainedCamHeightfieldLayer = {
  readonly update: (
    input: CamHeightfieldVisualInput | null,
    renderLook?: RenderLookSpec | null,
  ) => CamHeightfieldLayerStats;
  readonly dispose: () => void;
};

function stockKey(
  s: CamStockBoxVisual,
  nx: number,
  ny: number,
  materialTone: 'metal' | 'wood',
): string {
  return [
    String(nx),
    String(ny),
    materialTone,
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

function paintCellColor(
  texels: Uint8Array,
  p4: number,
  z: number,
  stock: CamStockBoxVisual,
  hSpan: number,
  gouged: boolean,
  isWood: boolean,
  ix: number,
  iy: number,
): void {
  if (gouged) {
    texels[p4] = 229;
    texels[p4 + 1] = 83;
    texels[p4 + 2] = 75;
    texels[p4 + 3] = isWood ? 255 : 240;
    return;
  }
  const ratio = Math.max(0, Math.min(1, (z - stock.min.z) / hSpan));
  const carved = stock.max.z - z > 0.02;
  if (isWood) {
    const grain =
      Math.sin(iy * 0.42 + Math.sin(ix * 0.09) * 1.6) * 8 + Math.sin(iy * 1.15 + ix * 0.03) * 3;
    texels[p4] = Math.max(0, Math.min(255, Math.round(108 + ratio * 106 + grain)));
    texels[p4 + 1] = Math.max(0, Math.min(255, Math.round(68 + ratio * 102 + grain * 0.72)));
    texels[p4 + 2] = Math.max(0, Math.min(255, Math.round(36 + ratio * 84 + grain * 0.48)));
    texels[p4 + 3] = 255;
    return;
  }
  texels[p4] = carved ? Math.round(46 + ratio * 65) : 138;
  texels[p4 + 1] = carved ? Math.round(170 + ratio * 26) : 148;
  texels[p4 + 2] = carved ? Math.round(180 + ratio * 22) : 164;
  texels[p4 + 3] = 220;
}

function paintDirtyCells(
  input: CamHeightfieldVisualInput,
  positions: Float32Array,
  texels: Uint8Array,
  forceFull: boolean,
): number {
  const { nx, ny, heights, gougeMask, stock } = input;
  const isWood = input.materialTone === 'wood';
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
      paintCellColor(texels, i * 4, z, stock, hSpan, (gougeMask?.[i] ?? 0) > 0, isWood, ix, iy);
      updated += 1;
    }
  }
  return updated;
}

function syncHeightfieldMaterialAndShadows(
  mesh: Mesh,
  isWood: boolean,
  renderLook: RenderLookSpec | null | undefined,
  needsUpdate: boolean,
): void {
  const useRender = Boolean(renderLook?.active);
  const mat = mesh.material;
  if (mat instanceof MeshStandardMaterial) {
    if (useRender && renderLook) {
      const effFinish =
        renderLook.finish === 'scene'
          ? isWood
            ? 'hardwood'
            : 'brushed-aluminium'
          : renderLook.finish;
      const profile = resolveRenderFinishProfile(effFinish);
      mat.roughness = profile.roughness;
      mat.metalness = profile.metalness;
      mat.transparent = false;
      mat.opacity = 1;
    } else {
      mat.roughness = isWood ? 0.72 : 0.52;
      mat.metalness = isWood ? 0.03 : 0.14;
      mat.transparent = !isWood;
      mat.opacity = isWood ? 1 : 0.88;
    }
    if (needsUpdate) mat.needsUpdate = true;
  }
  const useShadows = Boolean(useRender && renderLook?.softShadows);
  mesh.castShadow = useShadows;
  mesh.receiveShadow = useShadows;
}

function createHeightfieldResources(input: CamHeightfieldVisualInput) {
  const topo = buildGridTopology(input.nx, input.ny, input.stock);
  const geom = new BufferGeometry();
  const posAttr = new BufferAttribute(topo.positions, 3);
  geom.setAttribute('position', posAttr);
  geom.setAttribute('uv', new BufferAttribute(topo.uvs, 2));
  geom.setIndex(new BufferAttribute(topo.indices, 1));
  const texels = new Uint8Array(input.nx * input.ny * 4);
  const texture = new DataTexture(texels, input.nx, input.ny, RGBAFormat, UnsignedByteType);
  texture.needsUpdate = true;
  const mesh = new Mesh(geom, new MeshStandardMaterial({ map: texture }));
  mesh.name = 'cam-sim-heightfield';
  mesh.renderOrder = 3;
  return { mesh, texels, texture, posAttr };
}

/** Retained heightfield mesh + RGBA DataTexture with dirty-rectangle in-place updates. */
export function createRetainedCamHeightfieldLayer(parent: Object3D): RetainedCamHeightfieldLayer {
  let activeKey = '';
  let activeRenderSig = 'off';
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
    activeRenderSig = 'off';
  };
  const update = (
    input: CamHeightfieldVisualInput | null,
    renderLook?: RenderLookSpec | null,
  ): CamHeightfieldLayerStats => {
    if (!input || input.nx < 2 || input.ny < 2) {
      clear();
      return { rebuiltGeometry: false, dirtyTexelsUpdated: 0 };
    }
    const tone: 'metal' | 'wood' = input.materialTone === 'wood' ? 'wood' : 'metal';
    const key = stockKey(input.stock, input.nx, input.ny, tone);
    const nextRenderSig = renderLookSignature(renderLook);
    const renderChanged = nextRenderSig !== activeRenderSig;
    let rebuilt = false;
    if (!mesh || !texels || !texture || !posAttr || key !== activeKey) {
      clear();
      const res = createHeightfieldResources(input);
      ({ mesh, texels, texture, posAttr } = res);
      parent.add(mesh);
      activeKey = key;
      rebuilt = true;
    }
    const updated = renderLook?.active
      ? paintRenderModeHeightfieldCells(input, posAttr.array as Float32Array, texels, renderLook)
      : paintDirtyCells(input, posAttr.array as Float32Array, texels, rebuilt || renderChanged);
    syncHeightfieldMaterialAndShadows(mesh, tone === 'wood', renderLook, rebuilt || renderChanged);
    activeRenderSig = nextRenderSig;
    posAttr.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    texture.needsUpdate = true;
    return { rebuiltGeometry: rebuilt, dirtyTexelsUpdated: updated };
  };
  return { update, dispose: clear };
}

/** Applies layer visibility rules when a CAM simulation heightfield, clean stock view, or Render Mode is active. */
export function setCleanCamVisibility(
  groups: ReadonlyMap<string, Object3D>,
  camOverlay: CamOverlaySpec | null | undefined,
  renderLook?: RenderLookSpec | null,
): void {
  const hasSimHeightfield = Boolean(camOverlay?.heightfield);
  const cleanMode = Boolean(
    camOverlay?.cleanStockView && (camOverlay.heightfield || camOverlay.stockMesh),
  );
  const renderActive = Boolean(renderLook?.active);
  const hideUncarvedBodies = hasSimHeightfield || cleanMode;
  const solidsGroup = groups.get('solids');
  if (solidsGroup) {
    // Keep world-solids (and its world-solids-rig light group) visible so PBR wood/metal shading stays lit.
    solidsGroup.visible = true;
    for (const child of solidsGroup.children) {
      if (child.name !== 'world-solids-rig') {
        child.visible = !hideUncarvedBodies;
      }
    }
  }
  const hideHelpers =
    cleanMode || Boolean(renderActive && (renderLook?.hideGrid || renderLook?.cleanView));
  for (const layerName of ['grid', 'sketch', 'marks'] as const) {
    const layerGroup = groups.get(layerName);
    if (layerGroup) layerGroup.visible = !hideHelpers;
  }
}

/** Returns true when orange selection outlines should be hidden behind CAM stock simulation or Render Mode. */
export function shouldSuppressCamOutline(
  camOverlay: CamOverlaySpec | null | undefined,
  renderLook?: RenderLookSpec | null,
): boolean {
  return Boolean(
    renderLook?.active ||
    camOverlay?.heightfield ||
    (camOverlay?.cleanStockView && camOverlay.stockMesh),
  );
}
