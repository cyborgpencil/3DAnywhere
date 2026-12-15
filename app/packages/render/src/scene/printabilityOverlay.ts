import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
} from 'three';

export type PrintabilityOverlayVisual = {
  readonly revision: number;
  readonly overhangPositions: Float32Array;
  readonly thinWallPositions: Float32Array;
  readonly bedContactPositions: Float32Array;
};

const OVERHANG_COLOR = 0xef4444;
const THIN_WALL_COLOR = 0xf59e0b;
const BED_CONTACT_COLOR = 0x10b981;

function addHighlightMesh(
  group: Object3D,
  name: string,
  positions: Float32Array,
  color: number,
  opacity: number,
): void {
  if (positions.length < 9) return;
  const geom = new BufferGeometry();
  geom.setAttribute('position', new Float32BufferAttribute(positions, 3));
  const mat = new MeshBasicMaterial({
    color,
    side: DoubleSide,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new Mesh(geom, mat);
  mesh.name = name;
  mesh.renderOrder = 3;
  group.add(mesh);
}

/**
 * Adds polygon-offset translucent highlight meshes for pre-export printability analysis
 * (`>45 deg` overhangs, `<1.2 mm` thin walls, and grounded `minZ` bed contact) to `group`.
 */
export function addPrintabilityOverlay(
  group: Object3D,
  overlay: PrintabilityOverlayVisual | null | undefined,
): void {
  if (!overlay) return;
  addHighlightMesh(
    group,
    'printability-bed-contact',
    overlay.bedContactPositions,
    BED_CONTACT_COLOR,
    0.45,
  );
  addHighlightMesh(
    group,
    'printability-thin-walls',
    overlay.thinWallPositions,
    THIN_WALL_COLOR,
    0.58,
  );
  addHighlightMesh(
    group,
    'printability-overhangs',
    overlay.overhangPositions,
    OVERHANG_COLOR,
    0.62,
  );
}
