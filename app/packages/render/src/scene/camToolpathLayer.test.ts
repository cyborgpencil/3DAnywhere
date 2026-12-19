import { BoxGeometry, CylinderGeometry, Group, Mesh, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { addCamOverlay, CARVERA_AIR_DIMENSIONS_MM } from './camToolpathLayer';

const STOCK = {
  min: { x: -50, y: -30, z: 0 },
  max: { x: 50, y: 30, z: 19 },
  wcsOriginMm: { x: 0, y: 0, z: 19 },
};

function boxParams(parent: Object3D | undefined, name: string) {
  const obj = parent?.getObjectByName(name);
  expect(obj).toBeInstanceOf(Mesh);
  const geom: unknown = obj instanceof Mesh ? obj.geometry : null;
  expect(geom).toBeInstanceOf(BoxGeometry);
  if (!(geom instanceof BoxGeometry)) throw new Error(`Expected BoxGeometry on ${name}`);
  return geom.parameters;
}

function cylinderParams(parent: Object3D | undefined, name: string) {
  const obj = parent?.getObjectByName(name);
  expect(obj).toBeInstanceOf(Mesh);
  const geom: unknown = obj instanceof Mesh ? obj.geometry : null;
  expect(geom).toBeInstanceOf(CylinderGeometry);
  if (!(geom instanceof CylinderGeometry)) throw new Error(`Expected CylinderGeometry on ${name}`);
  return geom.parameters;
}

function meshPosition(parent: Object3D | undefined, name: string) {
  const obj = parent?.getObjectByName(name);
  expect(obj).toBeInstanceOf(Mesh);
  if (!obj) throw new Error(`Expected ${name}`);
  return obj.position;
}

describe('camToolpathLayer Carvera Air machine shapes', () => {
  it('renders bed, SMW plate, two-half Hobby vise, stock, tool setter, spindle, and end mill at exact scale', () => {
    const root = new Group();
    addCamOverlay(root, {
      stock: STOCK,
      segments: [],
      machine: {
        toolDiameterMm: CARVERA_AIR_DIMENSIONS_MM.defaultEndMillMm.diameter,
        toolLengthMm: CARVERA_AIR_DIMENSIONS_MM.defaultEndMillMm.stickOut,
        toolTipMm: { x: 5, y: -3, z: 24 },
      },
    });

    const overlay = root.getObjectByName('cam-overlay');
    expect(overlay).toBeDefined();

    expect(boxParams(overlay, 'cam-machine-bed')).toMatchObject({
      width: 306,
      height: 222,
      depth: 15,
    });
    expect(boxParams(overlay, 'cam-machine-plate')).toMatchObject({
      width: 306,
      height: 222,
      depth: 17.8,
    });

    const vise = overlay?.getObjectByName('cam-machine-vise');
    expect(vise).toBeInstanceOf(Group);
    expect(boxParams(vise, 'vise-fixed-base')).toMatchObject({
      width: 128,
      height: 49.8,
      depth: 12.65,
    });
    expect(boxParams(vise, 'vise-adjustable-base')).toMatchObject({
      width: 128,
      height: 49.8,
      depth: 12.65,
    });
    expect(boxParams(vise, 'vise-fixed-jaw')).toMatchObject({
      width: 95.5,
      height: 59.2,
      depth: 14.4,
    });
    expect(boxParams(vise, 'vise-adjustable-jaw')).toMatchObject({
      width: 95.5,
      height: 59.2,
      depth: 14.4,
    });

    // Stock min.z sits on the 25.40 mm parallel above the plate; overall jaw height is 27.05 mm.
    const plateTopZ = meshPosition(overlay, 'cam-machine-plate').z + 17.8 * 0.5;
    expect(plateTopZ).toBeCloseTo(-25.4, 5);
    expect(meshPosition(vise, 'vise-fixed-jaw').z + 14.4 * 0.5 - plateTopZ).toBeCloseTo(27.05, 5);
    expect(
      meshPosition(vise, 'vise-fixed-parallel').z +
        boxParams(vise, 'vise-fixed-parallel').depth * 0.5 -
        plateTopZ,
    ).toBeCloseTo(25.4, 5);

    expect(boxParams(overlay, 'cam-machine-stock')).toMatchObject({
      width: 100,
      height: 60,
      depth: 19,
    });

    expect(cylinderParams(overlay, 'cam-machine-tool-setter').radiusTop).toBeCloseTo(9, 5);
    expect(meshPosition(overlay, 'cam-machine-tool-setter').x).toBeGreaterThan(50);
    expect(meshPosition(overlay, 'cam-machine-tool-setter').y).toBeGreaterThan(30);

    expect(cylinderParams(overlay, 'cam-machine-endmill')).toMatchObject({
      radiusTop: 3.175 / 2,
      height: 27,
    });
    expect(meshPosition(overlay, 'cam-machine-endmill').x).toBe(5);
    expect(meshPosition(overlay, 'cam-machine-endmill').y).toBe(-3);
    expect(meshPosition(overlay, 'cam-machine-endmill').z).toBeCloseTo(24 + 27 / 2, 5);

    const spindle = overlay?.getObjectByName('cam-machine-spindle');
    expect(spindle).toBeInstanceOf(Group);
    expect(cylinderParams(spindle, 'spindle-nose')).toMatchObject({ radiusTop: 8, height: 20 });
    expect(cylinderParams(spindle, 'spindle-nose-step')).toMatchObject({
      radiusTop: 16.8,
      height: 16,
    });
    expect(boxParams(spindle, 'spindle-head')).toMatchObject({
      width: 120,
      height: 98,
      depth: 200,
    });
    expect(boxParams(spindle, 'spindle-x-carriage')).toMatchObject({
      width: 128,
      height: 82,
      depth: 240,
    });

    // No 4th axis mesh is added.
    expect(overlay?.getObjectByName('cam-machine-4th-axis')).toBeUndefined();
  });

  it('suppresses translucent stock box when Z-map simulated stockMesh is active', () => {
    const root = new Group();
    addCamOverlay(root, {
      stock: STOCK,
      segments: [],
      stockMesh: {
        positions: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]),
        indices: new Uint32Array([0, 1, 2]),
      },
      machine: {
        toolDiameterMm: 3.175,
        toolLengthMm: 27,
        toolTipMm: { x: 0, y: 0, z: 38 },
      },
    });
    const overlay = root.getObjectByName('cam-overlay');
    expect(overlay?.getObjectByName('cam-sim-stock')).toBeInstanceOf(Mesh);
    expect(overlay?.getObjectByName('cam-machine-stock')).toBeUndefined();
    expect(overlay?.getObjectByName('cam-machine-bed')).toBeInstanceOf(Mesh);
  });

  it('hides spindle head and holder while keeping cutting bit in normal and cleanStockView modes', () => {
    const normalRoot = new Group();
    addCamOverlay(normalRoot, {
      stock: STOCK,
      segments: [],
      machine: {
        toolDiameterMm: 3.175,
        toolLengthMm: 27,
        toolTipMm: { x: 2, y: 3, z: 20 },
        showMillHeadAndHolder: false,
        toolKind: 'tapered',
        tipDiameterMm: 0.5,
        taperAngleDeg: 5.4,
      },
    });
    const normalOverlay = normalRoot.getObjectByName('cam-overlay');
    expect(normalOverlay?.getObjectByName('cam-machine-spindle')).toBeUndefined();
    expect(normalOverlay?.getObjectByName('cam-machine-endmill')).toBeInstanceOf(Mesh);

    const cleanRoot = new Group();
    addCamOverlay(cleanRoot, {
      stock: STOCK,
      segments: [],
      cleanStockView: true,
      stockMesh: {
        positions: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]),
        indices: new Uint32Array([0, 1, 2]),
      },
      machine: {
        toolDiameterMm: 6,
        toolLengthMm: 24,
        toolTipMm: { x: 0, y: 0, z: 10 },
        showMillHeadAndHolder: false,
        showInCleanView: true,
        toolKind: 'vbit',
        tipAngleDeg: 60,
      },
    });
    const cleanOverlay = cleanRoot.getObjectByName('cam-overlay');
    expect(cleanOverlay?.getObjectByName('cam-machine-bed')).toBeUndefined();
    expect(cleanOverlay?.getObjectByName('cam-machine-spindle')).toBeUndefined();
    expect(cleanOverlay?.getObjectByName('cam-machine-endmill')).toBeInstanceOf(Mesh);
  });
});
