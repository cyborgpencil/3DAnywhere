import { validateBoxSeal } from './boxSealHelper';
import { validateBoxWindow } from './boxWindowHelper';
import { handleMountLayout, r1, type RuggedBoxDims, type ScrewDims } from './ruggedBoxDims';
import { ruggedSealRim, ruggedWindowTarget } from './ruggedBoxTargets';

function hingeErrors(c: RuggedBoxDims, headH: number): string[] {
  const errors: string[] = [];
  const first = (c.hingeCenters[0] ?? 0) - c.hingeLen / 2 - headH;
  if (first < 3) {
    errors.push(
      `Hinge with ${String(c.screwLen)} mm screw does not fit the box width; shorten screw or widen box.`,
    );
  }
  for (let i = 0; i + 1 < c.hingeCenters.length; i += 1) {
    const gap = (c.hingeCenters[i + 1] ?? 0) - (c.hingeCenters[i] ?? 0) - c.hingeLen - headH;
    if (gap < 2) {
      errors.push(
        'Hinges overlap along the rear wall; disable Third center hinge, shorten hinge screws, or widen the box.',
      );
      break;
    }
  }
  return errors;
}

function handleErrors(c: RuggedBoxDims, sd: ScrewDims): string[] {
  if (!c.handle) return [];
  const errors: string[] = [];
  if (c.handleScrewLen < c.screwLen + c.d + 5 * c.k) {
    errors.push(
      'Handle screw length must exceed hinge/latch screw length to span the handle side arms.',
    );
  }
  const layout = handleMountLayout(c, sd.headH);
  const nutPad = c.nuts ? 2 * sd.nutH : 0;
  const innerSpan = layout.xR0 - layout.xL1 - nutPad;
  if (innerSpan < 14 * c.k) {
    errors.push('Front handle arms overlap; widen the box or adjust handle screw length.');
  }
  if (c.latches === 1) {
    const latchL = (c.latchCenters[0] ?? 0) - c.latchLen / 2 - sd.headH - 2;
    const latchR = (c.latchCenters[0] ?? 0) + c.latchLen / 2 + sd.headH + 2;
    if (layout.xL1 > latchL || layout.xR0 < latchR) {
      errors.push(
        'Front handle mounts overlap the single center latch; use 2 latches or widen the box.',
      );
    }
  }
  return errors;
}

function latchErrors(c: RuggedBoxDims, sd: ScrewDims): string[] {
  if (c.latches === 0) return [];
  const errors: string[] = [];
  const gap = c.latches === 2 ? c.Ow * 0.5 - c.latchLen - sd.headH : Infinity;
  const edge = (c.latchCenters[0] ?? 0) - c.latchLen / 2 - sd.headH;
  if (edge < 3 || gap < 2) {
    errors.push(
      `${String(c.latches)} latch${c.latches === 1 ? '' : 'es'} with ${String(c.screwLen)} mm screws do not fit the box width; shorten the screws or widen the box.`,
    );
  }
  if (c.ht < 14 * c.k + 2) errors.push('Top height is too small for the latch ears.');
  if (c.hb < 24 * c.k + 2) errors.push('Bottom height is too small for the latch catch ears.');
  if (c.latchThickness < 4 || c.latchThickness > 14) {
    errors.push('Latch thickness must be between 4 and 14 mm.');
  }
  if (c.latchTabLength < 3 || c.latchTabLength > 18) {
    errors.push('Latch pull tab length must be between 3 and 18 mm.');
  }
  if (c.latchStyle === 'draw' && (c.drawLeverOffset < 1.5 || c.drawLeverOffset > 10)) {
    errors.push('Draw lever offset must be between 1.5 and 10 mm.');
  }
  if (
    c.latchStyle === 'clip' &&
    (c.clipSnapClearance < 1.2 || c.clipSnapClearance > sd.holeD + 0.5)
  ) {
    errors.push(
      `Clip snap opening must be between 1.2 and ${String(r1(sd.holeD + 0.5))} mm for M${String(c.d)} hardware.`,
    );
  }
  const pT = c.hb + 7 * c.k;
  const span = c.latchStyle === 'clip' ? 16 * c.k : 22 * c.k;
  const pB = pT - span;
  if (pB - (3.2 * c.k + c.latchTabLength) < 0.5) {
    errors.push(
      'Latch pull tab extends below the bottom of the box; shorten latch pull tab or increase bottom height.',
    );
  }
  return errors;
}

function cornerErrors(c: RuggedBoxDims): string[] {
  const errors: string[] = [];
  const halfSpan = Math.min(c.Ow, c.Ol) / 2 - 1;
  const latchStart = c.latches > 0 ? (c.latchCenters[0] ?? 0) - c.latchLen / 2 : Infinity;
  const hingeStart = (c.hingeCenters[0] ?? 0) - c.hingeLen / 2;
  if (c.r < 0 || c.cornerChamfer < 0 || c.edgeChamfer < 0) {
    errors.push('Corner and edge sizes cannot be negative.');
  }
  if (c.cornerSize > halfSpan) {
    errors.push(
      c.cornerStyle === 'chamfered'
        ? 'Corner chamfer is too large for the box.'
        : 'Corner radius is too large for the box.',
    );
  }
  if (c.cornerSize > hingeStart - 2 || (c.latches > 0 && c.cornerSize > latchStart - 2)) {
    errors.push('Corner size overlaps the hinge or latches; reduce corner size or widen the box.');
  }
  const maxEdgeChamfer = r1(2 * c.t - 1.2);
  if (c.edgeChamfer > maxEdgeChamfer) {
    errors.push(
      `Top/bottom chamfer cannot exceed ${String(maxEdgeChamfer)} mm for a ${String(c.t)} mm wall.`,
    );
  }
  const ce = c.edgeChamfer;
  if (ce > 0 && (c.hb - ce < 9 * c.k + 1 || c.ht - ce < 9 * c.k + 1)) {
    errors.push(
      'Top/bottom chamfer overlaps the rear hinge; lower the chamfer or increase shell height.',
    );
  }
  if (c.latches > 0 && ce > 0 && (c.ht - ce < 14 * c.k + 1 || c.hb - ce < 24 * c.k + 1)) {
    errors.push(
      'Top/bottom chamfer overlaps the front latch ears; lower the chamfer or increase shell height.',
    );
  }
  if (
    c.reinforcedCorners &&
    (c.bumperArm > halfSpan ||
      c.bumperArm > hingeStart - 2 ||
      (c.latches > 0 && c.bumperArm > latchStart - 1.5))
  ) {
    errors.push(
      'Reinforced corners overlap the hinge or latches; reduce corner size or widen the box.',
    );
  }
  return errors;
}

function angleBreakErrors(
  label: string,
  breakHeight: number,
  breakInset: number,
  slopeH: number,
  innerInset: number,
  shellHeight: number,
  minWall: number,
  Ow: number,
  Ol: number,
  t: number,
  cavityLabel: string,
): string[] {
  const errors: string[] = [];
  if (breakHeight < 3 || breakHeight > 40) {
    errors.push(`${label} height must be between 3 and 40 mm.`);
  }
  if (breakInset < 1 || breakInset > 30) {
    errors.push(`${label} inset must be between 1 and 30 mm.`);
  }
  if (Ow - 2 * breakInset < 20 || Ol - 2 * breakInset < 20) {
    errors.push(`${label} inset is too wide for the box dimensions.`);
  }
  if (slopeH > t && (Ow - 2 * innerInset < 4 || Ol - 2 * innerInset < 4)) {
    errors.push(`${label} inset leaves too little ${cavityLabel}; lower break inset.`);
  }
  if (shellHeight - breakHeight < minWall) {
    errors.push(
      `${label} height overlaps the ${cavityLabel.includes('lid') ? 'lid' : 'bottom'} latch or hinge ears; lower break height or increase ${cavityLabel.includes('lid') ? 'top' : 'bottom'} height.`,
    );
  }
  return errors;
}

function lipAndLidErrors(c: RuggedBoxDims): string[] {
  const errors: string[] = [];
  if (c.lip) {
    if (c.lipHeight < 2 || c.lipHeight > 20) {
      errors.push('Lip height must be between 2 and 20 mm.');
    }
    if (c.lipDepth < 0.8 || c.lipDepth > 6) {
      errors.push('Lip depth must be between 0.8 and 6 mm.');
    }
    if (c.lipHeight + c.bottomSlopeH >= c.hb - 2) {
      errors.push(
        'Seam lip overlaps the bottom angle break or chamfer; lower lip height or increase bottom height.',
      );
    }
    if (c.lipHeight + c.topSlopeH >= c.ht - 1) {
      errors.push(
        'Seam lip overlaps the lid angle break or chamfer; lower lip height or increase top height.',
      );
    }
  }
  if (c.lidAngleBreak) {
    const minLidWall = c.latches > 0 ? 14 * c.k + 1 : 9 * c.k + 1;
    errors.push(
      ...angleBreakErrors(
        'Angle break',
        c.lidBreakHeight,
        c.lidBreakInset,
        c.topSlopeH,
        c.topInnerInset,
        c.ht,
        minLidWall,
        c.Ow,
        c.Ol,
        c.t,
        'inner lid cavity',
      ),
    );
  }
  if (c.bottomAngleBreak) {
    const latchWall = c.latchStyle === 'clip' ? 16 * c.k + 1 : 22 * c.k + 1;
    const minBottomWall = c.latches > 0 || c.handle ? latchWall : 9 * c.k + 1;
    errors.push(
      ...angleBreakErrors(
        'Bottom angle break',
        c.bottomBreakHeight,
        c.bottomBreakInset,
        c.bottomSlopeH,
        c.bottomInnerInset,
        c.hb,
        minBottomWall,
        c.Ow,
        c.Ol,
        c.t,
        'inner bottom cavity',
      ),
    );
  }
  return errors;
}

function gussetErrors(c: RuggedBoxDims): string[] {
  if (!c.gussets) return [];
  const errors: string[] = [];
  if (c.gussetThick < 2 || c.gussetThick > 10) {
    errors.push('Gusset rib width must be between 2 and 10 mm.');
  }
  if (c.gussetDepth < 1.5 || c.gussetDepth > 8) {
    errors.push('Gusset rib depth must be between 1.5 and 8 mm.');
  }
  if (c.latches > 0 && c.latchLen - 2 * c.gussetThick - 0.6 * c.k < 8 * c.k) {
    errors.push(
      'Gusset rib width is too wide for the latch screw length; reduce gusset width or lengthen the screws.',
    );
  }
  if (c.gussetThick > c.sw - 0.5) {
    errors.push(
      'Gusset rib width exceeds the hinge knuckle width; reduce gusset width or lengthen the hinge screw.',
    );
  }
  return errors;
}

/** Plain-language problems that stop the box from being generated (empty when it fits). */
export function validateRugged(c: RuggedBoxDims, sd: ScrewDims): string[] {
  const errors: string[] = [];
  if (c.t < 1.6) errors.push('Wall must be at least 1.6 mm.');
  if (c.t >= c.hb || c.t >= c.ht) errors.push('Wall must be thinner than both shell heights.');
  errors.push(...cornerErrors(c));
  errors.push(...lipAndLidErrors(c));
  errors.push(...gussetErrors(c));
  errors.push(...hingeErrors(c, sd.headH));
  errors.push(...latchErrors(c, sd));
  errors.push(...handleErrors(c, sd));
  errors.push(...validateBoxWindow(c.window, ruggedWindowTarget(c)));
  errors.push(...validateBoxSeal(c.seal, ruggedSealRim(c)));
  if (c.hb < 12 || c.ht < 12) errors.push('Both shells must be at least 12 mm tall.');
  return errors;
}
