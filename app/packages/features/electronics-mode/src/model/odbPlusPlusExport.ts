import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { ElectronicsPointMm, ElectronicsProjectData, PcbCopperLayer } from '@3da/core';
import { computeWorldPads, type WorldPad } from './ratsnest';

export type OdbFileEntry = {
  readonly path: string;
  readonly content: string;
};

function fmt(mm: number): string {
  return mm.toFixed(4);
}

function buildMatrixText(layerCount: 1 | 2 | 4): string {
  const layers: { name: string; context: string; type: string; polarity: string }[] = [
    { name: 'COMP_+_TOP', context: 'BOARD', type: 'COMPONENT', polarity: 'POSITIVE' },
    { name: 'SILK_TOP', context: 'BOARD', type: 'SILK_SCREEN', polarity: 'POSITIVE' },
    { name: 'MASK_TOP', context: 'BOARD', type: 'SOLDER_MASK', polarity: 'POSITIVE' },
    { name: 'TOP', context: 'BOARD', type: 'SIGNAL', polarity: 'POSITIVE' },
  ];
  if (layerCount === 4) {
    layers.push(
      { name: 'IN1', context: 'BOARD', type: 'SIGNAL', polarity: 'POSITIVE' },
      { name: 'IN2', context: 'BOARD', type: 'SIGNAL', polarity: 'POSITIVE' },
    );
  }
  if (layerCount >= 2) {
    layers.push({ name: 'BOTTOM', context: 'BOARD', type: 'SIGNAL', polarity: 'POSITIVE' });
  }
  layers.push(
    { name: 'MASK_BOT', context: 'BOARD', type: 'SOLDER_MASK', polarity: 'POSITIVE' },
    { name: 'SILK_BOT', context: 'BOARD', type: 'SILK_SCREEN', polarity: 'POSITIVE' },
    { name: 'DRILL', context: 'BOARD', type: 'DRILL', polarity: 'POSITIVE' },
    { name: 'COMP_+_BOT', context: 'BOARD', type: 'COMPONENT', polarity: 'POSITIVE' },
  );
  const lines = ['STEP {', '  COL=1', '  NAME=PCB', '}', ''];
  layers.forEach((l, idx) => {
    lines.push(
      'LAYER {',
      `  ROW=${String(idx + 1)}`,
      `  CONTEXT=${l.context}`,
      `  TYPE=${l.type}`,
      `  NAME=${l.name}`,
      `  POLARITY=${l.polarity}`,
      '}',
      '',
    );
  });
  return lines.join('\n');
}

function buildProfileText(outline: readonly ElectronicsPointMm[]): string {
  const pts =
    outline.length >= 3
      ? outline
      : [
          { xMm: 0, yMm: 0 },
          { xMm: 60, yMm: 0 },
          { xMm: 60, yMm: 40 },
          { xMm: 0, yMm: 40 },
        ];
  const first = pts[0] ?? { xMm: 0, yMm: 0 };
  const lines = ['UNITS=MM', `OB ${fmt(first.xMm)} ${fmt(first.yMm)} I`];
  for (let i = 1; i < pts.length; i += 1) {
    const p = pts[i];
    if (p) lines.push(`OS ${fmt(p.xMm)} ${fmt(p.yMm)}`);
  }
  lines.push(`OS ${fmt(first.xMm)} ${fmt(first.yMm)}`, 'OE');
  return `${lines.join('\n')}\n`;
}

function buildCopperLayerFeatures(
  data: ElectronicsProjectData,
  pads: readonly WorldPad[],
  layer: PcbCopperLayer,
): string {
  const symbols: string[] = [];
  const symIdx = new Map<string, number>();
  const ensureSym = (key: string): number => {
    const prev = symIdx.get(key);
    if (prev !== undefined) return prev;
    const id = symbols.length;
    symbols.push(`$${String(id)} ${key}`);
    symIdx.set(key, id);
    return id;
  };
  const body: string[] = ['# Feature records'];
  for (const pad of pads) {
    const onLayer = pad.kind === 'tht' || pad.side === layer;
    if (!onLayer) continue;
    const key =
      pad.shape === 'round'
        ? `r${fmt(pad.wMm * 1000)}`
        : `rect${fmt(pad.wMm * 1000)}x${fmt(pad.hMm * 1000)}`;
    const id = ensureSym(key);
    body.push(`P ${fmt(pad.xMm)} ${fmt(pad.yMm)} ${String(id)} P 0 0`);
  }
  for (const tr of data.pcb2d.traces) {
    if (tr.layer !== layer) continue;
    const id = ensureSym(`r${fmt(tr.widthMm * 1000)}`);
    body.push(
      `L ${fmt(tr.x1Mm)} ${fmt(tr.y1Mm)} ${fmt(tr.x2Mm)} ${fmt(tr.y2Mm)} ${String(id)} P 0`,
    );
  }
  for (const via of data.pcb2d.vias) {
    const id = ensureSym(`r${fmt(via.diameterMm * 1000)}`);
    body.push(`P ${fmt(via.xMm)} ${fmt(via.yMm)} ${String(id)} P 0 0`);
  }
  return ['UNITS=MM', ...symbols, ...body].join('\n') + '\n';
}

function buildDrillFeatures(data: ElectronicsProjectData, pads: readonly WorldPad[]): string {
  const symbols: string[] = [];
  const symIdx = new Map<string, number>();
  const ensureTool = (drillMm: number): number => {
    const key = `r${fmt(drillMm * 1000)}`;
    const prev = symIdx.get(key);
    if (prev !== undefined) return prev;
    const id = symbols.length;
    symbols.push(`$${String(id)} ${key}`);
    symIdx.set(key, id);
    return id;
  };
  const body: string[] = [];
  for (const via of data.pcb2d.vias) {
    body.push(`P ${fmt(via.xMm)} ${fmt(via.yMm)} ${String(ensureTool(via.drillMm))} P 0 0`);
  }
  for (const pad of pads) {
    if (pad.drillMm && pad.drillMm > 0) {
      body.push(`P ${fmt(pad.xMm)} ${fmt(pad.yMm)} ${String(ensureTool(pad.drillMm))} P 0 0`);
    }
  }
  for (const mh of data.pcb2d.mountingHoles ?? []) {
    body.push(`P ${fmt(mh.xMm)} ${fmt(mh.yMm)} ${String(ensureTool(mh.drillMm))} P 0 0`);
  }
  return ['UNITS=MM', ...symbols, ...body].join('\n') + '\n';
}

function buildComponentsFile(data: ElectronicsProjectData, side: 'top' | 'bottom'): string {
  const lines = ['UNITS=MM', `# Components (${side})`];
  for (const fp of data.pcb2d.footprints) {
    if (fp.side !== side) continue;
    lines.push(
      `CMP 0 ${fmt(fp.xMm)} ${fmt(fp.yMm)} ${String(fp.rotationDeg)} N ${fp.refDes} ${fp.value}`,
      `PRP FOOTPRINT '${fp.footprintId}'`,
    );
  }
  return `${lines.join('\n')}\n`;
}

function buildEdaDataText(data: ElectronicsProjectData): string {
  const lines = ['HDR 3DAnywhere ODB++ EDA data', `LYR ${String(data.pcb2d.layerCount)}`];
  for (const net of data.nets) {
    lines.push(`NET ${net.name}`);
    for (const pin of net.pins) {
      lines.push(`SNT ${pin.refDes} ${pin.pinNumber}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

/** Generates a complete ODB++ v8 directory structure as path/content entries. */
export function generateOdbPlusPlusFiles(
  data: ElectronicsProjectData,
  stem = 'board',
): readonly OdbFileEntry[] {
  const pads = computeWorldPads(data);
  const files: OdbFileEntry[] = [
    {
      path: `${stem}/misc/info`,
      content: `PRODUCTS_MODEL_NAME=${stem}\nUNITS=MM\nODB_VERSION_MAJOR=8\nODB_VERSION_MINOR=1\n`,
    },
    { path: `${stem}/matrix/matrix`, content: buildMatrixText(data.pcb2d.layerCount) },
    {
      path: `${stem}/steps/pcb/stephdr`,
      content: `UNITS=MM\nX_DATUM=0\nY_DATUM=0\nX_ORIGIN=0\nY_ORIGIN=0\n`,
    },
    { path: `${stem}/steps/pcb/profile`, content: buildProfileText(data.pcb2d.boardOutlineMm) },
    { path: `${stem}/steps/pcb/eda/data`, content: buildEdaDataText(data) },
    {
      path: `${stem}/steps/pcb/layers/top/features`,
      content: buildCopperLayerFeatures(data, pads, 'top'),
    },
    { path: `${stem}/steps/pcb/layers/drill/features`, content: buildDrillFeatures(data, pads) },
    {
      path: `${stem}/steps/pcb/layers/comp_+_top/components`,
      content: buildComponentsFile(data, 'top'),
    },
    {
      path: `${stem}/steps/pcb/layers/comp_+_bot/components`,
      content: buildComponentsFile(data, 'bottom'),
    },
  ];
  if (data.pcb2d.layerCount >= 2) {
    files.push({
      path: `${stem}/steps/pcb/layers/bottom/features`,
      content: buildCopperLayerFeatures(data, pads, 'bottom'),
    });
  }
  if (data.pcb2d.layerCount === 4) {
    files.push(
      {
        path: `${stem}/steps/pcb/layers/in1/features`,
        content: buildCopperLayerFeatures(data, pads, 'in1'),
      },
      {
        path: `${stem}/steps/pcb/layers/in2/features`,
        content: buildCopperLayerFeatures(data, pads, 'in2'),
      },
    );
  }
  return files;
}

/** Packs an ODB++ v8 export directory into one `.zip` archive via `fflate`. */
export function packOdbPlusPlusZip(data: ElectronicsProjectData, stem = 'board'): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const f of generateOdbPlusPlusFiles(data, stem)) {
    entries[f.path] = strToU8(f.content);
  }
  return zipSync(entries, { level: 6 });
}

/** Verifies and reads back paths/contents from an ODB++ ZIP archive. */
export function parseOdbPlusPlusZip(bytes: Uint8Array): {
  readonly paths: readonly string[];
  readonly getText: (suffix: string) => string | undefined;
} {
  const unpacked = unzipSync(bytes);
  const paths = Object.keys(unpacked).sort();
  return {
    paths,
    getText: (suffix: string) => {
      const hit = paths.find((p) => p.endsWith(suffix));
      const data = hit ? unpacked[hit] : undefined;
      return data ? strFromU8(data) : undefined;
    },
  };
}
