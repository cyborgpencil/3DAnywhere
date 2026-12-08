import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  LineBasicMaterial,
  LineLoop,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Vector3,
  type Object3D,
} from 'three';
import type { Vec3 } from '@3da/core';
import { TOOL_PREVIEW_EDGE_OPACITY, TOOL_PREVIEW_RENDER_ORDER } from './toolPreviewSolids';

export type WorldPlanePreview = {
  readonly id?: string | undefined;
  readonly frame: {
    readonly origin: Vec3;
    readonly normal: Vec3;
    readonly xAxis: Vec3;
    readonly yAxis: Vec3;
  };
  /** True for the stationary original plane outline/sheet; false/omitted for the moved target. */
  readonly ghost?: boolean | undefined;
  readonly sizeMm?: number | undefined;
  readonly tintColor?: number | undefined;
  readonly hovered?: boolean | undefined;
  readonly fillOpacity?: number | undefined;
};

const DEFAULT_SHEET_SIZE_MM = 60;
const ORIGINAL_COLOR = 0x8b939b;
const PREVIEW_COLOR = 0x2ec4c6;

/** Draws faint original and translucent turquoise target construction-plane sheets in the overlay. */
export function addPreviewPlanes(
  group: Object3D,
  planes: readonly WorldPlanePreview[] | null | undefined,
): void {
  if (!planes || planes.length === 0) return;
  for (const plane of planes) {
    const size = plane.sizeMm ?? DEFAULT_SHEET_SIZE_MM;
    const half = size / 2;
    const { origin, normal, xAxis, yAxis } = plane.frame;
    const color = plane.tintColor ?? (plane.ghost ? ORIGINAL_COLOR : PREVIEW_COLOR);
    const fillOpacity = plane.hovered ? 0.34 : (plane.fillOpacity ?? (plane.ghost ? 0.08 : 0.22));
    const edgeOpacity = plane.hovered ? 1 : plane.ghost ? 0.5 : TOOL_PREVIEW_EDGE_OPACITY;

    const basis = new Matrix4().makeBasis(
      new Vector3(xAxis.x, xAxis.y, xAxis.z),
      new Vector3(yAxis.x, yAxis.y, yAxis.z),
      new Vector3(normal.x, normal.y, normal.z),
    );
    const fill = new Mesh(
      new PlaneGeometry(size, size),
      new MeshBasicMaterial({
        color,
        transparent: true,
        opacity: fillOpacity,
        depthWrite: false,
        side: DoubleSide,
        fog: false,
      }),
    );
    fill.quaternion.setFromRotationMatrix(basis);
    fill.position.set(origin.x, origin.y, origin.z);
    fill.renderOrder = TOOL_PREVIEW_RENDER_ORDER;
    fill.userData = { kind: 'plane-preview', pickable: false };
    group.add(fill);

    const corners = new BufferGeometry();
    corners.setAttribute(
      'position',
      new Float32BufferAttribute(
        [-half, -half, 0, half, -half, 0, half, half, 0, -half, half, 0],
        3,
      ),
    );
    const border = new LineLoop(
      corners,
      new LineBasicMaterial({
        color,
        transparent: true,
        opacity: edgeOpacity,
        depthWrite: false,
      }),
    );
    border.quaternion.copy(fill.quaternion);
    border.position.copy(fill.position);
    border.renderOrder = TOOL_PREVIEW_RENDER_ORDER + 1;
    border.userData = { kind: 'plane-preview', pickable: false };
    group.add(border);
  }
}
