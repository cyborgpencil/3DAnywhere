import type { CamToolpathSegment, Vec3Mm } from '@3da/core';

export const CAM_IR_MOVE = {
  RAPID: 0,
  FEED: 1,
  PLUNGE: 2,
  ARC_CW: 3,
  ARC_CCW: 4,
  DWELL: 5,
} as const;

export type CamIrMoveKind = (typeof CAM_IR_MOVE)[keyof typeof CAM_IR_MOVE];

export type CamToolpathIrMeta = {
  readonly toolId: string;
  readonly operationId: string;
  readonly setupId?: string | undefined;
  readonly passCount: number;
  readonly startXyz?: Vec3Mm | undefined;
};

export type CamToolpathIR = {
  readonly moveCount: number;
  readonly moveKinds: Uint8Array;
  readonly endXyz: Float32Array;
  readonly arcCenterIJ: Float32Array;
  readonly feeds: Float32Array;
  readonly dwells: Float32Array;
  readonly startXyz: Vec3Mm;
  readonly toolId: string;
  readonly operationId: string;
  readonly setupId?: string | undefined;
  readonly passCount: number;
  readonly cutLengthMm: number;
  readonly estimatedSec: number;
};

function arcSweepAngleRad(
  sx: number,
  sy: number,
  ex: number,
  ey: number,
  cx: number,
  cy: number,
  clockwise: boolean,
): { readonly startAngle: number; readonly sweep: number; readonly radius: number } {
  const startAngle = Math.atan2(sy - cy, sx - cx);
  const endAngle = Math.atan2(ey - cy, ex - cx);
  const radius = Math.hypot(sx - cx, sy - cy);
  let sweep = endAngle - startAngle;
  if (clockwise) {
    if (sweep >= -1e-6) sweep -= Math.PI * 2;
  } else if (sweep <= 1e-6) {
    sweep += Math.PI * 2;
  }
  return { startAngle, sweep, radius };
}

/** Subdivides a G17 XY CW/CCW arc (with optional helical Z) into polyline endpoints. */
export function linearizeArcPoints(
  start: Vec3Mm,
  end: Vec3Mm,
  centerOffsetI: number,
  centerOffsetJ: number,
  clockwise: boolean,
  chordToleranceMm = 0.05,
): Vec3Mm[] {
  const cx = start.x + centerOffsetI;
  const cy = start.y + centerOffsetJ;
  const { startAngle, sweep, radius } = arcSweepAngleRad(
    start.x,
    start.y,
    end.x,
    end.y,
    cx,
    cy,
    clockwise,
  );
  if (radius < 1e-6) return [end];
  const maxStepAngle = 2 * Math.acos(Math.max(-1, Math.min(1, 1 - chordToleranceMm / radius)));
  const safeMaxAngle = Number.isFinite(maxStepAngle) && maxStepAngle > 1e-3 ? maxStepAngle : 0.2;
  const steps = Math.max(4, Math.min(256, Math.ceil(Math.abs(sweep) / safeMaxAngle)));
  const pts: Vec3Mm[] = [];
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    if (i === steps) {
      pts.push(end);
    } else {
      const a = startAngle + sweep * t;
      pts.push({
        x: cx + Math.cos(a) * radius,
        y: cy + Math.sin(a) * radius,
        z: start.z + (end.z - start.z) * t,
      });
    }
  }
  return pts;
}

/** Mutable builder that packs moves into contiguous transferable typed arrays. */
export class CamToolpathIrBuilder {
  private readonly kinds: CamIrMoveKind[] = [];
  private readonly xyz: number[] = [];
  private readonly ij: number[] = [];
  private readonly feedList: number[] = [];
  private readonly dwellList: number[] = [];
  private readonly startXyz: Vec3Mm;
  private cur: Vec3Mm;
  private cutLen = 0;
  private estSec = 0;

  constructor(private readonly meta: CamToolpathIrMeta) {
    this.startXyz = meta.startXyz ?? { x: 0, y: 0, z: 0 };
    this.cur = { ...this.startXyz };
  }

  get cursor(): Vec3Mm {
    return this.cur;
  }

  private pushMove(
    kind: CamIrMoveKind,
    end: Vec3Mm,
    iOff: number,
    jOff: number,
    feed: number,
    dwellSec: number,
  ): void {
    this.kinds.push(kind);
    this.xyz.push(end.x, end.y, end.z);
    this.ij.push(iOff, jOff);
    this.feedList.push(feed);
    this.dwellList.push(dwellSec);
    if (kind === CAM_IR_MOVE.ARC_CW || kind === CAM_IR_MOVE.ARC_CCW) {
      const { sweep, radius } = arcSweepAngleRad(
        this.cur.x,
        this.cur.y,
        end.x,
        end.y,
        this.cur.x + iOff,
        this.cur.y + jOff,
        kind === CAM_IR_MOVE.ARC_CW,
      );
      const len = Math.hypot(Math.abs(sweep) * radius, end.z - this.cur.z);
      this.cutLen += len;
      this.estSec += feed > 0 ? (len / feed) * 60 : 0;
    } else if (kind === CAM_IR_MOVE.DWELL) {
      this.estSec += Math.max(0, dwellSec);
    } else {
      const len = Math.hypot(end.x - this.cur.x, end.y - this.cur.y, end.z - this.cur.z);
      if (kind !== CAM_IR_MOVE.RAPID) this.cutLen += len;
      const rate = kind === CAM_IR_MOVE.RAPID ? 3000 : feed;
      this.estSec += rate > 0 ? (len / rate) * 60 : 0;
    }
    this.cur = end;
  }

  appendRapid(end: Vec3Mm): void {
    this.pushMove(CAM_IR_MOVE.RAPID, end, 0, 0, 0, 0);
  }

  appendFeed(end: Vec3Mm, feedMmMin: number): void {
    this.pushMove(CAM_IR_MOVE.FEED, end, 0, 0, feedMmMin, 0);
  }

  appendPlunge(end: Vec3Mm, plungeMmMin: number): void {
    this.pushMove(CAM_IR_MOVE.PLUNGE, end, 0, 0, plungeMmMin, 0);
  }

  appendArc(
    end: Vec3Mm,
    centerOffsetI: number,
    centerOffsetJ: number,
    clockwise: boolean,
    feedMmMin: number,
  ): void {
    const kind = clockwise ? CAM_IR_MOVE.ARC_CW : CAM_IR_MOVE.ARC_CCW;
    this.pushMove(kind, end, centerOffsetI, centerOffsetJ, feedMmMin, 0);
  }

  appendDwell(seconds: number): void {
    this.pushMove(CAM_IR_MOVE.DWELL, this.cur, 0, 0, 0, Math.max(0, seconds));
  }

  build(): CamToolpathIR {
    return {
      moveCount: this.kinds.length,
      moveKinds: Uint8Array.from(this.kinds),
      endXyz: Float32Array.from(this.xyz),
      arcCenterIJ: Float32Array.from(this.ij),
      feeds: Float32Array.from(this.feedList),
      dwells: Float32Array.from(this.dwellList),
      startXyz: this.startXyz,
      toolId: this.meta.toolId,
      operationId: this.meta.operationId,
      setupId: this.meta.setupId,
      passCount: this.meta.passCount,
      cutLengthMm: this.cutLen,
      estimatedSec: this.estSec,
    };
  }
}

/** Unpacks arc-aware IR into linearized `CamToolpathSegment` entries for preview or legacy consumers. */
export function toolpathIrToSegments(
  ir: CamToolpathIR,
  chordToleranceMm = 0.05,
): CamToolpathSegment[] {
  const out: CamToolpathSegment[] = [];
  let cur: Vec3Mm = { ...ir.startXyz };
  for (let idx = 0; idx < ir.moveCount; idx += 1) {
    const kind = ir.moveKinds[idx] as CamIrMoveKind;
    const end: Vec3Mm = {
      x: ir.endXyz[idx * 3] ?? cur.x,
      y: ir.endXyz[idx * 3 + 1] ?? cur.y,
      z: ir.endXyz[idx * 3 + 2] ?? cur.z,
    };
    if (kind === CAM_IR_MOVE.DWELL) {
      cur = end;
      continue;
    }
    if (kind === CAM_IR_MOVE.ARC_CW || kind === CAM_IR_MOVE.ARC_CCW) {
      const iOff = ir.arcCenterIJ[idx * 2] ?? 0;
      const jOff = ir.arcCenterIJ[idx * 2 + 1] ?? 0;
      const pts = linearizeArcPoints(
        cur,
        end,
        iOff,
        jOff,
        kind === CAM_IR_MOVE.ARC_CW,
        chordToleranceMm,
      );
      let prev = cur;
      for (const pt of pts) {
        out.push({ start: prev, end: pt, kind: 'feed' });
        prev = pt;
      }
      cur = end;
      continue;
    }
    const segKind =
      kind === CAM_IR_MOVE.RAPID ? 'rapid' : kind === CAM_IR_MOVE.PLUNGE ? 'plunge' : 'feed';
    out.push({ start: cur, end, kind: segKind });
    cur = end;
  }
  return out;
}

/** Packs `CamToolpathSegment[]` into a typed-array `CamToolpathIR`. */
export function segmentsToToolpathIr(
  segments: readonly CamToolpathSegment[],
  meta: CamToolpathIrMeta & {
    readonly feedMmMin: number;
    readonly plungeMmMin: number;
  },
): CamToolpathIR {
  const firstStart = segments[0]?.start ?? meta.startXyz ?? { x: 0, y: 0, z: 0 };
  const builder = new CamToolpathIrBuilder({ ...meta, startXyz: firstStart });
  for (const seg of segments) {
    const cur = builder.cursor;
    if (Math.hypot(seg.start.x - cur.x, seg.start.y - cur.y, seg.start.z - cur.z) > 1e-4) {
      builder.appendRapid(seg.start);
    }
    if (seg.kind === 'rapid') builder.appendRapid(seg.end);
    else if (seg.kind === 'plunge') builder.appendPlunge(seg.end, meta.plungeMmMin);
    else builder.appendFeed(seg.end, meta.feedMmMin);
  }
  return builder.build();
}

/** Returns unique backing ArrayBuffers for zero-copy worker transfer. */
export function collectIrTransferables(ir: CamToolpathIR): ArrayBuffer[] {
  const seen = new Set<ArrayBuffer>();
  const buffers = [
    ir.moveKinds.buffer,
    ir.endXyz.buffer,
    ir.arcCenterIJ.buffer,
    ir.feeds.buffer,
    ir.dwells.buffer,
  ];
  for (const buf of buffers) {
    if (buf instanceof ArrayBuffer) seen.add(buf);
  }
  return [...seen];
}
