import type {
  ElectronicsNet,
  ElectronicsNetClass,
  ElectronicsPcb2D,
  ElectronicsPcb3D,
  ElectronicsProjectData,
  SchematicPartInstance,
  SchematicSheet,
} from './electronicsTypes';
import type { ProjectDocument } from './types';

export const ELECTRONICS_MAX_SHEETS = 32;
export const ELECTRONICS_MAX_PARTS_PER_SHEET = 512;
export const ELECTRONICS_MAX_WIRES_PER_SHEET = 2048;
export const ELECTRONICS_MAX_NETS = 1024;
export const ELECTRONICS_MAX_TRACES = 8192;
export const ELECTRONICS_MAX_VIAS = 4096;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_UNITS = new Set(['mm', 'mil', 'in']);
const VALID_ROTATIONS = new Set([0, 90, 180, 270]);
const VALID_LAYERS = new Set(['top', 'bottom', 'in1', 'in2']);
const VALID_DRC_PRESETS = new Set(['fab-standard', 'shop-cnc']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function assertSafeId(value: unknown, label: string): void {
  if (
    typeof value !== 'string' ||
    value.trim().length === 0 ||
    value.length > 128 ||
    FORBIDDEN_KEYS.has(value)
  ) {
    throw new Error(`${label} has an invalid id.`);
  }
}

function assertFinite(value: unknown, label: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number.`);
  }
}

function assertPositiveFinite(value: unknown, label: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} must be a positive finite number.`);
  }
}

function assertRotation(value: unknown, label: string): void {
  if (typeof value !== 'number' || !VALID_ROTATIONS.has(value)) {
    throw new Error(`${label} must be 0, 90, 180, or 270 degrees.`);
  }
}

function assertArrayCap(value: unknown, max: number, label: string): void {
  if (!Array.isArray(value) || value.length > max) {
    throw new Error(`${label} must be an array with at most ${String(max)} entries.`);
  }
}

function validatePart(part: SchematicPartInstance): void {
  assertSafeId(part.id, 'Schematic part');
  if (typeof part.libraryPartId !== 'string' || part.libraryPartId.trim().length === 0) {
    throw new Error('Schematic part has an invalid libraryPartId.');
  }
  if (typeof part.refDes !== 'string' || part.refDes.length > 64) {
    throw new Error('Schematic part has an invalid refDes.');
  }
  if (typeof part.value !== 'string' || part.value.length > 128) {
    throw new Error('Schematic part has an invalid value.');
  }
  if (typeof part.mpn !== 'string' || part.mpn.length > 128) {
    throw new Error('Schematic part has an invalid MPN.');
  }
  assertFinite(part.xMm, 'Schematic part xMm');
  assertFinite(part.yMm, 'Schematic part yMm');
  assertRotation(part.rotationDeg, 'Schematic part rotationDeg');
  if (typeof part.mirrored !== 'boolean') {
    throw new Error('Schematic part mirrored flag must be a boolean.');
  }
}

function validateSheet(sheet: SchematicSheet): void {
  assertSafeId(sheet.id, 'Schematic sheet');
  if (typeof sheet.name !== 'string' || sheet.name.trim().length === 0 || sheet.name.length > 120) {
    throw new Error('Schematic sheet has an invalid name.');
  }
  if (!Number.isInteger(sheet.index) || sheet.index < 0) {
    throw new Error('Schematic sheet index must be a non-negative integer.');
  }
  assertPositiveFinite(sheet.widthMm, 'Schematic sheet widthMm');
  assertPositiveFinite(sheet.heightMm, 'Schematic sheet heightMm');

  assertArrayCap(sheet.parts, ELECTRONICS_MAX_PARTS_PER_SHEET, 'Schematic parts');
  for (const part of sheet.parts) validatePart(part);

  assertArrayCap(sheet.wires, ELECTRONICS_MAX_WIRES_PER_SHEET, 'Schematic wires');
  for (const wire of sheet.wires) {
    assertSafeId(wire.id, 'Schematic wire');
    assertSafeId(wire.netId, 'Schematic wire netId');
    assertFinite(wire.x1Mm, 'Schematic wire x1Mm');
    assertFinite(wire.y1Mm, 'Schematic wire y1Mm');
    assertFinite(wire.x2Mm, 'Schematic wire x2Mm');
    assertFinite(wire.y2Mm, 'Schematic wire y2Mm');
  }

  assertArrayCap(sheet.junctions, ELECTRONICS_MAX_WIRES_PER_SHEET, 'Schematic junctions');
  for (const j of sheet.junctions) {
    assertSafeId(j.id, 'Schematic junction');
    assertSafeId(j.netId, 'Schematic junction netId');
    assertFinite(j.xMm, 'Schematic junction xMm');
    assertFinite(j.yMm, 'Schematic junction yMm');
    if (typeof j.auto !== 'boolean') throw new Error('Schematic junction auto must be boolean.');
  }

  assertArrayCap(sheet.netLabels, ELECTRONICS_MAX_WIRES_PER_SHEET, 'Schematic netLabels');
  for (const lbl of sheet.netLabels) {
    assertSafeId(lbl.id, 'Schematic net label');
    assertSafeId(lbl.netId, 'Schematic net label netId');
    if (typeof lbl.name !== 'string' || lbl.name.trim().length === 0 || lbl.name.length > 64) {
      throw new Error('Schematic net label has an invalid name.');
    }
    assertFinite(lbl.xMm, 'Schematic net label xMm');
    assertFinite(lbl.yMm, 'Schematic net label yMm');
    assertRotation(lbl.rotationDeg, 'Schematic net label rotationDeg');
  }

  assertArrayCap(sheet.noConnects, ELECTRONICS_MAX_WIRES_PER_SHEET, 'Schematic noConnects');
  for (const nc of sheet.noConnects) {
    assertSafeId(nc.id, 'Schematic No-Connect');
    assertFinite(nc.xMm, 'Schematic No-Connect xMm');
    assertFinite(nc.yMm, 'Schematic No-Connect yMm');
  }
}

function validateNetClass(nc: ElectronicsNetClass): void {
  assertSafeId(nc.id, 'Net class');
  if (typeof nc.name !== 'string' || nc.name.trim().length === 0 || nc.name.length > 64) {
    throw new Error('Net class has an invalid name.');
  }
  assertPositiveFinite(nc.traceWidthMm, 'Net class traceWidthMm');
  assertPositiveFinite(nc.clearanceMm, 'Net class clearanceMm');
  assertPositiveFinite(nc.viaDrillMm, 'Net class viaDrillMm');
  assertPositiveFinite(nc.viaDiameterMm, 'Net class viaDiameterMm');
  if (typeof nc.color !== 'string' || !HEX_COLOR_RE.test(nc.color)) {
    throw new Error('Net class color must be a hex colour.');
  }
}

function validateNet(net: ElectronicsNet): void {
  assertSafeId(net.id, 'Net');
  if (typeof net.name !== 'string' || net.name.trim().length === 0 || net.name.length > 64) {
    throw new Error('Net has an invalid name.');
  }
  assertSafeId(net.classId, 'Net classId');
  if (typeof net.isPower !== 'boolean') throw new Error('Net isPower must be boolean.');
  assertArrayCap(net.pins, ELECTRONICS_MAX_WIRES_PER_SHEET, 'Net pins');
  for (const pin of net.pins) {
    assertSafeId(pin.partId, 'Net pin partId');
    if (typeof pin.refDes !== 'string' || typeof pin.pinNumber !== 'string') {
      throw new Error('Net pin reference fields must be strings.');
    }
  }
}

function validatePcb2d(pcb: ElectronicsPcb2D): void {
  assertArrayCap(pcb.boardOutlineMm, 256, 'PCB boardOutlineMm');
  for (const pt of pcb.boardOutlineMm) {
    assertFinite(pt.xMm, 'PCB outline xMm');
    assertFinite(pt.yMm, 'PCB outline yMm');
  }
  const layerCount: unknown = pcb.layerCount;
  if (layerCount !== 1 && layerCount !== 2 && layerCount !== 4) {
    throw new Error('PCB layerCount must be 1, 2, or 4.');
  }
  if (!VALID_DRC_PRESETS.has(pcb.drcPreset)) {
    throw new Error('PCB drcPreset is invalid.');
  }
  assertArrayCap(pcb.footprints, ELECTRONICS_MAX_PARTS_PER_SHEET * 4, 'PCB footprints');
  for (const fp of pcb.footprints) {
    assertSafeId(fp.id, 'PCB footprint');
    assertSafeId(fp.partId, 'PCB footprint partId');
    assertFinite(fp.xMm, 'PCB footprint xMm');
    assertFinite(fp.yMm, 'PCB footprint yMm');
    assertRotation(fp.rotationDeg, 'PCB footprint rotationDeg');
    const side: unknown = fp.side;
    if (side !== 'top' && side !== 'bottom') {
      throw new Error('PCB footprint side must be top or bottom.');
    }
  }
  assertArrayCap(pcb.traces, ELECTRONICS_MAX_TRACES, 'PCB traces');
  for (const tr of pcb.traces) {
    assertSafeId(tr.id, 'PCB trace');
    assertSafeId(tr.netId, 'PCB trace netId');
    if (!VALID_LAYERS.has(tr.layer)) throw new Error('PCB trace layer is invalid.');
    assertPositiveFinite(tr.widthMm, 'PCB trace widthMm');
    assertFinite(tr.x1Mm, 'PCB trace x1Mm');
    assertFinite(tr.y1Mm, 'PCB trace y1Mm');
    assertFinite(tr.x2Mm, 'PCB trace x2Mm');
    assertFinite(tr.y2Mm, 'PCB trace y2Mm');
  }
  assertArrayCap(pcb.vias, ELECTRONICS_MAX_VIAS, 'PCB vias');
  for (const via of pcb.vias) {
    assertSafeId(via.id, 'PCB via');
    assertSafeId(via.netId, 'PCB via netId');
    assertFinite(via.xMm, 'PCB via xMm');
    assertFinite(via.yMm, 'PCB via yMm');
    assertPositiveFinite(via.drillMm, 'PCB via drillMm');
    assertPositiveFinite(via.diameterMm, 'PCB via diameterMm');
  }
}

function validatePcb3d(pcb3d: ElectronicsPcb3D): void {
  assertPositiveFinite(pcb3d.thicknessMm, 'PCB 3D thicknessMm');
  if (!HEX_COLOR_RE.test(pcb3d.solderMaskColor)) {
    throw new Error('PCB 3D solderMaskColor must be a hex colour.');
  }
  if (!HEX_COLOR_RE.test(pcb3d.silkscreenColor)) {
    throw new Error('PCB 3D silkscreenColor must be a hex colour.');
  }
  assertArrayCap(pcb3d.linkedEnclosureBodyIds, 64, 'PCB 3D linkedEnclosureBodyIds');
}

/** Validates the full Schema 18 `ProjectDocument.electronics` payload; throws on invalid data. */
export function assertValidElectronicsData(data: ElectronicsProjectData): void {
  const raw: unknown = data;
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('Electronics data must be an object.');
  }
  const version: unknown = data.version;
  if (version !== 1) {
    throw new Error('Electronics data version must be 1.');
  }
  if (!VALID_UNITS.has(data.units)) {
    throw new Error('Electronics units must be mm, mil, or in.');
  }
  assertPositiveFinite(data.gridMm, 'Electronics gridMm');
  assertSafeId(data.activeSheetId, 'Electronics activeSheetId');
  assertArrayCap(data.sheets, ELECTRONICS_MAX_SHEETS, 'Electronics sheets');
  if (data.sheets.length === 0) {
    throw new Error('Electronics data must include at least one schematic sheet.');
  }
  for (const sheet of data.sheets) validateSheet(sheet);
  if (!data.sheets.some((s) => s.id === data.activeSheetId)) {
    throw new Error('Electronics activeSheetId must match one of the schematic sheets.');
  }
  assertArrayCap(data.netClasses, 64, 'Electronics netClasses');
  for (const nc of data.netClasses) validateNetClass(nc);
  assertArrayCap(data.nets, ELECTRONICS_MAX_NETS, 'Electronics nets');
  for (const net of data.nets) validateNet(net);
  validatePcb2d(data.pcb2d);
  validatePcb3d(data.pcb3d);
}

/** Validates optional Schema 18 `electronics` data on a project document. */
export function validateDocumentElectronicsData(doc: ProjectDocument): void {
  if (doc.electronics === undefined) return;
  assertValidElectronicsData(doc.electronics);
}
