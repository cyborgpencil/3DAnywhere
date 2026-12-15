import { describe, expect, it } from 'vitest';
import { setOC } from 'replicad';
import initOpenCascade from 'replicad-opencascadejs';
import { parseIgesBytes } from './igesParser';
import { runImportIges } from './solidIges';
import { runExportStep, runImportStep, tessellateStoredShape } from './solidIo';
import { createSolidSession, disposeSolidSession } from './solidSession';

function pad80(text: string, sec: string, seq: number): string {
  return `${text.padEnd(72, ' ').slice(0, 72)}${sec}${String(seq).padStart(7, ' ')}`;
}

function buildPureAsciiStepBoxBytes(dx: number, dy: number, dz: number): Uint8Array {
  const f = (v: number): string => v.toFixed(4);
  const lines: string[] = [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('STEP AP214 solid'),'2;1');",
    "FILE_NAME('block.step','2026-12-15T12:00:00',(''),(''),'3DA','','');",
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));",
    'ENDSEC;',
    'DATA;',
  ];
  let id = 1;
  const emit = (ent: string): number => {
    const cur = id;
    lines.push(`#${String(cur)}=${ent};`);
    id += 1;
    return cur;
  };
  const pt = (x: number, y: number, z: number) =>
    emit(`CARTESIAN_POINT('',(${f(x)},${f(y)},${f(z)}))`);
  const dir = (x: number, y: number, z: number) => emit(`DIRECTION('',(${f(x)},${f(y)},${f(z)}))`);
  const corners: readonly (readonly [number, number, number])[] = [
    [0, 0, 0],
    [dx, 0, 0],
    [dx, dy, 0],
    [0, dy, 0],
    [0, 0, dz],
    [dx, 0, dz],
    [dx, dy, dz],
    [0, dy, dz],
  ];
  const verts = corners.map(([x, y, z]) => emit(`VERTEX_POINT('',#${String(pt(x, y, z))})`));
  const edgeDefs: readonly (readonly [number, number])[] = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
    [4, 5],
    [5, 6],
    [6, 7],
    [7, 4],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ];
  const edges = edgeDefs.map(([a, b]) => {
    const pa = corners[a] ?? [0, 0, 0];
    const pb = corners[b] ?? [0, 0, 0];
    const vx = pb[0] - pa[0];
    const vy = pb[1] - pa[1];
    const vz = pb[2] - pa[2];
    const len = Math.hypot(vx, vy, vz);
    const vec = emit(`VECTOR('',#${String(dir(vx / len, vy / len, vz / len))},${f(len)})`);
    const ln = emit(`LINE('',#${String(pt(pa[0], pa[1], pa[2]))},#${String(vec)})`);
    return emit(
      `EDGE_CURVE('',#${String(verts[a] ?? 1)},#${String(verts[b] ?? 1)},#${String(ln)},.T.)`,
    );
  });
  const faceSpecs: ReadonlyArray<{
    readonly o: readonly [number, number, number];
    readonly n: readonly [number, number, number];
    readonly x: readonly [number, number, number];
    readonly loops: readonly (readonly [number, boolean])[];
  }> = [
    {
      o: [0, 0, 0],
      n: [0, 0, -1],
      x: [1, 0, 0],
      loops: [
        [3, false],
        [2, false],
        [1, false],
        [0, false],
      ],
    },
    {
      o: [0, 0, dz],
      n: [0, 0, 1],
      x: [1, 0, 0],
      loops: [
        [4, true],
        [5, true],
        [6, true],
        [7, true],
      ],
    },
    {
      o: [0, 0, 0],
      n: [0, -1, 0],
      x: [1, 0, 0],
      loops: [
        [0, true],
        [9, true],
        [4, false],
        [8, false],
      ],
    },
    {
      o: [dx, 0, 0],
      n: [1, 0, 0],
      x: [0, 1, 0],
      loops: [
        [1, true],
        [10, true],
        [5, false],
        [9, false],
      ],
    },
    {
      o: [0, dy, 0],
      n: [0, 1, 0],
      x: [1, 0, 0],
      loops: [
        [2, true],
        [11, true],
        [6, false],
        [10, false],
      ],
    },
    {
      o: [0, 0, 0],
      n: [-1, 0, 0],
      x: [0, 1, 0],
      loops: [
        [3, true],
        [8, true],
        [7, false],
        [11, false],
      ],
    },
  ];
  const faces = faceSpecs.map((fs) => {
    const ax = emit(
      `AXIS2_PLACEMENT_3D('',#${String(pt(...fs.o))},#${String(dir(...fs.n))},#${String(dir(...fs.x))})`,
    );
    const pln = emit(`PLANE('',#${String(ax)})`);
    const oEdges = fs.loops.map(([idx, same]) =>
      emit(`ORIENTED_EDGE('',*,*,#${String(edges[idx] ?? 1)},${same ? '.T.' : '.F.'})`),
    );
    const loop = emit(`EDGE_LOOP('',(${oEdges.map((e) => `#${String(e)}`).join(',')}))`);
    const bound = emit(`FACE_OUTER_BOUND('',#${String(loop)},.T.)`);
    return emit(`ADVANCED_FACE('',(#${String(bound)}),#${String(pln)},.T.)`);
  });
  const shell = emit(`CLOSED_SHELL('',(${faces.map((fc) => `#${String(fc)}`).join(',')}))`);
  const solid = emit(`MANIFOLD_SOLID_BREP('Block',#${String(shell)})`);
  const originAx = emit(
    `AXIS2_PLACEMENT_3D('',#${String(pt(0, 0, 0))},#${String(dir(0, 0, 1))},#${String(dir(1, 0, 0))})`,
  );
  const lenUnit = emit('(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))');
  const angUnit = emit('(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))');
  const solUnit = emit('(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())');
  const uncert = emit(
    `UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-07),#${String(lenUnit)},'distance_accuracy_value','confusion accuracy')`,
  );
  const ctx = emit(
    `(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#${String(uncert)}))GLOBAL_UNIT_ASSIGNED_CONTEXT((#${String(lenUnit)},#${String(angUnit)},#${String(solUnit)}))REPRESENTATION_CONTEXT('Context','3D'))`,
  );
  const rep = emit(
    `ADVANCED_BREP_SHAPE_REPRESENTATION('',(#${String(solid)},#${String(originAx)}),#${String(ctx)})`,
  );
  const appCtx = emit(
    "APPLICATION_CONTEXT('core data for automotive mechanical design processes')",
  );
  emit(
    `APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#${String(appCtx)})`,
  );
  const pCtx = emit(`PRODUCT_CONTEXT('',#${String(appCtx)},'mechanical')`);
  const prod = emit(`PRODUCT('Block','Block','',(#${String(pCtx)}))`);
  const pFmt = emit(`PRODUCT_DEFINITION_FORMATION('','',#${String(prod)})`);
  const pdCtx = emit(`PRODUCT_DEFINITION_CONTEXT('part definition',#${String(appCtx)},'design')`);
  const pd = emit(`PRODUCT_DEFINITION('design','',#${String(pFmt)},#${String(pdCtx)})`);
  const pds = emit(`PRODUCT_DEFINITION_SHAPE('','',#${String(pd)})`);
  emit(`SHAPE_DEFINITION_REPRESENTATION(#${String(pds)},#${String(rep)})`);
  lines.push('ENDSEC;', 'END-ISO-10303-21;');
  return new TextEncoder().encode(lines.join('\n'));
}

function buildIgesBoxBytes(dx: number, dy: number, dz: number, unitFlag = 2): Uint8Array {
  const unitName = unitFlag === 1 ? '4HINCH' : '2HMM';
  const lines: string[] = [
    pad80('3DAnywhere test IGES solid', 'S', 1),
    pad80(
      `1H,,1H;,4Htest,8Hbox.igs;,6H3DAnyw,5H1.0  ,32,38,6,308,15,,1.0,${String(unitFlag)},`,
      'G',
      1,
    ),
    pad80(`${unitName},1,0.001,15H20261215.120000,1E-4,100.0,,,9,0;`, 'G', 2),
  ];

  const dir: string[] = [];
  const param: string[] = [];
  let pSeq = 1;
  const addEntity = (type: number, body: string, transform = 0, form = 0): number => {
    const de = dir.length + 1;
    const f = (v: number | string) => String(v).padStart(8, ' ');
    dir.push(
      pad80(
        `${f(type)}${f(pSeq)}${f(0)}${f(0)}${f(0)}${f(0)}${f(transform)}${f(0)}00000000`,
        'D',
        de,
      ),
    );
    dir.push(
      pad80(`${f(type)}${f(0)}${f(0)}${f(1)}${f(form)}${f(0)}${f(0)}${f(0)}${f(0)}`, 'D', de + 1),
    );
    const rec = `${String(type)},${body};`;
    for (let i = 0; i < rec.length; i += 64) {
      const slice = rec.slice(i, i + 64).padEnd(64, ' ');
      param.push(pad80(`${slice}${String(de).padStart(8, ' ')}`, 'P', pSeq));
      pSeq += 1;
    }
    return de;
  };

  // 8 box corners
  const corners: readonly (readonly [number, number, number])[] = [
    [0, 0, 0],
    [dx, 0, 0],
    [dx, dy, 0],
    [0, dy, 0],
    [0, 0, dz],
    [dx, 0, dz],
    [dx, dy, dz],
    [0, dy, dz],
  ];
  const edgePairs: readonly (readonly [number, number])[] = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0], // bottom 1..4
    [4, 5],
    [5, 6],
    [6, 7],
    [7, 4], // top 5..8
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7], // verticals 9..12
  ];
  const edgeCurveDes = edgePairs.map(([a, b]) => {
    const pa = corners[a] ?? [0, 0, 0];
    const pb = corners[b] ?? [0, 0, 0];
    return addEntity(
      110,
      `${String(pa[0])},${String(pa[1])},${String(pa[2])},${String(pb[0])},${String(pb[1])},${String(pb[2])}`,
    );
  });
  const edgeListDe = addEntity(
    504,
    `12,${edgeCurveDes.map((de) => `${String(de)},1,1,1,1`).join(',')}`,
  );

  // 6 box faces via 190 plane + 508 loop + 510 face
  const faceDefs: ReadonlyArray<{
    readonly pt: readonly [number, number, number];
    readonly n: readonly [number, number, number];
    readonly ref: readonly [number, number, number];
    readonly edges: readonly (readonly [number, number])[];
  }> = [
    {
      pt: [0, 0, 0],
      n: [0, 0, -1],
      ref: [1, 0, 0],
      edges: [
        [4, 0],
        [3, 0],
        [2, 0],
        [1, 0],
      ],
    },
    {
      pt: [0, 0, dz],
      n: [0, 0, 1],
      ref: [1, 0, 0],
      edges: [
        [5, 1],
        [6, 1],
        [7, 1],
        [8, 1],
      ],
    },
    {
      pt: [0, 0, 0],
      n: [0, -1, 0],
      ref: [1, 0, 0],
      edges: [
        [1, 1],
        [10, 1],
        [5, 0],
        [9, 0],
      ],
    },
    {
      pt: [dx, 0, 0],
      n: [1, 0, 0],
      ref: [0, 1, 0],
      edges: [
        [2, 1],
        [11, 1],
        [6, 0],
        [10, 0],
      ],
    },
    {
      pt: [0, dy, 0],
      n: [0, 1, 0],
      ref: [1, 0, 0],
      edges: [
        [3, 1],
        [12, 1],
        [7, 0],
        [11, 0],
      ],
    },
    {
      pt: [0, 0, 0],
      n: [-1, 0, 0],
      ref: [0, 1, 0],
      edges: [
        [4, 1],
        [9, 1],
        [8, 0],
        [12, 0],
      ],
    },
  ];

  const faceDes = faceDefs.map((fd) => {
    const ptDe = addEntity(116, `${String(fd.pt[0])},${String(fd.pt[1])},${String(fd.pt[2])}`);
    const nDe = addEntity(123, `${String(fd.n[0])},${String(fd.n[1])},${String(fd.n[2])}`);
    const rDe = addEntity(123, `${String(fd.ref[0])},${String(fd.ref[1])},${String(fd.ref[2])}`);
    const surfDe = addEntity(190, `${String(ptDe)},${String(nDe)},${String(rDe)}`);
    const loopDe = addEntity(
      508,
      `4,${fd.edges.map(([idx, ori]) => `0,${String(edgeListDe)},${String(idx)},${String(ori)},0`).join(',')}`,
    );
    return addEntity(510, `${String(surfDe)},1,1,${String(loopDe)}`);
  });
  const shellDe = addEntity(514, `6,${faceDes.map((de) => `${String(de)},1`).join(',')}`);
  addEntity(186, `${String(shellDe)},1,0`);

  lines.push(...dir, ...param);
  lines.push(
    pad80(
      `S${String(1).padStart(7, ' ')}G${String(2).padStart(7, ' ')}D${String(dir.length).padStart(7, ' ')}P${String(param.length).padStart(7, ' ')}`,
      'T',
      1,
    ),
  );
  return new TextEncoder().encode(lines.join('\n'));
}

let ocPromise: Promise<void> | null = null;
async function ensureOc(): Promise<void> {
  if (!ocPromise) {
    ocPromise = initOpenCascade().then((oc) => {
      setOC(oc);
    });
  }
  await ocPromise;
}

describe('solidIges & STEP unit scaling (real OCCT WASM)', () => {
  it('parses IGES units and imports a 30x20x15 mm MSBO IGES block as a closed B-Rep solid', async () => {
    await ensureOc();
    const bytes = buildIgesBoxBytes(30, 20, 15, 2);
    const parsed = parseIgesBytes(bytes);
    expect(parsed.unitScaleMm).toBe(1);

    const session = createSolidSession();
    try {
      const res = runImportIges(session, { bytes, fileName: 'box.igs' });
      expect(res.shapes).toHaveLength(1);
      const shape = res.shapes[0];
      expect(shape?.faceCount).toBe(6);
      expect(shape?.edgeCount).toBe(12);
      expect(shape?.volumeMm3).toBeCloseTo(9000, 1);

      const tess = tessellateStoredShape(session, shape?.handleId ?? '', 'standard');
      expect(tess.triangleCount).toBeGreaterThanOrEqual(12);

      // Exports seamlessly to STEP and re-imports with unitScale override
      const step = await runExportStep(session, { handleIds: [shape?.handleId ?? ''] });
      const scaledStep = runImportStep(session, { bytes: step.bytes, unitScale: 0.5 });
      const rescaled = await scaledStep;
      expect(rescaled.shapes[0]?.volumeMm3).toBeCloseTo(9000 * 0.125, 1);

      // Native IGES inch unit flag (1 = 25.4 mm)
      const inchIges = buildIgesBoxBytes(1, 2, 1, 1);
      const inchRes = runImportIges(session, { bytes: inchIges, fileName: 'inch.igs' });
      expect(inchRes.shapes[0]?.volumeMm3).toBeCloseTo(2 * Math.pow(25.4, 3), 0);

      // Pure self-contained AP214 ASCII STEP solid also imports cleanly
      const pureStep = await runImportStep(session, {
        bytes: buildPureAsciiStepBoxBytes(36, 26, 20),
        fileName: 'pure.step',
      });
      expect(pureStep.shapes[0]?.faceCount).toBe(6);
      expect(pureStep.shapes[0]?.volumeMm3).toBeCloseTo(36 * 26 * 20, 1);
    } finally {
      disposeSolidSession(session);
    }
  }, 60_000);

  it('rejects empty or invalid IGES payloads cleanly', async () => {
    await ensureOc();
    const session = createSolidSession();
    try {
      expect(() => runImportIges(session, { bytes: new Uint8Array(0) })).toThrow(/empty/i);
      expect(() =>
        runImportIges(session, { bytes: new TextEncoder().encode('not iges data') }),
      ).toThrow(/directory entries/i);
    } finally {
      disposeSolidSession(session);
    }
  });
});
