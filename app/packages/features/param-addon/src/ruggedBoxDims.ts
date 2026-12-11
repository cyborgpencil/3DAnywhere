export const r3 = (n: number): number => Math.round(n * 1000) / 1000;
export const r1 = (n: number): number => Math.round(n * 10) / 10;

export type CornerStyle = 'rounded' | 'chamfered' | 'square';

export type ScrewDims = {
  readonly headD: number;
  readonly headH: number;
  readonly socketAF: number;
  readonly socketDepth: number;
  readonly holeD: number;
};

/** DIN 912 socket head cap screw proportions for a nominal diameter (mm). */
export function screwDims(d: number): ScrewDims {
  const table: readonly (readonly [number, number, number])[] = [
    [2, 3.8, 1.5],
    [2.5, 4.5, 2],
    [3, 5.5, 2.5],
    [4, 7, 3],
    [5, 8.5, 4],
    [6, 10, 5],
  ];
  const hit = table.find(([nd]) => Math.abs(nd - d) < 0.01);
  const headD = hit ? hit[1] : r1(1.75 * d + 0.25);
  const socketAF = hit ? hit[2] : r1(0.8 * d);
  return { headD, headH: d, socketAF, socketDepth: r1(d * 0.5), holeD: r1(d + 0.4) };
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
  readonly gussets: boolean;
  readonly gussetThick: number;
  readonly gussetDepth: number;
  readonly earW: number;
  readonly latches: number;
  readonly latchStyle: 'clip' | 'draw';
  readonly handle: boolean;
  readonly d: number;
  /** Scale of every hardware-related feature against an M3 screw. */
  readonly k: number;
  readonly screwLen: number;
  readonly handleScrewLen: number;
  readonly hingeLen: number;
  readonly x0: number;
  readonly sw: number;
  readonly latchLen: number;
  readonly latchCenters: readonly number[];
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

/** Reads the named parameters and derives corner, gusset, hinge, latch and handle geometry. */
export function readRuggedDims(v: Values): RuggedBoxDims {
  const t = numberOf(v, 't', 3);
  const Ow = r3(numberOf(v, 'iw', 200) + 2 * t);
  const Ol = r3(numberOf(v, 'il', 150) + 2 * t);
  const d = numberOf(v, 'screwD', 3);
  const screwLen = numberOf(v, 'screwLen', 40);
  const handleScrewLen = numberOf(v, 'handleScrewLen', 55);
  const latches = Math.min(2, Math.max(0, Math.round(Number(v.latches ?? 2))));
  const hingeLen = r3(screwLen + d);
  const handleLen = r3(handleScrewLen + d);
  const centers = latches === 0 ? [] : latches === 1 ? [Ow / 2] : [Ow * 0.25, Ow * 0.75];
  const cornerStyle = readCornerStyle(v);
  const r = numberOf(v, 'r', 8);
  const cornerChamfer = numberOf(v, 'cornerChamfer', 8);
  const cornerSize =
    cornerStyle === 'rounded' ? r : cornerStyle === 'chamfered' ? cornerChamfer : 0;
  const edgeChamfer = numberOf(v, 'edgeChamfer', 2);
  const reinforcedCorners = v.reinforcedCorners === undefined ? true : v.reinforcedCorners === true;
  const bumperExtra = 2;
  const bumperArm = r3(Math.max(cornerSize + 4, 10));
  const gussets = v.gussets === undefined ? true : v.gussets === true;
  const gussetThick = numberOf(v, 'gussetThick', 4);
  const gussetDepth = numberOf(v, 'gussetDepth', 3.5);
  const k = d / 3;
  const earW = r3(gussets ? gussetThick : 4 * k);
  return {
    Ow,
    Ol,
    hb: numberOf(v, 'hb', 60),
    ht: numberOf(v, 'ht', 40),
    t,
    cornerStyle,
    r,
    cornerChamfer,
    cornerSize,
    edgeChamfer,
    reinforcedCorners,
    bumperExtra,
    bumperArm,
    gussets,
    gussetThick,
    gussetDepth,
    earW,
    latches,
    latchStyle: v.latchStyle === 'clip' ? 'clip' : 'draw',
    handle: v.handle === true,
    d,
    k,
    screwLen,
    handleScrewLen,
    hingeLen,
    x0: r3((Ow - hingeLen) / 2),
    sw: r3(hingeLen / 3),
    latchLen: hingeLen,
    latchCenters: centers.map(r3),
    handleLen,
    hx0: r3((Ow - handleLen) / 2),
  };
}

function latchErrors(c: RuggedBoxDims, headH: number): string[] {
  if (c.latches === 0) return [];
  const errors: string[] = [];
  const gap = c.latches === 2 ? c.Ow * 0.5 - c.latchLen - headH : Infinity;
  const edge = (c.latchCenters[0] ?? 0) - c.latchLen / 2 - headH;
  if (edge < 3 || gap < 2) {
    errors.push(
      `${String(c.latches)} latch${c.latches === 1 ? '' : 'es'} with ${String(c.screwLen)} mm screws do not fit the box width; shorten the screws or widen the box.`,
    );
  }
  if (c.ht < 14 * c.k + 2) errors.push('Top height is too small for the latch ears.');
  if (c.hb < 24 * c.k + 2) errors.push('Bottom height is too small for the latch catch ears.');
  return errors;
}

function cornerErrors(c: RuggedBoxDims): string[] {
  const errors: string[] = [];
  const halfSpan = Math.min(c.Ow, c.Ol) / 2 - 1;
  const latchStart = c.latches > 0 ? (c.latchCenters[0] ?? 0) - c.latchLen / 2 : Infinity;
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
  if (c.cornerSize > c.x0 - 2 || (c.latches > 0 && c.cornerSize > latchStart - 2)) {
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
  if (c.handle && ce > 0 && (c.hx0 < ce + 1 || c.Ol / 2 - 5 * c.k < ce + 1)) {
    errors.push(
      'Top/bottom chamfer overlaps the handle posts; lower the chamfer or widen the box.',
    );
  }
  if (
    c.reinforcedCorners &&
    (c.bumperArm > halfSpan ||
      c.bumperArm > c.x0 - 2 ||
      (c.latches > 0 && c.bumperArm > latchStart - 1.5))
  ) {
    errors.push(
      'Reinforced corners overlap the hinge or latches; reduce corner size or widen the box.',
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
export function validateRugged(c: RuggedBoxDims, headH: number): string[] {
  const errors: string[] = [];
  const need = (len: number): number => len + 2 * headH + 6;
  if (c.t < 1.6) errors.push('Wall must be at least 1.6 mm.');
  if (c.t >= c.hb || c.t >= c.ht) errors.push('Wall must be thinner than both shell heights.');
  errors.push(...cornerErrors(c));
  errors.push(...gussetErrors(c));
  if (c.Ow < need(c.hingeLen)) {
    errors.push(
      `Box is too narrow for a ${String(c.screwLen)} mm hinge screw: outer width must be at least ${String(r1(need(c.hingeLen)))} mm.`,
    );
  }
  errors.push(...latchErrors(c, headH));
  if (c.handle && c.Ow < need(c.handleLen)) {
    errors.push(
      `Box is too narrow for a ${String(c.handleScrewLen)} mm handle screw: outer width must be at least ${String(r1(need(c.handleLen)))} mm.`,
    );
  }
  if (c.hb < 12 || c.ht < 12) errors.push('Both shells must be at least 12 mm tall.');
  return errors;
}
