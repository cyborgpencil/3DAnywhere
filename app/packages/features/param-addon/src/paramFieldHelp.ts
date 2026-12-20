import type { DisplayUnit, ParamFieldSpec, ParametricObjectDefinition } from '@3da/core';
import { resolveHookPresetTooltip } from './hookCalloutData';
import { isParamFieldMmLength, mmToParamDisplay } from './paramUnits';

const FIELD_HELP_FALLBACKS: Readonly<Record<string, string>> = {
  W: 'Width across X.',
  L: 'Length across Y.',
  H: 'Total height along Z.',
  H_base: 'Lower base height.',
  H_in: 'Removable divider tray height.',
  t_wall: 'Outer wall thickness.',
  t_floor: 'Bottom floor thickness.',
  t_div: 'Internal divider wall thickness.',
  cols: 'Compartment columns along X.',
  rows: 'Compartment rows along Y.',
  clearance: 'Print fit gap between mating parts.',
  bottomStyle: 'Flat square base or rounded scoop floor.',
  insideFilletRadius: 'Inner floor scoop radius.',
  iw: 'Interior width along X.',
  il: 'Interior length along Y.',
  hb: 'Interior bottom shell depth.',
  ht: 'Interior top lid height.',
  t: 'Wall thickness.',
  r: 'Outer vertical corner fillet.',
  cornerStyle: 'Outer/cavity corner style (Rounded, Chamfered, Square).',
  lip: 'Perimeter seam lip between base and lid.',
  lidAngleBreak: 'Sloped bevel near lid top.',
  bottomAngleBreak: 'Sloped bevel near base bottom.',
  latchStyle: 'Latch mechanism profile (Draw or Clip).',
  drawLeverOffset: 'Over-center cam projection on Draw latches.',
  clipSnapClearance: 'Snap pocket gap on Clip latches.',
  centerHinge: 'Add middle rear hinge when 2 latches are enabled.',
  gussets: 'Upright ribs beside latches and rear hinges.',
  handle: 'Front carrying handle with side screws.',
  nuts: 'Include DIN 934 hex nuts.',
  threadedInserts: 'Include heat-set threaded inserts.',
  windowInsertType: 'Clear panel rabbet, snap insert, or open cutout.',
  sealProfile: 'Perimeter seal groove between case and lid.',
  sealPlacement: 'Seal channel in bottom, lid, or both.',
  sealExportBody: 'Generate separate printable gasket body.',
  system: 'Metric (ISO) or SAE (inch) sizing.',
  threadSeries: 'Coarse (ISO/UNC) or Fine (ISO/UNF) pitch.',
  headStyle: 'Hex, SHCS, Button, or Flat Countersunk head.',
  lengthMode: 'Catalog length or custom length.',
  nutStyle: 'Hex, Square, Nyloc, Flange, Wing, or Cap nut.',
  chamferMode: 'Standard fastener or custom bevel chamfer.',
  legA: 'Horizontal Leg A length along X.',
  legB: 'Vertical Leg B length along Y.',
  discJoinMode: 'Attach disc via Bridge bar or Boolean union.',
  sizeMode: 'Inner Diameter (ID) or Outer Diameter (OD).',
  barbs: 'Hose retention barbs per end.',
  threads: 'Tapered external pipe threads.',
  railType: 'Guide rail preset profile.',
  clampStyle: 'Rail mount style (Snap clip, Screw clamp, T-nut).',
  profileStyle: 'Clip profile (Flat box or Rugged draw).',
  dimensionMode: 'Interpret W × D × H as Outer Carcass or Inner Clear.',
  D: 'Carcass depth along Y.',
  sheetPreset: 'Nominal sheet thickness preset.',
  kerfMm: 'Saw or laser kerf allowance.',
  fitClass: 'Joint fit tightness (Press, Snug, Slip).',
  joinery: 'Corner joint style (Butt, Rabbet, Dado, Tab-and-Slot).',
  cornerRelief: 'Inside cutter relief (Dogbone, T-bone, None).',
  backStyle: 'Back panel style (Overlay, Rabbet, Groove, None).',
  doorStyle: 'Front door layout (Single, French, Sliding, Lift-off).',
  doorOverlay: 'Overlay or inset door fit.',
  revealMm: 'Gap clearance around door edges.',
  doorLatch: 'Door catch (Magnet, Ball, Draw, None).',
  hingeCupDia: 'Concealed hinge cup bore diameter.',
  slidingTrackType: 'Bypass sliding track hardware style.',
  gasketOn: 'Add perimeter door gasket allowance.',
  gasketCompression: 'Target gasket squeeze fraction (0.25–0.50).',
  windowMount: 'Glazing mount (Rabbet, Dado, Surface).',
  ventStyle: 'Passive vent pattern (None, Slots, Round array).',
  baseMode: 'Optional enclosure base (None, Drawers, Casters).',
};

function adaptUnitText(raw: string, displayUnit: DisplayUnit): string {
  if (displayUnit === 'mm') return raw;
  return raw.replace(/\(mm\)/gi, '(in)').replace(/(?<!\d\s)\bmm\b(?!\s+or\s+in)/g, 'in');
}

function formatRangeSuffix(field: ParamFieldSpec, displayUnit: DisplayUnit): string {
  if (field.min === undefined && field.max === undefined) return '';
  if (isParamFieldMmLength(field)) {
    const lo = field.min !== undefined ? String(mmToParamDisplay(field.min, displayUnit)) : '…';
    const hi = field.max !== undefined ? String(mmToParamDisplay(field.max, displayUnit)) : '…';
    return ` Range: ${lo}–${hi} ${displayUnit}.`;
  }
  const lo = field.min !== undefined ? String(field.min) : '…';
  const hi = field.max !== undefined ? String(field.max) : '…';
  return ` Range: ${lo}–${hi}.`;
}

/** Returns concise, unit-aware plain-language help text for any parametric field. */
export function resolveParamFieldHelp(field: ParamFieldSpec, displayUnit: DisplayUnit): string {
  const baseRaw =
    field.helpText ??
    FIELD_HELP_FALLBACKS[field.key] ??
    `Adjust ${field.label.replace(/\s*\([^)]+\)\s*$/, '')}.`;
  let text = adaptUnitText(baseRaw.trim(), displayUnit);
  if (!text.endsWith('.')) text = `${text}.`;
  if (
    isParamFieldMmLength(field) &&
    !text.includes(`(${displayUnit})`) &&
    !text.endsWith(`${displayUnit}.`)
  ) {
    text = `${text} Units: ${displayUnit}.`;
  }
  return `${text}${formatRangeSuffix(field, displayUnit)}`;
}

/** Returns concise hover tooltip copy for a Parametric Objects library card. */
export function resolveDefinitionTooltip(def: ParametricObjectDefinition): string {
  const bodies = def.bodyCountEstimate
    ? ` (${String(def.bodyCountEstimate)} ${def.bodyCountEstimate === 1 ? 'body' : 'bodies'})`
    : '';
  return `${def.name}${bodies}: ${def.description}`;
}

/** Returns plain-language tooltip copy for a preset chip, with live unit conversion for hooks. */
export function resolveParamPresetTooltip(
  definitionId: string,
  preset: { readonly id: string; readonly label: string },
  displayUnit: DisplayUnit,
): string {
  if (definitionId === 'hook') {
    const hookTip = resolveHookPresetTooltip(preset.id, displayUnit);
    if (hookTip) return hookTip;
  }
  return `Apply "${preset.label}" preset values`;
}
