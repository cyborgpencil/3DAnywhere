import type {
  CustomElectronicsPart,
  CustomFootprintModel3D,
  CustomFootprintPad,
  CustomPackageVariant,
  CustomPart3DPrimitive,
  CustomSymbolPin,
  ElectronicsSimulationConfig,
  SchematicModuleInstance,
  SchematicPort,
} from './electronicsLibraryTypes';

const VALID_CATEGORIES = new Set([
  'passives',
  'connectors',
  'discretes',
  'ics',
  'power',
  'mechanical',
]);
const VALID_SHAPES = new Set(['box', 'cylinder', 'disc', 'connector', 'module']);
const VALID_PAD_KINDS = new Set(['smd', 'tht', 'npth']);
const VALID_PORT_DIRS = new Set(['input', 'output', 'bidirectional', 'power']);
const VALID_PIN_DIRS = new Set([
  'passive',
  'input',
  'output',
  'bidirectional',
  'power_in',
  'power_out',
  'open_collector',
  'nc',
]);
const VALID_SOURCES = new Set(['user', 'ipc', 'eagle', 'kicad', 'json']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export type LibraryValidationHelpers = {
  readonly assertSafeId: (value: unknown, label: string) => void;
  readonly assertFinite: (value: unknown, label: string) => void;
  readonly assertPositiveFinite: (value: unknown, label: string) => void;
  readonly assertArrayCap: (value: unknown, max: number, label: string) => void;
  readonly assertSafeStringMap: (value: unknown, label: string, maxEntries?: number) => void;
};

/** Validates an imported per-footprint STEP/GLB 3D model metadata record. */
export function validateFootprintModel3d(
  model: CustomFootprintModel3D,
  h: LibraryValidationHelpers,
): void {
  h.assertSafeId(model.modelId, '3D model modelId');
  if (
    typeof model.fileName !== 'string' ||
    model.fileName.trim().length === 0 ||
    model.fileName.length > 160
  ) {
    throw new Error('3D model fileName is invalid.');
  }
  const fmt: unknown = model.format;
  if (fmt !== 'step' && fmt !== 'glb') {
    throw new Error('3D model format must be step or glb.');
  }
  h.assertFinite(model.offsetMm.xMm, '3D model offset xMm');
  h.assertFinite(model.offsetMm.yMm, '3D model offset yMm');
  h.assertFinite(model.offsetMm.zMm, '3D model offset zMm');
  h.assertFinite(model.rotationDeg.x, '3D model rotation x');
  h.assertFinite(model.rotationDeg.y, '3D model rotation y');
  h.assertFinite(model.rotationDeg.z, '3D model rotation z');
  h.assertPositiveFinite(model.scale, '3D model scale');
  h.assertPositiveFinite(model.boundsMm.wMm, '3D model bounds wMm');
  h.assertPositiveFinite(model.boundsMm.dMm, '3D model bounds dMm');
  h.assertPositiveFinite(model.boundsMm.hMm, '3D model bounds hMm');
  if (!Number.isInteger(model.triangleCount) || model.triangleCount < 0) {
    throw new Error('3D model triangleCount must be a non-negative integer.');
  }
  if (model.colorHex !== undefined && !HEX_COLOR_RE.test(model.colorHex)) {
    throw new Error('3D model colorHex must be a hex colour.');
  }
}

function validatePrimitive3d(prim: CustomPart3DPrimitive, h: LibraryValidationHelpers): void {
  if (!VALID_SHAPES.has(prim.shape)) throw new Error('Custom part 3D shape is invalid.');
  h.assertPositiveFinite(prim.wMm, 'Custom part 3D wMm');
  h.assertPositiveFinite(prim.dMm, 'Custom part 3D dMm');
  h.assertPositiveFinite(prim.hMm, 'Custom part 3D hMm');
  if (!HEX_COLOR_RE.test(prim.colorHex)) {
    throw new Error('Custom part 3D colorHex must be a hex colour.');
  }
}

function validateSymbolPin(pin: CustomSymbolPin, h: LibraryValidationHelpers): void {
  if (typeof pin.number !== 'string' || pin.number.trim().length === 0 || pin.number.length > 16) {
    throw new Error('Custom symbol pin number is invalid.');
  }
  if (typeof pin.name !== 'string' || pin.name.length > 48) {
    throw new Error('Custom symbol pin name is invalid.');
  }
  h.assertFinite(pin.xMm, 'Custom symbol pin xMm');
  h.assertFinite(pin.yMm, 'Custom symbol pin yMm');
  if (!VALID_PIN_DIRS.has(pin.direction))
    throw new Error('Custom symbol pin direction is invalid.');
}

function validateFootprintPad(pad: CustomFootprintPad, h: LibraryValidationHelpers): void {
  if (typeof pad.number !== 'string' || pad.number.trim().length === 0 || pad.number.length > 16) {
    throw new Error('Custom footprint pad number is invalid.');
  }
  h.assertFinite(pad.xMm, 'Custom footprint pad xMm');
  h.assertFinite(pad.yMm, 'Custom footprint pad yMm');
  h.assertPositiveFinite(pad.wMm, 'Custom footprint pad wMm');
  h.assertPositiveFinite(pad.hMm, 'Custom footprint pad hMm');
  if (!VALID_PAD_KINDS.has(pad.kind)) throw new Error('Custom footprint pad kind is invalid.');
  if (pad.drillMm !== undefined) h.assertPositiveFinite(pad.drillMm, 'Custom footprint pad drill');
}

function validatePackageVariant(v: CustomPackageVariant, h: LibraryValidationHelpers): void {
  h.assertSafeId(v.id, 'Custom package variant');
  if (typeof v.footprintId !== 'string' || v.footprintId.trim().length === 0) {
    throw new Error('Custom package variant footprintId is invalid.');
  }
  h.assertArrayCap(v.footprintPads, 256, 'Custom package variant pads');
  for (const pad of v.footprintPads) validateFootprintPad(pad, h);
  validatePrimitive3d(v.primitive3d, h);
  if (v.model3d !== undefined) validateFootprintModel3d(v.model3d, h);
}

/** Validates one custom, IPC-generated, or imported library part. */
export function validateCustomLibraryPart(
  part: CustomElectronicsPart,
  h: LibraryValidationHelpers,
): void {
  h.assertSafeId(part.id, 'Custom library part');
  if (typeof part.name !== 'string' || part.name.trim().length === 0 || part.name.length > 120) {
    throw new Error('Custom library part name is invalid.');
  }
  if (!VALID_CATEGORIES.has(part.category)) {
    throw new Error('Custom library part category is invalid.');
  }
  if (typeof part.refPrefix !== 'string' || part.refPrefix.length > 12) {
    throw new Error('Custom library part refPrefix is invalid.');
  }
  h.assertPositiveFinite(part.bodyWidthMm, 'Custom library part bodyWidthMm');
  h.assertPositiveFinite(part.bodyHeightMm, 'Custom library part bodyHeightMm');
  h.assertArrayCap(part.pins, 256, 'Custom library part pins');
  for (const pin of part.pins) validateSymbolPin(pin, h);
  h.assertArrayCap(part.graphics, 256, 'Custom library part graphics');
  h.assertArrayCap(part.footprintPads, 256, 'Custom library part pads');
  for (const pad of part.footprintPads) validateFootprintPad(pad, h);
  validatePrimitive3d(part.primitive3d, h);
  if (part.pinToPadMap !== undefined) {
    h.assertSafeStringMap(part.pinToPadMap, 'Custom library part pinToPadMap', 256);
  }
  if (part.packageVariants !== undefined) {
    h.assertArrayCap(part.packageVariants, 16, 'Custom library part packageVariants');
    for (const v of part.packageVariants) validatePackageVariant(v, h);
  }
  if (part.model3d !== undefined) validateFootprintModel3d(part.model3d, h);
  if (part.source !== undefined && !VALID_SOURCES.has(part.source)) {
    throw new Error('Custom library part source is invalid.');
  }
  if (!Number.isInteger(part.version) || part.version < 1) {
    throw new Error('Custom library part version must be a positive integer.');
  }
}

/** Validates one hierarchical sheet port. */
export function validateSchematicPort(port: SchematicPort, h: LibraryValidationHelpers): void {
  h.assertSafeId(port.id, 'Schematic port');
  if (typeof port.name !== 'string' || port.name.trim().length === 0 || port.name.length > 64) {
    throw new Error('Schematic port name is invalid.');
  }
  if (!VALID_PORT_DIRS.has(port.direction)) {
    throw new Error('Schematic port direction is invalid.');
  }
  h.assertFinite(port.xMm, 'Schematic port xMm');
  h.assertFinite(port.yMm, 'Schematic port yMm');
  h.assertSafeId(port.netId, 'Schematic port netId');
}

/** Validates one hierarchical module block instance on a parent sheet. */
export function validateSchematicModule(
  mod: SchematicModuleInstance,
  h: LibraryValidationHelpers,
): void {
  h.assertSafeId(mod.id, 'Schematic module');
  if (typeof mod.name !== 'string' || mod.name.trim().length === 0 || mod.name.length > 80) {
    throw new Error('Schematic module name is invalid.');
  }
  h.assertSafeId(mod.targetSheetId, 'Schematic module targetSheetId');
  h.assertFinite(mod.xMm, 'Schematic module xMm');
  h.assertFinite(mod.yMm, 'Schematic module yMm');
  h.assertPositiveFinite(mod.wMm, 'Schematic module wMm');
  h.assertPositiveFinite(mod.hMm, 'Schematic module hMm');
  h.assertArrayCap(mod.ports, 128, 'Schematic module ports');
  for (const pin of mod.ports) {
    h.assertSafeId(pin.id, 'Schematic module port pin');
    if (typeof pin.name !== 'string' || pin.name.trim().length === 0 || pin.name.length > 64) {
      throw new Error('Schematic module port pin name is invalid.');
    }
    if (!VALID_PORT_DIRS.has(pin.direction)) {
      throw new Error('Schematic module port pin direction is invalid.');
    }
    h.assertFinite(pin.relXMm, 'Schematic module port pin relXMm');
    h.assertFinite(pin.relYMm, 'Schematic module port pin relYMm');
    h.assertSafeId(pin.netId, 'Schematic module port pin netId');
  }
}

const VALID_SPICE_ANALYSES = new Set(['op', 'dc', 'ac', 'tran']);
const VALID_SPICE_MODELS = new Set([
  'R',
  'C',
  'L',
  'D',
  'Q_NPN',
  'Q_PNP',
  'M_NMOS',
  'V_DC',
  'V_PULSE',
  'V_SIN',
  'OPAMP',
  'LOGIC_AND',
  'LOGIC_OR',
  'LOGIC_NAND',
  'LOGIC_NOR',
  'LOGIC_XOR',
  'LOGIC_INV',
]);

/** Validates optional Schema 18 Phase 9 `electronics.simulation` configuration. */
export function validateSimulationConfig(
  sim: ElectronicsSimulationConfig,
  h: LibraryValidationHelpers,
): void {
  if (!VALID_SPICE_ANALYSES.has(sim.analysis)) {
    throw new Error('Simulation analysis must be op, dc, ac, or tran.');
  }
  if (typeof sim.sourceName !== 'string' || sim.sourceName.trim().length === 0) {
    throw new Error('Simulation sourceName is invalid.');
  }
  h.assertFinite(sim.dcStartV, 'Simulation dcStartV');
  h.assertFinite(sim.dcStopV, 'Simulation dcStopV');
  h.assertPositiveFinite(sim.dcStepV, 'Simulation dcStepV');
  h.assertPositiveFinite(sim.acStartHz, 'Simulation acStartHz');
  h.assertPositiveFinite(sim.acStopHz, 'Simulation acStopHz');
  if (sim.acStopHz < sim.acStartHz) {
    throw new Error('Simulation acStopHz must be >= acStartHz.');
  }
  if (!Number.isInteger(sim.acPointsPerDec) || sim.acPointsPerDec < 1 || sim.acPointsPerDec > 200) {
    throw new Error('Simulation acPointsPerDec must be an integer between 1 and 200.');
  }
  h.assertPositiveFinite(sim.tranStepUs, 'Simulation tranStepUs');
  h.assertPositiveFinite(sim.tranStopUs, 'Simulation tranStopUs');
  if (sim.tranStopUs < sim.tranStepUs) {
    throw new Error('Simulation tranStopUs must be >= tranStepUs.');
  }
  h.assertFinite(sim.ambientTempC, 'Simulation ambientTempC');
  h.assertArrayCap(sim.probes, 32, 'Simulation probes');
  for (const probe of sim.probes) {
    h.assertSafeId(probe.id, 'Simulation probe');
    if (typeof probe.nodeName !== 'string' || probe.nodeName.trim().length === 0) {
      throw new Error('Simulation probe nodeName is invalid.');
    }
    const kind: unknown = probe.kind;
    if (kind !== 'voltage' && kind !== 'current') {
      throw new Error('Simulation probe kind must be voltage or current.');
    }
    if (!HEX_COLOR_RE.test(probe.colorHex)) {
      throw new Error('Simulation probe colorHex must be a hex colour.');
    }
    if (typeof probe.enabled !== 'boolean') {
      throw new Error('Simulation probe enabled must be a boolean.');
    }
  }
  if (sim.modelOverrides !== undefined) {
    h.assertArrayCap(sim.modelOverrides, 256, 'Simulation modelOverrides');
    for (const ov of sim.modelOverrides) {
      h.assertSafeId(ov.partId, 'Simulation model override partId');
      if (!VALID_SPICE_MODELS.has(ov.modelKind)) {
        throw new Error('Simulation model override modelKind is invalid.');
      }
      if (typeof ov.valueExpr !== 'string' || ov.valueExpr.length > 64) {
        throw new Error('Simulation model override valueExpr is invalid.');
      }
      if (ov.powerWatts !== undefined) h.assertFinite(ov.powerWatts, 'Simulation powerWatts');
      if (ov.thetaJaCW !== undefined) h.assertPositiveFinite(ov.thetaJaCW, 'Simulation thetaJaCW');
    }
  }
}
