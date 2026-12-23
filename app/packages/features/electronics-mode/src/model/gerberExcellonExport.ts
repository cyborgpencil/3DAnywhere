import { strToU8, zipSync } from 'fflate';
import type { ElectronicsPointMm, ElectronicsProjectData } from '@3da/core';
import { computeAllCopperPours } from './copperPourEngine';
import { buildPcb3dComponents } from './pcb3dModel';
import { computeWorldPads, type WorldPad } from './ratsnest';

export type ManufacturingLayerFile = {
  readonly fileName: string;
  readonly kind: 'gerber' | 'excellon';
  readonly label: string;
  readonly content: string;
};

export type GerberParsedResult = {
  readonly formatSpec: string | null;
  readonly unit: 'mm' | 'in' | null;
  readonly apertureCount: number;
  readonly flashCount: number;
  readonly drawCount: number;
  readonly hasEof: boolean;
};

export type ExcellonDrillHit = {
  readonly toolNumber: number;
  readonly diameterMm: number;
  readonly xMm: number;
  readonly yMm: number;
};

export type ExcellonParsedResult = {
  readonly hasHeader: boolean;
  readonly unit: 'mm' | 'in' | null;
  readonly toolCount: number;
  readonly hits: readonly ExcellonDrillHit[];
  readonly hasEof: boolean;
};

const MASK_EXPANSION_MM = 0.075;
const SILK_STROKE_MM = 0.15;
const OUTLINE_STROKE_MM = 0.1;

function fmtGerberCoord(mm: number): string {
  return String(Math.round(mm * 1_000_000));
}

function fmtDia(mm: number): string {
  return mm.toFixed(4);
}

function gerberHeader(layerComment: string): string[] {
  return [`G04 3DAnywhere ${layerComment}*`, '%FSLAX46Y46*%', '%MOMM*%', '%LPD*%'];
}

function apertureKeyForPad(pad: WorldPad, expandMm: number): string {
  const w = fmtDia(pad.wMm + expandMm * 2);
  const h = fmtDia(pad.hMm + expandMm * 2);
  if (pad.shape === 'round') return `C,${w}`;
  if (pad.shape === 'oval') return `O,${w}X${h}`;
  return `R,${w}X${h}`;
}

class ApertureTable {
  private readonly defs = new Map<string, number>();
  private readonly lines: string[] = [];
  private nextCode = 10;

  ensure(spec: string): number {
    const existing = this.defs.get(spec);
    if (existing !== undefined) return existing;
    const code = this.nextCode++;
    this.defs.set(spec, code);
    this.lines.push(`%ADD${String(code)}${spec}*%`);
    return code;
  }

  toLines(): readonly string[] {
    return this.lines;
  }
}

function emitPolyline(out: string[], pts: readonly ElectronicsPointMm[], closed: boolean): void {
  const first = pts[0];
  if (!first || pts.length < 2) return;
  out.push(`X${fmtGerberCoord(first.xMm)}Y${fmtGerberCoord(first.yMm)}D02*`);
  for (let i = 1; i < pts.length; i += 1) {
    const p = pts[i];
    if (p) out.push(`X${fmtGerberCoord(p.xMm)}Y${fmtGerberCoord(p.yMm)}D01*`);
  }
  if (closed) {
    out.push(`X${fmtGerberCoord(first.xMm)}Y${fmtGerberCoord(first.yMm)}D01*`);
  }
}

function buildCopperGerber(
  data: ElectronicsProjectData,
  pads: readonly WorldPad[],
  pours: ReturnType<typeof computeAllCopperPours>,
  layer: 'top' | 'in1' | 'in2' | 'bottom',
  label: string,
): string {
  const apertures = new ApertureTable();
  const body: string[] = [];
  const emitPads = pads.filter((p) => p.kind === 'tht' || (p.kind === 'smd' && layer === p.side));
  for (const pad of emitPads) {
    const code = apertures.ensure(apertureKeyForPad(pad, 0));
    body.push(`D${String(code)}*`);
    body.push(`X${fmtGerberCoord(pad.xMm)}Y${fmtGerberCoord(pad.yMm)}D03*`);
  }
  for (const via of data.pcb2d.vias) {
    const code = apertures.ensure(`C,${fmtDia(via.diameterMm)}`);
    body.push(`D${String(code)}*`);
    body.push(`X${fmtGerberCoord(via.xMm)}Y${fmtGerberCoord(via.yMm)}D03*`);
  }
  for (const tr of data.pcb2d.traces) {
    if (tr.layer !== layer) continue;
    const code = apertures.ensure(`C,${fmtDia(tr.widthMm)}`);
    body.push(`D${String(code)}*`);
    body.push(`X${fmtGerberCoord(tr.x1Mm)}Y${fmtGerberCoord(tr.y1Mm)}D02*`);
    body.push(`X${fmtGerberCoord(tr.x2Mm)}Y${fmtGerberCoord(tr.y2Mm)}D01*`);
  }
  for (const pour of pours) {
    if (pour.layer !== layer) continue;
    for (const poly of pour.polygonsMm) {
      if (poly.length < 3) continue;
      body.push('G36*');
      emitPolyline(body, poly, true);
      body.push('G37*');
    }
  }
  return [...gerberHeader(label), ...apertures.toLines(), ...body, 'M02*'].join('\n');
}

function buildMaskGerber(pads: readonly WorldPad[], side: 'top' | 'bottom', label: string): string {
  const apertures = new ApertureTable();
  const body: string[] = [];
  for (const pad of pads) {
    if (pad.kind === 'npth') continue;
    if (pad.kind === 'smd' && pad.side !== side) continue;
    const code = apertures.ensure(apertureKeyForPad(pad, MASK_EXPANSION_MM));
    body.push(`D${String(code)}*`);
    body.push(`X${fmtGerberCoord(pad.xMm)}Y${fmtGerberCoord(pad.yMm)}D03*`);
  }
  return [...gerberHeader(label), ...apertures.toLines(), ...body, 'M02*'].join('\n');
}

function buildSilkGerber(
  data: ElectronicsProjectData,
  side: 'top' | 'bottom',
  label: string,
): string {
  const apertures = new ApertureTable();
  const code = apertures.ensure(`C,${fmtDia(SILK_STROKE_MM)}`);
  const body: string[] = [`D${String(code)}*`];
  for (const comp of buildPcb3dComponents(data)) {
    if (comp.side !== side) continue;
    const x0 = comp.minMm.x - 0.3;
    const y0 = comp.minMm.y - 0.3;
    const x1 = comp.maxMm.x + 0.3;
    const y1 = comp.maxMm.y + 0.3;
    emitPolyline(
      body,
      [
        { xMm: x0, yMm: y0 },
        { xMm: x1, yMm: y0 },
        { xMm: x1, yMm: y1 },
        { xMm: x0, yMm: y1 },
      ],
      true,
    );
  }
  return [...gerberHeader(label), ...apertures.toLines(), ...body, 'M02*'].join('\n');
}

function buildOutlineGerber(data: ElectronicsProjectData): string {
  const apertures = new ApertureTable();
  const code = apertures.ensure(`C,${fmtDia(OUTLINE_STROKE_MM)}`);
  const body: string[] = [`D${String(code)}*`];
  emitPolyline(body, data.pcb2d.boardOutlineMm, true);
  for (const cut of data.pcb2d.cutouts ?? []) {
    emitPolyline(body, cut.pointsMm, true);
  }
  return [...gerberHeader('Board Outline (gm1)'), ...apertures.toLines(), ...body, 'M02*'].join(
    '\n',
  );
}

function buildExcellonFile(
  label: string,
  holes: readonly { readonly xMm: number; readonly yMm: number; readonly drillMm: number }[],
): string {
  const byDia = new Map<string, { xMm: number; yMm: number; dia: number }[]>();
  for (const h of holes) {
    const key = h.drillMm.toFixed(3);
    const list = byDia.get(key) ?? [];
    list.push({ xMm: h.xMm, yMm: h.yMm, dia: h.drillMm });
    byDia.set(key, list);
  }
  const lines: string[] = [`; 3DAnywhere ${label}`, 'M48', 'METRIC,TZ'];
  const entries = [...byDia.entries()].sort((a, b) => Number(a[0]) - Number(b[0]));
  entries.forEach(([, list], idx) => {
    const dia = list[0]?.dia ?? 0.8;
    lines.push(`T${String(idx + 1)}C${dia.toFixed(3)}`);
  });
  lines.push('%', 'G90', 'G05');
  entries.forEach(([, list], idx) => {
    lines.push(`T${String(idx + 1)}`);
    for (const h of list) {
      lines.push(`X${h.xMm.toFixed(3)}Y${h.yMm.toFixed(3)}`);
    }
  });
  lines.push('M30');
  return lines.join('\n');
}

function collectSplitDrillHoles(data: ElectronicsProjectData, pads: readonly WorldPad[]) {
  const pthHoles = [
    ...pads
      .filter((p) => p.kind === 'tht' && (p.drillMm ?? 0) > 0)
      .map((p) => ({ xMm: p.xMm, yMm: p.yMm, drillMm: p.drillMm ?? 0.8 })),
    ...data.pcb2d.vias.map((v) => ({ xMm: v.xMm, yMm: v.yMm, drillMm: v.drillMm })),
    ...(data.pcb2d.mountingHoles ?? [])
      .filter((h) => h.plated)
      .map((h) => ({ xMm: h.xMm, yMm: h.yMm, drillMm: h.drillMm })),
  ];
  const npthHoles = [
    ...pads
      .filter((p) => p.kind === 'npth' && (p.drillMm ?? 0) > 0)
      .map((p) => ({ xMm: p.xMm, yMm: p.yMm, drillMm: p.drillMm ?? 3.0 })),
    ...(data.pcb2d.mountingHoles ?? [])
      .filter((h) => !h.plated)
      .map((h) => ({ xMm: h.xMm, yMm: h.yMm, drillMm: h.drillMm })),
    ...(data.pcb2d.flipDowels ?? []).map((d) => ({ xMm: d.xMm, yMm: d.yMm, drillMm: d.drillMm })),
  ];
  return { pthHoles, npthHoles };
}

function mfgFile(
  fileName: string,
  kind: 'gerber' | 'excellon',
  label: string,
  content: string,
): ManufacturingLayerFile {
  return { fileName, kind, label, content };
}

/** Generates Gerber RS-274X files and split PTH/NPTH Excellon drill files. */
export function generateGerberAndExcellonFiles(
  data: ElectronicsProjectData,
  baseName = 'board',
): readonly ManufacturingLayerFile[] {
  const b = baseName.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 48) || 'board';
  const pads = computeWorldPads(data);
  const pours = computeAllCopperPours(data, pads);
  const { pthHoles, npthHoles } = collectSplitDrillHoles(data, pads);
  const inner: ManufacturingLayerFile[] =
    data.pcb2d.layerCount === 4
      ? [
          mfgFile(
            `${b}.g2l`,
            'gerber',
            'Inner Copper 1',
            buildCopperGerber(data, pads, pours, 'in1', 'Inner Copper 1 (g2l)'),
          ),
          mfgFile(
            `${b}.g3l`,
            'gerber',
            'Inner Copper 2',
            buildCopperGerber(data, pads, pours, 'in2', 'Inner Copper 2 (g3l)'),
          ),
        ]
      : [];
  return [
    mfgFile(
      `${b}.gtl`,
      'gerber',
      'Top Copper',
      buildCopperGerber(data, pads, pours, 'top', 'Top Copper (gtl)'),
    ),
    mfgFile(
      `${b}.gbl`,
      'gerber',
      'Bottom Copper',
      buildCopperGerber(data, pads, pours, 'bottom', 'Bottom Copper (gbl)'),
    ),
    ...inner,
    mfgFile(
      `${b}.gts`,
      'gerber',
      'Top Solder Mask',
      buildMaskGerber(pads, 'top', 'Top Solder Mask (gts)'),
    ),
    mfgFile(
      `${b}.gbs`,
      'gerber',
      'Bottom Solder Mask',
      buildMaskGerber(pads, 'bottom', 'Bottom Solder Mask (gbs)'),
    ),
    mfgFile(
      `${b}.gto`,
      'gerber',
      'Top Silkscreen',
      buildSilkGerber(data, 'top', 'Top Silkscreen (gto)'),
    ),
    mfgFile(
      `${b}.gbo`,
      'gerber',
      'Bottom Silkscreen',
      buildSilkGerber(data, 'bottom', 'Bottom Silkscreen (gbo)'),
    ),
    mfgFile(`${b}.gm1`, 'gerber', 'Board Outline', buildOutlineGerber(data)),
    mfgFile(
      `${b}-PTH.drl`,
      'excellon',
      'Plated Drills (PTH)',
      buildExcellonFile('Excellon PTH Drill', pthHoles),
    ),
    mfgFile(
      `${b}-NPTH.drl`,
      'excellon',
      'Non-Plated Drills (NPTH)',
      buildExcellonFile('Excellon NPTH Drill', npthHoles),
    ),
  ];
}

/** Packs manufacturing text files into a single `.zip` archive via `fflate`. */
export function packManufacturingZip(files: readonly ManufacturingLayerFile[]): Uint8Array {
  const archive: Record<string, Uint8Array> = {};
  for (const file of files) {
    archive[file.fileName] = strToU8(file.content);
  }
  return zipSync(archive, { level: 6 });
}

/** Parses and summarizes a Gerber RS-274X file for validation and unit tests. */
export function parseGerberFile(text: string): GerberParsedResult {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  let formatSpec: string | null = null;
  let unit: 'mm' | 'in' | null = null;
  let apertureCount = 0;
  let flashCount = 0;
  let drawCount = 0;
  let hasEof = false;
  for (const line of lines) {
    const fs = /^%FS(.+)\*%$/.exec(line);
    if (fs?.[1]) formatSpec = fs[1];
    if (line === '%MOMM*%') unit = 'mm';
    if (line === '%MOIN*%') unit = 'in';
    if (/^%ADD\d+[A-Z],/.test(line)) apertureCount += 1;
    if (/D03\*$/.test(line)) flashCount += 1;
    if (/D01\*$/.test(line)) drawCount += 1;
    if (line === 'M02*') hasEof = true;
  }
  return { formatSpec, unit, apertureCount, flashCount, drawCount, hasEof };
}

/** Parses an Excellon drill file into tool definitions and hole coordinates. */
export function parseExcellonFile(text: string): ExcellonParsedResult {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  let hasHeader = false;
  let unit: 'mm' | 'in' | null = null;
  let hasEof = false;
  let activeTool = 0;
  const tools = new Map<number, number>();
  const hits: ExcellonDrillHit[] = [];
  for (const line of lines) {
    if (line === 'M48') hasHeader = true;
    else if (line.startsWith('METRIC')) unit = 'mm';
    else if (line.startsWith('INCH')) unit = 'in';
    else if (line === 'M30') hasEof = true;
    else {
      const toolDef = /^T(\d+)C([0-9.]+)$/.exec(line);
      if (toolDef?.[1] && toolDef[2]) {
        tools.set(Number(toolDef[1]), Number(toolDef[2]));
        continue;
      }
      const toolSel = /^T(\d+)$/.exec(line);
      if (toolSel?.[1]) {
        activeTool = Number(toolSel[1]);
        continue;
      }
      const coord = /^X(-?[0-9.]+)Y(-?[0-9.]+)$/.exec(line);
      if (coord?.[1] && coord[2]) {
        hits.push({
          toolNumber: activeTool,
          diameterMm: tools.get(activeTool) ?? 0,
          xMm: Number(coord[1]),
          yMm: Number(coord[2]),
        });
      }
    }
  }
  return { hasHeader, unit, toolCount: tools.size, hits, hasEof };
}
