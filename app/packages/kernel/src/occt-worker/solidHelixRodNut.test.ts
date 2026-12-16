import { beforeAll, describe, expect, it } from 'vitest';
import { getOC, measureVolume, setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import type { CutFeature, ExtrudeFeature, SweepFeature } from '@3da/core';
import type { KernelMeshData, KernelProfile2D } from '../protocol/types';
import { runExportMesh, tessellateStoredShape } from './solidIo';
import { runRebuild } from './solidRebuild';
import {
  createSolidSession,
  disposeSolidSession,
  requireShape,
  type SolidSession,
} from './solidSession';

function circleProf(id: string, outerR: number, offsetZ = 0): KernelProfile2D {
  return {
    id,
    closed: true,
    boundsMm: { minX: -outerR, maxX: outerR, minY: -outerR, maxY: outerR },
    planeOriginMm: { x: 0, y: 0, z: offsetZ },
    planeXAxis: { x: 1, y: 0, z: 0 },
    planeNormal: { x: 0, y: 0, z: 1 },
    loopsMm: [
      {
        pointsMm: [],
        segmentsMm: [{ kind: 'circle' as const, centerMm: { x: 0, y: 0 }, radiusMm: outerR }],
      },
    ],
  };
}

function hexProf(id: string, acrossFlatsMm: number, offsetZ = 0): KernelProfile2D {
  const circumR = acrossFlatsMm / Math.sqrt(3);
  const pts = Array.from({ length: 6 }, (_, i) => {
    const a = (i * Math.PI) / 3;
    return { x: circumR * Math.cos(a), y: circumR * Math.sin(a) };
  });
  const first = pts[0] ?? { x: circumR, y: 0 };
  return {
    id,
    closed: true,
    boundsMm: { minX: -circumR, maxX: circumR, minY: -circumR, maxY: circumR },
    planeOriginMm: { x: 0, y: 0, z: offsetZ },
    planeXAxis: { x: 1, y: 0, z: 0 },
    planeNormal: { x: 0, y: 0, z: 1 },
    loopsMm: [
      {
        pointsMm: pts,
        startMm: first,
        segmentsMm: pts.map((_p, idx) => {
          const next = pts[(idx + 1) % pts.length] ?? first;
          return { kind: 'line' as const, endMm: next };
        }),
      },
    ],
  };
}

function toothProf(
  id: string,
  pts: readonly { readonly r: number; readonly z: number }[],
): KernelProfile2D {
  const first = pts[0] ?? { r: 0, z: 0 };
  let minR = Infinity;
  let maxR = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of pts) {
    minR = Math.min(minR, p.r);
    maxR = Math.max(maxR, p.r);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  return {
    id,
    closed: true,
    boundsMm: { minX: minR, maxX: maxR, minY: minZ, maxY: maxZ },
    planeOriginMm: { x: 0, y: 0, z: 0 },
    planeXAxis: { x: 1, y: 0, z: 0 },
    planeNormal: { x: 0, y: -1, z: 0 },
    loopsMm: [
      {
        pointsMm: pts.map((p) => ({ x: p.r, y: p.z })),
        startMm: { x: first.r, y: first.z },
        segmentsMm: pts.map((_p, idx) => {
          const next = pts[(idx + 1) % pts.length] ?? first;
          return { kind: 'line' as const, endMm: { x: next.r, y: next.z } };
        }),
      },
    ],
  };
}

function countOpenEdges(mesh: KernelMeshData): number {
  const counts = new Map<string, number>();
  const p = mesh.positionsMm;
  const idx = mesh.indices;
  const key = (i: number): string =>
    `${String(Math.round((p[i * 3] ?? 0) * 1e4))},${String(Math.round((p[i * 3 + 1] ?? 0) * 1e4))},${String(Math.round((p[i * 3 + 2] ?? 0) * 1e4))}`;
  const bump = (a: string, b: string): void => {
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  };
  for (let i = 0; i + 2 < idx.length; i += 3) {
    const ia = idx[i];
    const ib = idx[i + 1];
    const ic = idx[i + 2];
    if (ia === undefined || ib === undefined || ic === undefined) continue;
    bump(key(ia), key(ib));
    bump(key(ib), key(ic));
    bump(key(ic), key(ia));
  }
  let open = 0;
  for (const c of counts.values()) if (c === 1) open++;
  return open;
}

function checkValid(session: SolidSession, handleId: string): boolean {
  const oc = getOC();
  const shape = requireShape(session, handleId, 'brep check');
  const checker = new oc.BRepCheck_Analyzer(shape.wrapped, true);
  try {
    return checker.IsValid();
  } finally {
    checker.delete();
  }
}

function buildTr8Rod(rodSession: SolidSession): string {
  const pitch = 2.0;
  const lead = 8.0;
  const d = 8.0;
  const ac = 0.25;
  const rMinor = (d - 2 * (0.5 * pitch + ac)) * 0.5;
  const rEmbed = rMinor - 0.12;
  const rMajor = d * 0.5;
  const halfCrest = 0.366 * pitch * 0.5;
  const tan15 = Math.tan((15 * Math.PI) / 180);

  const rodRes = runRebuild(rodSession, {
    features: [
      {
        id: 'rod-core',
        name: 'Rod Core',
        kind: 'extrude',
        suppressed: false,
        sketchId: 'sk-rod-core',
        profileId: null,
        distanceMm: 16,
        direction: 'positive',
        operation: 'new-body',
      },
      {
        id: 'rod-helix',
        name: 'Rod Helix',
        kind: 'sweep',
        suppressed: false,
        profileSketchId: 'sk-rod-tooth',
        pathSketchId: 'sk-rod-tooth',
        operation: 'join',
        targetBodyIds: ['rod-core'],
        helix: {
          pitchMm: lead,
          heightMm: 16,
          radiusMm: (rEmbed + rMajor) * 0.5,
          centerMm: { x: 0, y: 0, z: 0 },
          axis: { x: 0, y: 0, z: 1 },
          leftHand: false,
          starts: 4,
          trimRangeMm: { minAxialMm: 0, maxAxialMm: 16, outerRadiusMm: rMajor + 2 },
        },
      },
    ],
    profiles: {
      'sk-rod-core': circleProf('sk-rod-core', rMinor),
      'sk-rod-tooth': toothProf('sk-rod-tooth', [
        { r: rEmbed, z: -(halfCrest + (rMajor - rEmbed) * tan15) },
        { r: rMajor, z: -halfCrest },
        { r: rMajor, z: halfCrest },
        { r: rEmbed, z: halfCrest + (rMajor - rEmbed) * tan15 },
      ]),
    },
    rollback: { mode: 'end' },
  });
  expect(rodRes.status).toBe('ok');
  const rodHandle = rodRes.shapes[0]?.handleId;
  if (!rodHandle) throw new Error('Missing rod handle');
  expect(checkValid(rodSession, rodHandle)).toBe(true);
  expect(countOpenEdges(tessellateStoredShape(rodSession, rodHandle, 'standard'))).toBe(0);
  return rodHandle;
}

function buildFlangedTr8NutFeatures(): (ExtrudeFeature | CutFeature | SweepFeature)[] {
  const lead = 8.0;
  const d = 8.0;
  const ac = 0.25;
  const cutOuter = (d + 2 * ac) * 0.5;
  return [
    {
      id: 'fl-base',
      name: 'Flange',
      kind: 'extrude',
      suppressed: false,
      sketchId: 'sk-flange',
      profileId: null,
      distanceMm: 4,
      direction: 'positive',
      operation: 'new-body',
    },
    {
      id: 'fl-barrel',
      name: 'Barrel',
      kind: 'extrude',
      suppressed: false,
      sketchId: 'sk-barrel',
      profileId: null,
      distanceMm: 14,
      direction: 'positive',
      operation: 'join',
      targetBodyIds: ['fl-base'],
    },
    {
      id: 'fl-holes',
      name: 'Mounting Holes',
      kind: 'cut',
      suppressed: false,
      sketchId: 'sk-holes',
      profileId: null,
      distanceMm: 4.1,
      direction: 'positive',
      targetBodyIds: ['fl-base'],
    },
    {
      id: 'fl-bore',
      name: 'Bore',
      kind: 'cut',
      suppressed: false,
      sketchId: 'sk-bore',
      profileId: null,
      distanceMm: 14.1,
      direction: 'positive',
      targetBodyIds: ['fl-holes'],
    },
    {
      id: 'fl-helix',
      name: 'Internal Helix',
      kind: 'sweep',
      suppressed: false,
      profileSketchId: 'sk-ntooth',
      pathSketchId: 'sk-ntooth',
      operation: 'cut',
      targetBodyIds: ['fl-bore'],
      helix: {
        pitchMm: lead,
        heightMm: 14,
        radiusMm: d * 0.5,
        centerMm: { x: 0, y: 0, z: 0 },
        axis: { x: 0, y: 0, z: 1 },
        leftHand: false,
        starts: 4,
        trimRangeMm: { minAxialMm: 0, maxAxialMm: 14, outerRadiusMm: cutOuter + 0.5 },
      },
    },
  ];
}

function buildFlangedTr8Nut(nutSession: SolidSession): string {
  const pitch = 2.0;
  const d = 8.0;
  const ac = 0.25;
  const rMinor = (d - 2 * (0.5 * pitch + ac)) * 0.5;
  const boreR = rMinor + 0.2;
  const cutInner = boreR - 0.15;
  const cutOuter = (d + 2 * ac) * 0.5;
  const halfCrest = 0.366 * pitch * 0.5;
  const tan15 = Math.tan((15 * Math.PI) / 180);

  const mountHoles: KernelProfile2D = {
    id: 'sk-holes',
    closed: true,
    boundsMm: { minX: -12, maxX: 12, minY: -12, maxY: 12 },
    planeOriginMm: { x: 0, y: 0, z: -0.05 },
    planeXAxis: { x: 1, y: 0, z: 0 },
    planeNormal: { x: 0, y: 0, z: 1 },
    loopsMm: [45, 135, 225, 315].map((deg) => {
      const rad = (deg * Math.PI) / 180;
      return {
        pointsMm: [],
        segmentsMm: [
          {
            kind: 'circle' as const,
            centerMm: { x: Math.cos(rad) * 8.6, y: Math.sin(rad) * 8.6 },
            radiusMm: 1.7,
          },
        ],
      };
    }),
  };

  const nutRes = runRebuild(nutSession, {
    features: buildFlangedTr8NutFeatures(),
    profiles: {
      'sk-flange': circleProf('sk-flange', 12),
      'sk-barrel': circleProf('sk-barrel', 5.7),
      'sk-holes': mountHoles,
      'sk-bore': circleProf('sk-bore', boreR, -0.05),
      'sk-ntooth': toothProf('sk-ntooth', [
        { r: cutInner, z: -(halfCrest + (cutOuter - cutInner) * tan15) },
        { r: cutOuter, z: -halfCrest },
        { r: cutOuter, z: halfCrest },
        { r: cutInner, z: halfCrest + (cutOuter - cutInner) * tan15 },
      ]),
    },
    rollback: { mode: 'end' },
  });
  expect(nutRes.status).toBe('ok');
  const nutHandle = nutRes.shapes[0]?.handleId;
  if (!nutHandle) throw new Error('Missing nut handle');
  expect(checkValid(nutSession, nutHandle)).toBe(true);
  expect(countOpenEdges(tessellateStoredShape(nutSession, nutHandle, 'standard'))).toBe(0);
  const stl = runExportMesh(nutSession, { handleIds: [nutHandle], format: 'stl' });
  expect(stl.bytes.byteLength).toBeGreaterThan(2000);
  return nutHandle;
}

describe('OCCT helical rod & flanged lead-screw nut integration', () => {
  beforeAll(async () => {
    setOC(await initOpenCascade());
  }, 60_000);

  it('builds watertight 4-hole flanged Tr8x8 leadscrew nut mating headless Tr8x8 rod', () => {
    const rodSession = createSolidSession();
    const nutSession = createSolidSession();
    try {
      const rodHandle = buildTr8Rod(rodSession);
      const nutHandle = buildFlangedTr8Nut(nutSession);
      const hit = requireShape(rodSession, rodHandle, 'mate-rod').intersect(
        requireShape(nutSession, nutHandle, 'mate-nut'),
      );
      try {
        expect(measureVolume(hit)).toBe(0);
      } finally {
        hit.delete();
      }
    } finally {
      disposeSolidSession(rodSession);
      disposeSolidSession(nutSession);
    }
  }, 120_000);

  it('builds watertight large M140x6 x 245 mm headless threaded rod and clean STL', () => {
    const m140Session = createSolidSession();
    try {
      const p = 6.0;
      const h = (Math.sqrt(3) / 2) * p;
      const rCore = (140 - (5 / 4) * h - 0.5) * 0.5;
      const rEmbed = rCore - 0.2;
      const rMaj = (140 - 0.5) * 0.5;
      const tan30 = Math.tan(Math.PI / 6);
      const halfC = (p / 8) * 0.5;
      const res = runRebuild(m140Session, {
        features: [
          {
            id: 'm140-core',
            name: 'M140 Core',
            kind: 'extrude',
            suppressed: false,
            sketchId: 'sk-m140-core',
            profileId: null,
            distanceMm: 245,
            direction: 'positive',
            operation: 'new-body',
          },
          {
            id: 'm140-helix',
            name: 'M140 Helix',
            kind: 'sweep',
            suppressed: false,
            profileSketchId: 'sk-m140-tooth',
            pathSketchId: 'sk-m140-tooth',
            operation: 'join',
            targetBodyIds: ['m140-core'],
            helix: {
              pitchMm: p,
              heightMm: 245,
              radiusMm: (rEmbed + rMaj) * 0.5,
              centerMm: { x: 0, y: 0, z: 0 },
              axis: { x: 0, y: 0, z: 1 },
              leftHand: false,
              starts: 1,
              trimRangeMm: { minAxialMm: 0, maxAxialMm: 245, outerRadiusMm: rMaj + 2 },
              startChamferMm: 4.8,
              endChamferMm: 4.8,
              chamferAngleDeg: 45,
              chamferOuterRadiusMm: rMaj,
            },
          },
        ],
        profiles: {
          'sk-m140-core': circleProf('sk-m140-core', rCore),
          'sk-m140-tooth': toothProf('sk-m140-tooth', [
            { r: rEmbed, z: -(halfC + (rMaj - rEmbed) * tan30) },
            { r: rMaj, z: -halfC },
            { r: rMaj, z: halfC },
            { r: rEmbed, z: halfC + (rMaj - rEmbed) * tan30 },
          ]),
        },
        rollback: { mode: 'end' },
      });
      expect(res.status).toBe('ok');
      const handle = res.shapes[0]?.handleId;
      expect(handle).toBeDefined();
      if (!handle) throw new Error('Missing M140 handle');
      expect(checkValid(m140Session, handle)).toBe(true);
      const bb = res.shapes[0]?.boundingBoxMm;
      expect(bb).toBeDefined();
      if (bb) {
        expect(Math.abs(bb.min.x + 69.75)).toBeLessThan(0.2);
        expect(Math.abs(bb.max.x - 69.75)).toBeLessThan(0.2);
        expect(Math.abs(bb.min.y + 69.75)).toBeLessThan(0.2);
        expect(Math.abs(bb.max.y - 69.75)).toBeLessThan(0.2);
      }
      expect(measureVolume(requireShape(m140Session, handle, 'm140 rod vol'))).toBeGreaterThan(
        3_500_000,
      );
      expect(countOpenEdges(tessellateStoredShape(m140Session, handle, 'standard'))).toBe(0);
      const stl = runExportMesh(m140Session, { handleIds: [handle], format: 'stl' });
      expect(stl.bytes.byteLength).toBeGreaterThan(20_000);
    } finally {
      disposeSolidSession(m140Session);
    }
  }, 180_000);

  it('produces a valid watertight M140x6x155 Hex Bolt with helical tip chamfer', () => {
    const boltSession = createSolidSession();
    try {
      const p = 6.0;
      const rCore = (140 - 1.082532 * p) * 0.5;
      const rEmbed = rCore - 0.2;
      const rMaj = (140 - 0.5) * 0.5;
      const tan30 = Math.tan(Math.PI / 6);
      const halfC = (p / 8) * 0.5;
      const headH = 87.5;
      const shankL = 155;
      const res = runRebuild(boltSession, {
        features: [
          {
            id: 'bolt-head',
            name: 'Bolt Head',
            kind: 'extrude',
            suppressed: false,
            sketchId: 'sk-bolt-head',
            profileId: null,
            distanceMm: headH,
            direction: 'positive',
            operation: 'new-body',
          },
          {
            id: 'bolt-core',
            name: 'Bolt Core',
            kind: 'extrude',
            suppressed: false,
            sketchId: 'sk-bolt-core',
            profileId: null,
            distanceMm: shankL,
            direction: 'positive',
            operation: 'join',
            targetBodyIds: ['bolt-head'],
          },
          {
            id: 'bolt-helix',
            name: 'Bolt Helix',
            kind: 'sweep',
            suppressed: false,
            profileSketchId: 'sk-bolt-tooth',
            pathSketchId: 'sk-bolt-tooth',
            operation: 'join',
            targetBodyIds: ['bolt-head'],
            helix: {
              pitchMm: p,
              heightMm: shankL,
              radiusMm: (rEmbed + rMaj) * 0.5,
              centerMm: { x: 0, y: 0, z: headH },
              axis: { x: 0, y: 0, z: 1 },
              leftHand: false,
              starts: 1,
              trimRangeMm: { minAxialMm: 0, maxAxialMm: shankL, outerRadiusMm: rMaj + 2 },
              endChamferMm: 4.8,
              chamferAngleDeg: 45,
              chamferOuterRadiusMm: rMaj,
            },
          },
        ],
        profiles: {
          'sk-bolt-head': hexProf('sk-bolt-head', 210, 0),
          'sk-bolt-core': circleProf('sk-bolt-core', rCore, headH),
          'sk-bolt-tooth': toothProf('sk-bolt-tooth', [
            { r: rEmbed, z: -(halfC + (rMaj - rEmbed) * tan30) },
            { r: rMaj, z: -halfC },
            { r: rMaj, z: halfC },
            { r: rEmbed, z: halfC + (rMaj - rEmbed) * tan30 },
          ]),
        },
        rollback: { mode: 'end' },
      });
      expect(res.status).toBe('ok');
      const handle = res.shapes[0]?.handleId;
      expect(handle).toBeDefined();
      if (!handle) throw new Error('Missing M140 bolt handle');
      expect(checkValid(boltSession, handle)).toBe(true);
      expect(countOpenEdges(tessellateStoredShape(boltSession, handle, 'standard'))).toBe(0);
      const stl = runExportMesh(boltSession, { handleIds: [handle], format: 'stl' });
      expect(stl.bytes.byteLength).toBeGreaterThan(20_000);
    } finally {
      disposeSolidSession(boltSession);
    }
  }, 180_000);

  it('produces a valid watertight M10x1.5x16 Hex Bolt with embedded shoulder and tip chamfer', () => {
    const m10Session = createSolidSession();
    try {
      const p = 1.5;
      const rCore = (10 - 1.082532 * p) * 0.5;
      const rEmbed = rCore - 0.15;
      const rMaj = (10 - 0.2) * 0.5;
      const tan30 = Math.tan(Math.PI / 6);
      const halfC = (p / 8) * 0.5;
      const headH = 6.4;
      const shankL = 16;
      const shoulderEmbed = 0.2;
      const effStartZ = headH - shoulderEmbed;
      const effSpan = headH + shankL - effStartZ;
      const res = runRebuild(m10Session, {
        features: [
          {
            id: 'm10-head',
            name: 'M10 Head',
            kind: 'extrude',
            suppressed: false,
            sketchId: 'sk-m10-head',
            profileId: null,
            distanceMm: headH,
            direction: 'positive',
            operation: 'new-body',
          },
          {
            id: 'm10-core',
            name: 'M10 Core',
            kind: 'extrude',
            suppressed: false,
            sketchId: 'sk-m10-core',
            profileId: null,
            distanceMm: headH + shankL,
            direction: 'positive',
            operation: 'join',
            targetBodyIds: ['m10-head'],
          },
          {
            id: 'm10-helix',
            name: 'M10 Helix',
            kind: 'sweep',
            suppressed: false,
            profileSketchId: 'sk-m10-tooth',
            pathSketchId: 'sk-m10-tooth',
            operation: 'join',
            targetBodyIds: ['m10-head'],
            helix: {
              pitchMm: p,
              heightMm: effSpan,
              radiusMm: (rEmbed + rMaj) * 0.5,
              centerMm: { x: 0, y: 0, z: effStartZ },
              axis: { x: 0, y: 0, z: 1 },
              leftHand: false,
              starts: 1,
              trimRangeMm: { minAxialMm: 0, maxAxialMm: effSpan, outerRadiusMm: rMaj + 1.5 },
              endChamferMm: 1.2,
              chamferAngleDeg: 45,
              chamferOuterRadiusMm: rMaj,
            },
          },
        ],
        profiles: {
          'sk-m10-head': hexProf('sk-m10-head', 16, 0),
          'sk-m10-core': circleProf('sk-m10-core', rCore, 0),
          'sk-m10-tooth': toothProf('sk-m10-tooth', [
            { r: rEmbed, z: -(halfC + (rMaj - rEmbed) * tan30) },
            { r: rMaj, z: -halfC },
            { r: rMaj, z: halfC },
            { r: rEmbed, z: halfC + (rMaj - rEmbed) * tan30 },
          ]),
        },
        rollback: { mode: 'end' },
      });
      expect(res.status).toBe('ok');
      const handle = res.shapes[0]?.handleId;
      expect(handle).toBeDefined();
      if (!handle) throw new Error('Missing M10 bolt handle');
      expect(checkValid(m10Session, handle)).toBe(true);
      expect(countOpenEdges(tessellateStoredShape(m10Session, handle, 'standard'))).toBe(0);
      expect(measureVolume(requireShape(m10Session, handle, 'm10 vol check'))).toBeGreaterThan(
        2000,
      );
    } finally {
      disposeSolidSession(m10Session);
    }
  }, 180_000);
});
