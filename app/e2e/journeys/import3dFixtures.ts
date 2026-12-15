function pushBoxMesh(
  pos: number[],
  idx: number[],
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
): void {
  const b = pos.length / 3;
  pos.push(
    x0,
    y0,
    z0,
    x1,
    y0,
    z0,
    x1,
    y1,
    z0,
    x0,
    y1,
    z0,
    x0,
    y0,
    z1,
    x1,
    y0,
    z1,
    x1,
    y1,
    z1,
    x0,
    y1,
    z1,
  );
  idx.push(
    b + 0,
    b + 2,
    b + 1,
    b + 0,
    b + 3,
    b + 2,
    b + 4,
    b + 5,
    b + 6,
    b + 4,
    b + 6,
    b + 7,
    b + 0,
    b + 1,
    b + 5,
    b + 0,
    b + 5,
    b + 4,
    b + 1,
    b + 2,
    b + 6,
    b + 1,
    b + 6,
    b + 5,
    b + 2,
    b + 3,
    b + 7,
    b + 2,
    b + 7,
    b + 6,
    b + 3,
    b + 0,
    b + 4,
    b + 3,
    b + 4,
    b + 7,
  );
}

/** Builds binary STL stepped L-bracket (44 x 32 x 28 mm). */
export function buildSampleStl(): Uint8Array {
  const pos: number[] = [];
  const idx: number[] = [];
  pushBoxMesh(pos, idx, -22, -16, 0, 22, 16, 10);
  pushBoxMesh(pos, idx, -22, -16, 10, -8, 16, 28);
  const triCount = idx.length / 3;
  const out = new Uint8Array(84 + triCount * 50);
  const view = new DataView(out.buffer);
  view.setUint32(80, triCount, true);
  let off = 84;
  for (let t = 0; t < triCount; t += 1) {
    off += 12;
    for (let k = 0; k < 3; k += 1) {
      const vi = idx[t * 3 + k] ?? 0;
      view.setFloat32(off, pos[vi * 3] ?? 0, true);
      view.setFloat32(off + 4, pos[vi * 3 + 1] ?? 0, true);
      view.setFloat32(off + 8, pos[vi * 3 + 2] ?? 0, true);
      off += 12;
    }
    off += 2;
  }
  return out;
}

/** Builds self-contained AP214 ISO-10303-21 STEP solid block (36 x 26 x 20 mm). */
export function buildSampleStep(dx = 36, dy = 26, dz = 20): Uint8Array {
  const f = (v: number): string => v.toFixed(4);
  const lines: string[] = [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('STEP AP214 solid'),'2;1');",
    "FILE_NAME('sample-step.step','2026-12-15T12:00:00',(''),(''),'3DA','','');",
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
    const [vx, vy, vz] = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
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

function pad80(text: string, sec: string, seq: number): string {
  return `${text.padEnd(72, ' ').slice(0, 72)}${sec}${String(seq).padStart(7, ' ')}`;
}

/** Builds valid IGES 5.3 MSBO B-Rep solid block (34 x 24 x 18 mm). */
export function buildSampleIges(dx = 34, dy = 24, dz = 18): Uint8Array {
  const lines: string[] = [
    pad80('3DAnywhere IGES sample solid', 'S', 1),
    pad80('1H,,1H;,4Htest,10Hsample.igs,6H3DAnyw,5H1.0  ,32,38,6,308,15,,1.0,2,', 'G', 1),
    pad80('2HMM,1,0.001,15H20261215.120000,1E-4,100.0,,,9,0;', 'G', 2),
  ];
  const dir: string[] = [];
  const param: string[] = [];
  let pSeq = 1;
  const addEntity = (type: number, body: string): number => {
    const de = dir.length + 1;
    const f = (v: number | string) => String(v).padStart(8, ' ');
    dir.push(
      pad80(`${f(type)}${f(pSeq)}${f(0)}${f(0)}${f(0)}${f(0)}${f(0)}${f(0)}00000000`, 'D', de),
    );
    dir.push(
      pad80(`${f(type)}${f(0)}${f(0)}${f(1)}${f(0)}${f(0)}${f(0)}${f(0)}${f(0)}`, 'D', de + 1),
    );
    const rec = `${String(type)},${body};`;
    for (let i = 0; i < rec.length; i += 64) {
      param.push(
        pad80(`${rec.slice(i, i + 64).padEnd(64, ' ')}${String(de).padStart(8, ' ')}`, 'P', pSeq),
      );
      pSeq += 1;
    }
    return de;
  };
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

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) {
    c ^= byte;
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ ((c & 1) !== 0 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildStoredZip(entries: ReadonlyArray<readonly [string, Uint8Array]>): Uint8Array {
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const nb = new TextEncoder().encode(name);
    const sum = crc32(data);
    const lh = new Uint8Array(30 + nb.byteLength);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint32(14, sum, true);
    lv.setUint32(18, data.byteLength, true);
    lv.setUint32(22, data.byteLength, true);
    lv.setUint16(26, nb.byteLength, true);
    lh.set(nb, 30);
    const ch = new Uint8Array(46 + nb.byteLength);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(16, sum, true);
    cv.setUint32(20, data.byteLength, true);
    cv.setUint32(24, data.byteLength, true);
    cv.setUint16(28, nb.byteLength, true);
    cv.setUint32(42, offset, true);
    ch.set(nb, 46);
    locals.push(lh, data);
    centrals.push(ch);
    offset += lh.byteLength + data.byteLength;
  }
  const cdSize = centrals.reduce((a, b) => a + b.byteLength, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + cdSize + 22);
  let p = 0;
  for (const chunk of [...locals, ...centrals, eocd]) {
    out.set(chunk, p);
    p += chunk.byteLength;
  }
  return out;
}

/** Builds multi-object 3MF stepped flange (base + upper boss). */
export function buildSample3mf(): Uint8Array {
  const objectXml = (id: number, pos: readonly number[], idx: readonly number[]) => {
    const vs: string[] = [];
    for (let i = 0; i < pos.length; i += 3) {
      vs.push(
        `<vertex x="${String(pos[i])}" y="${String(pos[i + 1])}" z="${String(pos[i + 2])}"/>`,
      );
    }
    const ts: string[] = [];
    for (let t = 0; t + 2 < idx.length; t += 3) {
      ts.push(
        `<triangle v1="${String(idx[t])}" v2="${String(idx[t + 1])}" v3="${String(idx[t + 2])}"/>`,
      );
    }
    return `<object id="${String(id)}" type="model"><mesh><vertices>${vs.join('')}</vertices><triangles>${ts.join('')}</triangles></mesh></object>`;
  };
  const p1: number[] = [];
  const i1: number[] = [];
  pushBoxMesh(p1, i1, -21, -14, 0, 21, 14, 10);
  const p2: number[] = [];
  const i2: number[] = [];
  pushBoxMesh(p2, i2, -10, -10, 10, 10, 10, 26);
  const modelXml = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>${objectXml(1, p1, i1)}${objectXml(2, p2, i2)}</resources><build><item objectid="1"/><item objectid="2"/></build></model>`;
  const rels =
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model" Id="rel0"/></Relationships>';
  return buildStoredZip([
    [
      '[Content_Types].xml',
      new TextEncoder().encode(
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
      ),
    ],
    ['_rels/.rels', new TextEncoder().encode(rels)],
    ['3D/3dmodel.model', new TextEncoder().encode(modelXml)],
  ]);
}

/** Builds octagonal prism Wavefront OBJ (diameter 36 mm x height 26 mm). */
export function buildSampleObj(): Uint8Array {
  const lines: string[] = [];
  const sides = 8;
  const r = 18;
  for (let i = 0; i < sides; i += 1) {
    const a = (i / sides) * Math.PI * 2;
    lines.push(`v ${(Math.cos(a) * r).toFixed(3)} ${(Math.sin(a) * r).toFixed(3)} 0`);
  }
  for (let i = 0; i < sides; i += 1) {
    const a = (i / sides) * Math.PI * 2;
    lines.push(`v ${(Math.cos(a) * r).toFixed(3)} ${(Math.sin(a) * r).toFixed(3)} 26`);
  }
  lines.push(`f ${Array.from({ length: sides }, (_, i) => sides - i).join(' ')}`);
  lines.push(`f ${Array.from({ length: sides }, (_, i) => sides + 1 + i).join(' ')}`);
  for (let i = 0; i < sides; i += 1) {
    const n = (i + 1) % sides;
    lines.push(
      `f ${String(i + 1)} ${String(n + 1)} ${String(sides + n + 1)} ${String(sides + i + 1)}`,
    );
  }
  return new TextEncoder().encode(lines.join('\n'));
}

/** Builds binary little-endian pyramidal frustum PLY (40 x 40 -> 20 x 20 x 28 mm). */
export function buildSamplePly(): Uint8Array {
  const verts: readonly (readonly [number, number, number])[] = [
    [-20, -20, 0],
    [20, -20, 0],
    [20, 20, 0],
    [-20, 20, 0],
    [-10, -10, 28],
    [10, -10, 28],
    [10, 10, 28],
    [-10, 10, 28],
  ];
  const tris: readonly (readonly [number, number, number])[] = [
    [0, 2, 1],
    [0, 3, 2],
    [4, 5, 6],
    [4, 6, 7],
    [0, 1, 5],
    [0, 5, 4],
    [1, 2, 6],
    [1, 6, 5],
    [2, 3, 7],
    [2, 7, 6],
    [3, 0, 4],
    [3, 4, 7],
  ];
  const header = new TextEncoder().encode(
    `ply\nformat binary_little_endian 1.0\nelement vertex 8\nproperty float x\nproperty float y\nproperty float z\nelement face 12\nproperty list uchar int vertex_indices\nend_header\n`,
  );
  const body = new Uint8Array(8 * 12 + 12 * 13);
  const view = new DataView(body.buffer);
  for (let i = 0; i < 8; i += 1) {
    const v = verts[i] ?? [0, 0, 0];
    view.setFloat32(i * 12, v[0], true);
    view.setFloat32(i * 12 + 4, v[1], true);
    view.setFloat32(i * 12 + 8, v[2], true);
  }
  let off = 96;
  for (const t of tris) {
    view.setUint8(off, 3);
    view.setInt32(off + 1, t[0], true);
    view.setInt32(off + 5, t[1], true);
    view.setInt32(off + 9, t[2], true);
    off += 13;
  }
  const out = new Uint8Array(header.byteLength + body.byteLength);
  out.set(header, 0);
  out.set(body, header.byteLength);
  return out;
}

function buildGltfPayload(
  taperTopRadius: number,
  height: number,
): {
  readonly doc: object;
  readonly bin: Uint8Array;
} {
  const sides = 6;
  const r0 = 18;
  const verts: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < sides; i += 1) {
    const a = (i / sides) * Math.PI * 2;
    verts.push(Math.cos(a) * r0, 0, Math.sin(a) * r0);
  }
  for (let i = 0; i < sides; i += 1) {
    const a = (i / sides) * Math.PI * 2;
    verts.push(Math.cos(a) * taperTopRadius, height, Math.sin(a) * taperTopRadius);
  }
  for (let i = 1; i + 1 < sides; i += 1) indices.push(0, i + 1, i);
  for (let i = 1; i + 1 < sides; i += 1) indices.push(sides, sides + i, sides + i + 1);
  for (let i = 0; i < sides; i += 1) {
    const n = (i + 1) % sides;
    indices.push(i, n, sides + n, i, sides + n, sides + i);
  }
  const vBytes = verts.length * 4;
  const iBytes = indices.length * 2;
  const bin = new Uint8Array(vBytes + iBytes + ((4 - (iBytes % 4)) % 4));
  const view = new DataView(bin.buffer);
  for (let i = 0; i < verts.length; i += 1) view.setFloat32(i * 4, verts[i] ?? 0, true);
  for (let i = 0; i < indices.length; i += 1) view.setUint16(vBytes + i * 2, indices[i] ?? 0, true);
  const doc = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: verts.length / 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5123, count: indices.length, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: vBytes },
      { buffer: 0, byteOffset: vBytes, byteLength: iBytes },
    ],
    buffers: [{ byteLength: bin.byteLength }],
  };
  return { doc, bin };
}

/** Builds embedded base64 glTF 2.0 hex prism (Y-up -> Z-up 26 mm tall). */
export function buildSampleGltf(): Uint8Array {
  const { doc, bin } = buildGltfPayload(18, 26);
  const base64 = Buffer.from(bin).toString('base64');
  const full = {
    ...doc,
    buffers: [
      { uri: `data:application/octet-stream;base64,${base64}`, byteLength: bin.byteLength },
    ],
  };
  return new TextEncoder().encode(JSON.stringify(full));
}

/** Builds binary GLB v2 tapered hex tower (r=18 -> r=10, 30 mm tall). */
export function buildSampleGlb(): Uint8Array {
  const { doc, bin } = buildGltfPayload(10, 30);
  const jsonRaw = new TextEncoder().encode(JSON.stringify(doc));
  const jsonPad = (4 - (jsonRaw.byteLength % 4)) % 4;
  const totalLen = 12 + 8 + jsonRaw.byteLength + jsonPad + 8 + bin.byteLength;
  const out = new Uint8Array(totalLen);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLen, true);
  let off = 12;
  view.setUint32(off, jsonRaw.byteLength + jsonPad, true);
  view.setUint32(off + 4, 0x4e4f534a, true);
  off += 8;
  out.set(jsonRaw, off);
  for (let i = 0; i < jsonPad; i += 1) out[off + jsonRaw.byteLength + i] = 0x20;
  off += jsonRaw.byteLength + jsonPad;
  view.setUint32(off, bin.byteLength, true);
  view.setUint32(off + 4, 0x004e4942, true);
  out.set(bin, off + 8);
  return out;
}
