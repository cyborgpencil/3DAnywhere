import type {
  ParametricContourBuildSpec,
  ParametricContourPoint,
  ParametricContourSegment,
} from '@3da/core';
import { type ProfileShapes, type RuggedPlanBuilder } from './ruggedBoxBuilder';
import { r3, type RuggedBoxDims } from './ruggedBoxDims';

type CtxLike = { readonly b: RuggedPlanBuilder; readonly c: RuggedBoxDims };

const POS = 'positive' as const;
const pt = (x: number, y: number): ParametricContourPoint => ({ x: r3(x), y: r3(y) });

/** Outer shell profile inset by `inset` mm on all four sides (preserves loft loop topology). */
export function outerShellProfile(c: RuggedBoxDims, inset = 0): ProfileShapes {
  const rect = { x: inset, y: inset, w: c.Ow - 2 * inset, h: c.Ol - 2 * inset };
  if (c.cornerStyle === 'square' || c.cornerSize < 0.25) return { rects: [rect] };
  if (c.cornerStyle === 'chamfered') {
    const cc = Math.max(0.25, r3(c.cornerChamfer - inset * (2 - Math.SQRT2)));
    return { chamferedRects: [{ ...rect, c: cc }] };
  }
  return { roundedRects: [{ ...rect, r: Math.max(0.25, r3(c.r - inset)) }] };
}

/** Inner cavity profile matching the selected outer corner style. */
export function innerCavityProfile(c: RuggedBoxDims): ProfileShapes {
  const rect = { x: c.t, y: c.t, w: c.Ow - 2 * c.t, h: c.Ol - 2 * c.t };
  if (c.cornerStyle === 'rounded') {
    const innerR = r3(Math.max(0, c.r - c.t));
    return innerR >= 0.25 ? { roundedRects: [{ ...rect, r: innerR }] } : { rects: [rect] };
  }
  if (c.cornerStyle === 'chamfered') {
    const innerC = r3(Math.max(0, c.cornerChamfer - c.t * (2 - Math.SQRT2)));
    return innerC >= 0.25 ? { chamferedRects: [{ ...rect, c: innerC }] } : { rects: [rect] };
  }
  return { rects: [rect] };
}

function bottomLeftBumper(c: RuggedBoxDims): ParametricContourBuildSpec {
  const bump = c.bumperExtra;
  const arm = c.bumperArm;
  const ov = r3(Math.min(c.t * 0.5, 1.4));
  const segs: ParametricContourSegment[] = [];
  if (c.cornerStyle === 'rounded' && c.r >= 0.25) {
    const rc = c.r;
    const rOut = rc + bump;
    const rIn = rc - ov;
    segs.push({ kind: 'line', to: pt(-bump, rc) });
    segs.push({
      kind: 'arc',
      to: pt(rc, -bump),
      mid: pt(rc - rOut * Math.SQRT1_2, rc - rOut * Math.SQRT1_2),
    });
    segs.push({ kind: 'line', to: pt(arm, -bump) });
    segs.push({ kind: 'line', to: pt(arm, ov) });
    if (rIn >= 0.4) {
      segs.push({ kind: 'line', to: pt(rc, ov) });
      segs.push({
        kind: 'arc',
        to: pt(ov, rc),
        mid: pt(rc - rIn * Math.SQRT1_2, rc - rIn * Math.SQRT1_2),
      });
    } else {
      segs.push({ kind: 'line', to: pt(ov, ov) });
    }
    segs.push({ kind: 'line', to: pt(ov, arm) });
    segs.push({ kind: 'line', to: pt(-bump, arm) });
    return { start: pt(-bump, arm), segments: segs };
  }
  if (c.cornerStyle === 'chamfered' && c.cornerChamfer >= 0.25) {
    const cc = c.cornerChamfer;
    const cOut = r3(Math.max(0, cc - bump * (Math.SQRT2 - 1)));
    const cIn = r3(cc + ov * (Math.SQRT2 - 1));
    if (cOut >= 0.25) {
      segs.push({ kind: 'line', to: pt(-bump, cOut) });
      segs.push({ kind: 'line', to: pt(cOut, -bump) });
    } else {
      segs.push({ kind: 'line', to: pt(-bump, -bump) });
    }
    segs.push({ kind: 'line', to: pt(arm, -bump) });
    segs.push({ kind: 'line', to: pt(arm, ov) });
    segs.push({ kind: 'line', to: pt(cIn, ov) });
    segs.push({ kind: 'line', to: pt(ov, cIn) });
    segs.push({ kind: 'line', to: pt(ov, arm) });
    segs.push({ kind: 'line', to: pt(-bump, arm) });
    return { start: pt(-bump, arm), segments: segs };
  }
  return {
    start: pt(-bump, arm),
    segments: [
      { kind: 'line', to: pt(-bump, -bump) },
      { kind: 'line', to: pt(arm, -bump) },
      { kind: 'line', to: pt(arm, ov) },
      { kind: 'line', to: pt(ov, ov) },
      { kind: 'line', to: pt(ov, arm) },
      { kind: 'line', to: pt(-bump, arm) },
    ],
  };
}

function mirrorContour(
  c: RuggedBoxDims,
  base: ParametricContourBuildSpec,
  flipX: boolean,
  flipY: boolean,
): ParametricContourBuildSpec {
  const map = (p: ParametricContourPoint): ParametricContourPoint =>
    pt(flipX ? c.Ow - p.x : p.x, flipY ? c.Ol - p.y : p.y);
  if (flipX === flipY) {
    return {
      start: map(base.start),
      segments: base.segments.map((s) =>
        s.kind === 'arc'
          ? { kind: 'arc', to: map(s.to), mid: map(s.mid) }
          : { kind: 'line', to: map(s.to) },
      ),
    };
  }
  const n = base.segments.length;
  const lastTo = base.segments[n - 1]?.to ?? base.start;
  const reversed: ParametricContourSegment[] = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    const seg = base.segments[i];
    if (!seg) continue;
    const prev = i === 0 ? base.start : (base.segments[i - 1]?.to ?? base.start);
    reversed.push(
      seg.kind === 'arc'
        ? { kind: 'arc', to: map(prev), mid: map(seg.mid) }
        : { kind: 'line', to: map(prev) },
    );
  }
  return { start: map(lastTo), segments: reversed };
}

/** Four wrap-around corner reinforcement bumpers matching the shell's corner style. */
export function buildReinforcedCornerContours(c: RuggedBoxDims): ParametricContourBuildSpec[] {
  const base = bottomLeftBumper(c);
  return [
    mirrorContour(c, base, false, false),
    mirrorContour(c, base, true, false),
    mirrorContour(c, base, true, true),
    mirrorContour(c, base, false, true),
  ];
}

/** Adds reinforced corner bumpers to the bottom shell. */
export function addBottomReinforcedCorners(x: CtxLike): void {
  const { b, c } = x;
  const ce = c.edgeChamfer >= 0.25 ? c.edgeChamfer : 0;
  if (c.reinforcedCorners) {
    const planeId = ce > 0 ? b.plane('XY', ce, 'Rugged bottom chamfer top') : undefined;
    b.step({
      body: 'bottom',
      name: 'Bottom Reinforced Corners',
      op: 'add',
      base: 'XY',
      planeId,
      contours: buildReinforcedCornerContours(c),
      distance: c.hb - ce,
      direction: POS,
    });
  }
}

/** Adds reinforced corner bumpers to the lid shell. */
export function addLidReinforcedCorners(x: CtxLike): void {
  const { b, c } = x;
  const ce = c.edgeChamfer >= 0.25 ? c.edgeChamfer : 0;
  if (c.reinforcedCorners) {
    b.step({
      body: 'lid',
      name: 'Top Reinforced Corners',
      op: 'add',
      base: 'XY',
      planeId: b.plane('XY', c.hb, 'Rugged parting plane'),
      contours: buildReinforcedCornerContours(c),
      distance: c.ht - ce,
      direction: POS,
    });
  }
}
