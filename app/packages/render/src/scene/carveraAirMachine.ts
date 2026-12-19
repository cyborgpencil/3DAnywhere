import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
} from 'three';
import type { CamMachineVisual, CamStockBoxVisual } from './camToolpathLayer';

/** Makera Carvera Air + SMW fixture setup dimensions in millimetres (X left-right, Y front-back, Z up). */
export const CARVERA_AIR_DIMENSIONS_MM = {
  travelMm: { x: 300, y: 200, z: 130 },
  gantryClearanceMm: 120,
  bedMm: { width: 306, depth: 222, height: 15 },
  bedM5ColsFromLeftMm: [46, 91, 136, 181, 226] as const,
  bedM5RowsFromFrontMm: [57, 102, 147, 192] as const,
  plateMm: { width: 306, depth: 222, height: 17.8, holePitchMm: 19.05 },
  viseMm: {
    overallHeightAbovePlate: 27.05,
    parallelHeightAbovePlate: 25.4,
    baseLength: 128,
    baseDepth: 49.8,
    baseHeight: 12.65,
    jawWidth: 95.5,
    jawDepth: 59.2,
    jawHeight: 14.4,
    fixedHalfDepth: 66.8,
    adjustableHalfDepth: 59.2,
    parallelLedgeDepth: 4,
  },
  defaultStockMm: { width: 100, depth: 60, height: 19 },
  spindleHeadMm: { width: 120, depth: 98, height: 200 },
  xCarriageMm: { width: 128, depth: 82, height: 240 },
  spindleNoseMm: { diameter: 16, length: 20, stepDiameter: 33.6, stepLength: 16 },
  defaultEndMillMm: { diameter: 3.175, fluteLength: 25, overallLength: 40, stickOut: 27 },
  toolSetterMm: { diameter: 18, height: 26, offsetFromCenter: { x: 132, y: 90 } },
} as const;

function addBoxMesh(
  parent: Group,
  name: string,
  size: readonly [number, number, number],
  pos: readonly [number, number, number],
  mat: MeshStandardMaterial,
): Mesh {
  const mesh = new Mesh(new BoxGeometry(size[0], size[1], size[2]), mat);
  mesh.name = name;
  mesh.position.set(pos[0], pos[1], pos[2]);
  parent.add(mesh);
  return mesh;
}

function addZUpCylinder(
  parent: Group,
  name: string,
  diameter: number,
  height: number,
  pos: readonly [number, number, number],
  mat: MeshStandardMaterial,
): Mesh {
  const r = Math.max(0.4, diameter * 0.5);
  const mesh = new Mesh(new CylinderGeometry(r, r, height, 16), mat);
  mesh.name = name;
  mesh.rotation.x = Math.PI / 2;
  mesh.position.set(pos[0], pos[1], pos[2]);
  parent.add(mesh);
  return mesh;
}

function addBedPlateAndSetter(group: Group, cx: number, cy: number, plateTopZ: number): void {
  const { bedMm, plateMm, toolSetterMm } = CARVERA_AIR_DIMENSIONS_MM;
  const bedMat = new MeshStandardMaterial({ color: 0x5c4a38, roughness: 0.9, metalness: 0.05 });
  addBoxMesh(
    group,
    'cam-machine-bed',
    [bedMm.width, bedMm.depth, bedMm.height],
    [cx, cy, plateTopZ - plateMm.height - bedMm.height * 0.5],
    bedMat,
  );
  const plateMat = new MeshStandardMaterial({ color: 0x8e98a2, roughness: 0.5, metalness: 0.2 });
  addBoxMesh(
    group,
    'cam-machine-plate',
    [plateMm.width, plateMm.depth, plateMm.height],
    [cx, cy, plateTopZ - plateMm.height * 0.5],
    plateMat,
  );
  const setterMat = new MeshStandardMaterial({ color: 0xbac2cc, roughness: 0.4, metalness: 0.2 });
  addZUpCylinder(
    group,
    'cam-machine-tool-setter',
    toolSetterMm.diameter,
    toolSetterMm.height,
    [
      cx + toolSetterMm.offsetFromCenter.x,
      cy + toolSetterMm.offsetFromCenter.y,
      plateTopZ + toolSetterMm.height * 0.5,
    ],
    setterMat,
  );
}

function addSmwHobbyVise(
  group: Group,
  cx: number,
  stock: CamStockBoxVisual,
  plateTopZ: number,
): void {
  const v = CARVERA_AIR_DIMENSIONS_MM.viseMm;
  const vise = new Group();
  vise.name = 'cam-machine-vise';
  const mat = new MeshStandardMaterial({ color: 0x464f59, roughness: 0.65, metalness: 0.2 });
  const baseZ = plateTopZ + v.baseHeight * 0.5;
  const jawZ = plateTopZ + v.baseHeight + v.jawHeight * 0.5;
  const parallelH = v.parallelHeightAbovePlate - v.baseHeight;
  const parallelZ = plateTopZ + v.baseHeight + parallelH * 0.5;

  const fixedBackY = stock.max.y + v.fixedHalfDepth;
  addBoxMesh(
    vise,
    'vise-fixed-base',
    [v.baseLength, v.baseDepth, v.baseHeight],
    [cx, fixedBackY - v.baseDepth * 0.5, baseZ],
    mat,
  );
  addBoxMesh(
    vise,
    'vise-fixed-jaw',
    [v.jawWidth, v.jawDepth, v.jawHeight],
    [cx, stock.max.y + v.jawDepth * 0.5, jawZ],
    mat,
  );
  addBoxMesh(
    vise,
    'vise-fixed-parallel',
    [v.jawWidth, v.parallelLedgeDepth, parallelH],
    [cx, stock.max.y - v.parallelLedgeDepth * 0.5, parallelZ],
    mat,
  );

  const adjFrontY = stock.min.y - v.adjustableHalfDepth;
  addBoxMesh(
    vise,
    'vise-adjustable-base',
    [v.baseLength, v.baseDepth, v.baseHeight],
    [cx, adjFrontY + v.baseDepth * 0.5, baseZ],
    mat,
  );
  addBoxMesh(
    vise,
    'vise-adjustable-jaw',
    [v.jawWidth, v.jawDepth, v.jawHeight],
    [cx, stock.min.y - v.jawDepth * 0.5, jawZ],
    mat,
  );
  addBoxMesh(
    vise,
    'vise-adjustable-parallel',
    [v.jawWidth, v.parallelLedgeDepth, parallelH],
    [cx, stock.min.y + v.parallelLedgeDepth * 0.5, parallelZ],
    mat,
  );
  group.add(vise);
}

function buildCutterMesh(group: Group, machine: CamMachineVisual): void {
  const toolLen = Math.max(8, machine.toolLengthMm);
  const tip = machine.toolTipMm;
  const rTop = Math.max(0.4, machine.toolDiameterMm * 0.5);
  const mat = new MeshStandardMaterial({ color: 0xcfd8e3, roughness: 0.35, metalness: 0.2 });
  const kind = machine.toolKind ?? 'flat';
  if (kind === 'vbit' || kind === 'engrave' || kind === 'chamfer') {
    const tipR = Math.min(rTop, Math.max(0.1, (machine.tipDiameterMm ?? 0.2) * 0.5));
    const coneH = Math.min(toolLen * 0.65, Math.max(2, rTop * 2.2));
    const cone = new Mesh(new CylinderGeometry(rTop, tipR, coneH, 16), mat);
    cone.name = 'cam-machine-endmill';
    cone.rotation.x = Math.PI / 2;
    cone.position.set(tip.x, tip.y, tip.z + coneH * 0.5);
    group.add(cone);
    if (toolLen > coneH + 0.5) {
      addZUpCylinder(
        group,
        'cam-machine-endmill-shank',
        machine.toolDiameterMm,
        toolLen - coneH,
        [tip.x, tip.y, tip.z + coneH + (toolLen - coneH) * 0.5],
        mat,
      );
    }
    return;
  }
  if (kind === 'tapered') {
    const tipR = Math.min(rTop, Math.max(0.15, (machine.tipDiameterMm ?? 0.5) * 0.5));
    const taperH = Math.min(toolLen * 0.75, Math.max(4, toolLen - 4));
    const cone = new Mesh(new CylinderGeometry(rTop, tipR, taperH, 16), mat);
    cone.name = 'cam-machine-endmill';
    cone.rotation.x = Math.PI / 2;
    cone.position.set(tip.x, tip.y, tip.z + taperH * 0.5);
    group.add(cone);
    if (toolLen > taperH + 0.5) {
      addZUpCylinder(
        group,
        'cam-machine-endmill-shank',
        machine.toolDiameterMm,
        toolLen - taperH,
        [tip.x, tip.y, tip.z + taperH + (toolLen - taperH) * 0.5],
        mat,
      );
    }
    return;
  }
  addZUpCylinder(
    group,
    'cam-machine-endmill',
    machine.toolDiameterMm,
    toolLen,
    [tip.x, tip.y, tip.z + toolLen * 0.5],
    mat,
  );
}

/** Renders the cutting bit, and optionally the spindle nose, head, carriage, and tool holder. */
export function addSpindleAndEndMill(group: Group, machine: CamMachineVisual): void {
  const { spindleNoseMm, spindleHeadMm, xCarriageMm } = CARVERA_AIR_DIMENSIONS_MM;
  const toolLen = Math.max(8, machine.toolLengthMm);
  const tip = machine.toolTipMm;

  buildCutterMesh(group, machine);
  if (machine.showMillHeadAndHolder === false) return;

  const spindle = new Group();
  spindle.name = 'cam-machine-spindle';
  const noseStartZ = tip.z + toolLen;
  const stepStartZ = noseStartZ + spindleNoseMm.length;
  const headStartZ = stepStartZ + spindleNoseMm.stepLength;

  // Makera lever-release nose + upper step (no ER11 nut).
  addZUpCylinder(
    spindle,
    'spindle-nose',
    spindleNoseMm.diameter,
    spindleNoseMm.length,
    [tip.x, tip.y, noseStartZ + spindleNoseMm.length * 0.5],
    new MeshStandardMaterial({ color: 0x3b434c, roughness: 0.45, metalness: 0.2 }),
  );
  addZUpCylinder(
    spindle,
    'spindle-nose-step',
    spindleNoseMm.stepDiameter,
    spindleNoseMm.stepLength,
    [tip.x, tip.y, stepStartZ + spindleNoseMm.stepLength * 0.5],
    new MeshStandardMaterial({ color: 0x4b5560, roughness: 0.5, metalness: 0.2 }),
  );
  addBoxMesh(
    spindle,
    'spindle-head',
    [spindleHeadMm.width, spindleHeadMm.depth, spindleHeadMm.height],
    [tip.x, tip.y, headStartZ + spindleHeadMm.height * 0.5],
    new MeshStandardMaterial({ color: 0x55606b, roughness: 0.65, metalness: 0.2 }),
  );
  addBoxMesh(
    spindle,
    'spindle-x-carriage',
    [xCarriageMm.width, xCarriageMm.depth, xCarriageMm.height],
    [
      tip.x,
      tip.y + spindleHeadMm.depth * 0.5 + xCarriageMm.depth * 0.5,
      headStartZ + xCarriageMm.height * 0.5,
    ],
    new MeshStandardMaterial({ color: 0x454e58, roughness: 0.7, metalness: 0.2 }),
  );
  group.add(spindle);
}

function addRotaryChuckAndTailstock(group: Group, stock: CamStockBoxVisual): void {
  const rotary = new Group();
  rotary.name = 'cam-machine-rotary-fixture';
  const mat = new MeshStandardMaterial({ color: 0x3b444f, roughness: 0.55, metalness: 0.28 });
  const cy = (stock.min.y + stock.max.y) * 0.5;
  const cz = (stock.min.z + stock.max.z) * 0.5;
  addBoxMesh(rotary, 'rotary-chuck-base', [24, 52, 48], [stock.min.x - 18, cy, cz], mat);
  const chuck = new Mesh(new CylinderGeometry(22, 22, 12, 24), mat);
  chuck.name = 'rotary-chuck-ring';
  chuck.rotation.z = Math.PI / 2;
  chuck.position.set(stock.min.x - 6, cy, cz);
  rotary.add(chuck);
  addBoxMesh(rotary, 'rotary-tailstock-base', [18, 42, 44], [stock.max.x + 15, cy, cz], mat);
  const center = new Mesh(new CylinderGeometry(2, 7, 10, 16), mat);
  center.name = 'rotary-tailstock-center';
  center.rotation.z = Math.PI / 2;
  center.position.set(stock.max.x + 5, cy, cz);
  rotary.add(center);
  group.add(rotary);
}

function addSmwPlateGridOverlay(
  group: Group,
  cx: number,
  cy: number,
  plateTopZ: number,
  plateGridKind: 'inch-quarter-20' | 'metric-m6',
): void {
  const { width, depth } = CARVERA_AIR_DIMENSIONS_MM.plateMm;
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const z = plateTopZ + 0.08;
  const pitch = plateGridKind === 'metric-m6' ? 20 : 19.05;
  const pts: number[] = [
    // Plate perimeter outline
    cx - hw,
    cy - hd,
    z,
    cx + hw,
    cy - hd,
    z,
    cx + hw,
    cy - hd,
    z,
    cx + hw,
    cy + hd,
    z,
    cx + hw,
    cy + hd,
    z,
    cx - hw,
    cy + hd,
    z,
    cx - hw,
    cy + hd,
    z,
    cx - hw,
    cy - hd,
    z,
  ];
  const r = 1.6;
  const cols = Math.floor((width - 20) / pitch);
  const rows = Math.floor((depth - 20) / pitch);
  const startX = cx - cols * pitch * 0.5;
  const startY = cy - rows * pitch * 0.5;
  for (let ix = 0; ix <= cols; ix += 1) {
    const x = startX + ix * pitch;
    for (let iy = 0; iy <= rows; iy += 1) {
      const y = startY + iy * pitch;
      pts.push(x - r, y, z, x + r, y, z, x, y - r, z, x, y + r, z);
    }
  }
  const geom = new BufferGeometry();
  geom.setAttribute('position', new Float32BufferAttribute(pts, 3));
  const mat = new LineBasicMaterial({ color: 0x2ec4c6, transparent: true, opacity: 0.65 });
  const lines = new LineSegments(geom, mat);
  lines.name = 'cam-machine-plate-grid';
  group.add(lines);
}

/** Builds simple Carvera Air + SMW plate/vise/stock/spindle primitives. */
export function addCarveraAirMachineShapes(
  group: Group,
  stock: CamStockBoxVisual,
  machine: CamMachineVisual,
): void {
  const dx = Math.max(4, stock.max.x - stock.min.x);
  const dy = Math.max(4, stock.max.y - stock.min.y);
  const dz = Math.max(2, stock.max.z - stock.min.z);
  const cx = (stock.min.x + stock.max.x) * 0.5;
  const cy = (stock.min.y + stock.max.y) * 0.5;
  const preset = machine.fixturePreset;
  const plateOnly = preset === 'smw-plate';
  const showFixtures = preset !== 'none';
  const plateTopZ =
    plateOnly || !showFixtures
      ? stock.min.z
      : stock.min.z - CARVERA_AIR_DIMENSIONS_MM.viseMm.parallelHeightAbovePlate;

  if (showFixtures) {
    addBedPlateAndSetter(group, cx, cy, plateTopZ);
    if (machine.rotaryFixture) {
      addRotaryChuckAndTailstock(group, stock);
    } else if (!plateOnly) {
      addSmwHobbyVise(group, cx, stock, plateTopZ);
    }
    if (machine.showPlateGrid) {
      addSmwPlateGridOverlay(group, cx, cy, plateTopZ, machine.plateGridKind ?? 'inch-quarter-20');
    }
  }

  if (machine.showStockBlock !== false) {
    addBoxMesh(
      group,
      'cam-machine-stock',
      [dx, dy, dz],
      [cx, cy, (stock.min.z + stock.max.z) * 0.5],
      new MeshStandardMaterial({
        color: 0x2ec4c6,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        roughness: 0.6,
      }),
    );
  }

  addSpindleAndEndMill(group, machine);
}
