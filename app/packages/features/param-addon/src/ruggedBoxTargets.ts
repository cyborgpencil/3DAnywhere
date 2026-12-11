import type { BoxSealRimGeometry } from './boxSealHelper';
import type { BoxWindowWallTarget } from './boxWindowHelper';
import { r3, type RuggedBoxDims } from './ruggedBoxDims';

/** Resolves the target shell and flat usable face bounds for all 6 Rugged Box sides. */
export function ruggedWindowTarget(c: RuggedBoxDims): BoxWindowWallTarget {
  const side = c.window.side;
  const wallT = c.t;
  const lipH = c.lip ? c.lipHeight : 0;
  if (side === 'lid' || side === 'bottom') {
    const isLid = side === 'lid';
    const slopeD = isLid ? c.topSlopeD : c.bottomSlopeD;
    const inset = r3(slopeD + c.t + 1);
    return {
      body: isLid ? 'lid' : 'bottom',
      shellLabel: isLid ? 'lid top' : 'bottom floor',
      base: 'XY',
      outerPlaneOffset: isLid ? r3(c.hb + c.ht + 0.5) : -0.5,
      extrudeDirToInner: isLid ? 'negative' : 'positive',
      innerPlaneOffset: isLid ? r3(c.hb + c.ht - wallT) : wallT,
      extrudeDirToOuter: isLid ? 'positive' : 'negative',
      wallThickness: wallT,
      minU: inset,
      maxU: r3(c.Ow - inset),
      minV: inset,
      maxV: r3(c.Ol - inset),
    };
  }
  const zLow = r3(c.bottomSlopeH + 1);
  const zHigh = r3(c.hb - lipH - 1);
  if (side === 'front' || side === 'back') {
    const isFront = side === 'front';
    const padX = r3(c.t + c.cornerSize + 2);
    return {
      body: 'bottom',
      shellLabel: isFront ? 'front' : 'back',
      base: 'XZ',
      outerPlaneOffset: isFront ? -0.5 : r3(c.Ol + 0.5),
      extrudeDirToInner: isFront ? 'positive' : 'negative',
      innerPlaneOffset: isFront ? wallT : r3(c.Ol - wallT),
      extrudeDirToOuter: isFront ? 'negative' : 'positive',
      wallThickness: wallT,
      minU: padX,
      maxU: r3(c.Ow - padX),
      minV: r3(-zHigh),
      maxV: r3(-zLow),
    };
  }
  const isLeft = side === 'left';
  const padY = r3(c.t + c.cornerSize + 2);
  return {
    body: 'bottom',
    shellLabel: isLeft ? 'left' : 'right',
    base: 'YZ',
    outerPlaneOffset: isLeft ? -0.5 : r3(c.Ow + 0.5),
    extrudeDirToInner: isLeft ? 'positive' : 'negative',
    innerPlaneOffset: isLeft ? wallT : r3(c.Ow - wallT),
    extrudeDirToOuter: isLeft ? 'negative' : 'positive',
    wallThickness: wallT,
    minU: padY,
    maxU: r3(c.Ol - padY),
    minV: zLow,
    maxV: zHigh,
  };
}

/** Derives parting rim geometry for Rugged Box seal grooves, reusing the existing perimeter seam lip. */
export function ruggedSealRim(c: RuggedBoxDims): BoxSealRimGeometry {
  const maxBot = r3(c.hb - c.bottomSlopeH - c.t - 1);
  const maxTop = r3(c.ht - c.topSlopeH - c.t - 1);
  return {
    bottomBody: 'bottom',
    lidBody: 'lid',
    Ow: c.Ow,
    Ol: c.Ol,
    bottomOriginX: 0,
    bottomOriginY: 0,
    lidOriginX: 0,
    lidOriginY: 0,
    cornerStyle: c.cornerStyle,
    cornerSize: c.cornerSize,
    rimOuterExpand: c.lipOff,
    rimInnerInset: c.t,
    bottomRimZ: c.hb,
    lidRimZ: c.hb,
    lidCutDirection: 'positive',
    lidTongueDirection: 'negative',
    maxGrooveDepth: Math.max(0.5, Math.min(maxBot, maxTop)),
  };
}

/** Formats corner, chamfer, lip, angle break, and gusset summary text for Rugged Box. */
export function summarizeRuggedCorners(c: RuggedBoxDims): string {
  const styleText =
    c.cornerStyle === 'chamfered'
      ? `chamfer ${String(c.cornerChamfer)} mm`
      : c.cornerStyle === 'square' || c.cornerSize < 0.25
        ? 'square corners'
        : `corner radius ${String(c.r)} mm (inner ${String(r3(Math.max(0, c.r - c.t)))} mm)`;
  const extras: string[] = [];
  if (c.edgeChamfer >= 0.25) extras.push(`edge chamfer ${String(c.edgeChamfer)} mm`);
  if (c.lip) extras.push(`seam lip ${String(c.lipHeight)}x${String(c.lipDepth)} mm`);
  if (c.lidAngleBreak) {
    extras.push(`lid break ${String(c.lidBreakHeight)}x${String(c.lidBreakInset)} mm`);
  }
  if (c.bottomAngleBreak) {
    extras.push(`bottom break ${String(c.bottomBreakHeight)}x${String(c.bottomBreakInset)} mm`);
  }
  if (c.reinforcedCorners) extras.push('reinforced corners');
  if (c.gussets) {
    extras.push(`latch & hinge gussets ${String(c.gussetThick)}x${String(c.gussetDepth)} mm`);
  }
  return [styleText, ...extras].join(', ');
}
