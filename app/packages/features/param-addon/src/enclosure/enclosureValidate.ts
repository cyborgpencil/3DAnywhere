import { GLAND_SPECS, SHEET_PRESETS, computeGlazingThermalClearance } from './enclosureData';
import { r2 } from './enclosureParams';
import type {
  BomSummary,
  CarcassDims,
  DoorCalcMeta,
  DrawerCalcMeta,
  EnclosureParams,
  PanelCutout,
  PanelSpec,
  ValidationIssue,
} from './enclosureTypes';

function validateThicknessAndJoinery(p: EnclosureParams, out: ValidationIssue[]): void {
  const preset = SHEET_PRESETS[p.sheetPreset];
  if (
    p.sheetPreset !== 'custom' &&
    preset.minBandMm !== null &&
    preset.maxBandMm !== null &&
    (p.t < preset.minBandMm || p.t > preset.maxBandMm)
  ) {
    out.push({
      rule: 'Thickness range',
      level: 'warning',
      message: `Actual t (${String(r2(p.t))} mm) is outside ${preset.label} band (${String(preset.minBandMm)}-${String(preset.maxBandMm)} mm).`,
    });
  }
  if (p.joinery === 'dado') {
    const d = p.t * p.dadoDepthRatio;
    if (d > p.t * 0.5 + 0.001) {
      out.push({
        rule: 'Dado depth',
        level: 'error',
        message: `Dado depth (${String(r2(d))} mm) exceeds t/2 (${String(r2(p.t * 0.5))} mm).`,
      });
    } else if (d > p.t / 3 + 0.05) {
      out.push({
        rule: 'Dado depth',
        level: 'warning',
        message: `Dado depth (${String(r2(d))} mm) exceeds recommended t/3 (${String(r2(p.t / 3))} mm).`,
      });
    }
  }
  if (p.joinery === 'rabbet') {
    const rem = p.t * (1 - p.rabbetDepthRatio);
    if (rem < p.t / 3 - 0.01) {
      out.push({
        rule: 'Rabbet remaining web',
        level: 'warning',
        message: `Remaining rabbet web (${String(r2(rem))} mm) is below t/3.`,
      });
    }
  }
  if (p.joinery === 'tabSlot' || p.joinery === 'box') {
    const slotW = p.t;
    const slotH = p.tabSpacing * 0.45;
    if (slotW < p.bitDia + 0.5) {
      out.push({
        rule: 'Slot vs bit',
        level: 'error',
        message: `Slot width (${String(r2(slotW))} mm) must be >= bitDia + 0.5 mm (${String(r2(p.bitDia + 0.5))} mm).`,
      });
    }
    if (p.relief === 'dogbone') {
      const dogR = p.bitDia / 2 + 0.05; // [V] Section 2.8
      const maxDogR = 0.31 * Math.min(slotW, slotH); // [V] Section 2.8 clamp
      if (dogR > maxDogR) {
        out.push({
          rule: 'Dogbone',
          level: 'error',
          message: `Dogbone radius (${String(r2(dogR))} mm) exceeds 0.31*min(slot) (${String(r2(maxDogR))} mm).`,
        });
      }
    }
  }
  if (p.fasteners === 'confirmat' && p.t < 12) {
    out.push({
      rule: 'Confirmat',
      level: 'warning',
      message: 'Confirmat screws require >= 12 mm sheet thickness to avoid veneer splitting.',
    });
  }
  if ((p.fasteners === 'cam' || p.fasteners === 'biscuit') && p.t < 12.7) {
    out.push({
      rule: 'Fastener edge distance',
      level: 'warning',
      message: `${p.fasteners} fasteners need >= 12.7 mm panel thickness and >= 10-12 mm edge distance.`,
    });
  }
}

function cutoutBox(c: PanelCutout) {
  const w = c.dia ?? c.w;
  const h = c.dia ?? c.h;
  return {
    x0: c.cx - w / 2,
    x1: c.cx + w / 2,
    y0: c.cy - h / 2,
    y1: c.cy + h / 2,
    area: c.dia ? Math.PI * (c.dia / 2) ** 2 : w * h,
  };
}

function validateFanAndHingeZone(
  panel: PanelSpec,
  c: PanelCutout,
  boxW: number,
  boxH: number,
  hingeCups: readonly PanelCutout[],
  out: ValidationIssue[],
): void {
  if (c.kind === 'fan' && c.circles) {
    for (const h of c.circles) {
      const hEdge = Math.min(
        c.cx + h.dx - h.d / 2,
        panel.widthMm - (c.cx + h.dx + h.d / 2),
        c.cy + h.dy - h.d / 2,
        panel.lengthMm - (c.cy + h.dy + h.d / 2),
      );
      if (hEdge < 10) {
        out.push({
          rule: 'Fan cutout',
          level: 'error',
          message: `${panel.name} fan mounting hole is ${String(r2(hEdge))} mm from edge (< 10 mm).`,
        });
        break;
      }
    }
  }
  for (const cup of hingeCups) {
    const dist = Math.hypot(c.cx - cup.cx, c.cy - cup.cy) - Math.max(boxW, boxH) / 2;
    if (dist < 50) {
      out.push({
        rule: 'Hinge zone',
        level: 'error',
        message: `${panel.name} ${c.label} intrudes within 50 mm of a 35 mm Euro hinge cup.`,
      });
      break;
    }
  }
}

function validateSingleCutout(
  p: EnclosureParams,
  panel: PanelSpec,
  c: PanelCutout,
  hingeCups: readonly PanelCutout[],
  out: ValidationIssue[],
): number {
  const edgeRec = Math.max(25, 1.5 * p.t); // [G] Section 9.4
  const jointZone = p.joinery === 'butt' ? p.t : p.t + 10; // [G] t + 10 mm
  const b = cutoutBox(c);
  const minEdge = Math.min(b.x0, panel.widthMm - b.x1, b.y0, panel.lengthMm - b.y1);
  if (minEdge < 12) {
    out.push({
      rule: 'Cutout edge margin',
      level: 'error',
      message: `${panel.name} ${c.label}: edge margin ${String(r2(minEdge))} mm is below 12 mm minimum.`,
    });
  } else if (minEdge < edgeRec) {
    out.push({
      rule: 'Cutout edge margin',
      level: 'warning',
      message: `${panel.name} ${c.label}: margin ${String(r2(minEdge))} mm < recommended ${String(r2(edgeRec))} mm.`,
    });
  }
  if ((panel.role === 'side' || panel.role === 'topBottom') && p.joinery !== 'butt') {
    const jointDist = Math.min(b.y0, panel.lengthMm - b.y1);
    if (jointDist < jointZone) {
      out.push({
        rule: 'Cutout to joint line',
        level: 'error',
        message: `${panel.name} ${c.label} is within t+10 mm (${String(r2(jointDist))} mm) of carcass joint line.`,
      });
    }
  }
  if (c.kind === 'window') {
    const winMargin = Math.max(40, 2 * p.t + 5); // [G] Section 9.4
    if (minEdge < winMargin) {
      out.push({
        rule: 'Rail/stile around window',
        level: 'warning',
        message: `${panel.name} window rail/stile (${String(r2(minEdge))} mm) < recommended ${String(r2(winMargin))} mm.`,
      });
    }
    if (p.windowCornerR > 0 && p.windowCornerR < p.bitDia / 2) {
      out.push({
        rule: 'Corner radius vs bit',
        level: 'error',
        message: `Window corner radius (${String(p.windowCornerR)} mm) < bit radius (${String(r2(p.bitDia / 2))} mm).`,
      });
    }
  }
  validateFanAndHingeZone(panel, c, b.x1 - b.x0, b.y1 - b.y0, hingeCups, out);
  return b.area;
}

function validatePanelCutouts(p: EnclosureParams, panel: PanelSpec, out: ValidationIssue[]): void {
  if (panel.role === 'glazing') return;
  const edgeRec = Math.max(25, 1.5 * p.t);
  const boxes = panel.cutouts.filter((c) => c.kind !== 'hingeCup' && c.kind !== 'windowRabbet');
  const hingeCups = panel.cutouts.filter((c) => c.kind === 'hingeCup');
  let openArea = 0;
  for (const c of boxes) {
    openArea += validateSingleCutout(p, panel, c, hingeCups, out);
  }
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const boxA = boxes[i];
      const boxB = boxes[j];
      if (!boxA || !boxB) continue;
      const a = cutoutBox(boxA);
      const b = cutoutBox(boxB);
      const gap = Math.max(a.x0 - b.x1, b.x0 - a.x1, a.y0 - b.y1, b.y0 - a.y1);
      if (gap < edgeRec) {
        out.push({
          rule: 'Cutout to cutout web',
          level: 'warning',
          message: `${panel.name}: web between cutouts (${String(r2(gap))} mm) < ${String(r2(edgeRec))} mm.`,
        });
      }
    }
  }
  const panelArea = Math.max(1, panel.widthMm * panel.lengthMm);
  if (openArea / panelArea > 0.5) {
    out.push({
      rule: 'Open area fraction',
      level: 'warning',
      message: `${panel.name} cutouts remove ${String(Math.round((openArea / panelArea) * 100))}% of face area (> 50%).`,
    });
  }
}

function validateDoorsAndGlazing(
  p: EnclosureParams,
  doorMeta: DoorCalcMeta,
  out: ValidationIssue[],
): void {
  if (doorMeta.enabled) {
    if (p.hingeCountOverride > 0 && p.hingeCountOverride < doorMeta.recommendedHingesPerLeaf) {
      out.push({
        rule: 'Hinge count',
        level: 'warning',
        message: `Hinge count (${String(p.hingeCountOverride)}) is below Blum recommendation (${String(doorMeta.recommendedHingesPerLeaf)}/leaf).`,
      });
    }
    if (p.reveal < doorMeta.minRevealMm || p.reveal > 5) {
      out.push({
        rule: 'Door reveal',
        level: 'warning',
        message: `Door reveal (${String(p.reveal)} mm) should stay in ${String(doorMeta.minRevealMm)}-5 mm.`,
      });
    }
    if (p.doorGasket && (p.gasketCompression < 0.25 || p.gasketCompression > 0.5)) {
      out.push({
        rule: 'Gasket compression',
        level: 'warning',
        message: `Gasket compression (${String(Math.round(p.gasketCompression * 100))}%) should be 25-50%.`,
      });
    }
    out.push({
      rule: 'Door swing',
      level: 'info',
      message: `Clear front swing space needed >= ${String(r2(doorMeta.leafW))} mm per leaf.`,
    });
  }
  if (p.windowEnabled) {
    const reqClear = computeGlazingThermalClearance(
      Math.max(p.windowW + 2 * p.windowBite, p.windowH + 2 * p.windowBite),
      p.windowMaterial,
      p.windowDarkTint,
    );
    if (p.windowClearance < reqClear) {
      out.push({
        rule: 'Glazing clearance',
        level: 'warning',
        message: `Glazing clearance (${String(p.windowClearance)} mm) < thermal allowance (${String(reqClear)} mm).`,
      });
    }
    if (p.windowMount === 'overlay') {
      out.push({
        rule: 'Glazing hole size',
        level: 'info',
        message: 'Surface-mount glazing: drill screw holes 2-3 mm oversize and tighten only snug.',
      });
    }
  }
}

function validateVentsBaseAndSheet(
  p: EnclosureParams,
  carcassDims: CarcassDims,
  panels: readonly PanelSpec[],
  drawerMeta: DrawerCalcMeta,
  bom: BomSummary,
  out: ValidationIssue[],
): void {
  if (p.ventKind === 'slots' && p.ventPitch - p.ventSlotW < p.t) {
    out.push({
      rule: 'Thin web between slots',
      level: 'warning',
      message: `Vent slot web (${String(r2(p.ventPitch - p.ventSlotW))} mm) is thinner than sheet t (${String(r2(p.t))} mm).`,
    });
  }
  if (p.glandThread !== 'none') {
    const gland = GLAND_SPECS[p.glandThread];
    const targetWallT = p.glandFace === 'back' && p.backType !== 'none' ? p.backT : p.t;
    if (gland.threadLenMm < targetWallT) {
      out.push({
        rule: 'Gland wall',
        level: 'warning',
        message: `${p.glandThread} thread (${String(gland.threadLenMm)} mm) < wall t (${String(r2(targetWallT))} mm); counterbore or use thin plate.`,
      });
    }
  }
  const eMpa = SHEET_PRESETS[p.sheetPreset].modulusMpa;
  const tbT = p.topBottomTOverride > 0 ? p.topBottomTOverride : p.t;
  const iMm4 = (carcassDims.D * tbT ** 3) / 12;
  const deltaMm =
    (p.payloadWeightKg * 9.81 * carcassDims.Wi ** 3) / (48 * eMpa * Math.max(1, iMm4));
  if (deltaMm > carcassDims.Wi / 300) {
    out.push({
      rule: 'Span deflection',
      level: 'warning',
      message: `Top span deflection (${String(r2(deltaMm))} mm) exceeds L/300 (${String(r2(carcassDims.Wi / 300))} mm).`,
    });
  }
  if (p.baseEnabled && p.casterCount > 0) {
    const minReq = (bom.totalWeightKg / Math.max(1, p.casterCount - 1)) * 1.25;
    if (p.casterRatingKg < minReq) {
      out.push({
        rule: 'Caster load',
        level: 'error',
        message: `Caster rating (${String(p.casterRatingKg)} kg) < required ${String(r2(minReq))} kg ((weight/(C-1))×1.25).`,
      });
    }
  }
  if (drawerMeta.enabled && drawerMeta.drawerCount > 0) {
    if (
      drawerMeta.drawerOuterW < 40 ||
      drawerMeta.drawerMaxH < 30 ||
      p.drawerSlideLen > carcassDims.D - p.t
    ) {
      out.push({
        rule: 'Drawer fit',
        level: 'error',
        message: `Drawer sizing (${String(r2(drawerMeta.drawerOuterW))}×${String(r2(drawerMeta.drawerMaxH))} mm) does not fit base opening/depth.`,
      });
    }
  }
  for (const panel of panels) {
    if (panel.role === 'glazing') continue;
    const fitsDirect = panel.lengthMm <= p.sheetH && panel.widthMm <= p.sheetW;
    const fitsRotated =
      p.grain === 'free' && panel.lengthMm <= p.sheetW && panel.widthMm <= p.sheetH;
    if (!fitsDirect && !fitsRotated) {
      out.push({
        rule: 'Sheet size',
        level: 'error',
        message: `${panel.name} (${String(r2(panel.lengthMm))}×${String(r2(panel.widthMm))} mm) exceeds sheet (${String(p.sheetW)}×${String(p.sheetH)} mm).`,
      });
    }
  }
}

/** Runs all Section 9.4 structural and manufacturing validators. */
export function validateEnclosure(
  p: EnclosureParams,
  panels: readonly PanelSpec[],
  carcassDims: CarcassDims,
  doorMeta: DoorCalcMeta,
  drawerMeta: DrawerCalcMeta,
  bom: BomSummary,
): readonly ValidationIssue[] {
  const out: ValidationIssue[] = [];
  validateThicknessAndJoinery(p, out);
  for (const panel of panels) {
    validatePanelCutouts(p, panel, out);
  }
  validateDoorsAndGlazing(p, doorMeta, out);
  validateVentsBaseAndSheet(p, carcassDims, panels, drawerMeta, bom, out);
  return out;
}
