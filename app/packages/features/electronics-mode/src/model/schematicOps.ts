import type {
  ElectronicsProjectData,
  ElectronicsRotationDeg,
  ElectronicsUnits,
  SchematicNetLabel,
  SchematicNoConnect,
  SchematicPartInstance,
  SchematicSheet,
  SchematicWire,
} from '@3da/core';
import { getLibraryPart } from '../library';
import { rotate90Deg, roundMm } from './geometry';
import { recomputeUnifiedModel } from './netlistSync';
import { snapToGrid } from './units';

export type SchematicSelection = {
  readonly partIds: readonly string[];
  readonly wireIds: readonly string[];
  readonly labelIds: readonly string[];
  readonly noConnectIds: readonly string[];
};

export const EMPTY_SELECTION: SchematicSelection = {
  partIds: [],
  wireIds: [],
  labelIds: [],
  noConnectIds: [],
};

export type SchematicClipboard = {
  readonly parts: readonly SchematicPartInstance[];
  readonly wires: readonly SchematicWire[];
  readonly netLabels: readonly SchematicNetLabel[];
  readonly noConnects: readonly SchematicNoConnect[];
};

function makeLocalId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function getActiveSheet(data: ElectronicsProjectData): SchematicSheet {
  const match = data.sheets.find((s) => s.id === data.activeSheetId) ?? data.sheets[0];
  if (!match) {
    throw new Error('Electronics data has no active schematic sheet.');
  }
  return match;
}

function updateActiveSheet(
  data: ElectronicsProjectData,
  updater: (sheet: SchematicSheet) => SchematicSheet,
): ElectronicsProjectData {
  const nextSheets = data.sheets.map((s) => (s.id === data.activeSheetId ? updater(s) : s));
  return recomputeUnifiedModel({ ...data, sheets: nextSheets });
}

/** Allocates the next available reference designator (e.g. `R1`, `R2`, `#PWR01`). */
export function nextRefDes(data: ElectronicsProjectData, prefix: string): string {
  const used = new Set<string>();
  for (const sheet of data.sheets) {
    for (const part of sheet.parts) used.add(part.refDes);
  }
  const isPower = prefix === '#PWR';
  for (let i = 1; i <= 9999; i += 1) {
    const candidate = isPower ? `#PWR${String(i).padStart(2, '0')}` : `${prefix}${String(i)}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${prefix}X`;
}

/** Places one starter library part onto the active sheet snapped to grid. */
export function placePartOnSheet(
  data: ElectronicsProjectData,
  libraryPartId: string,
  xMm: number,
  yMm: number,
  rotationDeg: ElectronicsRotationDeg = 0,
): { readonly data: ElectronicsProjectData; readonly partId: string } | null {
  const lib = getLibraryPart(libraryPartId);
  if (!lib) return null;
  const partId = makeLocalId('part');
  const firstGate = lib.gates && lib.gates.length > 0 ? lib.gates[0] : undefined;
  const instance: SchematicPartInstance = {
    id: partId,
    libraryPartId: lib.id,
    refDes: nextRefDes(data, lib.refPrefix),
    value: lib.defaultValue,
    mpn: '',
    xMm: snapToGrid(xMm, data.gridMm),
    yMm: snapToGrid(yMm, data.gridMm),
    rotationDeg,
    mirrored: false,
    ...(lib.powerSymbol ? { powerSymbol: true } : {}),
    ...(lib.netOverride ? { netOverride: lib.netOverride } : {}),
    ...(firstGate ? { gateId: firstGate.id, deviceGroupId: `dev-${partId}` } : {}),
  };
  const next = updateActiveSheet(data, (sheet) => ({
    ...sheet,
    parts: [...sheet.parts, instance],
  }));
  return { data: next, partId };
}

/** Moves all selected schematic items by `(dxMm, dyMm)` snapped to the sheet grid. */
export function moveSelectedItems(
  data: ElectronicsProjectData,
  selection: SchematicSelection,
  dxMm: number,
  dyMm: number,
): ElectronicsProjectData {
  const partSet = new Set(selection.partIds);
  const wireSet = new Set(selection.wireIds);
  const lblSet = new Set(selection.labelIds);
  const ncSet = new Set(selection.noConnectIds);
  return updateActiveSheet(data, (sheet) => ({
    ...sheet,
    parts: sheet.parts.map((p) =>
      partSet.has(p.id) ? { ...p, xMm: roundMm(p.xMm + dxMm), yMm: roundMm(p.yMm + dyMm) } : p,
    ),
    wires: sheet.wires.map((w) =>
      wireSet.has(w.id)
        ? {
            ...w,
            x1Mm: roundMm(w.x1Mm + dxMm),
            y1Mm: roundMm(w.y1Mm + dyMm),
            x2Mm: roundMm(w.x2Mm + dxMm),
            y2Mm: roundMm(w.y2Mm + dyMm),
          }
        : w,
    ),
    netLabels: sheet.netLabels.map((l) =>
      lblSet.has(l.id) ? { ...l, xMm: roundMm(l.xMm + dxMm), yMm: roundMm(l.yMm + dyMm) } : l,
    ),
    noConnects: sheet.noConnects.map((nc) =>
      ncSet.has(nc.id) ? { ...nc, xMm: roundMm(nc.xMm + dxMm), yMm: roundMm(nc.yMm + dyMm) } : nc,
    ),
  }));
}

/** Rotates all selected parts by +90 degrees. */
export function rotateSelectedParts(
  data: ElectronicsProjectData,
  partIds: readonly string[],
): ElectronicsProjectData {
  const set = new Set(partIds);
  if (set.size === 0) return data;
  return updateActiveSheet(data, (sheet) => ({
    ...sheet,
    parts: sheet.parts.map((p) =>
      set.has(p.id) ? { ...p, rotationDeg: rotate90Deg(p.rotationDeg) } : p,
    ),
  }));
}

/** Horizontally mirrors all selected parts. */
export function mirrorSelectedParts(
  data: ElectronicsProjectData,
  partIds: readonly string[],
): ElectronicsProjectData {
  const set = new Set(partIds);
  if (set.size === 0) return data;
  return updateActiveSheet(data, (sheet) => ({
    ...sheet,
    parts: sheet.parts.map((p) => (set.has(p.id) ? { ...p, mirrored: !p.mirrored } : p)),
  }));
}

/** Deletes all selected parts, wires, net labels, and No-Connect flags. */
export function deleteSelectedItems(
  data: ElectronicsProjectData,
  selection: SchematicSelection,
): ElectronicsProjectData {
  const partSet = new Set(selection.partIds);
  const wireSet = new Set(selection.wireIds);
  const lblSet = new Set(selection.labelIds);
  const ncSet = new Set(selection.noConnectIds);
  return updateActiveSheet(data, (sheet) => ({
    ...sheet,
    parts: sheet.parts.filter((p) => !partSet.has(p.id)),
    wires: sheet.wires.filter((w) => !wireSet.has(w.id)),
    netLabels: sheet.netLabels.filter((l) => !lblSet.has(l.id)),
    noConnects: sheet.noConnects.filter((nc) => !ncSet.has(nc.id)),
  }));
}

/** Copies the selected schematic elements into an in-memory clipboard snapshot. */
export function copySelectedItems(
  data: ElectronicsProjectData,
  selection: SchematicSelection,
): SchematicClipboard {
  const sheet = getActiveSheet(data);
  const partSet = new Set(selection.partIds);
  const wireSet = new Set(selection.wireIds);
  const lblSet = new Set(selection.labelIds);
  const ncSet = new Set(selection.noConnectIds);
  return {
    parts: sheet.parts.filter((p) => partSet.has(p.id)),
    wires: sheet.wires.filter((w) => wireSet.has(w.id)),
    netLabels: sheet.netLabels.filter((l) => lblSet.has(l.id)),
    noConnects: sheet.noConnects.filter((nc) => ncSet.has(nc.id)),
  };
}

/** Pastes clipboard elements offset by one grid step (or custom offset) with fresh IDs & RefDes. */
export function pasteClipboardItems(
  data: ElectronicsProjectData,
  clipboard: SchematicClipboard,
  offsetMm = 5.08,
): { readonly data: ElectronicsProjectData; readonly selection: SchematicSelection } {
  let working = data;
  const newPartIds: string[] = [];
  const addedParts: SchematicPartInstance[] = [];
  for (const part of clipboard.parts) {
    const lib = getLibraryPart(part.libraryPartId);
    const id = makeLocalId('part');
    newPartIds.push(id);
    const refDes = nextRefDes(
      {
        ...working,
        sheets: working.sheets.map((s) =>
          s.id === working.activeSheetId ? { ...s, parts: [...s.parts, ...addedParts] } : s,
        ),
      },
      lib?.refPrefix ?? 'U',
    );
    addedParts.push({
      ...part,
      id,
      refDes,
      xMm: roundMm(part.xMm + offsetMm),
      yMm: roundMm(part.yMm + offsetMm),
    });
  }
  const addedWires: SchematicWire[] = clipboard.wires.map((w) => ({
    ...w,
    id: makeLocalId('wire'),
    x1Mm: roundMm(w.x1Mm + offsetMm),
    y1Mm: roundMm(w.y1Mm + offsetMm),
    x2Mm: roundMm(w.x2Mm + offsetMm),
    y2Mm: roundMm(w.y2Mm + offsetMm),
  }));
  const addedLabels: SchematicNetLabel[] = clipboard.netLabels.map((l) => ({
    ...l,
    id: makeLocalId('lbl'),
    xMm: roundMm(l.xMm + offsetMm),
    yMm: roundMm(l.yMm + offsetMm),
  }));
  const addedNcs: SchematicNoConnect[] = clipboard.noConnects.map((nc) => ({
    ...nc,
    id: makeLocalId('nc'),
    xMm: roundMm(nc.xMm + offsetMm),
    yMm: roundMm(nc.yMm + offsetMm),
  }));
  working = updateActiveSheet(working, (sheet) => ({
    ...sheet,
    parts: [...sheet.parts, ...addedParts],
    wires: [...sheet.wires, ...addedWires],
    netLabels: [...sheet.netLabels, ...addedLabels],
    noConnects: [...sheet.noConnects, ...addedNcs],
  }));
  return {
    data: working,
    selection: {
      partIds: newPartIds,
      wireIds: addedWires.map((w) => w.id),
      labelIds: addedLabels.map((l) => l.id),
      noConnectIds: addedNcs.map((n) => n.id),
    },
  };
}

/** Appends one or more wire segments to the active sheet and recomputes junctions & nets. */
export function addWireSegments(
  data: ElectronicsProjectData,
  segments: readonly {
    readonly x1Mm: number;
    readonly y1Mm: number;
    readonly x2Mm: number;
    readonly y2Mm: number;
  }[],
): ElectronicsProjectData {
  if (segments.length === 0) return data;
  const added: SchematicWire[] = segments.map((s) => ({
    id: makeLocalId('wire'),
    netId: 'net-unassigned',
    x1Mm: roundMm(s.x1Mm),
    y1Mm: roundMm(s.y1Mm),
    x2Mm: roundMm(s.x2Mm),
    y2Mm: roundMm(s.y2Mm),
  }));
  return updateActiveSheet(data, (sheet) => ({
    ...sheet,
    wires: [...sheet.wires, ...added],
  }));
}

/** Places a net label on the active sheet and recomputes unified nets. */
export function addNetLabel(
  data: ElectronicsProjectData,
  name: string,
  xMm: number,
  yMm: number,
): ElectronicsProjectData {
  const clean = name.trim();
  if (!clean) return data;
  const label: SchematicNetLabel = {
    id: makeLocalId('lbl'),
    netId: 'net-unassigned',
    name: clean,
    xMm: snapToGrid(xMm, data.gridMm),
    yMm: snapToGrid(yMm, data.gridMm),
    rotationDeg: 0,
  };
  return updateActiveSheet(data, (sheet) => ({
    ...sheet,
    netLabels: [...sheet.netLabels, label],
  }));
}

/** Places a No-Connect (`X`) flag snapped to grid (or exact pin point). */
export function addNoConnect(
  data: ElectronicsProjectData,
  xMm: number,
  yMm: number,
): ElectronicsProjectData {
  const nc: SchematicNoConnect = {
    id: makeLocalId('nc'),
    xMm: roundMm(xMm),
    yMm: roundMm(yMm),
  };
  return updateActiveSheet(data, (sheet) => ({
    ...sheet,
    noConnects: [...sheet.noConnects, nc],
  }));
}

/** Updates editable fields (`refDes`, `value`, `mpn`) on one schematic part instance. */
export function updatePartFields(
  data: ElectronicsProjectData,
  partId: string,
  patch: Partial<Pick<SchematicPartInstance, 'refDes' | 'value' | 'mpn'>>,
): ElectronicsProjectData {
  return updateActiveSheet(data, (sheet) => ({
    ...sheet,
    parts: sheet.parts.map((p) => (p.id === partId ? { ...p, ...patch } : p)),
  }));
}

/** Updates schematic display units and/or grid spacing. */
export function setUnitsAndGrid(
  data: ElectronicsProjectData,
  patch: { readonly units?: ElectronicsUnits; readonly gridMm?: number },
): ElectronicsProjectData {
  return {
    ...data,
    ...(patch.units ? { units: patch.units } : {}),
    ...(patch.gridMm && patch.gridMm > 0 ? { gridMm: patch.gridMm } : {}),
  };
}
