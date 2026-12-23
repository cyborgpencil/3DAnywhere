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
  SchematicNetLabel,
  SchematicPartInstance,
  SchematicWire,
} from '@3da/core';
import { roundMm } from './geometry';

export type EagleImportResult = {
  readonly data: ElectronicsProjectData;
  readonly importedParts: readonly CustomElectronicsPart[];
  readonly importedNets: number;
  readonly importedFootprints: number;
  readonly summary: string;
};

type XmlNode = {
  readonly tag: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly children: readonly XmlNode[];
};

const ATTR_RE = /([a-zA-Z_:][\w:.-]*)\s*=\s*"([^"]*)"/g;
const TAG_RE =
  /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<!DOCTYPE[^>]*>|<\/?([a-zA-Z_:][\w:.-]*)([^>]*?)(\/?)>/g;

function parseAttrs(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  ATTR_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ATTR_RE.exec(raw)) !== null) {
    if (m[1]) out[m[1]] = m[2] ?? '';
  }
  return out;
}

/** Minimal pure-JS XML tokenizer/tree builder for EAGLE / Fusion Electronics files. */
export function parseSimpleXml(xml: string): XmlNode {
  const root: { tag: string; attrs: Record<string, string>; children: XmlNode[] } = {
    tag: '__root__',
    attrs: {},
    children: [],
  };
  const stack: { tag: string; attrs: Record<string, string>; children: XmlNode[] }[] = [root];
  TAG_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TAG_RE.exec(xml)) !== null) {
    const full = m[0];
    const tag = m[1];
    if (!tag) continue;
    const isClose = full.startsWith('</');
    const isSelf = m[3] === '/';
    if (isClose) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const node = { tag, attrs: parseAttrs(m[2] ?? ''), children: [] as XmlNode[] };
    const top = stack[stack.length - 1];
    top?.children.push(node);
    if (!isSelf) stack.push(node);
  }
  return root.children[0] ?? root;
}

function findChildren(node: XmlNode, tag: string): readonly XmlNode[] {
  return node.children.filter((c) => c.tag === tag);
}

function findFirst(node: XmlNode, tag: string): XmlNode | undefined {
  return node.children.find((c) => c.tag === tag);
}

function num(attrs: Readonly<Record<string, string>>, key: string, fallback = 0): number {
  const v = Number.parseFloat(attrs[key] ?? '');
  return Number.isFinite(v) ? v : fallback;
}

function parseEagleRot(raw: string | undefined): ElectronicsRotationDeg {
  if (!raw) return 0;
  const deg = Number.parseInt(raw.replace(/^[SMR]+/i, ''), 10);
  if (!Number.isFinite(deg)) return 0;
  const norm = ((deg % 360) + 360) % 360;
  if (norm >= 45 && norm < 135) return 90;
  if (norm >= 135 && norm < 225) return 180;
  if (norm >= 225 && norm < 315) return 270;
  return 0;
}

function eagleLayerTo3da(layerNum: string | undefined): PcbCopperLayer {
  if (layerNum === '16') return 'bottom';
  if (layerNum === '2') return 'in1';
  if (layerNum === '15') return 'in2';
  return 'top';
}

function resolveEagleLibrariesContainer(node: XmlNode): XmlNode | undefined {
  const drawing = findFirst(node, 'drawing') ?? node;
  const direct = findFirst(node, 'libraries');
  if (direct) return direct;
  const brd = findFirst(drawing, 'board');
  if (brd) return findFirst(brd, 'libraries');
  const sch = findFirst(drawing, 'schematic');
  return sch ? findFirst(sch, 'libraries') : undefined;
}

function parseEaglePackages(lib: XmlNode): Map<string, readonly CustomFootprintPad[]> {
  const pkgNode = findFirst(lib, 'packages');
  const pkgs = new Map<string, readonly CustomFootprintPad[]>();
  for (const pkg of pkgNode ? findChildren(pkgNode, 'package') : []) {
    const pads: CustomFootprintPad[] = [];
    for (const smd of findChildren(pkg, 'smd')) {
      pads.push({
        number: smd.attrs.name ?? String(pads.length + 1),
        xMm: roundMm(num(smd.attrs, 'x')),
        yMm: roundMm(-num(smd.attrs, 'y')),
        wMm: roundMm(Math.max(0.15, num(smd.attrs, 'dx', 1))),
        hMm: roundMm(Math.max(0.15, num(smd.attrs, 'dy', 1))),
        kind: 'smd',
        shape: 'rect',
      });
    }
    for (const p of findChildren(pkg, 'pad')) {
      const drill = Math.max(0.2, num(p.attrs, 'drill', 0.8));
      const dia = Math.max(drill + 0.3, num(p.attrs, 'diameter', drill + 0.6));
      pads.push({
        number: p.attrs.name ?? String(pads.length + 1),
        xMm: roundMm(num(p.attrs, 'x')),
        yMm: roundMm(-num(p.attrs, 'y')),
        wMm: roundMm(dia),
        hMm: roundMm(dia),
        kind: 'tht',
        drillMm: roundMm(drill),
        shape: 'round',
      });
    }
    pkgs.set(pkg.attrs.name ?? 'PKG', pads);
  }
  return pkgs;
}

function parseEagleDevicesFromLib(
  libName: string,
  dsContainer: XmlNode | undefined,
  syms: Map<string, { pins: CustomSymbolPin[]; graphics: CustomSymbolGraphic[] }>,
  pkgs: Map<string, readonly CustomFootprintPad[]>,
): readonly CustomElectronicsPart[] {
  const parts: CustomElectronicsPart[] = [];
  if (dsContainer) {
    for (const ds of findChildren(dsContainer, 'deviceset')) {
      const dsName = ds.attrs.name ?? 'PART';
      const firstGate = findFirst(findFirst(ds, 'gates') ?? ds, 'gate');
      const symData = syms.get(firstGate?.attrs.symbol ?? '') ?? { pins: [], graphics: [] };
      const firstDev = findFirst(findFirst(ds, 'devices') ?? ds, 'device');
      const pkgName = firstDev?.attrs.package ?? dsName;
      const pads = pkgs.get(pkgName) ?? [];
      const pinToPadMap: Record<string, string> = {};
      const connects = findFirst(firstDev ?? ds, 'connects');
      for (const c of connects ? findChildren(connects, 'connect') : []) {
        const matchedPin = symData.pins.find((sp) => sp.name === c.attrs.pin);
        if (matchedPin && c.attrs.pad) pinToPadMap[matchedPin.number] = c.attrs.pad;
      }
      parts.push({
        id: `eagle-${libName}-${dsName}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
        name: `${dsName} (${libName})`,
        category: ds.attrs.prefix === 'R' || ds.attrs.prefix === 'C' ? 'passives' : 'ics',
        refPrefix: ds.attrs.prefix ?? 'U',
        defaultValue: dsName,
        footprintId: pkgName,
        description: `Imported from EAGLE/Fusion library ${libName}`,
        keywords: ['eagle', libName.toLowerCase(), dsName.toLowerCase()],
        pins: symData.pins,
        graphics:
          symData.graphics.length > 0
            ? symData.graphics
            : [{ kind: 'rect', xMm: -5, yMm: -5, wMm: 10, hMm: 10 }],
        bodyWidthMm: 10,
        bodyHeightMm: 10,
        footprintPads: pads,
        primitive3d: { shape: 'box', wMm: 5, dMm: 5, hMm: 1.8, colorHex: '#2f363d' },
        pinToPadMap: Object.keys(pinToPadMap).length > 0 ? pinToPadMap : undefined,
        source: 'eagle',
        version: 1,
      });
    }
    return parts;
  }
  for (const [pkgName, pads] of pkgs.entries()) {
    parts.push({
      id: `eagle-${libName}-${pkgName}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
      name: `${pkgName} (${libName})`,
      category: 'ics',
      refPrefix: 'U',
      defaultValue: pkgName,
      footprintId: pkgName,
      description: `Imported EAGLE/Fusion footprint ${pkgName}`,
      keywords: ['eagle', pkgName.toLowerCase()],
      pins: pads.slice(0, 64).map((p, i) => ({
        number: p.number,
        name: `P${p.number}`,
        xMm: i % 2 === 0 ? -7.62 : 7.62,
        yMm: roundMm(Math.floor(i / 2) * 2.54),
        direction: 'passive',
      })),
      graphics: [{ kind: 'rect', xMm: -5.08, yMm: -2.54, wMm: 10.16, hMm: 10.16 }],
      bodyWidthMm: 10.16,
      bodyHeightMm: 10.16,
      footprintPads: pads,
      primitive3d: { shape: 'box', wMm: 5, dMm: 5, hMm: 1.8, colorHex: '#2f363d' },
      source: 'eagle',
      version: 1,
    });
  }
  return parts;
}

function extractEagleLibraries(node: XmlNode): readonly CustomElectronicsPart[] {
  const container = resolveEagleLibrariesContainer(node);
  if (!container) return [];
  const parts: CustomElectronicsPart[] = [];
  for (const lib of findChildren(container, 'library')) {
    const libName = lib.attrs.name ?? 'eagle';
    const pkgs = parseEaglePackages(lib);
    const symNode = findFirst(lib, 'symbols');
    const syms = new Map<string, { pins: CustomSymbolPin[]; graphics: CustomSymbolGraphic[] }>();
    for (const sym of symNode ? findChildren(symNode, 'symbol') : []) {
      const pins: CustomSymbolPin[] = findChildren(sym, 'pin').map((p, idx) => ({
        number: String(idx + 1),
        name: p.attrs.name ?? `P${String(idx + 1)}`,
        xMm: roundMm(num(p.attrs, 'x')),
        yMm: roundMm(-num(p.attrs, 'y')),
        direction: 'passive',
      }));
      const graphics: CustomSymbolGraphic[] = findChildren(sym, 'wire').map((w) => ({
        kind: 'line',
        x1Mm: roundMm(num(w.attrs, 'x1')),
        y1Mm: roundMm(-num(w.attrs, 'y1')),
        x2Mm: roundMm(num(w.attrs, 'x2')),
        y2Mm: roundMm(-num(w.attrs, 'y2')),
      }));
      syms.set(sym.attrs.name ?? 'SYM', { pins, graphics });
    }
    parts.push(...parseEagleDevicesFromLib(libName, findFirst(lib, 'devicesets'), syms, pkgs));
  }
  return parts;
}

function extractEagleSchNets(netsNode: XmlNode | undefined) {
  const wires: SchematicWire[] = [];
  const netLabels: SchematicNetLabel[] = [];
  let netCount = 0;
  for (const net of netsNode ? findChildren(netsNode, 'net') : []) {
    netCount += 1;
    const netName = net.attrs.name ?? `N$${String(netCount)}`;
    const netId = `net-eagle-${netName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    for (const seg of findChildren(net, 'segment')) {
      for (const w of findChildren(seg, 'wire')) {
        wires.push({
          id: `ew-${String(wires.length + 1)}`,
          netId,
          x1Mm: roundMm(num(w.attrs, 'x1')),
          y1Mm: roundMm(Math.max(10, 120 - num(w.attrs, 'y1'))),
          x2Mm: roundMm(num(w.attrs, 'x2')),
          y2Mm: roundMm(Math.max(10, 120 - num(w.attrs, 'y2'))),
        });
      }
      for (const lbl of findChildren(seg, 'label')) {
        netLabels.push({
          id: `el-${String(netLabels.length + 1)}`,
          netId,
          name: netName,
          xMm: roundMm(num(lbl.attrs, 'x')),
          yMm: roundMm(Math.max(10, 120 - num(lbl.attrs, 'y'))),
          rotationDeg: parseEagleRot(lbl.attrs.rot),
        });
      }
    }
  }
  return { wires, netLabels, netCount };
}

/** Imports an Autodesk EAGLE / Fusion Electronics `.sch` XML schematic into `ElectronicsProjectData`. */
export function importEagleSch(xml: string, base: ElectronicsProjectData): EagleImportResult {
  const root = parseSimpleXml(xml);
  const sch = findFirst(findFirst(root, 'drawing') ?? root, 'schematic') ?? root;
  const importedParts = extractEagleLibraries(root);
  const partMeta = new Map<string, { value: string; libId: string }>();
  for (const p of findFirst(sch, 'parts')
    ? findChildren(findFirst(sch, 'parts') ?? sch, 'part')
    : []) {
    const name = p.attrs.name ?? 'U1';
    const libName = p.attrs.library ?? 'eagle';
    const ds = p.attrs.deviceset ?? 'PART';
    partMeta.set(name, {
      value: p.attrs.value ?? ds,
      libId: `eagle-${libName}-${ds}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
    });
  }
  const sheetNode = findFirst(findFirst(sch, 'sheets') ?? sch, 'sheet');
  const instancesNode = findFirst(sheetNode ?? sch, 'instances');
  const schParts: SchematicPartInstance[] = (
    instancesNode ? findChildren(instancesNode, 'instance') : []
  ).map((inst, idx) => {
    const refDes = inst.attrs.part ?? 'U1';
    const meta = partMeta.get(refDes);
    return {
      id: `ep-${refDes}-${String(idx + 1)}`,
      libraryPartId: meta?.libId ?? 'custom-unknown',
      refDes,
      value: meta?.value ?? refDes,
      mpn: '',
      xMm: roundMm(num(inst.attrs, 'x', 20)),
      yMm: roundMm(Math.max(10, 120 - num(inst.attrs, 'y', 20))),
      rotationDeg: parseEagleRot(inst.attrs.rot),
      mirrored: (inst.attrs.rot ?? '').includes('M'),
    };
  });
  const { wires, netLabels, netCount } = extractEagleSchNets(findFirst(sheetNode ?? sch, 'nets'));
  const nextSheets = base.sheets.map((s, idx) =>
    idx === 0
      ? {
          ...s,
          parts: [...s.parts, ...schParts],
          wires: [...s.wires, ...wires],
          netLabels: [...s.netLabels, ...netLabels],
        }
      : s,
  );
  return {
    data: {
      ...base,
      sheets: nextSheets,
      customLibrary: [...(base.customLibrary ?? []), ...importedParts],
    },
    importedParts,
    importedNets: netCount,
    importedFootprints: 0,
    summary: `EAGLE .sch: ${String(importedParts.length)} lib part(s), ${String(schParts.length)} instance(s), ${String(netCount)} net(s)`,
  };
}

function extractEagleSignals(signals: XmlNode | undefined) {
  const traces: PcbTraceSegment[] = [];
  const vias: PcbVia[] = [];
  let netCount = 0;
  for (const sig of signals ? findChildren(signals, 'signal') : []) {
    netCount += 1;
    const netId = `net-eagle-${(sig.attrs.name ?? String(netCount)).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    for (const w of findChildren(sig, 'wire')) {
      traces.push({
        id: `et-${String(traces.length + 1)}`,
        netId,
        layer: eagleLayerTo3da(w.attrs.layer),
        widthMm: roundMm(Math.max(0.15, num(w.attrs, 'width', 0.25))),
        x1Mm: roundMm(num(w.attrs, 'x1')),
        y1Mm: roundMm(num(w.attrs, 'y1')),
        x2Mm: roundMm(num(w.attrs, 'x2')),
        y2Mm: roundMm(num(w.attrs, 'y2')),
      });
    }
    for (const v of findChildren(sig, 'via')) {
      const drill = roundMm(Math.max(0.15, num(v.attrs, 'drill', 0.3)));
      vias.push({
        id: `ev-${String(vias.length + 1)}`,
        netId,
        xMm: roundMm(num(v.attrs, 'x')),
        yMm: roundMm(num(v.attrs, 'y')),
        drillMm: drill,
        diameterMm: roundMm(Math.max(drill + 0.3, drill * 2)),
      });
    }
  }
  return { traces, vias, netCount };
}

/** Imports an Autodesk EAGLE / Fusion Electronics `.brd` XML board into `ElectronicsProjectData`. */
export function importEagleBrd(xml: string, base: ElectronicsProjectData): EagleImportResult {
  const root = parseSimpleXml(xml);
  const brd = findFirst(findFirst(root, 'drawing') ?? root, 'board') ?? root;
  const importedParts = extractEagleLibraries(root);
  const plain = findFirst(brd, 'plain');
  const outlinePts: ElectronicsPointMm[] = (plain ? findChildren(plain, 'wire') : [])
    .filter((w) => w.attrs.layer === '20')
    .map((w) => ({
      xMm: roundMm(num(w.attrs, 'x1')),
      yMm: roundMm(Math.max(0, 40 - num(w.attrs, 'y1'))),
    }));
  const elems = findFirst(brd, 'elements');
  const footprints: PcbFootprintInstance[] = (elems ? findChildren(elems, 'element') : []).map(
    (el, idx) => {
      const refDes = el.attrs.name ?? `U${String(idx + 1)}`;
      return {
        id: `efp-${refDes}-${String(idx + 1)}`,
        partId: `ep-${refDes}`,
        refDes,
        value: el.attrs.value ?? el.attrs.package ?? refDes,
        footprintId: el.attrs.package ?? 'PKG',
        xMm: roundMm(num(el.attrs, 'x', 15)),
        yMm: roundMm(num(el.attrs, 'y', 15)),
        rotationDeg: parseEagleRot(el.attrs.rot),
        side: (el.attrs.rot ?? '').includes('M') ? 'bottom' : 'top',
        locked: false,
      };
    },
  );
  const { traces, vias, netCount } = extractEagleSignals(findFirst(brd, 'signals'));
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
    importedNets: netCount,
    importedFootprints: footprints.length,
    summary: `EAGLE .brd: ${String(footprints.length)} fp(s), ${String(traces.length)} trace(s), ${String(vias.length)} via(s), ${String(importedParts.length)} lib part(s)`,
  };
}
