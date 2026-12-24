import type { ParametricValues, Vec3 } from '@3da/core';
import {
  boreRadiusAt,
  computeTophatGeometry,
  readTophatDims,
  sideThreadRow,
  zHeadDia,
  type TophatGeometry,
} from './tophatBracketDims';

/** The five plain-language parts of the Tophat Bracket that a focused field points at. */
export type TophatRegion = 'flange' | 'bottomHoles' | 'hub' | 'sideHoles' | 'bore';

export const TOPHAT_REGION_LABEL: Readonly<Record<TophatRegion, string>> = {
  flange: 'Bottom',
  bottomHoles: 'Bottom holes',
  hub: 'Top',
  sideHoles: 'Side holes',
  bore: 'Inside bore',
};

const FLANGE_KEYS: readonly string[] = [
  'bottomShape',
  'bottomDiameter',
  'bottomCornerRadius',
  'bottomThickness',
  'bottomEdgeFillet',
];
const HUB_KEYS: readonly string[] = ['topOuterDiameter', 'topHeight', 'topTaper', 'topNeckFillet'];

/** Maps a parametric field key to the bracket region it edits (null for unrelated keys). */
export function tophatRegionForField(key: string | null): TophatRegion | null {
  if (!key) return null;
  if (FLANGE_KEYS.includes(key)) return 'flange';
  if (HUB_KEYS.includes(key)) return 'hub';
  if (key.startsWith('bottomHole') || key === 'bottomBoltCircle') return 'bottomHoles';
  if (key === 'bottomCskDia' || key === 'bottomCboreDia' || key === 'bottomCboreDepth') {
    return 'bottomHoles';
  }
  if (key === 'bottomSlotLength') return 'bottomHoles';
  if (key.startsWith('topSide')) return 'sideHoles';
  if (key.startsWith('bore')) return 'bore';
  return null;
}

export type TophatHighlight = {
  readonly region: TophatRegion;
  /** World-space (mm) polygons whose union covers the region. */
  readonly polygons: readonly (readonly Vec3[])[];
  /** World-space anchor (mm) for the active callout. */
  readonly anchor: Vec3;
};

const RING_STEPS = 48;
const HOLE_STEPS = 16;

function pt(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
}

/** Distance from the origin to the flange outline along angle `theta` (round, square or rounded square). */
export function flangeOutlineRadius(theta: number, half: number, corner: number): number {
  const inner = Math.max(0, half - corner);
  const dx = Math.cos(theta);
  const dy = Math.sin(theta);
  const dist = (t: number): number => {
    const ox = Math.max(0, Math.abs(dx * t) - inner);
    const oy = Math.max(0, Math.abs(dy * t) - inner);
    return Math.hypot(ox, oy);
  };
  let lo = 0;
  let hi = half * Math.SQRT2 + 1;
  for (let i = 0; i < 28; i += 1) {
    const mid = (lo + hi) / 2;
    if (dist(mid) > corner) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

function flangeCorner(g: TophatGeometry): number {
  const d = g.dims;
  if (d.bottomShape === 'round') return g.rFlange;
  if (d.bottomShape === 'square') return 0;
  return Math.max(0, Math.min(d.bottomCornerRadius, g.rFlange - 0.1));
}

function strips(
  count: number,
  a: (i: number) => Vec3,
  b: (i: number) => Vec3,
): (readonly Vec3[])[] {
  const out: Vec3[][] = [];
  for (let i = 0; i < count; i += 1) {
    const j = (i + 1) % count;
    out.push([a(i), a(j), b(j), b(i)]);
  }
  return out;
}

function angleAt(i: number, steps: number): number {
  return (2 * Math.PI * i) / steps;
}

function flangePolygons(g: TophatGeometry): (readonly Vec3[])[] {
  const half = g.rFlange;
  const corner = flangeCorner(g);
  const t = g.zFlangeTop;
  const outer = (i: number, z: number): Vec3 => {
    const th = angleAt(i, RING_STEPS);
    const r = flangeOutlineRadius(th, half, corner);
    return pt(r * Math.cos(th), r * Math.sin(th), z);
  };
  const hubRing = (i: number): Vec3 => {
    const th = angleAt(i, RING_STEPS);
    return pt(g.rHubBase * Math.cos(th), g.rHubBase * Math.sin(th), t);
  };
  return [
    ...strips(RING_STEPS, (i) => outer(i, t), hubRing),
    ...strips(
      RING_STEPS,
      (i) => outer(i, 0),
      (i) => outer(i, t),
    ),
  ];
}

function circleAt(r: number, z: number, i: number, steps: number): Vec3 {
  const th = angleAt(i, steps);
  return pt(r * Math.cos(th), r * Math.sin(th), z);
}

function hubPolygons(g: TophatGeometry): (readonly Vec3[])[] {
  const t = g.zFlangeTop;
  const boreTop = Math.max(0, Math.min(g.bore.rTop, g.rHubTop - 0.2));
  return [
    ...strips(
      RING_STEPS,
      (i) => circleAt(g.rHubBase, t, i, RING_STEPS),
      (i) => circleAt(g.rHubTop, g.zTotal, i, RING_STEPS),
    ),
    ...strips(
      RING_STEPS,
      (i) => circleAt(g.rHubTop, g.zTotal, i, RING_STEPS),
      (i) => circleAt(boreTop, g.zTotal, i, RING_STEPS),
    ),
  ];
}

function borePolygons(g: TophatGeometry): (readonly Vec3[])[] {
  const b = g.bore;
  const zLo = b.zBottom;
  return strips(
    RING_STEPS,
    (i) => circleAt(boreRadiusAt(b, zLo), zLo, i, RING_STEPS),
    (i) => circleAt(boreRadiusAt(b, g.zTotal), g.zTotal, i, RING_STEPS),
  );
}

function bottomHoleCenters(g: TophatGeometry): Vec3[] {
  const d = g.dims;
  if (d.bottomHoleType === 'none' || d.bottomHoleCount <= 0) return [];
  const out: Vec3[] = [];
  for (let i = 0; i < d.bottomHoleCount; i += 1) {
    const th = ((d.bottomHoleStartAngle + (360 * i) / d.bottomHoleCount) * Math.PI) / 180;
    out.push(pt(g.boltRadius * Math.cos(th), g.boltRadius * Math.sin(th), g.zFlangeTop));
  }
  return out;
}

function bottomHolePolygons(g: TophatGeometry): (readonly Vec3[])[] {
  const polys: (readonly Vec3[])[] = [];
  const headR = Math.max(0.5, zHeadDia(g.dims) / 2);
  const shankR = Math.max(0.5, g.dims.bottomHoleDia / 2);
  for (const c of bottomHoleCenters(g)) {
    const head: Vec3[] = [];
    for (let i = 0; i < HOLE_STEPS; i += 1) {
      const th = angleAt(i, HOLE_STEPS);
      head.push(pt(c.x + headR * Math.cos(th), c.y + headR * Math.sin(th), c.z));
    }
    polys.push(head);
    polys.push(
      ...strips(
        HOLE_STEPS,
        (i) => {
          const th = angleAt(i, HOLE_STEPS);
          return pt(c.x + shankR * Math.cos(th), c.y + shankR * Math.sin(th), c.z);
        },
        (i) => {
          const th = angleAt(i, HOLE_STEPS);
          return pt(c.x + shankR * Math.cos(th), c.y + shankR * Math.sin(th), 0);
        },
      ),
    );
  }
  return polys;
}

type SideHoleSpec = {
  readonly centerOuter: Vec3;
  readonly centerInner: Vec3;
  readonly radial: Vec3;
  readonly tangent: Vec3;
  readonly radiusMm: number;
};

function sideHoleSpecs(g: TophatGeometry): SideHoleSpec[] {
  const d = g.dims;
  if (d.topSideHoleType === 'none' || d.topSideHoleCount <= 0) return [];
  const zc = g.zFlangeTop + g.zHoleHeight;
  const frac = d.topHeight > 0 ? g.zHoleHeight / d.topHeight : 0;
  const rs = g.rHubBase + (g.rHubTop - g.rHubBase) * frac;
  const rIn = Math.max(0, boreRadiusAt(g.bore, zc));
  const dia =
    d.topSideHoleType === 'threaded' ? sideThreadRow(d.topSideThread).dMm : d.topSideHoleDia;
  const out: SideHoleSpec[] = [];
  for (let i = 0; i < d.topSideHoleCount; i += 1) {
    const ph = ((d.topSideHoleStartAngle + (360 * i) / d.topSideHoleCount) * Math.PI) / 180;
    const c = Math.cos(ph);
    const s = Math.sin(ph);
    out.push({
      centerOuter: pt(rs * c, rs * s, zc),
      centerInner: pt(rIn * c, rIn * s, zc),
      radial: pt(c, s, 0),
      tangent: pt(-s, c, 0),
      radiusMm: Math.max(0.5, dia / 2),
    });
  }
  return out;
}

function sideHolePolygons(g: TophatGeometry): (readonly Vec3[])[] {
  const polys: (readonly Vec3[])[] = [];
  for (const h of sideHoleSpecs(g)) {
    const ring = (center: Vec3, i: number): Vec3 => {
      const th = angleAt(i, HOLE_STEPS);
      const a = h.radiusMm * Math.cos(th);
      const b = h.radiusMm * Math.sin(th);
      return pt(center.x + h.tangent.x * a, center.y + h.tangent.y * a, center.z + b);
    };
    polys.push(
      ...strips(
        HOLE_STEPS,
        (i) => ring(h.centerInner, i),
        (i) => ring(h.centerOuter, i),
      ),
    );
    polys.push(Array.from({ length: HOLE_STEPS }, (_, i) => ring(h.centerOuter, i)));
  }
  return polys;
}

function anchorFor(region: TophatRegion, g: TophatGeometry): Vec3 {
  const t = g.zFlangeTop;
  const hubAnchor = pt(g.rHubBase * 0.85, 0, t + g.dims.topHeight * 0.55);
  switch (region) {
    case 'flange': {
      const r = (g.rFlange + g.rHubBase) / 2;
      return pt(r * Math.SQRT1_2, -r * Math.SQRT1_2, t);
    }
    case 'bottomHoles':
      return bottomHoleCenters(g)[0] ?? hubAnchor;
    case 'sideHoles':
      return sideHoleSpecs(g)[0]?.centerOuter ?? hubAnchor;
    case 'bore':
      return pt(0, 0, g.zTotal);
    case 'hub':
      return hubAnchor;
  }
}

/** Builds the world-space highlight polygons and callout anchor for one Tophat Bracket region. */
export function buildTophatHighlight(
  values: ParametricValues,
  region: TophatRegion,
): TophatHighlight {
  const g = computeTophatGeometry(readTophatDims(values));
  const polygons =
    region === 'flange'
      ? flangePolygons(g)
      : region === 'hub'
        ? hubPolygons(g)
        : region === 'bore'
          ? borePolygons(g)
          : region === 'bottomHoles'
            ? bottomHolePolygons(g)
            : sideHolePolygons(g);
  return { region, polygons, anchor: anchorFor(region, g) };
}
