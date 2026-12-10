export const r3 = (n: number): number => Math.round(n * 1000) / 1000;
export const r1 = (n: number): number => Math.round(n * 10) / 10;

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
  readonly r: number;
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

/** Reads the named parameters and derives hinge, latch and handle placement from them. */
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
  return {
    Ow,
    Ol,
    hb: numberOf(v, 'hb', 60),
    ht: numberOf(v, 'ht', 40),
    t,
    r: numberOf(v, 'r', 8),
    latches,
    latchStyle: v.latchStyle === 'clip' ? 'clip' : 'draw',
    handle: v.handle === true,
    d,
    k: d / 3,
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

/** Plain-language problems that stop the box from being generated (empty when it fits). */
export function validateRugged(c: RuggedBoxDims, headH: number): string[] {
  const errors: string[] = [];
  const need = (len: number): number => len + 2 * headH + 6;
  if (c.t < 1.6) errors.push('Wall must be at least 1.6 mm.');
  if (c.t >= c.hb || c.t >= c.ht) errors.push('Wall must be thinner than both shell heights.');
  if (c.r > Math.min(c.Ow, c.Ol) / 2 - 1) errors.push('Corner radius is too large for the box.');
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
