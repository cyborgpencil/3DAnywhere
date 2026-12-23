import { validateFootprintModel3d } from './electronicsLibraryValidation';
import type {
  ElectronicsPcb2D,
  ElectronicsPcb3D,
  PcbCopperPour,
  PcbCutout,
  PcbDiffPairRule,
  PcbFlipDowelHole,
  PcbKeepoutZone,
  PcbMountingHole,
  PcbPanelizationConfig,
} from './electronicsTypes';

const VALID_LAYERS = new Set(['top', 'bottom', 'in1', 'in2']);
const VALID_VIA_KINDS = new Set(['through', 'blind', 'buried', 'micro']);
const VALID_DRC_PRESETS = new Set(['fab-standard', 'shop-cnc']);
const VALID_KEEPOUT_LAYERS = new Set(['top', 'in1', 'in2', 'bottom', 'all']);
const VALID_KEEPOUT_KINDS = new Set(['copper', 'via', 'placement']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export type PcbValidationHelpers = {
  readonly assertSafeId: (value: unknown, label: string) => void;
  readonly assertFinite: (value: unknown, label: string) => void;
  readonly assertPositiveFinite: (value: unknown, label: string) => void;
  readonly assertRotation: (value: unknown, label: string) => void;
  readonly assertArrayCap: (value: unknown, max: number, label: string) => void;
  readonly assertSafeStringMap: (value: unknown, label: string, maxEntries?: number) => void;
  readonly maxPartsPerSheet: number;
  readonly maxTraces: number;
  readonly maxVias: number;
};

function validatePcbCutout(cutout: PcbCutout, h: PcbValidationHelpers): void {
  h.assertSafeId(cutout.id, 'PCB cutout');
  if (
    typeof cutout.name !== 'string' ||
    cutout.name.trim().length === 0 ||
    cutout.name.length > 64
  ) {
    throw new Error('PCB cutout has an invalid name.');
  }
  h.assertArrayCap(cutout.pointsMm, 128, 'PCB cutout pointsMm');
  for (const pt of cutout.pointsMm) {
    h.assertFinite(pt.xMm, 'PCB cutout xMm');
    h.assertFinite(pt.yMm, 'PCB cutout yMm');
  }
}

function validatePcbMountingHole(hole: PcbMountingHole, h: PcbValidationHelpers): void {
  h.assertSafeId(hole.id, 'PCB mounting hole');
  if (typeof hole.name !== 'string' || hole.name.length > 64) {
    throw new Error('PCB mounting hole has an invalid name.');
  }
  h.assertFinite(hole.xMm, 'PCB mounting hole xMm');
  h.assertFinite(hole.yMm, 'PCB mounting hole yMm');
  h.assertPositiveFinite(hole.drillMm, 'PCB mounting hole drillMm');
  if (hole.padDiameterMm !== undefined) {
    h.assertPositiveFinite(hole.padDiameterMm, 'PCB mounting hole padDiameterMm');
  }
  if (typeof hole.plated !== 'boolean') {
    throw new Error('PCB mounting hole plated must be a boolean.');
  }
  if (typeof hole.locked !== 'boolean') {
    throw new Error('PCB mounting hole locked must be a boolean.');
  }
}

function validatePcbPour(pour: PcbCopperPour, h: PcbValidationHelpers): void {
  h.assertSafeId(pour.id, 'PCB copper pour');
  if (typeof pour.name !== 'string' || pour.name.trim().length === 0 || pour.name.length > 64) {
    throw new Error('PCB copper pour has an invalid name.');
  }
  h.assertSafeId(pour.netId, 'PCB copper pour netId');
  if (!VALID_LAYERS.has(pour.layer)) throw new Error('PCB copper pour layer is invalid.');
  h.assertArrayCap(pour.outlineMm, 128, 'PCB copper pour outlineMm');
  if (pour.outlineMm.length < 3) {
    throw new Error('PCB copper pour outlineMm requires at least 3 points.');
  }
  for (const pt of pour.outlineMm) {
    h.assertFinite(pt.xMm, 'PCB pour xMm');
    h.assertFinite(pt.yMm, 'PCB pour yMm');
  }
  const fill: unknown = pour.fillStyle;
  if (fill !== 'solid' && fill !== 'hatched') {
    throw new Error('PCB copper pour fillStyle must be solid or hatched.');
  }
  h.assertPositiveFinite(pour.isolateMm, 'PCB copper pour isolateMm');
  if (pour.hatchSpacingMm !== undefined) {
    h.assertPositiveFinite(pour.hatchSpacingMm, 'PCB copper pour hatchSpacingMm');
  }
  if (pour.thermalSpokeWidthMm !== undefined) {
    h.assertPositiveFinite(pour.thermalSpokeWidthMm, 'PCB copper pour thermalSpokeWidthMm');
  }
  if (typeof pour.thermalRelief !== 'boolean' || typeof pour.removeOrphans !== 'boolean') {
    throw new Error('PCB copper pour boolean flags are invalid.');
  }
  if (!Number.isInteger(pour.rank) || pour.rank < 1 || pour.rank > 6) {
    throw new Error('PCB copper pour rank must be an integer between 1 and 6.');
  }
}

function validatePcbKeepout(zone: PcbKeepoutZone, h: PcbValidationHelpers): void {
  h.assertSafeId(zone.id, 'PCB keepout');
  if (typeof zone.name !== 'string' || zone.name.trim().length === 0 || zone.name.length > 64) {
    throw new Error('PCB keepout has an invalid name.');
  }
  if (!VALID_KEEPOUT_LAYERS.has(zone.layer)) throw new Error('PCB keepout layer is invalid.');
  if (!VALID_KEEPOUT_KINDS.has(zone.kind)) throw new Error('PCB keepout kind is invalid.');
  h.assertArrayCap(zone.pointsMm, 128, 'PCB keepout pointsMm');
  if (zone.pointsMm.length < 3) {
    throw new Error('PCB keepout pointsMm requires at least 3 points.');
  }
  for (const pt of zone.pointsMm) {
    h.assertFinite(pt.xMm, 'PCB keepout xMm');
    h.assertFinite(pt.yMm, 'PCB keepout yMm');
  }
}

function validateDiffPair(pair: PcbDiffPairRule, h: PcbValidationHelpers): void {
  h.assertSafeId(pair.id, 'PCB diff pair');
  if (typeof pair.name !== 'string' || pair.name.trim().length === 0 || pair.name.length > 64) {
    throw new Error('PCB diff pair has an invalid name.');
  }
  h.assertSafeId(pair.positiveNetId, 'PCB diff pair positiveNetId');
  h.assertSafeId(pair.negativeNetId, 'PCB diff pair negativeNetId');
  h.assertPositiveFinite(pair.traceWidthMm, 'PCB diff pair traceWidthMm');
  h.assertPositiveFinite(pair.gapMm, 'PCB diff pair gapMm');
  h.assertFinite(pair.maxSkewMm, 'PCB diff pair maxSkewMm');
  if (pair.maxSkewMm < 0) throw new Error('PCB diff pair maxSkewMm must be non-negative.');
  if (pair.targetImpedanceOhm !== undefined) {
    h.assertPositiveFinite(pair.targetImpedanceOhm, 'PCB diff pair targetImpedanceOhm');
  }
}

function validatePanelization(panel: PcbPanelizationConfig, h: PcbValidationHelpers): void {
  if (typeof panel.enabled !== 'boolean' || typeof panel.fiducials !== 'boolean') {
    throw new Error('PCB panelization boolean flags are invalid.');
  }
  if (!Number.isInteger(panel.cols) || panel.cols < 1 || panel.cols > 16) {
    throw new Error('PCB panelization cols must be an integer between 1 and 16.');
  }
  if (!Number.isInteger(panel.rows) || panel.rows < 1 || panel.rows > 16) {
    throw new Error('PCB panelization rows must be an integer between 1 and 16.');
  }
  h.assertFinite(panel.gapMm, 'PCB panelization gapMm');
  h.assertFinite(panel.railWidthMm, 'PCB panelization railWidthMm');
  if (panel.gapMm < 0 || panel.railWidthMm < 0) {
    throw new Error('PCB panelization gapMm and railWidthMm must be non-negative.');
  }
  const bk: unknown = panel.breakawayKind;
  if (bk !== 'v-score' && bk !== 'mouse-bites') {
    throw new Error('PCB panelization breakawayKind must be v-score or mouse-bites.');
  }
}

function validatePcbFlipDowel(dowel: PcbFlipDowelHole, h: PcbValidationHelpers): void {
  h.assertSafeId(dowel.id, 'PCB flip dowel');
  if (typeof dowel.name !== 'string' || dowel.name.trim().length === 0 || dowel.name.length > 64) {
    throw new Error('PCB flip dowel has an invalid name.');
  }
  h.assertFinite(dowel.xMm, 'PCB flip dowel xMm');
  h.assertFinite(dowel.yMm, 'PCB flip dowel yMm');
  h.assertPositiveFinite(dowel.drillMm, 'PCB flip dowel drillMm');
}

function validatePcb2dExtras(pcb: ElectronicsPcb2D, h: PcbValidationHelpers): void {
  if (pcb.cutouts !== undefined) {
    h.assertArrayCap(pcb.cutouts, 64, 'PCB cutouts');
    for (const cutout of pcb.cutouts) validatePcbCutout(cutout, h);
  }
  if (pcb.mountingHoles !== undefined) {
    h.assertArrayCap(pcb.mountingHoles, 128, 'PCB mountingHoles');
    for (const hole of pcb.mountingHoles) validatePcbMountingHole(hole, h);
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
  if (pcb.pours !== undefined) {
    h.assertArrayCap(pcb.pours, 64, 'PCB pours');
    for (const pour of pcb.pours) validatePcbPour(pour, h);
  }
  if (pcb.keepouts !== undefined) {
    h.assertArrayCap(pcb.keepouts, 64, 'PCB keepouts');
    for (const zone of pcb.keepouts) validatePcbKeepout(zone, h);
  }
  if (pcb.teardropsEnabled !== undefined && typeof pcb.teardropsEnabled !== 'boolean') {
    throw new Error('PCB teardropsEnabled must be a boolean.');
  }
  if (pcb.flipDowels !== undefined) {
    h.assertArrayCap(pcb.flipDowels, 16, 'PCB flipDowels');
    for (const dowel of pcb.flipDowels) validatePcbFlipDowel(dowel, h);
  }
  if (pcb.diffPairs !== undefined) {
    h.assertArrayCap(pcb.diffPairs, 64, 'PCB diffPairs');
    for (const pair of pcb.diffPairs) validateDiffPair(pair, h);
  }
  if (pcb.panelization !== undefined) validatePanelization(pcb.panelization, h);
}

/** Validates Schema 18 `electronics.pcb2d` including Phase 3-4 optional fields. */
export function validatePcb2d(pcb: ElectronicsPcb2D, h: PcbValidationHelpers): void {
  h.assertArrayCap(pcb.boardOutlineMm, 256, 'PCB boardOutlineMm');
  for (const pt of pcb.boardOutlineMm) {
    h.assertFinite(pt.xMm, 'PCB outline xMm');
    h.assertFinite(pt.yMm, 'PCB outline yMm');
  }
  const layerCount: unknown = pcb.layerCount;
  if (layerCount !== 1 && layerCount !== 2 && layerCount !== 4) {
    throw new Error('PCB layerCount must be 1, 2, or 4.');
  }
  if (!VALID_DRC_PRESETS.has(pcb.drcPreset)) {
    throw new Error('PCB drcPreset is invalid.');
  }
  h.assertArrayCap(pcb.footprints, h.maxPartsPerSheet * 4, 'PCB footprints');
  for (const fp of pcb.footprints) {
    h.assertSafeId(fp.id, 'PCB footprint');
    h.assertSafeId(fp.partId, 'PCB footprint partId');
    h.assertFinite(fp.xMm, 'PCB footprint xMm');
    h.assertFinite(fp.yMm, 'PCB footprint yMm');
    h.assertRotation(fp.rotationDeg, 'PCB footprint rotationDeg');
    const side: unknown = fp.side;
    if (side !== 'top' && side !== 'bottom') {
      throw new Error('PCB footprint side must be top or bottom.');
    }
    if (fp.customModel3d !== undefined) validateFootprintModel3d(fp.customModel3d, h);
  }
  h.assertArrayCap(pcb.traces, h.maxTraces, 'PCB traces');
  for (const tr of pcb.traces) {
    h.assertSafeId(tr.id, 'PCB trace');
    h.assertSafeId(tr.netId, 'PCB trace netId');
    if (!VALID_LAYERS.has(tr.layer)) throw new Error('PCB trace layer is invalid.');
    h.assertPositiveFinite(tr.widthMm, 'PCB trace widthMm');
    h.assertFinite(tr.x1Mm, 'PCB trace x1Mm');
    h.assertFinite(tr.y1Mm, 'PCB trace y1Mm');
    h.assertFinite(tr.x2Mm, 'PCB trace x2Mm');
    h.assertFinite(tr.y2Mm, 'PCB trace y2Mm');
  }
  h.assertArrayCap(pcb.vias, h.maxVias, 'PCB vias');
  for (const via of pcb.vias) {
    h.assertSafeId(via.id, 'PCB via');
    h.assertSafeId(via.netId, 'PCB via netId');
    h.assertFinite(via.xMm, 'PCB via xMm');
    h.assertFinite(via.yMm, 'PCB via yMm');
    h.assertPositiveFinite(via.drillMm, 'PCB via drillMm');
    h.assertPositiveFinite(via.diameterMm, 'PCB via diameterMm');
    if (via.viaKind !== undefined && !VALID_VIA_KINDS.has(via.viaKind)) {
      throw new Error('PCB via viaKind is invalid.');
    }
    if (via.startLayer !== undefined && !VALID_LAYERS.has(via.startLayer)) {
      throw new Error('PCB via startLayer is invalid.');
    }
    if (via.endLayer !== undefined && !VALID_LAYERS.has(via.endLayer)) {
      throw new Error('PCB via endLayer is invalid.');
    }
  }
  validatePcb2dExtras(pcb, h);
}

/** Validates Schema 18 `electronics.pcb3d` including Phase 5 optional fields. */
export function validatePcb3d(pcb3d: ElectronicsPcb3D, h: PcbValidationHelpers): void {
  h.assertPositiveFinite(pcb3d.thicknessMm, 'PCB 3D thicknessMm');
  if (!HEX_COLOR_RE.test(pcb3d.solderMaskColor)) {
    throw new Error('PCB 3D solderMaskColor must be a hex colour.');
  }
  if (!HEX_COLOR_RE.test(pcb3d.silkscreenColor)) {
    throw new Error('PCB 3D silkscreenColor must be a hex colour.');
  }
  h.assertArrayCap(pcb3d.linkedEnclosureBodyIds, 64, 'PCB 3D linkedEnclosureBodyIds');
  if (pcb3d.boardOffsetZMm !== undefined) {
    h.assertFinite(pcb3d.boardOffsetZMm, 'PCB 3D boardOffsetZMm');
  }
  if (pcb3d.minClearanceMm !== undefined) {
    h.assertPositiveFinite(pcb3d.minClearanceMm, 'PCB 3D minClearanceMm');
  }
  for (const [key, val] of [
    ['showCopper', pcb3d.showCopper],
    ['showSilkscreen', pcb3d.showSilkscreen],
    ['showComponents', pcb3d.showComponents],
    ['showInPartMode', pcb3d.showInPartMode],
  ] as const) {
    if (val !== undefined && typeof val !== 'boolean') {
      throw new Error(`PCB 3D ${key} must be a boolean.`);
    }
  }
}
