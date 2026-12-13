import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  EdgesGeometry,
  Float32BufferAttribute,
  Group,
  Line,
  LineBasicMaterial,
  LineDashedMaterial,
  LineLoop,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  TorusGeometry,
  Uint32BufferAttribute,
  type Object3D,
} from 'three';
import type { CameraState, Vec3Mm } from '@3da/core';
import { EDGE_THRESHOLD_DEG } from '../scene/worldLook';
import type { WorldSolidMesh } from '../scene/worldSolids';
import {
  addVec3,
  computeGizmoWorldLength,
  GIZMO_AXIS_DIRS,
  GIZMO_COLORS,
  GIZMO_PLANE_MAX_FRAC,
  GIZMO_PLANE_MIN_FRAC,
  GIZMO_PLANE_SPECS,
  GIZMO_RING_RADIUS_FRAC,
  scaleVec3,
  type GizmoAxis,
  type GizmoHandleId,
  type GizmoPlane,
  type MoveGizmoRenderState,
} from './moveGizmoMath';

function orientCylinderAlongAxis(mesh: Mesh, axis: GizmoAxis): void {
  if (axis === 'x') {
    mesh.rotation.z = -Math.PI / 2;
  } else if (axis === 'z') {
    mesh.rotation.x = Math.PI / 2;
  }
}

function isHighlighted(
  handleId: GizmoHandleId,
  hovered: GizmoHandleId | null,
  active: GizmoHandleId | null,
): boolean {
  return active === handleId || (active === null && hovered === handleId);
}

function addAxisArrow(
  group: Group,
  axis: GizmoAxis,
  highlighted: boolean,
  isActive: boolean,
): void {
  const color = highlighted ? GIZMO_COLORS.highlight : GIZMO_COLORS[axis];
  const dir = GIZMO_AXIS_DIRS[axis];
  const shaftRadius = isActive ? 0.022 : highlighted ? 0.019 : 0.015;
  const shaftLen = 0.82;
  const headRadius = isActive ? 0.068 : highlighted ? 0.062 : 0.056;
  const headLen = 0.22;

  const mat = new MeshBasicMaterial({
    color,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });

  const shaft = new Mesh(new CylinderGeometry(shaftRadius, shaftRadius, shaftLen, 10), mat);
  orientCylinderAlongAxis(shaft, axis);
  shaft.position.set(dir.x * (shaftLen / 2), dir.y * (shaftLen / 2), dir.z * (shaftLen / 2));
  shaft.renderOrder = 110;
  group.add(shaft);

  const headMat = new MeshBasicMaterial({
    color,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const head = new Mesh(new ConeGeometry(headRadius, headLen, 14), headMat);
  orientCylinderAlongAxis(head, axis);
  const tipCenter = shaftLen + headLen / 2;
  head.position.set(dir.x * tipCenter, dir.y * tipCenter, dir.z * tipCenter);
  head.renderOrder = 111;
  group.add(head);
}

function addPlaneHandle(
  group: Group,
  plane: GizmoPlane,
  highlighted: boolean,
  isActive: boolean,
): void {
  const spec = GIZMO_PLANE_SPECS[plane];
  const color = highlighted ? GIZMO_COLORS.highlight : spec.color;
  const da = GIZMO_AXIS_DIRS[spec.axisA];
  const db = GIZMO_AXIS_DIRS[spec.axisB];
  const f0 = GIZMO_PLANE_MIN_FRAC;
  const f1 = GIZMO_PLANE_MAX_FRAC;
  const corner = (u: number, v: number): [number, number, number] => [
    da.x * u + db.x * v,
    da.y * u + db.y * v,
    da.z * u + db.z * v,
  ];
  const p00 = corner(f0, f0);
  const p10 = corner(f1, f0);
  const p11 = corner(f1, f1);
  const p01 = corner(f0, f1);

  const quadGeom = new BufferGeometry();
  quadGeom.setAttribute(
    'position',
    new Float32BufferAttribute([...p00, ...p10, ...p11, ...p00, ...p11, ...p01], 3),
  );
  const quadMat = new MeshBasicMaterial({
    color,
    transparent: true,
    opacity: isActive ? 0.85 : highlighted ? 0.72 : 0.42,
    side: DoubleSide,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const quad = new Mesh(quadGeom, quadMat);
  quad.renderOrder = 105;
  group.add(quad);

  const borderGeom = new BufferGeometry();
  borderGeom.setAttribute(
    'position',
    new Float32BufferAttribute([...p00, ...p10, ...p11, ...p01], 3),
  );
  const borderMat = new LineBasicMaterial({
    color,
    transparent: true,
    opacity: highlighted ? 1 : 0.9,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const border = new LineLoop(borderGeom, borderMat);
  border.renderOrder = 106;
  group.add(border);
}

function addCenterHandle(group: Group, highlighted: boolean): void {
  const outline = new Mesh(
    new SphereGeometry(0.074, 16, 12),
    new MeshBasicMaterial({
      color: GIZMO_COLORS.centerStroke,
      depthTest: false,
      depthWrite: false,
      fog: false,
    }),
  );
  outline.renderOrder = 118;
  group.add(outline);

  const dot = new Mesh(
    new SphereGeometry(0.056, 16, 12),
    new MeshBasicMaterial({
      color: highlighted ? GIZMO_COLORS.highlight : GIZMO_COLORS.center,
      depthTest: false,
      depthWrite: false,
      fog: false,
    }),
  );
  dot.renderOrder = 120;
  group.add(dot);
}

function activeAxisFromHandle(handle: GizmoHandleId | null): GizmoAxis | null {
  if (handle === 'axis-x') return 'x';
  if (handle === 'axis-y') return 'y';
  if (handle === 'axis-z') return 'z';
  return null;
}

function addAxisSnapGuide(
  scene: Object3D,
  startPivotMm: Vec3Mm,
  currentPivotMm: Vec3Mm,
  axis: GizmoAxis,
  worldLen: number,
  snapStepMm: number | null,
): void {
  const dir = GIZMO_AXIS_DIRS[axis];
  const a = addVec3(currentPivotMm, scaleVec3(dir, -worldLen * 1.8));
  const b = addVec3(currentPivotMm, scaleVec3(dir, worldLen * 2.1));
  const lineGeom = new BufferGeometry();
  lineGeom.setAttribute('position', new Float32BufferAttribute([a.x, a.y, a.z, b.x, b.y, b.z], 3));
  const lineMat = new LineDashedMaterial({
    color: GIZMO_COLORS.highlight,
    dashSize: worldLen * 0.08,
    gapSize: worldLen * 0.06,
    transparent: true,
    opacity: 0.72,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const guide = new Line(lineGeom, lineMat);
  guide.computeLineDistances();
  guide.renderOrder = 100;
  scene.add(guide);

  if (snapStepMm === null || snapStepMm <= 0) return;
  const minTickWorld = worldLen * 0.14;
  let tickStep = snapStepMm >= 5 ? snapStepMm : snapStepMm * 5;
  while (tickStep < minTickWorld) {
    tickStep *= 2;
  }
  const offsetAlong =
    (currentPivotMm.x - startPivotMm.x) * dir.x +
    (currentPivotMm.y - startPivotMm.y) * dir.y +
    (currentPivotMm.z - startPivotMm.z) * dir.z;
  const centerIdx = Math.round(offsetAlong / tickStep);
  const halfTicks = 9;
  for (let i = centerIdx - halfTicks; i <= centerIdx + halfTicks; i += 1) {
    const pos = addVec3(startPivotMm, scaleVec3(dir, i * tickStep));
    const major = i % 2 === 0;
    const dot = new Mesh(
      new SphereGeometry(worldLen * (major ? 0.022 : 0.015), 8, 6),
      new MeshBasicMaterial({
        color: GIZMO_COLORS.highlight,
        transparent: true,
        opacity: 0.75,
        depthTest: false,
        depthWrite: false,
        fog: false,
      }),
    );
    dot.position.set(pos.x, pos.y, pos.z);
    dot.renderOrder = 101;
    scene.add(dot);
  }
}

function addRotationRing(
  group: Group,
  axis: GizmoAxis,
  highlighted: boolean,
  isActive: boolean,
  dimmed: boolean,
): void {
  const color = highlighted ? GIZMO_COLORS.highlight : GIZMO_COLORS[axis];
  const tubeRadius = isActive ? 0.02 : highlighted ? 0.017 : 0.013;
  const ring = new Mesh(
    new TorusGeometry(GIZMO_RING_RADIUS_FRAC, tubeRadius, 8, 48),
    new MeshBasicMaterial({
      color,
      transparent: true,
      opacity: dimmed ? 0.2 : isActive || highlighted ? 0.98 : 0.85,
      depthTest: false,
      depthWrite: false,
      fog: false,
    }),
  );
  if (axis === 'x') ring.rotation.y = Math.PI / 2;
  else if (axis === 'y') ring.rotation.x = Math.PI / 2;
  ring.renderOrder = 108;
  group.add(ring);
}

function addScaleAxisHandle(
  group: Group,
  axis: GizmoAxis,
  highlighted: boolean,
  isActive: boolean,
): void {
  const color = highlighted ? GIZMO_COLORS.highlight : GIZMO_COLORS[axis];
  const dir = GIZMO_AXIS_DIRS[axis];
  const shaftRadius = isActive ? 0.022 : highlighted ? 0.019 : 0.015;
  const shaftLen = 0.86;
  const cubeSize = isActive ? 0.145 : highlighted ? 0.13 : 0.115;

  const mat = new MeshBasicMaterial({ color, depthTest: false, depthWrite: false, fog: false });
  const shaft = new Mesh(new CylinderGeometry(shaftRadius, shaftRadius, shaftLen, 10), mat);
  orientCylinderAlongAxis(shaft, axis);
  shaft.position.set(dir.x * (shaftLen / 2), dir.y * (shaftLen / 2), dir.z * (shaftLen / 2));
  shaft.renderOrder = 110;
  group.add(shaft);

  const cubeMat = new MeshBasicMaterial({ color, depthTest: false, depthWrite: false, fog: false });
  const cube = new Mesh(new BoxGeometry(cubeSize, cubeSize, cubeSize), cubeMat);
  const tipPos = shaftLen + cubeSize * 0.45;
  cube.position.set(dir.x * tipPos, dir.y * tipPos, dir.z * tipPos);
  cube.renderOrder = 112;
  group.add(cube);
}

function addUniformScaleCenter(group: Group, highlighted: boolean, isActive: boolean): void {
  const outerSize = isActive || highlighted ? 0.165 : 0.145;
  const innerSize = isActive || highlighted ? 0.132 : 0.116;
  const outline = new Mesh(
    new BoxGeometry(outerSize, outerSize, outerSize),
    new MeshBasicMaterial({
      color: GIZMO_COLORS.centerStroke,
      depthTest: false,
      depthWrite: false,
      fog: false,
    }),
  );
  outline.renderOrder = 118;
  group.add(outline);

  const box = new Mesh(
    new BoxGeometry(innerSize, innerSize, innerSize),
    new MeshBasicMaterial({
      color: highlighted || isActive ? GIZMO_COLORS.highlight : GIZMO_COLORS.center,
      depthTest: false,
      depthWrite: false,
      fog: false,
    }),
  );
  box.renderOrder = 120;
  group.add(box);
}

function addMoveHandlesToGroup(group: Group, gizmo: MoveGizmoRenderState): void {
  const planes: readonly GizmoPlane[] = gizmo.zLocked ? ['xy'] : ['xy', 'yz', 'zx'];
  for (const plane of planes) {
    const id: GizmoHandleId = `plane-${plane}`;
    addPlaneHandle(
      group,
      plane,
      isHighlighted(id, gizmo.hoveredHandle, gizmo.activeHandle),
      gizmo.activeHandle === id,
    );
  }
  const axes: readonly GizmoAxis[] = gizmo.zLocked ? ['x', 'y'] : ['x', 'y', 'z'];
  for (const axis of axes) {
    const id: GizmoHandleId = `axis-${axis}`;
    addAxisArrow(
      group,
      axis,
      isHighlighted(id, gizmo.hoveredHandle, gizmo.activeHandle),
      gizmo.activeHandle === id,
    );
  }
  addCenterHandle(group, isHighlighted('center', gizmo.hoveredHandle, gizmo.activeHandle));
}

function addRotateHandlesToGroup(group: Group, gizmo: MoveGizmoRenderState): void {
  for (const axis of ['x', 'y', 'z'] as const) {
    const id: GizmoHandleId = `rot-${axis}`;
    const dimmed = Boolean(gizmo.zLocked && axis !== 'z');
    addRotationRing(
      group,
      axis,
      !dimmed && isHighlighted(id, gizmo.hoveredHandle, gizmo.activeHandle),
      !dimmed && gizmo.activeHandle === id,
      dimmed,
    );
  }
  const dot = new Mesh(
    new SphereGeometry(0.036, 12, 8),
    new MeshBasicMaterial({
      color: GIZMO_COLORS.center,
      transparent: true,
      opacity: 0.75,
      depthTest: false,
      depthWrite: false,
      fog: false,
    }),
  );
  dot.renderOrder = 115;
  group.add(dot);
}

function addScaleHandlesToGroup(group: Group, gizmo: MoveGizmoRenderState): void {
  const axes: readonly GizmoAxis[] = gizmo.zLocked ? ['x', 'y'] : ['x', 'y', 'z'];
  for (const axis of axes) {
    const id: GizmoHandleId = `scale-${axis}`;
    addScaleAxisHandle(
      group,
      axis,
      isHighlighted(id, gizmo.hoveredHandle, gizmo.activeHandle),
      gizmo.activeHandle === id,
    );
  }
  addUniformScaleCenter(
    group,
    isHighlighted('scale-uniform', gizmo.hoveredHandle, gizmo.activeHandle),
    gizmo.activeHandle === 'scale-uniform',
  );
}

function addCustomOriginMarker(group: Group): void {
  const stroke = new Mesh(
    new BoxGeometry(0.145, 0.145, 0.145),
    new MeshBasicMaterial({
      color: GIZMO_COLORS.centerStroke,
      depthTest: false,
      depthWrite: false,
      fog: false,
    }),
  );
  stroke.rotation.set(Math.PI / 4, 0, Math.PI / 4);
  stroke.renderOrder = 121;
  group.add(stroke);

  const diamond = new Mesh(
    new BoxGeometry(0.105, 0.105, 0.105),
    new MeshBasicMaterial({
      color: GIZMO_COLORS.customOrigin,
      depthTest: false,
      depthWrite: false,
      fog: false,
    }),
  );
  diamond.rotation.set(Math.PI / 4, 0, Math.PI / 4);
  diamond.renderOrder = 122;
  group.add(diamond);

  const ring = new Mesh(
    new TorusGeometry(0.165, 0.012, 8, 32),
    new MeshBasicMaterial({
      color: GIZMO_COLORS.customOrigin,
      depthTest: false,
      depthWrite: false,
      fog: false,
    }),
  );
  ring.renderOrder = 123;
  group.add(ring);
}

/** Draws the constant-screen-size 3D gizmo isolated to the active mode (`move`, `rotate`, or `scale`). */
export function addMoveGizmoToScene(
  scene: Object3D,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
  gizmo: MoveGizmoRenderState,
): void {
  const mode = gizmo.mode ?? 'move';
  const currentPivot = addVec3(gizmo.pivotMm, gizmo.deltaMm);
  const worldLen = computeGizmoWorldLength(currentPivot, camera, viewport);

  const activeAxis = mode === 'move' ? activeAxisFromHandle(gizmo.activeHandle) : null;
  if (activeAxis) {
    addAxisSnapGuide(scene, gizmo.pivotMm, currentPivot, activeAxis, worldLen, gizmo.snapStepMm);
  }

  const group = new Group();
  group.position.set(currentPivot.x, currentPivot.y, currentPivot.z);
  group.scale.set(worldLen, worldLen, worldLen);

  if (mode === 'rotate') addRotateHandlesToGroup(group, gizmo);
  else if (mode === 'scale') addScaleHandlesToGroup(group, gizmo);
  else addMoveHandlesToGroup(group, gizmo);
  if (gizmo.customOrigin) addCustomOriginMarker(group);

  scene.add(group);
}

/** Draws a dashed turquoise ghost wireframe at the original start position of moving solids. */
export function addMoveGhostSolids(
  scene: Object3D,
  solids: readonly WorldSolidMesh[],
  movingHandleIds: ReadonlySet<string>,
  pivotMm: Vec3Mm,
  camera: CameraState,
  viewport: { readonly width: number; readonly height: number },
): void {
  const worldLen = computeGizmoWorldLength(pivotMm, camera, viewport);
  const dashSize = Math.max(0.5, worldLen * 0.065);
  const gapSize = Math.max(0.4, worldLen * 0.048);
  for (const solid of solids) {
    if (!movingHandleIds.has(solid.handleId)) continue;
    const { positionsMm, indices } = solid.mesh;
    if (indices.length < 3 || positionsMm.length < 9) continue;
    const baseGeom = new BufferGeometry();
    baseGeom.setAttribute('position', new Float32BufferAttribute(positionsMm, 3));
    baseGeom.setIndex(new Uint32BufferAttribute(indices, 1));
    const edges = new EdgesGeometry(baseGeom, EDGE_THRESHOLD_DEG);
    baseGeom.dispose();
    const attr = edges.getAttribute('position');
    if (attr.count < 2) {
      edges.dispose();
      continue;
    }
    const mat = new LineDashedMaterial({
      color: GIZMO_COLORS.ghost,
      dashSize,
      gapSize,
      transparent: true,
      opacity: 0.72,
      fog: false,
    });
    const ghost = new LineSegments(edges, mat);
    ghost.computeLineDistances();
    ghost.renderOrder = 20;
    scene.add(ghost);
  }
}
