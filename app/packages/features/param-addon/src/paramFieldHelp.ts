import type { DisplayUnit, ParamFieldSpec, ParametricObjectDefinition } from '@3da/core';
import { isParamFieldMmLength, mmToParamDisplay } from './paramUnits';

const FIELD_HELP_FALLBACKS: Readonly<Record<string, string>> = {
  // Case with Inserts / Organizer Bin / Rugged Storage Box
  W: 'Outer or inner width across the X axis.',
  L: 'Outer or inner length across the Y axis.',
  H: 'Total height along the Z axis.',
  H_base: 'Height of the lower case base.',
  H_in: 'Height of the removable insert divider tray.',
  t_wall: 'Outer perimeter wall thickness.',
  t_floor: 'Bottom floor plate thickness.',
  t_div: 'Thickness of internal compartment divider walls.',
  cols: 'Number of compartment columns along X.',
  rows: 'Number of compartment rows along Y.',
  clearance: 'Print clearance gap between mating parts.',
  bottomStyle: 'Flat for a square base or Rounded for an easy-scoop floor.',
  bottomRadius: 'Outer bottom corner blend radius.',
  insideFilletRadius: 'Inner floor scoop radius for easier small-part pickup.',
  hardwareBolts: 'Include modeled fastener hardware bodies.',
  boltSize: 'Metric screw size used for hinges and latches.',
  iw: 'Interior box width along X.',
  il: 'Interior box length along Y.',
  hb: 'Interior depth of the bottom shell.',
  ht: 'Interior height of the top lid shell.',
  t: 'Material wall thickness.',
  r: 'Outer vertical corner fillet radius.',
  cornerStyle: 'Vertical outer and cavity corner profile (Rounded, Chamfered, or Square).',
  cornerChamfer: '45° corner bevel size when corner style is Chamfered.',
  edgeChamfer: 'Top and bottom outer perimeter bevel.',
  reinforcedCorners: 'Add protective outer corner bumpers.',
  lip: 'Raised perimeter seam lip around the bottom and lid meeting edge.',
  lipHeight: 'Vertical height of the perimeter seam lip.',
  lipDepth: 'Outward projection depth of the perimeter seam lip.',
  lidAngleBreak: 'Inward sloped bevel near the top of the lid.',
  lidBreakHeight: 'Vertical height of the upper lid angle break.',
  lidBreakInset: 'Horizontal inward taper of the lid angle break.',
  bottomAngleBreak: 'Inward sloped bevel toward the bottom of the case.',
  bottomBreakHeight: 'Vertical height of the lower bottom angle break.',
  bottomBreakInset: 'Horizontal inward taper of the bottom angle break.',
  latches: 'Number of front latches (0, 1, or 2).',
  latchStyle: 'Contoured latch mechanism profile (Draw or Clip).',
  latchThickness: 'Latch spine thickness.',
  latchTabLength: 'Finger paddle length on the latch.',
  drawLeverOffset: 'Over-center cam projection on Draw latches.',
  clipSnapClearance: 'Snap pocket gap on Clip latches.',
  centerHinge: 'Add a third rear hinge in the middle when 2 latches are enabled.',
  gussets: 'Upright reinforcing ribs beside latches and rear hinges.',
  gussetThick: 'Width of each latch and hinge reinforcing rib.',
  gussetDepth: 'Outward depth of each reinforcing rib.',
  handle: 'Add a front U-shaped carrying handle with long side screws.',
  nuts: 'Include modeled DIN 934 hex nuts.',
  threadedInserts: 'Include modeled heat-set threaded inserts.',
  screwD: 'Nominal screw shaft diameter for hardware.',
  screwLen: 'Standard hinge and latch screw length.',
  handleScrewLen: 'Longer screw length used through the front handle arms.',
  // Box windows & seals
  windowEnabled: 'Cut a window opening on the chosen box face.',
  windowSide: 'Box wall or lid face receiving the window cutout.',
  windowWidth: 'Window opening width.',
  windowHeight: 'Window opening height.',
  windowOffsetX: 'Horizontal shift from face center.',
  windowOffsetY: 'Vertical shift from face center.',
  windowCornerRadius: 'Corner fillet radius of the window opening.',
  windowInsertType: 'Clear panel rabbet recess, solid snap-in insert, or open cutout.',
  windowInsertThickness: 'Thickness of the removable window insert panel.',
  windowInsertClearance: 'Fit clearance around the window insert.',
  sealProfile: 'Perimeter seal groove profile between case and lid.',
  sealPlacement: 'Place the seal channel in the bottom rim, lid rim, or both.',
  sealThickness: 'Thickness of the mating gasket or seal ring.',
  sealGrooveWidth: 'Width of the recessed seal channel.',
  sealGrooveDepth: 'Depth of the recessed seal channel.',
  sealExportBody: 'Generate a separate laid-flat printable gasket body.',
  // Bolt & Nut
  partMode: 'Generate both bolt and nut, bolt only, or nut only.',
  system: 'Choose Metric (ISO) or SAE (inch) thread sizing.',
  metricSize: 'Nominal metric diameter (M2–M12).',
  saeSize: 'Nominal SAE inch diameter (#2–1/2").',
  threadSeries: 'Coarse (ISO / UNC) or Fine (ISO / UNF) pitch.',
  headStyle: 'Bolt head geometry (Hex, SHCS, Button, or Flat Countersunk).',
  lengthMode: 'Pick a standard catalog length or enter a custom length.',
  metricLength: 'Standard metric bolt length under the head.',
  saeLength: 'Standard SAE bolt length under the head.',
  customLengthMm: 'Custom bolt shank length.',
  partialThread: 'Add an unthreaded upper grip shank above the thread runout.',
  nutStyle: 'Nut body style (Hex, Square, Nyloc, Flange, Wing, or Cap).',
  nutClearanceMm: 'Radial fit clearance added to the nut bore for 3D printing.',
  modelThreads: 'Generate true helical 3D thread ridges (slower) or a smooth shank/bore.',
  enableChamfer: 'Add lead-in and tip chamfers on bolts and nuts.',
  chamferMode: 'Use standard fastener chamfer dimensions or custom size and angle.',
  chamferSizeMm: 'Axial/radial width of the lead-in chamfer.',
  chamferAngleDeg: 'Chamfer bevel angle in degrees.',
  // L-Bracket
  legA: 'Horizontal Leg A length along the X axis.',
  legB: 'Vertical Leg B length along the Y axis.',
  width: 'Extruded width of both bracket legs along Z.',
  thickness: 'Wall thickness of both bracket legs.',
  holeDia: 'Diameter of the leg mounting holes.',
  legAHoles: 'Number of equally spaced mounting holes along Leg A (X axis).',
  legAHoleDia: 'Diameter of mounting holes cut along Leg A (X axis).',
  legAHoleEdgeOffset: 'Distance from the outer Leg A tip edge to its first hole center.',
  legAHoleSpacing: 'Center-to-center spacing between adjacent holes on Leg A.',
  legBHoles: 'Number of equally spaced mounting holes along Leg B (Y axis).',
  legBHoleDia: 'Diameter of mounting holes cut along Leg B (Y axis).',
  legBHoleEdgeOffset: 'Distance from the outer Leg B tip edge to its first hole center.',
  legBHoleSpacing: 'Center-to-center spacing between adjacent holes on Leg B.',
  holeEdgeOffset: 'Distance from the outer tip edge to the first hole center.',
  holeSpacing: 'Center-to-center distance between adjacent mounting holes.',
  cornerGusset: 'Add a triangular stiffening rib at the inside 90° corner.',
  gussetSize: 'Leg reach of the corner stiffening gusset.',
  gussetThickness: 'Width of the corner stiffening gusset.',
  mountingDisc: 'Add a secondary 4-hole mounting disc attached via Bridge or Boolean.',
  discJoinMode: 'Attach the mounting disc with a Bridge bar or direct Boolean union.',
  discDia: 'Outer diameter of the mounting disc.',
  discHoles: 'Number of bolt holes around the mounting disc.',
  discHoleDia: 'Diameter of each bolt hole in the mounting disc.',
  bridgeLength: 'Gap span bridged between bracket leg and mounting disc.',
  // Hose & Tubing Connector, Clamps, Track Slides, Clip
  variant: 'Connector or clamp configuration type.',
  endAShape: 'Cross-section profile of End A (Round, Square, or Rectangle).',
  endBShape: 'Cross-section profile of End B (Round, Square, or Rectangle).',
  sizeMode: 'Specify end sizes by Inner Diameter (ID) or Outer Diameter (OD).',
  endAW: 'Primary width or diameter of End A.',
  endAH: 'Secondary height of End A when rectangular.',
  endALen: 'Straight socket collar length on End A.',
  endBW: 'Primary width or diameter of End B.',
  endBH: 'Secondary height of End B when rectangular.',
  endBLen: 'Straight socket collar length on End B.',
  transitionLen: 'Loft length tapering between End A and End B.',
  wall: 'Pipe and adapter wall thickness.',
  barbs: 'Number of hose retention barbs per end.',
  barbHeight: 'Outward ridge height of each hose barb.',
  threads: 'Add external NPT-style tapered pipe threads.',
  threadPitch: 'Axial distance between pipe thread ridges.',
  flange: 'Add a bolted mounting flange collar.',
  jawOpening: 'Maximum jaw gap or clamping diameter.',
  throatDepth: 'Reach depth inside the clamp frame.',
  jawWidth: 'Width of the clamping jaws.',
  screwSize: 'Metric screw size for the clamp drive screw.',
  railType: 'Guide rail profile preset (Track saw, 2020/2040 T-slot, rod, dovetail).',
  clampStyle: 'Attachment method onto the rail (Snap clip, Screw clamp, or T-nut).',
  carriageLength: 'Length of the sliding carriage along the rail.',
  carriageWidth: 'Width of the sliding carriage across the rail.',
  carriageThickness: 'Top plate thickness of the sliding carriage.',
  mountHoleCount: 'Number of tool mounting holes on the carriage top.',
  mountHoleDia: 'Diameter of carriage mounting holes.',
  mountHoleSpacing: 'Center-to-center spacing of carriage mounting holes.',
  endStops: 'Add removable rail travel stop tabs.',
  profileStyle: 'Clip profile shape (Flat box clip or contoured Rugged clip/draw).',
  hookDepth: 'Catch hook engagement depth.',
  snapAngle: 'Entry ramp angle for snap-fit engagement.',
  // Parametric Enclosure
  units: 'Active display and input units (mm or in).',
  dimensionMode: 'Interpret W × D × H as Outer Carcass or Inner Clear space.',
  D: 'Carcass depth front-to-back along Y.',
  sheetPreset: 'Common plywood or MDF nominal sheet thickness preset.',
  kerfMm: 'Saw or laser kerf allowance.',
  fitClass: 'Joint tightness preset (Press, Snug, or Slip).',
  joinery: 'Corner joinery method (Butt, Rabbet, Dado, or Tab-and-Slot).',
  dadoDepthRatio: 'Dado groove depth as a fraction of sheet thickness.',
  rabbetDepthRatio: 'Rabbet shoulder depth as a fraction of sheet thickness.',
  bitDiaMm: 'CNC router bit diameter for inside corner relief.',
  cornerRelief: 'Inside corner cutter relief style (Dogbone, T-bone, or None).',
  backStyle: 'Back panel mounting style (Overlay, Rabbet, Groove, or None).',
  doorStyle: 'Front door configuration (Single, French, Sliding, Lift-off, etc.).',
  hingeSide: 'Hinge mounting side for single doors (Left or Right).',
  doorOverlay: 'Overlay or inset door fit relative to the face frame.',
  revealMm: 'Gap clearance around door edges.',
  doorLatch: 'Door closure hardware (Magnet, Ball catch, Draw, or None).',
  hingeCupDia: 'Euro concealed hinge cup bore diameter.',
  slidingTrackType: 'Bypass sliding door track hardware style.',
  slidingOverlapMm: 'Center overlap between the two sliding door panels.',
  slidingPanelMaterial: 'Material for sliding door leaves (Acrylic, Polycarbonate, Glass, Ply).',
  slidingPullStyle: 'Finger pull style on each sliding panel.',
  gasketOn: 'Add perimeter door gasket compression allowance.',
  gasketCompression: 'Target gasket squeeze fraction (0.25–0.50).',
  windowFace: 'Enclosure face receiving a glazed viewing window.',
  windowMaterial: 'Glazing material (Acrylic, Polycarbonate, or Glass).',
  windowThickMm: 'Thickness of the glazing sheet.',
  windowMount: 'Glazing retention method (Rabbet, Dado, or Surface mount).',
  fanSizeMm: 'Standard PC cooling fan cutout size (80, 92, 120, or 140).',
  fanFace: 'Enclosure face where the cooling fan mounts.',
  ventStyle: 'Passive airflow vent pattern (None, Slots, or Round array).',
  ductDiaMm: 'Exhaust duct port diameter.',
  glandSize: 'Cable gland pass-through size.',
  baseMode: 'Optional enclosure base (None, Drawers, or Casters).',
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
