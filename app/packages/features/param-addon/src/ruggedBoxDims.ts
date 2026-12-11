export const r3 = (n: number): number => Math.round(n * 1000) / 1000;
export const r1 = (n: number): number => Math.round(n * 10) / 10;

export type CornerStyle = 'rounded' | 'chamfered' | 'square';

export type ScrewDims = {
  readonly headD: number;
  readonly headH: number;
  readonly socketAF: number;
  readonly socketDepth: number;
  readonly holeD: number;
  readonly nutAF: number;
  readonly nutH: number;
  readonly insertOD: number;
  readonly insertLen: number;
};

/** DIN 912 screw, DIN 934 hex nut, and heat-set insert proportions for a nominal diameter (mm). */
export function screwDims(d: number): ScrewDims {
  const table: readonly (readonly [number, number, number, number, number, number, number])[] = [
    [2, 3.8, 1.5, 4.0, 1.6, 3.2, 3.0],
    [2.5, 4.5, 2, 5.0, 2.0, 3.6, 3.5],
    [3, 5.5, 2.5, 5.5, 2.4, 4.2, 4.0],
    [4, 7, 3, 7.0, 3.2, 5.6, 5.0],
    [5, 8.5, 4, 8.0, 4.7, 7.0, 6.0],
    [6, 10, 5, 10.0, 5.2, 8.4, 8.0],
  ];
  const hit = table.find(([nd]) => Math.abs(nd - d) < 0.01);
  const headD = hit ? hit[1] : r1(1.75 * d + 0.25);
  const socketAF = hit ? hit[2] : r1(0.8 * d);
  const nutAF = hit ? hit[3] : r1(1.8 * d);
  const nutH = hit ? hit[4] : r1(0.8 * d);
  const insertOD = hit ? hit[5] : r1(1.5 * d);
  const insertLen = hit ? hit[6] : r1(1.3 * d);
  return {
    headD,
    headH: d,
    socketAF,
    socketDepth: r1(d * 0.5),
    holeD: r1(d + 0.4),
    nutAF,
    nutH,
    insertOD,
    insertLen,
  };
}

export type RuggedBoxDims = {
  readonly Ow: number;
  readonly Ol: number;
  readonly hb: number;
  readonly ht: number;
  readonly t: number;
  readonly cornerStyle: CornerStyle;
  readonly r: number;
  readonly cornerChamfer: number;
  readonly cornerSize: number;
  readonly edgeChamfer: number;
  readonly reinforcedCorners: boolean;
  readonly bumperExtra: number;
  readonly bumperArm: number;
  readonly lip: boolean;
  readonly lipHeight: number;
  readonly lipDepth: number;
  readonly lipOff: number;
  readonly lidAngleBreak: boolean;
  readonly lidBreakHeight: number;
  readonly lidBreakInset: number;
  readonly topSlopeH: number;
  readonly topSlopeD: number;
  readonly topInnerInset: number;
  readonly gussets: boolean;
  readonly gussetThick: number;
  readonly gussetDepth: number;
  readonly earW: number;
  readonly latches: number;
  readonly latchStyle: 'clip' | 'draw';
  readonly latchThickness: number;
  readonly latchTabLength: number;
  readonly drawLeverOffset: number;
  readonly clipSnapClearance: number;
  readonly centerHinge: boolean;
  readonly handle: boolean;
  readonly nuts: boolean;
  readonly threadedInserts: boolean;
  readonly d: number;
  /** Scale of every hardware-related feature against an M3 screw. */
  readonly k: number;
  readonly screwLen: number;
  readonly handleScrewLen: number;
  readonly hingeLen: number;
  readonly x0: number;
  readonly hingeCenters: readonly number[];
  readonly sw: number;
  readonly latchLen: number;
  readonly latchCenters: readonly number[];
  readonly handleArmW: number;
  readonly handleLen: number;
  readonly hx0: number;
};

type Values = Readonly<Record<string, number | string | boolean>>;

function numberOf(v: Values, key: string, dflt: number): number {
  const raw = v[key];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : dflt;
}

function readCornerStyle(v: Values): CornerStyle {
  if (v.cornerStyle === 'chamfered') return 'chamfered';
  if (v.cornerStyle === 'square') return 'square';
  return 'rounded';
}

function readLipAndLid(v: Values, t: number, edgeChamfer: number) {
  const lip = v.lip === undefined ? true : v.lip === true;
  const lipHeight = numberOf(v, 'lipHeight', 6);
  const lipDepth = numberOf(v, 'lipDepth', 2);
  const lidAngleBreak = v.lidAngleBreak === undefined ? true : v.lidAngleBreak === true;
  const lidBreakHeight = numberOf(v, 'lidBreakHeight', 12);
  const lidBreakInset = numberOf(v, 'lidBreakInset', 8);
  const ce = edgeChamfer >= 0.25 ? edgeChamfer : 0;
  const topSlopeH = lidAngleBreak ? lidBreakHeight : ce;
  const topSlopeD = lidAngleBreak ? lidBreakInset : ce;
  const topInnerInset =
    lidAngleBreak && topSlopeH > t
      ? Math.max(
          t,
          r3(
            topSlopeD * ((topSlopeH - t) / topSlopeH) +
              (t * Math.hypot(topSlopeH, topSlopeD)) / topSlopeH,
          ),
        )
      : t;
  return {
    lip,
    lipHeight,
    lipDepth,
    lipOff: lip ? lipDepth : 0,
    lidAngleBreak,
    lidBreakHeight,
    lidBreakInset,
    topSlopeH,
    topSlopeD,
    topInnerInset,
    bumperExtra: lip ? r3(lipDepth + 1.0) : 2,
  };
}

/** Reads the named parameters and derives corner, lip, lid, gusset, hinge, latch and handle geometry. */
export function readRuggedDims(v: Values): RuggedBoxDims {
  const t = numberOf(v, 't', 3);
  const Ow = r3(numberOf(v, 'iw', 200) + 2 * t);
  const Ol = r3(numberOf(v, 'il', 150) + 2 * t);
  const ht = numberOf(v, 'ht', 40);
  const d = numberOf(v, 'screwD', 3);
  const screwLen = numberOf(v, 'screwLen', 40);
  const handleScrewLen = numberOf(v, 'handleScrewLen', 55);
  const latches = Math.min(2, Math.max(0, Math.round(Number(v.latches ?? 2))));
  const sd = screwDims(d);
  const hingeLen = r3(Math.max(12, screwLen - sd.nutH - 0.2 * d));
  const handleLen = r3(handleScrewLen + d);
  const centers = latches === 0 ? [] : latches === 1 ? [Ow / 2] : [Ow * 0.25, Ow * 0.75];
  const centerHinge = latches === 2 && v.centerHinge === true;
  const hingeCenters =
    latches === 2
      ? centerHinge
        ? [Ow * 0.25, Ow * 0.5, Ow * 0.75]
        : [Ow * 0.25, Ow * 0.75]
      : [Ow / 2];
  const cornerStyle = readCornerStyle(v);
  const r = numberOf(v, 'r', 8);
  const cornerChamfer = numberOf(v, 'cornerChamfer', 8);
  const cornerSize =
    cornerStyle === 'rounded' ? r : cornerStyle === 'chamfered' ? cornerChamfer : 0;
  const edgeChamfer = numberOf(v, 'edgeChamfer', 2);
  const reinforcedCorners = v.reinforcedCorners === undefined ? true : v.reinforcedCorners === true;
  const lipAndLid = readLipAndLid(v, t, edgeChamfer);
  const bumperArm = r3(Math.max(cornerSize + 4, 10));
  const gussets = v.gussets === undefined ? true : v.gussets === true;
  const gussetThick = numberOf(v, 'gussetThick', 4);
  const gussetDepth = numberOf(v, 'gussetDepth', 3.5);
  const k = d / 3;
  const nuts = v.nuts === undefined ? true : v.nuts === true;
  const threadedInserts = v.threadedInserts === true;
  const handleArmW = r3(Math.max(4 * k, handleScrewLen - sd.nutH - 0.2 * d - hingeLen - 0.3 * k));
  return {
    Ow,
    Ol,
    hb: numberOf(v, 'hb', 60),
    ht,
    t,
    cornerStyle,
    r,
    cornerChamfer,
    cornerSize,
    edgeChamfer,
    reinforcedCorners,
    bumperArm,
    ...lipAndLid,
    gussets,
    gussetThick,
    gussetDepth,
    earW: r3(gussets ? gussetThick : 4 * k),
    latches,
    latchStyle: v.latchStyle === 'clip' ? 'clip' : 'draw',
    latchThickness: numberOf(v, 'latchThickness', 7.5),
    latchTabLength: numberOf(v, 'latchTabLength', 8),
    drawLeverOffset: numberOf(v, 'drawLeverOffset', 4.5),
    clipSnapClearance: numberOf(v, 'clipSnapClearance', 2.6),
    centerHinge,
    handle: v.handle === true,
    nuts,
    threadedInserts,
    d,
    k,
    screwLen,
    handleScrewLen,
    hingeLen,
    x0: r3((hingeCenters[0] ?? Ow / 2) - hingeLen / 2),
    hingeCenters: hingeCenters.map(r3),
    sw: r3(hingeLen / 3),
    latchLen: hingeLen,
    latchCenters: centers.map(r3),
    handleArmW,
    handleLen,
    hx0: r3((Ow - handleLen) / 2),
  };
}

export type HandleMountLayout = {
  readonly separateMounts: boolean;
  readonly mountLen: number;
  readonly leftStart: number;
  readonly rightEnd: number;
  readonly xL0: number;
  readonly xL1: number;
  readonly xR0: number;
  readonly xR1: number;
};

/** Computes aligned front handle arm and bottom mount coordinates for 0, 1, or 2 latches. */
export function handleMountLayout(c: RuggedBoxDims, headH: number): HandleMountLayout {
  const k = c.k;
  if (c.latches === 2) {
    const xa1 = (c.latchCenters[0] ?? 0) - c.latchLen / 2;
    const xb1 = xa1 + c.latchLen;
    const xa2 = (c.latchCenters[1] ?? 0) - c.latchLen / 2;
    const xb2 = xa2 + c.latchLen;
    const xL0 = r3(xb1 + 0.3 * k);
    const xR1 = r3(xa2 - 0.3 * k);
    return {
      separateMounts: false,
      mountLen: c.latchLen,
      leftStart: r3(xa1),
      rightEnd: r3(xb2),
      xL0,
      xL1: r3(xL0 + c.handleArmW),
      xR0: r3(xR1 - c.handleArmW),
      xR1,
    };
  }
  const sd = screwDims(c.d);
  const stackLen = r3(c.handleScrewLen - sd.nutH - 0.2 * c.d);
  const mountLen = r3(Math.max(8 * k, stackLen - c.handleArmW - 0.3 * k));
  const leftStart = r3(Math.max(c.bumperArm + 2, headH + 4));
  const rightEnd = r3(c.Ow - leftStart);
  const xL0 = r3(leftStart + mountLen + 0.3 * k);
  const xR1 = r3(rightEnd - mountLen - 0.3 * k);
  return {
    separateMounts: true,
    mountLen,
    leftStart,
    rightEnd,
    xL0,
    xL1: r3(xL0 + c.handleArmW),
    xR0: r3(xR1 - c.handleArmW),
    xR1,
  };
}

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

function lipAndLidErrors(c: RuggedBoxDims): string[] {
  const errors: string[] = [];
  if (c.lip) {
    if (c.lipHeight < 2 || c.lipHeight > 20) {
      errors.push('Lip height must be between 2 and 20 mm.');
    }
    if (c.lipDepth < 0.8 || c.lipDepth > 6) {
      errors.push('Lip depth must be between 0.8 and 6 mm.');
    }
    if (c.lipHeight + c.edgeChamfer >= c.hb - 2) {
      errors.push(
        'Seam lip overlaps the bottom edge chamfer; lower lip height or increase bottom height.',
      );
    }
    if (c.lipHeight + c.topSlopeH >= c.ht - 1) {
      errors.push(
        'Seam lip overlaps the lid angle break or chamfer; lower lip height or increase top height.',
      );
    }
  }
  if (c.lidAngleBreak) {
    if (c.lidBreakHeight < 3 || c.lidBreakHeight > 40) {
      errors.push('Angle break height must be between 3 and 40 mm.');
    }
    if (c.lidBreakInset < 1 || c.lidBreakInset > 30) {
      errors.push('Angle break inset must be between 1 and 30 mm.');
    }
    if (c.Ow - 2 * c.lidBreakInset < 20 || c.Ol - 2 * c.lidBreakInset < 20) {
      errors.push('Angle break inset is too wide for the box dimensions.');
    }
    if (c.topSlopeH > c.t && (c.Ow - 2 * c.topInnerInset < 4 || c.Ol - 2 * c.topInnerInset < 4)) {
      errors.push('Angle break inset leaves too little inner lid cavity; lower break inset.');
    }
    const minLidWall = c.latches > 0 ? 14 * c.k + 1 : 9 * c.k + 1;
    if (c.ht - c.lidBreakHeight < minLidWall) {
      errors.push(
        'Angle break height overlaps the lid latch or hinge ears; lower break height or increase top height.',
      );
    }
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
  if (c.hb < 12 || c.ht < 12) errors.push('Both shells must be at least 12 mm tall.');
  return errors;
}
