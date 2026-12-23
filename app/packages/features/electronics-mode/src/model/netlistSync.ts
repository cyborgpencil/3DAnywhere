import type {
  ElectronicsNet,
  ElectronicsNetPinRef,
  ElectronicsProjectData,
  PcbFootprintInstance,
  SchematicSheet,
} from '@3da/core';
import { getLibraryPart, resolvePartActiveSymbol, resolvePartFootprintId } from '../library';
import { isPointOnSegmentInterior, pointKey, roundMm, transformPinWorldMm } from './geometry';

class UnionFind {
  private readonly parent = new Map<string, string>();

  add(key: string): void {
    if (!this.parent.has(key)) this.parent.set(key, key);
  }

  find(key: string): string {
    this.add(key);
    let cur = key;
    while (this.parent.get(cur) !== cur) {
      cur = this.parent.get(cur) ?? cur;
    }
    let step = key;
    while (step !== cur) {
      const next = this.parent.get(step) ?? cur;
      this.parent.set(step, cur);
      step = next;
    }
    return cur;
  }

  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(rb, ra);
  }

  keys(): IterableIterator<string> {
    return this.parent.keys();
  }
}

type JunctionCandidate = { readonly xMm: number; readonly yMm: number; readonly key: string };

function collectAutoJunctions(sheet: SchematicSheet): readonly JunctionCandidate[] {
  const endpointCounts = new Map<string, { xMm: number; yMm: number; count: number }>();
  const bump = (xMm: number, yMm: number): void => {
    const k = pointKey(xMm, yMm);
    const prev = endpointCounts.get(k);
    if (prev) prev.count += 1;
    else endpointCounts.set(k, { xMm: roundMm(xMm), yMm: roundMm(yMm), count: 1 });
  };
  for (const w of sheet.wires) {
    bump(w.x1Mm, w.y1Mm);
    bump(w.x2Mm, w.y2Mm);
  }

  const out = new Map<string, JunctionCandidate>();
  for (const [key, info] of endpointCounts.entries()) {
    if (info.count >= 3) {
      out.set(key, { xMm: info.xMm, yMm: info.yMm, key });
    }
    for (const w of sheet.wires) {
      if (isPointOnSegmentInterior(info.xMm, info.yMm, w)) {
        out.set(key, { xMm: info.xMm, yMm: info.yMm, key });
        break;
      }
    }
  }
  return [...out.values()];
}

function sheetPointKey(sheetId: string, xMm: number, yMm: number): string {
  return `${sheetId}|${pointKey(xMm, yMm)}`;
}

function connectSheetElements(
  sheet: SchematicSheet,
  uf: UnionFind,
  pinMap: Map<string, ElectronicsNetPinRef[]>,
): void {
  const junctions = collectAutoJunctions(sheet);
  for (const w of sheet.wires) {
    const k1 = sheetPointKey(sheet.id, w.x1Mm, w.y1Mm);
    const k2 = sheetPointKey(sheet.id, w.x2Mm, w.y2Mm);
    uf.union(k1, k2);
    for (const j of junctions) {
      if (isPointOnSegmentInterior(j.xMm, j.yMm, w)) uf.union(k1, `${sheet.id}|${j.key}`);
    }
  }
  for (const part of sheet.parts) {
    const lib = getLibraryPart(part.libraryPartId);
    if (!lib) continue;
    const sym = resolvePartActiveSymbol(part, lib);
    for (const pin of sym.pins) {
      const pt = transformPinWorldMm(part, pin);
      const k = sheetPointKey(sheet.id, pt.xMm, pt.yMm);
      uf.add(k);
      if (part.powerSymbol || lib.powerSymbol) continue;
      const list = pinMap.get(k) ?? [];
      list.push({
        partId: part.deviceGroupId ?? part.id,
        refDes: part.refDes,
        pinNumber: pin.number,
        pinName: pin.name,
      });
      pinMap.set(k, list);
    }
  }
  for (const lbl of sheet.netLabels) {
    uf.add(sheetPointKey(sheet.id, lbl.xMm, lbl.yMm));
  }
  for (const port of sheet.ports ?? []) {
    uf.add(sheetPointKey(sheet.id, port.xMm, port.yMm));
  }
  for (const mod of sheet.modules ?? []) {
    for (const mp of mod.ports) {
      uf.add(sheetPointKey(sheet.id, mod.xMm + mp.relXMm, mod.yMm + mp.relYMm));
    }
  }
}

function linkHierarchicalPorts(data: ElectronicsProjectData, uf: UnionFind): void {
  const sheetById = new Map(data.sheets.map((s) => [s.id, s]));
  for (const sheet of data.sheets) {
    for (const mod of sheet.modules ?? []) {
      const target = sheetById.get(mod.targetSheetId);
      if (!target?.ports) continue;
      for (const mp of mod.ports) {
        const subPort = target.ports.find((p) => p.name === mp.name);
        if (!subPort) continue;
        uf.union(
          sheetPointKey(sheet.id, mod.xMm + mp.relXMm, mod.yMm + mp.relYMm),
          sheetPointKey(target.id, subPort.xMm, subPort.yMm),
        );
      }
    }
  }
}

function computeNamedRoots(data: ElectronicsProjectData, uf: UnionFind): Map<string, string> {
  const namesByRoot = new Map<string, Set<string>>();
  const addName = (k: string, name: string): void => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const root = uf.find(k);
    const set = namesByRoot.get(root) ?? new Set<string>();
    set.add(trimmed);
    namesByRoot.set(root, set);
  };
  for (const sheet of data.sheets) {
    for (const part of sheet.parts) {
      const lib = getLibraryPart(part.libraryPartId);
      const netName = part.netOverride ?? lib?.netOverride;
      if ((part.powerSymbol || lib?.powerSymbol) && netName && lib?.pins[0]) {
        const pt = transformPinWorldMm(part, lib.pins[0]);
        addName(sheetPointKey(sheet.id, pt.xMm, pt.yMm), netName);
      }
    }
    for (const lbl of sheet.netLabels) {
      addName(sheetPointKey(sheet.id, lbl.xMm, lbl.yMm), lbl.name);
    }
    for (const port of sheet.ports ?? []) {
      addName(sheetPointKey(sheet.id, port.xMm, port.yMm), port.name);
    }
  }
  const byName = new Map<string, string>();
  for (const [root, names] of namesByRoot.entries()) {
    for (const name of names) {
      const prev = byName.get(name);
      if (prev) uf.union(prev, root);
      else byName.set(name, root);
    }
  }
  const rootToName = new Map<string, string>();
  for (const [name, root] of byName.entries()) {
    const canonical = uf.find(root);
    if (!rootToName.has(canonical)) rootToName.set(canonical, name);
  }
  return rootToName;
}

function syncFootprints(data: ElectronicsProjectData): readonly PcbFootprintInstance[] {
  const existingByPartId = new Map<string, PcbFootprintInstance>(
    data.pcb2d.footprints.map((fp) => [fp.partId, fp]),
  );
  const seenDeviceIds = new Set<string>();
  const occupied = new Set(
    data.pcb2d.footprints.map(
      (fp) => `${String(Math.round(fp.xMm))},${String(Math.round(fp.yMm))}`,
    ),
  );
  const next: PcbFootprintInstance[] = [];
  let autoIdx = 0;
  const nextFreeSlot = (): { readonly xMm: number; readonly yMm: number } => {
    for (;;) {
      const col = autoIdx % 4;
      const row = Math.floor(autoIdx / 4);
      autoIdx += 1;
      const xMm = roundMm(12 + col * 12);
      const yMm = roundMm(12 + row * 10);
      const key = `${String(Math.round(xMm))},${String(Math.round(yMm))}`;
      if (!occupied.has(key)) {
        occupied.add(key);
        return { xMm, yMm };
      }
    }
  };
  for (const sheet of data.sheets) {
    for (const part of sheet.parts) {
      const lib = getLibraryPart(part.libraryPartId);
      if (part.powerSymbol || lib?.powerSymbol || !lib?.footprintId) continue;
      const deviceId = part.deviceGroupId ?? part.id;
      if (seenDeviceIds.has(deviceId)) continue;
      seenDeviceIds.add(deviceId);
      const footprintId = resolvePartFootprintId(part, lib);
      const existing = existingByPartId.get(deviceId);
      if (existing) {
        next.push({
          ...existing,
          refDes: part.refDes,
          value: part.value,
          footprintId,
        });
      } else {
        const slot = nextFreeSlot();
        next.push({
          id: `fp-${deviceId}`,
          partId: deviceId,
          refDes: part.refDes,
          value: part.value,
          footprintId,
          xMm: slot.xMm,
          yMm: slot.yMm,
          rotationDeg: 0,
          side: 'top',
          locked: false,
        });
      }
    }
  }
  return next;
}

function isPowerNetName(name: string): boolean {
  return /^(gnd|vcc|vdd|vss|vbus|\+\d)/i.test(name.trim());
}

function buildNetsFromUnionFind(
  data: ElectronicsProjectData,
  uf: UnionFind,
  pinMap: Map<string, ElectronicsNetPinRef[]>,
  rootToName: Map<string, string>,
): { readonly nets: readonly ElectronicsNet[]; readonly rootToNetId: Map<string, string> } {
  const prevIdByName = new Map(data.nets.map((n) => [n.name, n.id]));
  const rootPins = new Map<string, ElectronicsNetPinRef[]>();
  const rootPoints = new Map<string, Set<string>>();
  for (const key of uf.keys()) {
    const r = uf.find(key);
    const pts = rootPoints.get(r) ?? new Set<string>();
    pts.add(key);
    rootPoints.set(r, pts);
    const pins = pinMap.get(key);
    if (pins) {
      const list = rootPins.get(r) ?? [];
      list.push(...pins);
      rootPins.set(r, list);
    }
  }
  let autoCounter = 1;
  const rootToNetId = new Map<string, string>();
  const nets: ElectronicsNet[] = [];
  const usedIds = new Set<string>();
  for (const root of [...rootPoints.keys()].sort()) {
    const pins = rootPins.get(root) ?? [];
    const explicitName = rootToName.get(root);
    const hasWire = [...(rootPoints.get(root) ?? [])].some((pt) =>
      data.sheets.some((s) =>
        s.wires.some(
          (w) =>
            sheetPointKey(s.id, w.x1Mm, w.y1Mm) === pt ||
            sheetPointKey(s.id, w.x2Mm, w.y2Mm) === pt,
        ),
      ),
    );
    if (!explicitName && pins.length < 2 && !hasWire) continue;
    const name = explicitName ?? `Net$${String(autoCounter++)}`;
    let netId = prevIdByName.get(name) ?? `net-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    if (usedIds.has(netId)) netId = `${netId}-${String(autoCounter++)}`;
    usedIds.add(netId);
    rootToNetId.set(root, netId);
    const power = isPowerNetName(name);
    nets.push({
      id: netId,
      name,
      classId: power ? 'nc-power' : 'nc-default',
      isPower: power,
      pins,
    });
  }
  return { nets, rootToNetId };
}

/**
 * Rebuilds auto-junctions, canonical unified nets (preserving existing net UUIDs where names
 * match), wire/label net IDs, and synced 2D PCB footprints from schematic sheets.
 */
export function recomputeUnifiedModel(data: ElectronicsProjectData): ElectronicsProjectData {
  const uf = new UnionFind();
  const pinMap = new Map<string, ElectronicsNetPinRef[]>();
  for (const sheet of data.sheets) connectSheetElements(sheet, uf, pinMap);
  linkHierarchicalPorts(data, uf);
  const rootToName = computeNamedRoots(data, uf);
  const { nets, rootToNetId } = buildNetsFromUnionFind(data, uf, pinMap, rootToName);
  const netIdForPoint = (sheetId: string, xMm: number, yMm: number): string =>
    rootToNetId.get(uf.find(sheetPointKey(sheetId, xMm, yMm))) ?? 'net-unassigned';
  const sheets = data.sheets.map((sheet): SchematicSheet => ({
    ...sheet,
    wires: sheet.wires.map((w) => ({ ...w, netId: netIdForPoint(sheet.id, w.x1Mm, w.y1Mm) })),
    junctions: collectAutoJunctions(sheet).map((j) => ({
      id: `j-${j.key}`,
      netId: netIdForPoint(sheet.id, j.xMm, j.yMm),
      xMm: j.xMm,
      yMm: j.yMm,
      auto: true,
    })),
    netLabels: sheet.netLabels.map((lbl) => ({
      ...lbl,
      netId: netIdForPoint(sheet.id, lbl.xMm, lbl.yMm),
    })),
    ...(sheet.ports
      ? {
          ports: sheet.ports.map((p) => ({ ...p, netId: netIdForPoint(sheet.id, p.xMm, p.yMm) })),
        }
      : {}),
    ...(sheet.modules
      ? {
          modules: sheet.modules.map((m) => ({
            ...m,
            ports: m.ports.map((mp) => ({
              ...mp,
              netId: netIdForPoint(sheet.id, m.xMm + mp.relXMm, m.yMm + mp.relYMm),
            })),
          })),
        }
      : {}),
  }));
  return { ...data, sheets, nets, pcb2d: { ...data.pcb2d, footprints: syncFootprints(data) } };
}
