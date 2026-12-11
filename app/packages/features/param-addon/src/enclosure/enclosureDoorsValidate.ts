import { r2 } from './enclosureParams';
import type { CarcassDims, DoorCalcMeta, EnclosureParams, ValidationIssue } from './enclosureTypes';

function validateSlidingGrooves(
  p: EnclosureParams,
  carcassDims: CarcassDims,
  doorMeta: DoorCalcMeta,
  out: ValidationIssue[],
): void {
  const tbT = p.topBottomTOverride > 0 ? p.topBottomTOverride : p.t;
  const minTopGroove = p.slidingBottomGrooveMm + doorMeta.slidingLiftClearanceMm;
  if (p.slidingTopGrooveMm <= minTopGroove) {
    out.push({
      rule: 'Sliding lift-in groove',
      level: 'error',
      message: `Top groove (${String(r2(p.slidingTopGrooveMm))} mm) must exceed bottom groove + 2 mm (${String(r2(minTopGroove))} mm) to lift panels in.`,
    });
  } else if (doorMeta.slidingTopEngagementMm < 3) {
    out.push({
      rule: 'Sliding top engagement',
      level: 'warning',
      message: `Dropped top engagement (${String(r2(doorMeta.slidingTopEngagementMm))} mm) is below 3 mm recommended.`,
    });
  }
  if (p.slidingGrooveClearMm <= 0) {
    out.push({
      rule: 'Sliding groove width',
      level: 'error',
      message: `Groove width (${String(r2(doorMeta.slidingGrooveW))} mm) must be wider than panel t (${String(r2(p.slidingPanelT))} mm).`,
    });
  } else if (p.slidingGrooveClearMm < 1 || p.slidingGrooveClearMm > 2) {
    out.push({
      rule: 'Sliding groove width',
      level: 'warning',
      message: `Groove clearance (+${String(r2(p.slidingGrooveClearMm))} mm) works best in 1-2 mm range.`,
    });
  }
  if (p.slidingTrackType === 'woodDado') {
    const maxGroove = Math.max(p.slidingTopGrooveMm, p.slidingBottomGrooveMm);
    if (maxGroove > tbT * 0.5 + 0.001) {
      out.push({
        rule: 'Sliding groove depth',
        level: 'error',
        message: `Max groove depth (${String(r2(maxGroove))} mm) exceeds rail t/2 (${String(r2(tbT * 0.5))} mm).`,
      });
    } else if (maxGroove > tbT / 3 + 0.05) {
      out.push({
        rule: 'Sliding groove depth',
        level: 'warning',
        message: `Groove depth (${String(r2(maxGroove))} mm) exceeds recommended t/3 (${String(r2(tbT / 3))} mm).`,
      });
    }
  }
  if (p.slidingGrooveWebMm < 3) {
    out.push({
      rule: 'Sliding groove web',
      level: 'error',
      message: `Web between parallel grooves (${String(r2(p.slidingGrooveWebMm))} mm) must be >= 3 mm.`,
    });
  }
  if (doorMeta.slidingTotalTrackDepthMm > carcassDims.D - p.t) {
    out.push({
      rule: 'Sliding groove web',
      level: 'error',
      message: `Total track depth (${String(r2(doorMeta.slidingTotalTrackDepthMm))} mm) exceeds enclosure depth.`,
    });
  }
}

function validateSlidingDoors(
  p: EnclosureParams,
  carcassDims: CarcassDims,
  doorMeta: DoorCalcMeta,
  out: ValidationIssue[],
): void {
  if (p.slidingOverlapMm < 25) {
    out.push({
      rule: 'Sliding overlap',
      level: 'error',
      message: `Center overlap (${String(r2(p.slidingOverlapMm))} mm) must be >= 25 mm for bypass seal.`,
    });
  }
  validateSlidingGrooves(p, carcassDims, doorMeta, out);
  if (doorMeta.slidingPanelW < 150) {
    out.push({
      rule: 'Sliding panel width',
      level: 'warning',
      message: `Sliding panel width (${String(r2(doorMeta.slidingPanelW))} mm) < 150 mm; panels may rack.`,
    });
  } else if (doorMeta.slidingPanelW > 900 || doorMeta.slidingPanelW > p.sheetW) {
    out.push({
      rule: 'Sliding panel width',
      level: 'warning',
      message: `Sliding panel width (${String(r2(doorMeta.slidingPanelW))} mm) exceeds 900 mm span or sheet width.`,
    });
  }
  out.push({
    rule: 'Sliding opening access',
    level: 'info',
    message: 'Only half the opening is open at once (2-panel bypass, zero front swing space).',
  });
}

function validateHingedDoors(
  p: EnclosureParams,
  carcassDims: CarcassDims,
  doorMeta: DoorCalcMeta,
  out: ValidationIssue[],
): void {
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
  const sideDesc =
    doorMeta.leafCount === 1 && p.doorStyle !== 'liftOff'
      ? `${p.hingeSide}-hinged single leaf`
      : `${String(doorMeta.leafCount)} leaf(s)`;
  const ratioPct = Math.round((doorMeta.leafW / Math.max(1, carcassDims.W)) * 100);
  out.push({
    rule: 'Door swing',
    level: 'info',
    message: `${sideDesc}: clear front swing space needed >= ${String(r2(doorMeta.leafW))} mm (${String(ratioPct)}% of width).`,
  });
}

/** Validates Single, French, Overlay/Inset/Lift-off, and Sliding bypass door rules. */
export function validateDoorOptions(
  p: EnclosureParams,
  carcassDims: CarcassDims,
  doorMeta: DoorCalcMeta,
  out: ValidationIssue[],
): void {
  if (!doorMeta.enabled) return;
  if (doorMeta.isSliding) {
    validateSlidingDoors(p, carcassDims, doorMeta, out);
  } else {
    validateHingedDoors(p, carcassDims, doorMeta, out);
  }
}
