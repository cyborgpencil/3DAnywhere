import { readBoxSealParams, type BoxSealParams } from './boxSealHelper';
import { readBoxWindowParams, type BoxWindowParams } from './boxWindowHelper';
import { resolveFastenerSpecByDiameter } from './boltTables';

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

/** DIN 912 screw, DIN 934 hex nut, and heat-set insert proportions derived from shared boltTables. */
export function screwDims(d: number): ScrewDims {
  const spec = resolveFastenerSpecByDiameter(d, 20, { headStyle: 'shcs', nutStyle: 'hex' });
  const insertTable: readonly (readonly [number, number, number])[] = [
    [2, 3.2, 3.0],
    [2.5, 3.6, 3.5],
    [3, 4.2, 4.0],
    [4, 5.6, 5.0],
    [5, 7.0, 6.0],
    [6, 8.4, 8.0],
  ];
  const hit = insertTable.find(([nd]) => Math.abs(nd - d) < 0.01);
  return {
    headD: spec.head.headD,
    headH: spec.head.headH,
    socketAF: spec.head.socketAF,
    socketDepth: r1(d * 0.5),
    holeD: r1(d + 0.4),
    nutAF: spec.nutAFMm,
    nutH: spec.nutHMm,
    insertOD: hit ? hit[1] : r1(1.5 * d),
    insertLen: hit ? hit[2] : r1(1.3 * d),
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
  readonly bottomAngleBreak: boolean;
  readonly bottomBreakHeight: number;
  readonly bottomBreakInset: number;
  readonly bottomSlopeH: number;
  readonly bottomSlopeD: number;
  readonly bottomInnerInset: number;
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
  readonly window: BoxWindowParams;
  readonly seal: BoxSealParams;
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

function slopeInnerInset(slopeH: number, slopeD: number, t: number): number {
  return slopeH > t
    ? Math.max(t, r3(slopeD * ((slopeH - t) / slopeH) + (t * Math.hypot(slopeH, slopeD)) / slopeH))
    : t;
}

function readLipAndLid(v: Values, t: number, edgeChamfer: number) {
  const lip = v.lip === undefined ? true : v.lip === true;
  const lipHeight = numberOf(v, 'lipHeight', 6);
  const lipDepth = numberOf(v, 'lipDepth', 2);
  const lidAngleBreak = v.lidAngleBreak === undefined ? true : v.lidAngleBreak === true;
  const lidBreakHeight = numberOf(v, 'lidBreakHeight', 12);
  const lidBreakInset = numberOf(v, 'lidBreakInset', 8);
  const bottomAngleBreak = v.bottomAngleBreak === undefined ? true : v.bottomAngleBreak === true;
  const bottomBreakHeight = numberOf(v, 'bottomBreakHeight', 12);
  const bottomBreakInset = numberOf(v, 'bottomBreakInset', 8);
  const ce = edgeChamfer >= 0.25 ? edgeChamfer : 0;
  const topSlopeH = lidAngleBreak ? lidBreakHeight : ce;
  const topSlopeD = lidAngleBreak ? lidBreakInset : ce;
  const bottomSlopeH = bottomAngleBreak ? bottomBreakHeight : ce;
  const bottomSlopeD = bottomAngleBreak ? bottomBreakInset : ce;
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
    topInnerInset: lidAngleBreak ? slopeInnerInset(topSlopeH, topSlopeD, t) : t,
    bottomAngleBreak,
    bottomBreakHeight,
    bottomBreakInset,
    bottomSlopeH,
    bottomSlopeD,
    bottomInnerInset: bottomAngleBreak ? slopeInnerInset(bottomSlopeH, bottomSlopeD, t) : t,
    bumperExtra: lip ? r3(lipDepth + 1.0) : 2,
  };
}

function readFastenerDims(v: Values, Ow: number) {
  const d = numberOf(v, 'screwD', 3);
  const k = d / 3;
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
  return {
    d,
    k,
    screwLen,
    handleScrewLen,
    latches,
    hingeLen,
    handleLen,
    centerHinge,
    x0: r3((hingeCenters[0] ?? Ow / 2) - hingeLen / 2),
    hingeCenters: hingeCenters.map(r3),
    sw: r3(hingeLen / 3),
    latchLen: hingeLen,
    latchCenters: centers.map(r3),
    handleArmW: r3(Math.max(4 * k, handleScrewLen - sd.nutH - 0.2 * d - hingeLen - 0.3 * k)),
    hx0: r3((Ow - handleLen) / 2),
    nuts: v.nuts === undefined ? true : v.nuts === true,
    threadedInserts: v.threadedInserts === true,
  };
}

/** Reads the named parameters and derives corner, lip, lid, gusset, hinge, latch and handle geometry. */
export function readRuggedDims(v: Values): RuggedBoxDims {
  const t = numberOf(v, 't', 3);
  const Ow = r3(numberOf(v, 'iw', 200) + 2 * t);
  const Ol = r3(numberOf(v, 'il', 150) + 2 * t);
  const cornerStyle = readCornerStyle(v);
  const r = numberOf(v, 'r', 8);
  const cornerChamfer = numberOf(v, 'cornerChamfer', 8);
  const cornerSize =
    cornerStyle === 'rounded' ? r : cornerStyle === 'chamfered' ? cornerChamfer : 0;
  const edgeChamfer = numberOf(v, 'edgeChamfer', 2);
  const gussets = v.gussets === undefined ? true : v.gussets === true;
  const gussetThick = numberOf(v, 'gussetThick', 4);
  const hw = readFastenerDims(v, Ow);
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
    reinforcedCorners: v.reinforcedCorners === undefined ? true : v.reinforcedCorners === true,
    bumperArm: r3(Math.max(cornerSize + 4, 10)),
    ...readLipAndLid(v, t, edgeChamfer),
    gussets,
    gussetThick,
    gussetDepth: numberOf(v, 'gussetDepth', 3.5),
    earW: r3(gussets ? gussetThick : 4 * hw.k),
    latchStyle: v.latchStyle === 'clip' ? 'clip' : 'draw',
    latchThickness: numberOf(v, 'latchThickness', 7.5),
    latchTabLength: numberOf(v, 'latchTabLength', 8),
    drawLeverOffset: numberOf(v, 'drawLeverOffset', 4.5),
    clipSnapClearance: numberOf(v, 'clipSnapClearance', 2.6),
    handle: v.handle === true,
    ...hw,
    window: readBoxWindowParams(v, { width: 60, height: 40 }),
    seal: readBoxSealParams(v),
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
