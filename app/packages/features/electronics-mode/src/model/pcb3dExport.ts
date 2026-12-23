import type { ElectronicsPointMm, ElectronicsProjectData } from '@3da/core';
import type { ExtrudeRequest, ImportedMesh } from './pcb3dExportTypes';
import {
  buildPcb3dComponents,
  computeBoardBounds3d,
  type Pcb3dComponentBounds,
} from './pcb3dModel';

function pushBoxTriangles(
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
): ImportedMesh {
  const positions = new Float32Array([
    minX,
    minY,
    minZ,
    maxX,
    minY,
    minZ,
    maxX,
    maxY,
    minZ,
    minX,
    maxY,
    minZ,
    minX,
    minY,
    maxZ,
    maxX,
    minY,
    maxZ,
    maxX,
    maxY,
    maxZ,
    minX,
    maxY,
    maxZ,
  ]);
  const indices = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 1, 2, 6, 1, 6, 5, 3, 0,
    4, 3, 4, 7,
  ]);
  return { positionsMm: positions, indices, triangleCount: 12, unitsAssumed: 'mm' };
}

function pushPrismTriangles(
  ring: readonly ElectronicsPointMm[],
  z0: number,
  z1: number,
): ImportedMesh {
  const n = ring.length;
  const pos: number[] = [];
  for (const p of ring) pos.push(p.xMm, p.yMm, z0);
  for (const p of ring) pos.push(p.xMm, p.yMm, z1);
  const idx: number[] = [];
  for (let i = 1; i + 1 < n; i += 1) {
    idx.push(0, i + 1, i);
    idx.push(n, n + i, n + i + 1);
  }
  for (let i = 0; i < n; i += 1) {
    const next = (i + 1) % n;
    idx.push(i, next, n + next, i, n + next, n + i);
  }
  return {
    positionsMm: new Float32Array(pos),
    indices: new Uint32Array(idx),
    triangleCount: idx.length / 3,
    unitsAssumed: 'mm',
  };
}

function componentRing(c: Pcb3dComponentBounds): readonly ElectronicsPointMm[] {
  if (c.shape === 'cylinder' || c.shape === 'disc') {
    const rx = (c.maxMm.x - c.minMm.x) / 2;
    const ry = (c.maxMm.y - c.minMm.y) / 2;
    return Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2;
      return { xMm: c.xMm + Math.cos(a) * rx, yMm: c.yMm + Math.sin(a) * ry };
    });
  }
  return [
    { xMm: c.minMm.x, yMm: c.minMm.y },
    { xMm: c.maxMm.x, yMm: c.minMm.y },
    { xMm: c.maxMm.x, yMm: c.maxMm.y },
    { xMm: c.minMm.x, yMm: c.maxMm.y },
  ];
}

/** Builds watertight triangle meshes for the populated FR-4 PCB & components (ready for `writeBinaryStl`). */
export function buildPopulatedPcbStlMeshes(data: ElectronicsProjectData): readonly ImportedMesh[] {
  const meshes: ImportedMesh[] = [];
  const z0 = data.pcb3d.boardOffsetZMm ?? 0;
  const z1 = z0 + data.pcb3d.thicknessMm;
  const outline = data.pcb2d.boardOutlineMm;
  if (outline.length >= 3) {
    meshes.push(pushPrismTriangles(outline, z0, z1));
  } else {
    const b = computeBoardBounds3d(data);
    meshes.push(pushBoxTriangles(b.minMm.x, b.minMm.y, b.minMm.z, b.maxMm.x, b.maxMm.y, b.maxMm.z));
  }
  for (const c of buildPcb3dComponents(data)) {
    if (c.shape === 'cylinder' || c.shape === 'disc') {
      meshes.push(pushPrismTriangles(componentRing(c), c.minMm.z, c.maxMm.z));
    } else {
      meshes.push(
        pushBoxTriangles(c.minMm.x, c.minMm.y, c.minMm.z, c.maxMm.x, c.maxMm.y, c.maxMm.z),
      );
    }
  }
  return meshes;
}

/** Builds OCCT `ExtrudeRequest`s for the FR-4 board and populated component bodies (for STEP export). */
export function buildPopulatedPcbStepRequests(
  data: ElectronicsProjectData,
): readonly ExtrudeRequest[] {
  const requests: ExtrudeRequest[] = [];
  const board = computeBoardBounds3d(data);
  const outline =
    data.pcb2d.boardOutlineMm.length >= 3
      ? data.pcb2d.boardOutlineMm
      : [
          { xMm: board.minMm.x, yMm: board.minMm.y },
          { xMm: board.maxMm.x, yMm: board.minMm.y },
          { xMm: board.maxMm.x, yMm: board.maxMm.y },
          { xMm: board.minMm.x, yMm: board.maxMm.y },
        ];
  requests.push({
    profile: {
      id: 'pcb3d-board',
      closed: true,
      boundsMm: {
        minX: board.minMm.x,
        minY: board.minMm.y,
        maxX: board.maxMm.x,
        maxY: board.maxMm.y,
      },
      loopsMm: [{ pointsMm: outline.map((p) => ({ x: p.xMm, y: p.yMm })) }],
      planeOriginMm: { x: 0, y: 0, z: board.minMm.z },
      planeNormal: { x: 0, y: 0, z: 1 },
      planeXAxis: { x: 1, y: 0, z: 0 },
    },
    distanceMm: data.pcb3d.thicknessMm,
    direction: 'positive',
  });
  for (const c of buildPcb3dComponents(data)) {
    const ring = componentRing(c);
    requests.push({
      profile: {
        id: `pcb3d-comp-${c.id}`,
        closed: true,
        boundsMm: {
          minX: c.minMm.x,
          minY: c.minMm.y,
          maxX: c.maxMm.x,
          maxY: c.maxMm.y,
        },
        loopsMm: [{ pointsMm: ring.map((p) => ({ x: p.xMm, y: p.yMm })) }],
        planeOriginMm: { x: 0, y: 0, z: c.minMm.z },
        planeNormal: { x: 0, y: 0, z: 1 },
        planeXAxis: { x: 1, y: 0, z: 0 },
      },
      distanceMm: c.hMm,
      direction: 'positive',
    });
  }
  return requests;
}

/**
 * Generates a watertight 5-sided open-bottom box + flat lid shell mesh around the PCB
 * (floor below board, 4 walls around XY perimeter, lid positioned at `lidClearanceAboveBoardMm`).
 */
export function buildEnclosureShellMesh(
  data: ElectronicsProjectData,
  args: {
    readonly lidHeightAboveBoardMm: number;
    readonly wallMm?: number | undefined;
    readonly marginMm?: number | undefined;
  },
): ImportedMesh {
  const b = computeBoardBounds3d(data);
  const margin = args.marginMm ?? 4;
  const wall = args.wallMm ?? 2;
  const x0 = b.minMm.x - margin - wall;
  const x1 = b.maxMm.x + margin + wall;
  const y0 = b.minMm.y - margin - wall;
  const y1 = b.maxMm.y + margin + wall;
  const zFloor = b.minMm.z - 5;
  const zLidBottom = b.maxMm.z + args.lidHeightAboveBoardMm;
  const zLidTop = zLidBottom + wall;
  const parts: ImportedMesh[] = [
    pushBoxTriangles(x0, y0, zFloor, x1, y1, zFloor + wall),
    pushBoxTriangles(x0, y0, zLidBottom, x1, y1, zLidTop),
    pushBoxTriangles(x0, y0, zFloor, x0 + wall, y1, zLidTop),
    pushBoxTriangles(x1 - wall, y0, zFloor, x1, y1, zLidTop),
    pushBoxTriangles(x0, y0, zFloor, x1, y0 + wall, zLidTop),
    pushBoxTriangles(x0, y1 - wall, zFloor, x1, y1, zLidTop),
  ];
  let totalVerts = 0;
  let totalIdx = 0;
  for (const p of parts) {
    totalVerts += p.positionsMm.length;
    totalIdx += p.indices.length;
  }
  const positionsMm = new Float32Array(totalVerts);
  const indices = new Uint32Array(totalIdx);
  let vOff = 0;
  let iOff = 0;
  let vertBase = 0;
  for (const p of parts) {
    positionsMm.set(p.positionsMm, vOff);
    for (let i = 0; i < p.indices.length; i += 1) {
      indices[iOff + i] = (p.indices[i] ?? 0) + vertBase;
    }
    vOff += p.positionsMm.length;
    iOff += p.indices.length;
    vertBase += p.positionsMm.length / 3;
  }
  return {
    positionsMm,
    indices,
    triangleCount: totalIdx / 3,
    unitsAssumed: 'mm',
  };
}
