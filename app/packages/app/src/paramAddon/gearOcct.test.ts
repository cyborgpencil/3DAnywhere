import {
  applyParametricObjectCommand,
  createDocument,
  createDocumentStore,
  getComponentNode,
} from '@3da/core';
import {
  layFlatForPrint,
  meshFromTessellation,
  parseStl,
  parseThreeMf,
  writeBinaryStl,
  writeThreeMf,
} from '@3da/io';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import { describe, expect, it } from 'vitest';
import {
  GEAR_DEFINITION,
  buildParametricPlan,
  resolveDefinitionValues,
} from '../../../features/param-addon/src/index';
import { tessellateStoredShape } from '../../../kernel/src/occt-worker/solidIo';
import { runRebuild } from '../../../kernel/src/occt-worker/solidRebuild';
import {
  createSolidSession,
  disposeSolidSession,
} from '../../../kernel/src/occt-worker/solidSession';
import { prepareKernelInput } from '../model/modelEngineFeature';

function countOpenBoundaryEdges(positions: Float32Array, indices: Uint32Array): number {
  const vertexMap = new Map<string, number>();
  const remap = new Uint32Array(Math.floor(positions.length / 3));
  let nextId = 0;
  for (let i = 0; i < remap.length; i += 1) {
    const key = `${String(Math.round((positions[i * 3] ?? 0) * 1e3))},${String(
      Math.round((positions[i * 3 + 1] ?? 0) * 1e3),
    )},${String(Math.round((positions[i * 3 + 2] ?? 0) * 1e3))}`;
    let mapped = vertexMap.get(key);
    if (mapped === undefined) {
      mapped = nextId;
      nextId += 1;
      vertexMap.set(key, mapped);
    }
    remap[i] = mapped;
  }
  const edges = new Map<string, number>();
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = remap[indices[t] ?? 0] ?? 0;
    const b = remap[indices[t + 1] ?? 0] ?? 0;
    const c = remap[indices[t + 2] ?? 0] ?? 0;
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const k = u < v ? `${String(u)}|${String(v)}` : `${String(v)}|${String(u)}`;
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  }
  let open = 0;
  for (const count of edges.values()) {
    if (count !== 2) open += 1;
  }
  return open;
}

describe('Parametric Spur Gear real-OCCT watertight solids & exports', () => {
  it('builds watertight 20T m1.5 NEMA 17 D-flat gear (exact 33 mm OD) and bore/hub/hole variants', async () => {
    setOC(await initOpenCascade());
    const session = createSolidSession();
    try {
      const cases = [
        { label: 'default-20t-m15-dflat', ov: {}, expectedOd: 33.0, expectedZ: 8.0 },
        {
          label: 'pitch-dia-24t-pa145',
          ov: { sizeMode: 'pitch-diameter', pitchDia: 36, teeth: 24, pressureAngle: '14.5' },
          expectedOd: 39.0,
          expectedZ: 8.0,
        },
        {
          label: 'pinion-12t-shifted-hex',
          ov: {
            module: 2,
            teeth: 12,
            profileShift: 0.35,
            faceWidth: 10,
            boreType: 'hex',
            boreDia: 6,
            toothChamfer: 0,
          },
          expectedOd: 29.4,
          expectedZ: 10.0,
        },
        {
          label: 'hub-keyway-4holes',
          ov: {
            teeth: 28,
            boreType: 'keyway',
            boreDia: 8,
            keywayWidth: 2,
            keywayDepth: 1,
            hubEnabled: true,
            hubDia: 18,
            hubLength: 6,
            lighteningHoles: 4,
          },
          expectedOd: 45.0,
          expectedZ: 14.0,
        },
        {
          label: 'helical-20t-20deg-rh',
          ov: {
            gearType: 'helical',
            helixAngle: 20,
            helixHand: 'right',
            faceWidth: 10,
          },
          expectedOd: (20 * 1.5) / Math.cos((20 * Math.PI) / 180) + 3.0,
          expectedZ: 10.0,
        },
        {
          label: 'helical-20t-20deg-lh-round',
          ov: {
            gearType: 'helical',
            helixAngle: 20,
            helixHand: 'left',
            faceWidth: 10,
            boreType: 'round',
            boreDia: 8,
          },
          expectedOd: (20 * 1.5) / Math.cos((20 * Math.PI) / 180) + 3.0,
          expectedZ: 10.0,
        },
        {
          label: 'herringbone-20t-25deg',
          ov: {
            gearType: 'herringbone',
            helixAngle: 25,
            helixHand: 'right',
            faceWidth: 12,
          },
          expectedOd: (20 * 1.5) / Math.cos((25 * Math.PI) / 180) + 3.0,
          expectedZ: 12.0,
        },
      ] as const;

      for (const tc of cases) {
        const doc = createDocument({ name: `OcctGear_${tc.label}` });
        const store = createDocumentStore(doc);
        const vals = resolveDefinitionValues(GEAR_DEFINITION, tc.ov);
        const built = buildParametricPlan(GEAR_DEFINITION, vals, {
          componentId: doc.activeComponentId,
        });
        expect(built.valid, `${tc.label}: ${built.errors.join('; ')}`).toBe(true);
        if (!built.input) continue;

        store.dispatch(applyParametricObjectCommand(built.input));
        const nextDoc = store.getDocument();
        const comp = getComponentNode(nextDoc, nextDoc.activeComponentId);
        const input = prepareKernelInput(nextDoc, comp?.features ?? [], null);

        const t0 = performance.now();
        const res = runRebuild(session, {
          features: input.features,
          profiles: input.profiles,
          planes: input.planes,
          axes: input.axes,
          points: input.points,
        });
        const rebuildMs = performance.now() - t0;
        expect(res.status, `${tc.label}: ${res.error?.message ?? ''}`).toBe('ok');
        expect(res.shapes, tc.label).toHaveLength(1);

        const shape = res.shapes[0];
        if (!shape) continue;
        expect(shape.volumeMm3, tc.label).toBeGreaterThan(1000);
        const spanX = shape.boundingBoxMm.max.x - shape.boundingBoxMm.min.x;
        const spanY = shape.boundingBoxMm.max.y - shape.boundingBoxMm.min.y;
        const spanZ = shape.boundingBoxMm.max.z - shape.boundingBoxMm.min.z;
        expect(shape.boundingBoxMm.min.z, `${tc.label} minZ`).toBeCloseTo(0, 1);
        expect(spanZ, `${tc.label} height`).toBeCloseTo(tc.expectedZ, 1);
        expect(spanX, `${tc.label} OD-X`).toBeCloseTo(tc.expectedOd, 1);
        expect(spanY, `${tc.label} OD-Y`).toBeCloseTo(tc.expectedOd, 1);

        const mesh = tessellateStoredShape(session, shape.handleId, 'standard');
        expect(countOpenBoundaryEdges(mesh.positionsMm, mesh.indices), tc.label).toBe(0);
        const laidInput = meshFromTessellation(mesh.positionsMm, mesh.indices);

        if (tc.label === 'default-20t-m15-dflat' || tc.label === 'herringbone-20t-25deg') {
          const laid = layFlatForPrint([{ mesh: laidInput }]);
          const stlBytes = writeBinaryStl(laid.meshes, tc.label);
          const parsedStl = parseStl(stlBytes);
          const parsed3mf = parseThreeMf(writeThreeMf(laid.meshes, tc.label));
          expect(parsedStl.triangleCount).toBe(laidInput.triangleCount);
          expect(parsed3mf.triangleCount).toBe(laidInput.triangleCount);
          console.info(
            `[gearOcct ${tc.label}] rebuildMs=${rebuildMs.toFixed(1)} tris=${String(laidInput.triangleCount)} volMm3=${shape.volumeMm3.toFixed(1)} stlBytes=${String(stlBytes.byteLength)}`,
          );
        } else {
          console.info(
            `[gearOcct ${tc.label}] rebuildMs=${rebuildMs.toFixed(1)} tris=${String(laidInput.triangleCount)} volMm3=${shape.volumeMm3.toFixed(1)}`,
          );
        }
      }
    } finally {
      disposeSolidSession(session);
    }
  }, 180_000);
});
