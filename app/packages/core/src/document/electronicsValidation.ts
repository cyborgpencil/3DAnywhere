import type {
  ElectronicsAssemblyVariant,
  ElectronicsAttributeSet,
  ElectronicsNet,
  ElectronicsNetClass,
  ElectronicsPcb2D,
  ElectronicsPcb3D,
  ElectronicsProjectData,
  PcbCopperPour,
  PcbCutout,
  PcbKeepoutZone,
  PcbMountingHole,
  SchematicBus,
  SchematicPartInstance,
  SchematicSheet,
  SchematicTitleBlock,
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
const VALID_PAPER_SIZES = new Set(['A4', 'A3', 'Letter']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function assertSafeStringMap(map: unknown, label: string, maxEntries = 64): void {
  if (typeof map !== 'object' || map === null || Array.isArray(map)) {
    throw new Error(`${label} must be a plain record.`);
  }
  const entries = Object.entries(map as Record<string, unknown>);
  if (entries.length > maxEntries) {
    throw new Error(`${label} has too many entries (max ${String(maxEntries)}).`);
  }
  for (const [k, v] of entries) {
    if (k.trim().length === 0 || k.length > 64 || FORBIDDEN_KEYS.has(k)) {
      throw new Error(`${label} has an invalid key.`);
    }
    if (typeof v !== 'string' || v.length > 256) {
      throw new Error(`${label} values must be strings (max 256 chars).`);
    }
  }
}

function validateTitleBlock(tb: SchematicTitleBlock): void {
  if (typeof tb.title !== 'string' || tb.title.length > 120) {
    throw new Error('Title block title is invalid.');
  }
  if (typeof tb.revision !== 'string' || tb.revision.length > 32) {
    throw new Error('Title block revision is invalid.');
  }
  if (typeof tb.author !== 'string' || tb.author.length > 80) {
    throw new Error('Title block author is invalid.');
  }
  if (typeof tb.date !== 'string' || tb.date.length > 32) {
    throw new Error('Title block date is invalid.');
  }
  if (typeof tb.frameVisible !== 'boolean') {
    throw new Error('Title block frameVisible must be a boolean.');
  }
  if (!VALID_PAPER_SIZES.has(tb.paperSize)) {
    throw new Error('Title block paperSize must be A4, A3, or Letter.');
  }
}

function validateBus(bus: SchematicBus): void {
  assertSafeId(bus.id, 'Schematic bus');
  if (typeof bus.name !== 'string' || bus.name.trim().length === 0 || bus.name.length > 80) {
    throw new Error('Schematic bus has an invalid name.');
  }
  assertFinite(bus.x1Mm, 'Schematic bus x1Mm');
  assertFinite(bus.y1Mm, 'Schematic bus y1Mm');
  assertFinite(bus.x2Mm, 'Schematic bus x2Mm');
  assertFinite(bus.y2Mm, 'Schematic bus y2Mm');
}

function validateAttributeSet(set: ElectronicsAttributeSet): void {
  assertSafeId(set.id, 'Attribute set');
  if (typeof set.name !== 'string' || set.name.trim().length === 0 || set.name.length > 64) {
    throw new Error('Attribute set has an invalid name.');
  }
  assertSafeStringMap(set.attributes, 'Attribute set attributes');
}

function validateVariant(variant: ElectronicsAssemblyVariant): void {
  assertSafeId(variant.id, 'Assembly variant');
  if (
    typeof variant.name !== 'string' ||
    variant.name.trim().length === 0 ||
    variant.name.length > 64
  ) {
    throw new Error('Assembly variant has an invalid name.');
  }
  const raw: unknown = variant.overrides;
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('Assembly variant overrides must be a plain record.');
  }
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > ELECTRONICS_MAX_PARTS_PER_SHEET * 4) {
    throw new Error('Assembly variant has too many part overrides.');
  }
  for (const [k, ov] of entries) {
    assertSafeId(k, 'Assembly variant override key');
    if (typeof ov !== 'object' || ov === null || Array.isArray(ov)) {
      throw new Error('Assembly variant override must be an object.');
    }
    const rec = ov as Record<string, unknown>;
    if (rec.dnp !== undefined && typeof rec.dnp !== 'boolean') {
      throw new Error('Assembly variant dnp override must be a boolean.');
    }
    if (rec.value !== undefined && (typeof rec.value !== 'string' || rec.value.length > 128)) {
      throw new Error('Assembly variant value override is invalid.');
    }
    if (rec.mpn !== undefined && (typeof rec.mpn !== 'string' || rec.mpn.length > 128)) {
      throw new Error('Assembly variant MPN override is invalid.');
    }
    if (rec.attributes !== undefined) {
      assertSafeStringMap(rec.attributes, 'Assembly variant attributes');
    }
  }
}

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
  if (part.attributes !== undefined) {
    assertSafeStringMap(part.attributes, 'Schematic part attributes');
  }
  if (part.gateId !== undefined) assertSafeId(part.gateId, 'Schematic part gateId');
  if (part.deviceGroupId !== undefined) {
    assertSafeId(part.deviceGroupId, 'Schematic part deviceGroupId');
  }
  if (part.pinSwaps !== undefined) {
    assertSafeStringMap(part.pinSwaps, 'Schematic part pinSwaps', 128);
  }
  if (part.packageVariant !== undefined && part.packageVariant.length > 64) {
    throw new Error('Schematic part packageVariant is invalid.');
  }
  if (part.dnp !== undefined && typeof part.dnp !== 'boolean') {
    throw new Error('Schematic part dnp flag must be a boolean.');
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
  if (sheet.titleBlock !== undefined) validateTitleBlock(sheet.titleBlock);
  if (sheet.buses !== undefined) {
    assertArrayCap(sheet.buses, ELECTRONICS_MAX_WIRES_PER_SHEET, 'Schematic buses');
    for (const bus of sheet.buses) validateBus(bus);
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

function validatePcbCutout(cutout: PcbCutout): void {
  assertSafeId(cutout.id, 'PCB cutout');
  if (
    typeof cutout.name !== 'string' ||
    cutout.name.trim().length === 0 ||
    cutout.name.length > 64
  ) {
    throw new Error('PCB cutout has an invalid name.');
  }
  assertArrayCap(cutout.pointsMm, 128, 'PCB cutout pointsMm');
  for (const pt of cutout.pointsMm) {
    assertFinite(pt.xMm, 'PCB cutout xMm');
    assertFinite(pt.yMm, 'PCB cutout yMm');
  }
}

function validatePcbMountingHole(hole: PcbMountingHole): void {
  assertSafeId(hole.id, 'PCB mounting hole');
  if (typeof hole.name !== 'string' || hole.name.length > 64) {
    throw new Error('PCB mounting hole has an invalid name.');
  }
  assertFinite(hole.xMm, 'PCB mounting hole xMm');
  assertFinite(hole.yMm, 'PCB mounting hole yMm');
  assertPositiveFinite(hole.drillMm, 'PCB mounting hole drillMm');
  if (hole.padDiameterMm !== undefined) {
    assertPositiveFinite(hole.padDiameterMm, 'PCB mounting hole padDiameterMm');
  }
  if (typeof hole.plated !== 'boolean') {
    throw new Error('PCB mounting hole plated must be a boolean.');
  }
  if (typeof hole.locked !== 'boolean') {
    throw new Error('PCB mounting hole locked must be a boolean.');
  }
}

const VALID_KEEPOUT_LAYERS = new Set(['top', 'in1', 'in2', 'bottom', 'all']);
const VALID_KEEPOUT_KINDS = new Set(['copper', 'via', 'placement']);

function validatePcbPour(pour: PcbCopperPour): void {
  assertSafeId(pour.id, 'PCB copper pour');
  if (typeof pour.name !== 'string' || pour.name.trim().length === 0 || pour.name.length > 64) {
    throw new Error('PCB copper pour has an invalid name.');
  }
  assertSafeId(pour.netId, 'PCB copper pour netId');
  if (!VALID_LAYERS.has(pour.layer)) throw new Error('PCB copper pour layer is invalid.');
  assertArrayCap(pour.outlineMm, 128, 'PCB copper pour outlineMm');
  if (pour.outlineMm.length < 3) {
    throw new Error('PCB copper pour outlineMm requires at least 3 points.');
  }
  for (const pt of pour.outlineMm) {
    assertFinite(pt.xMm, 'PCB pour xMm');
    assertFinite(pt.yMm, 'PCB pour yMm');
  }
  const fill: unknown = pour.fillStyle;
  if (fill !== 'solid' && fill !== 'hatched') {
    throw new Error('PCB copper pour fillStyle must be solid or hatched.');
  }
  assertPositiveFinite(pour.isolateMm, 'PCB copper pour isolateMm');
  if (pour.hatchSpacingMm !== undefined) {
    assertPositiveFinite(pour.hatchSpacingMm, 'PCB copper pour hatchSpacingMm');
  }
  if (pour.thermalSpokeWidthMm !== undefined) {
    assertPositiveFinite(pour.thermalSpokeWidthMm, 'PCB copper pour thermalSpokeWidthMm');
  }
  if (typeof pour.thermalRelief !== 'boolean' || typeof pour.removeOrphans !== 'boolean') {
    throw new Error('PCB copper pour boolean flags are invalid.');
  }
  if (!Number.isInteger(pour.rank) || pour.rank < 1 || pour.rank > 6) {
    throw new Error('PCB copper pour rank must be an integer between 1 and 6.');
  }
}

function validatePcbKeepout(zone: PcbKeepoutZone): void {
  assertSafeId(zone.id, 'PCB keepout');
  if (typeof zone.name !== 'string' || zone.name.trim().length === 0 || zone.name.length > 64) {
    throw new Error('PCB keepout has an invalid name.');
  }
  if (!VALID_KEEPOUT_LAYERS.has(zone.layer)) throw new Error('PCB keepout layer is invalid.');
  if (!VALID_KEEPOUT_KINDS.has(zone.kind)) throw new Error('PCB keepout kind is invalid.');
  assertArrayCap(zone.pointsMm, 128, 'PCB keepout pointsMm');
  if (zone.pointsMm.length < 3) {
    throw new Error('PCB keepout pointsMm requires at least 3 points.');
  }
  for (const pt of zone.pointsMm) {
    assertFinite(pt.xMm, 'PCB keepout xMm');
    assertFinite(pt.yMm, 'PCB keepout yMm');
  }
}

function validatePcb2dPhase4(pcb: ElectronicsPcb2D): void {
  if (pcb.pours !== undefined) {
    assertArrayCap(pcb.pours, 64, 'PCB pours');
    for (const pour of pcb.pours) validatePcbPour(pour);
  }
  if (pcb.keepouts !== undefined) {
    assertArrayCap(pcb.keepouts, 64, 'PCB keepouts');
    for (const zone of pcb.keepouts) validatePcbKeepout(zone);
  }
  if (pcb.teardropsEnabled !== undefined && typeof pcb.teardropsEnabled !== 'boolean') {
    throw new Error('PCB teardropsEnabled must be a boolean.');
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
  if (pcb.cutouts !== undefined) {
    assertArrayCap(pcb.cutouts, 64, 'PCB cutouts');
    for (const cutout of pcb.cutouts) validatePcbCutout(cutout);
  }
  if (pcb.mountingHoles !== undefined) {
    assertArrayCap(pcb.mountingHoles, 128, 'PCB mountingHoles');
    for (const hole of pcb.mountingHoles) validatePcbMountingHole(hole);
  }
  if (pcb.silkscreenVisible !== undefined && typeof pcb.silkscreenVisible !== 'boolean') {
    throw new Error('PCB silkscreenVisible must be a boolean.');
  }
  if (pcb.copperWeightOz !== undefined) {
    const oz: unknown = pcb.copperWeightOz;
    if (oz !== 0.5 && oz !== 1 && oz !== 2) {
      throw new Error('PCB copperWeightOz must be 0.5, 1, or 2.');
    }
  }
  validatePcb2dPhase4(pcb);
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
  if (data.attributeSets !== undefined) {
    assertArrayCap(data.attributeSets, 64, 'Electronics attributeSets');
    for (const set of data.attributeSets) validateAttributeSet(set);
  }
  if (data.variants !== undefined) {
    assertArrayCap(data.variants, 32, 'Electronics variants');
    for (const variant of data.variants) validateVariant(variant);
  }
  if (data.activeVariantId !== undefined) {
    assertSafeId(data.activeVariantId, 'Electronics activeVariantId');
  }
}

/** Validates optional Schema 18 `electronics` data on a project document. */
export function validateDocumentElectronicsData(doc: ProjectDocument): void {
  if (doc.electronics === undefined) return;
  assertValidElectronicsData(doc.electronics);
}
