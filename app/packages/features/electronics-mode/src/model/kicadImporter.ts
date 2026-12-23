import type {
  CustomElectronicsPart,
  CustomFootprintPad,
  CustomSymbolGraphic,
  CustomSymbolPin,
  ElectronicsPointMm,
  ElectronicsProjectData,
  ElectronicsRotationDeg,
  PcbCopperLayer,
  PcbFootprintInstance,
  PcbTraceSegment,
  PcbVia,
} from '@3da/core';
import { roundMm } from './geometry';

export type SExpr = string | readonly SExpr[];

export type KiCadImportResult = {
  readonly data: ElectronicsProjectData;
  readonly importedParts: readonly CustomElectronicsPart[];
  readonly importedFootprints: number;
  readonly importedTraces: number;
  readonly summary: string;
};

/** Pure S-expression parser for KiCad `.kicad_sym`, `.kicad_mod`, and `.kicad_pcb` files. */
export function parseSExpr(input: string): SExpr {
  const stack: SExpr[][] = [[]];
  let i = 0;
  const len = input.length;
  while (i < len) {
    const ch = input[i];
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      i += 1;
    } else if (ch === '(') {
      stack.push([]);
      i += 1;
    } else if (ch === ')') {
      const done = stack.pop() ?? [];
      const parent = stack[stack.length - 1];
      parent?.push(done);
      i += 1;
    } else if (ch === '"') {
      i += 1;
      let tok = '';
      while (i < len && input[i] !== '"') {
        if (input[i] === '\\' && i + 1 < len) {
          i += 1;
          tok += input[i] ?? '';
        } else {
          tok += input[i] ?? '';
        }
        i += 1;
      }
      i += 1;
      stack[stack.length - 1]?.push(tok);
    } else {
      let tok = '';
      while (
        i < len &&
        input[i] !== ' ' &&
        input[i] !== '\t' &&
        input[i] !== '\r' &&
        input[i] !== '\n' &&
        input[i] !== '(' &&
        input[i] !== ')'
      ) {
        tok += input[i] ?? '';
        i += 1;
      }
      stack[stack.length - 1]?.push(tok);
    }
  }
  return stack[0]?.[0] ?? [];
}

function asList(expr: SExpr | undefined): readonly SExpr[] {
  return Array.isArray(expr) ? (expr as readonly SExpr[]) : [];
}

function asStr(expr: SExpr | undefined, fallback = ''): string {
  return typeof expr === 'string' ? expr : fallback;
}

function asNum(expr: SExpr | undefined, fallback = 0): number {
  const v = typeof expr === 'string' ? Number.parseFloat(expr) : Number.NaN;
  return Number.isFinite(v) ? v : fallback;
}

function findAll(node: readonly SExpr[], key: string): readonly (readonly SExpr[])[] {
  const out: (readonly SExpr[])[] = [];
  for (const child of node) {
    if (Array.isArray(child) && child[0] === key) out.push(child);
  }
  return out;
}

function findOne(node: readonly SExpr[], key: string): readonly SExpr[] | undefined {
  for (const child of node) {
    if (Array.isArray(child) && child[0] === key) return child as readonly SExpr[];
  }
  return undefined;
}

function kicadLayerTo3da(layer: string): PcbCopperLayer {
  if (layer === 'B.Cu') return 'bottom';
  if (layer === 'In1.Cu') return 'in1';
  if (layer === 'In2.Cu') return 'in2';
  return 'top';
}

function normRot(deg: number): ElectronicsRotationDeg {
  const norm = ((Math.round(deg) % 360) + 360) % 360;
  if (norm >= 45 && norm < 135) return 90;
  if (norm >= 135 && norm < 225) return 180;
  if (norm >= 225 && norm < 315) return 270;
  return 0;
}

function parseKiCadPad(node: readonly SExpr[]): CustomFootprintPad {
  const num = asStr(node[1], '1');
  const padType = asStr(node[2], 'smd');
  const shapeRaw = asStr(node[3], 'rect');
  const at = findOne(node, 'at');
  const size = findOne(node, 'size');
  const drill = findOne(node, 'drill');
  const kind: CustomFootprintPad['kind'] =
    padType === 'np_thru_hole' ? 'npth' : padType === 'thru_hole' ? 'tht' : 'smd';
  const shape: CustomFootprintPad['shape'] =
    shapeRaw === 'circle' ? 'round' : shapeRaw === 'oval' ? 'oval' : 'rect';
  return {
    number: num,
    xMm: roundMm(asNum(at?.[1], 0)),
    yMm: roundMm(asNum(at?.[2], 0)),
    wMm: roundMm(Math.max(0.15, asNum(size?.[1], 1))),
    hMm: roundMm(Math.max(0.15, asNum(size?.[2], 1))),
    kind,
    shape,
    ...(drill ? { drillMm: roundMm(Math.max(0.15, asNum(drill[1], 0.8))) } : {}),
  };
}

/** Imports a KiCad `.kicad_sym` symbol library file into custom parts. */
export function importKiCadSym(text: string, base: ElectronicsProjectData): KiCadImportResult {
  const root = asList(parseSExpr(text));
  const symbols = findAll(root, 'symbol');
  const importedParts: CustomElectronicsPart[] = [];
  for (const sym of symbols) {
    const symName = asStr(sym[1], 'KiCadPart');
    const pins: CustomSymbolPin[] = [];
    const graphics: CustomSymbolGraphic[] = [];
    const subNodes = [sym, ...findAll(sym, 'symbol')];
    for (const sub of subNodes) {
      for (const rect of findAll(sub, 'rectangle')) {
        const s = findOne(rect, 'start');
        const e = findOne(rect, 'end');
        const x1 = asNum(s?.[1], -5);
        const y1 = -asNum(s?.[2], 5);
        const x2 = asNum(e?.[1], 5);
        const y2 = -asNum(e?.[2], -5);
        graphics.push({
          kind: 'rect',
          xMm: roundMm(Math.min(x1, x2)),
          yMm: roundMm(Math.min(y1, y2)),
          wMm: roundMm(Math.max(1, Math.abs(x2 - x1))),
          hMm: roundMm(Math.max(1, Math.abs(y2 - y1))),
        });
      }
      for (const p of findAll(sub, 'pin')) {
        const at = findOne(p, 'at');
        const nm = findOne(p, 'name');
        const nu = findOne(p, 'number');
        pins.push({
          number: asStr(nu?.[1], String(pins.length + 1)),
          name: asStr(nm?.[1], `P${String(pins.length + 1)}`),
          xMm: roundMm(asNum(at?.[1], 0)),
          yMm: roundMm(-asNum(at?.[2], 0)),
          direction: 'passive',
        });
      }
    }
    importedParts.push({
      id: `kicad-sym-${symName}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
      name: `${symName} (KiCad)`,
      category: 'ics',
      refPrefix: 'U',
      defaultValue: symName,
      footprintId: `${symName}-FP`,
      description: `Imported KiCad symbol ${symName}`,
      keywords: ['kicad', 'symbol', symName.toLowerCase()],
      pins,
      graphics:
        graphics.length > 0 ? graphics : [{ kind: 'rect', xMm: -5, yMm: -5, wMm: 10, hMm: 10 }],
      bodyWidthMm: 10,
      bodyHeightMm: 10,
      footprintPads: pins.slice(0, 64).map((p, idx) => ({
        number: p.number,
        xMm: idx % 2 === 0 ? -2.5 : 2.5,
        yMm: roundMm(Math.floor(idx / 2) * 1.27),
        wMm: 1.4,
        hMm: 0.65,
        kind: 'smd',
        shape: 'rect',
      })),
      primitive3d: { shape: 'box', wMm: 5, dMm: 5, hMm: 1.6, colorHex: '#24292e' },
      source: 'kicad',
      version: 1,
    });
  }
  return {
    data: { ...base, customLibrary: [...(base.customLibrary ?? []), ...importedParts] },
    importedParts,
    importedFootprints: 0,
    importedTraces: 0,
    summary: `KiCad .kicad_sym: imported ${String(importedParts.length)} symbol(s)`,
  };
}

/** Imports a KiCad `.kicad_mod` footprint file into a custom part. */
export function importKiCadMod(text: string, base: ElectronicsProjectData): KiCadImportResult {
  const root = asList(parseSExpr(text));
  const fpName = asStr(root[1], 'KiCadFootprint');
  const pads = findAll(root, 'pad').map(parseKiCadPad);
  const part: CustomElectronicsPart = {
    id: `kicad-mod-${fpName}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
    name: `${fpName} (KiCad FP)`,
    category: 'ics',
    refPrefix: 'U',
    defaultValue: fpName,
    footprintId: fpName,
    description: `Imported KiCad footprint ${fpName}`,
    keywords: ['kicad', 'footprint', fpName.toLowerCase()],
    pins: pads.slice(0, 64).map((p, idx) => ({
      number: p.number,
      name: `P${p.number}`,
      xMm: idx % 2 === 0 ? -7.62 : 7.62,
      yMm: roundMm(Math.floor(idx / 2) * 2.54),
      direction: 'passive',
    })),
    graphics: [{ kind: 'rect', xMm: -5.08, yMm: -5.08, wMm: 10.16, hMm: 10.16 }],
    bodyWidthMm: 10.16,
    bodyHeightMm: 10.16,
    footprintPads: pads,
    primitive3d: { shape: 'box', wMm: 5, dMm: 5, hMm: 1.5, colorHex: '#2c3138' },
    pinToPadMap: Object.fromEntries(pads.map((p) => [p.number, p.number])),
    source: 'kicad',
    version: 1,
  };
  return {
    data: { ...base, customLibrary: [...(base.customLibrary ?? []), part] },
    importedParts: [part],
    importedFootprints: 1,
    importedTraces: 0,
    summary: `KiCad .kicad_mod: ${fpName} (${String(pads.length)} pads)`,
  };
}

function extractKiCadPcbFootprints(root: readonly SExpr[]) {
  const importedParts: CustomElectronicsPart[] = [];
  const footprints: PcbFootprintInstance[] = [];
  for (const fp of findAll(root, 'footprint')) {
    const fpId = asStr(fp[1], 'FP');
    const at = findOne(fp, 'at');
    const lyr = findOne(fp, 'layer');
    const refText = findAll(fp, 'fp_text').find((t) => asStr(t[1]) === 'reference');
    const valText = findAll(fp, 'fp_text').find((t) => asStr(t[1]) === 'value');
    const refDes = asStr(refText?.[2], `U${String(footprints.length + 1)}`);
    const pads = findAll(fp, 'pad').map(parseKiCadPad);
    footprints.push({
      id: `kfp-${refDes}-${String(footprints.length + 1)}`,
      partId: `kp-${refDes}`,
      refDes,
      value: asStr(valText?.[2], fpId),
      footprintId: fpId,
      xMm: roundMm(asNum(at?.[1], 15)),
      yMm: roundMm(asNum(at?.[2], 15)),
      rotationDeg: normRot(asNum(at?.[3], 0)),
      side: asStr(lyr?.[1]) === 'B.Cu' ? 'bottom' : 'top',
      locked: false,
    });
    if (pads.length > 0 && !importedParts.some((ip) => ip.footprintId === fpId)) {
      importedParts.push({
        id: `kicad-fp-${fpId}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
        name: `${fpId} (KiCad)`,
        category: 'ics',
        refPrefix: refDes.replace(/\d+$/, '') || 'U',
        defaultValue: fpId,
        footprintId: fpId,
        description: `Imported from KiCad PCB footprint ${fpId}`,
        keywords: ['kicad', fpId.toLowerCase()],
        pins: pads.slice(0, 64).map((p, idx) => ({
          number: p.number,
          name: `P${p.number}`,
          xMm: idx % 2 === 0 ? -7.62 : 7.62,
          yMm: roundMm(Math.floor(idx / 2) * 2.54),
          direction: 'passive',
        })),
        graphics: [{ kind: 'rect', xMm: -5.08, yMm: -5.08, wMm: 10.16, hMm: 10.16 }],
        bodyWidthMm: 10.16,
        bodyHeightMm: 10.16,
        footprintPads: pads,
        primitive3d: { shape: 'box', wMm: 5, dMm: 5, hMm: 1.5, colorHex: '#2c3138' },
        source: 'kicad',
        version: 1,
      });
    }
  }
  return { importedParts, footprints };
}

/** Imports a KiCad `.kicad_pcb` board file (outline, footprints, pads, traces, vias). */
export function importKiCadPcb(text: string, base: ElectronicsProjectData): KiCadImportResult {
  const root = asList(parseSExpr(text));
  const outlinePts: ElectronicsPointMm[] = [];
  for (const gr of findAll(root, 'gr_line')) {
    if (asStr(findOne(gr, 'layer')?.[1]) === 'Edge.Cuts') {
      const s = findOne(gr, 'start');
      outlinePts.push({ xMm: roundMm(asNum(s?.[1], 0)), yMm: roundMm(asNum(s?.[2], 0)) });
    }
  }
  const { importedParts, footprints } = extractKiCadPcbFootprints(root);
  const traces: PcbTraceSegment[] = findAll(root, 'segment').map((seg, idx) => ({
    id: `kt-${String(idx + 1)}`,
    netId: `net-kicad-${asStr(findOne(seg, 'net')?.[1], '0')}`,
    layer: kicadLayerTo3da(asStr(findOne(seg, 'layer')?.[1], 'F.Cu')),
    widthMm: roundMm(Math.max(0.15, asNum(findOne(seg, 'width')?.[1], 0.25))),
    x1Mm: roundMm(asNum(findOne(seg, 'start')?.[1], 0)),
    y1Mm: roundMm(asNum(findOne(seg, 'start')?.[2], 0)),
    x2Mm: roundMm(asNum(findOne(seg, 'end')?.[1], 0)),
    y2Mm: roundMm(asNum(findOne(seg, 'end')?.[2], 0)),
  }));
  const vias: PcbVia[] = findAll(root, 'via').map((v, idx) => ({
    id: `kv-${String(idx + 1)}`,
    netId: `net-kicad-${asStr(findOne(v, 'net')?.[1], '0')}`,
    xMm: roundMm(asNum(findOne(v, 'at')?.[1], 0)),
    yMm: roundMm(asNum(findOne(v, 'at')?.[2], 0)),
    drillMm: roundMm(Math.max(0.15, asNum(findOne(v, 'drill')?.[1], 0.3))),
    diameterMm: roundMm(Math.max(0.3, asNum(findOne(v, 'size')?.[1], 0.6))),
  }));
  return {
    data: {
      ...base,
      customLibrary: [...(base.customLibrary ?? []), ...importedParts],
      pcb2d: {
        ...base.pcb2d,
        boardOutlineMm: outlinePts.length >= 3 ? outlinePts : base.pcb2d.boardOutlineMm,
        footprints: [...base.pcb2d.footprints, ...footprints],
        traces: [...base.pcb2d.traces, ...traces],
        vias: [...base.pcb2d.vias, ...vias],
      },
    },
    importedParts,
    importedFootprints: footprints.length,
    importedTraces: traces.length,
    summary: `KiCad .kicad_pcb: ${String(footprints.length)} fp(s), ${String(traces.length)} trace(s), ${String(vias.length)} via(s)`,
  };
}
