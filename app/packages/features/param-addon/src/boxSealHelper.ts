import type { ParamFieldSpec } from '@3da/core';
import type { ProfileShapes, RuggedPlanBuilder } from './ruggedBoxBuilder';
import { r1, r3, type CornerStyle } from './ruggedBoxDims';

export type BoxSealProfile = 'none' | 'flat-gasket' | 'oring' | 'tongue-groove' | 'foam-channel';
export type BoxSealPlacement = 'bottom' | 'lid' | 'both';

export type BoxSealParams = {
  readonly profile: BoxSealProfile;
  readonly thickness: number;
  readonly grooveWidth: number;
  readonly grooveDepth: number;
  readonly placement: BoxSealPlacement;
  readonly exportBody: boolean;
};

export type BoxSealRimGeometry = {
  readonly bottomBody: string;
  readonly lidBody: string;
  readonly Ow: number;
  readonly Ol: number;
  readonly bottomOriginX: number;
  readonly bottomOriginY: number;
  readonly lidOriginX: number;
  readonly lidOriginY: number;
  readonly cornerStyle: CornerStyle;
  readonly cornerSize: number;
  readonly rimOuterExpand: number;
  readonly rimInnerInset: number;
  readonly bottomRimZ: number;
  readonly lidRimZ: number;
  readonly lidCutDirection: 'positive' | 'negative';
  readonly lidTongueDirection: 'positive' | 'negative';
  readonly maxGrooveDepth: number;
};

const SEAL_NOT_NONE = {
  key: 'sealProfile',
  equals: 'none',
  reason: 'Pick a Seal profile (other than None) to adjust seal settings.',
} as const;

export const BOX_SEAL_FIELDS: readonly ParamFieldSpec[] = [
  {
    key: 'sealProfile',
    label: 'Seal profile',
    kind: 'choice',
    section: 'Seal',
    defaultValue: 'none',
    options: [
      { value: 'none', label: 'None' },
      { value: 'flat-gasket', label: 'Flat gasket groove' },
      { value: 'oring', label: 'Round O-ring groove' },
      { value: 'tongue-groove', label: 'Tongue-and-groove lip' },
      { value: 'foam-channel', label: 'Foam strip channel' },
    ],
    helpText: 'Adds a continuous perimeter seal channel between case and lid.',
  },
  {
    key: 'sealPlacement',
    label: 'Groove placement',
    kind: 'choice',
    section: 'Seal',
    defaultValue: 'both',
    options: [
      { value: 'both', label: 'Both (Case & Lid)' },
      { value: 'bottom', label: 'Case / Bottom only' },
      { value: 'lid', label: 'Lid only' },
    ],
    disabledWhen: SEAL_NOT_NONE,
  },
  {
    key: 'sealThickness',
    label: 'Seal thickness (mm)',
    kind: 'length',
    section: 'Seal',
    defaultValue: 2.0,
    min: 0.6,
    max: 6.0,
    step: 0.2,
    disabledWhen: SEAL_NOT_NONE,
  },
  {
    key: 'sealGrooveWidth',
    label: 'Groove width (mm)',
    kind: 'length',
    section: 'Seal',
    defaultValue: 2.4,
    min: 0.8,
    max: 8.0,
    step: 0.2,
    disabledWhen: SEAL_NOT_NONE,
  },
  {
    key: 'sealGrooveDepth',
    label: 'Groove depth (mm)',
    kind: 'length',
    section: 'Seal',
    defaultValue: 1.6,
    min: 0.4,
    max: 6.0,
    step: 0.2,
    disabledWhen: SEAL_NOT_NONE,
  },
  {
    key: 'sealExportBody',
    label: 'Export seal as separate body',
    kind: 'boolean',
    section: 'Seal',
    defaultValue: true,
    disabledWhen: SEAL_NOT_NONE,
  },
];

type Values = Readonly<Record<string, number | string | boolean>>;
const PROFILES: readonly BoxSealProfile[] = [
  'none',
  'flat-gasket',
  'oring',
  'tongue-groove',
  'foam-channel',
];

function numOf(v: Values, key: string, dflt: number): number {
  const raw = v[key];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : dflt;
}

/** Reads parametric seal settings with default `none` for legacy compatibility. */
export function readBoxSealParams(v: Values): BoxSealParams {
  const pRaw = v.sealProfile;
  const profile: BoxSealProfile =
    typeof pRaw === 'string' && PROFILES.includes(pRaw as BoxSealProfile)
      ? (pRaw as BoxSealProfile)
      : 'none';
  const plRaw = v.sealPlacement;
  const placement: BoxSealPlacement = plRaw === 'bottom' || plRaw === 'lid' ? plRaw : 'both';
  return {
    profile,
    thickness: numOf(v, 'sealThickness', 2.0),
    grooveWidth: numOf(v, 'sealGrooveWidth', 2.4),
    grooveDepth: numOf(v, 'sealGrooveDepth', 1.6),
    placement,
    exportBody: v.sealExportBody === undefined ? true : v.sealExportBody === true,
  };
}

/** Computes effective channel width & depth clamped smoothly for the chosen seal profile. */
export function effectiveSealDims(s: BoxSealParams, rimThick: number): { w: number; d: number } {
  if (s.profile === 'foam-channel') {
    const w = r3(
      Math.min(
        Math.max(s.grooveWidth, rimThick - 1.0),
        Math.max(s.grooveWidth, s.thickness * 1.25),
      ),
    );
    const d = r3(Math.min(s.grooveDepth, Math.max(0.5, s.thickness * 0.65)));
    return { w, d };
  }
  return { w: r3(s.grooveWidth), d: r3(s.grooveDepth) };
}

/** Validates seal channel dimensions against available rim thickness and vertical clearance. */
export function validateBoxSeal(s: BoxSealParams, rim: BoxSealRimGeometry): string[] {
  if (s.profile === 'none') return [];
  const errors: string[] = [];
  const rimThick = r3(rim.rimOuterExpand + rim.rimInnerInset);
  const eff = effectiveSealDims(s, rimThick);
  if (eff.w < 0.8 || eff.d < 0.4 || s.thickness < 0.6) {
    errors.push(
      'Seal width (>= 0.8 mm), depth (>= 0.4 mm), and thickness (>= 0.6 mm) must be positive.',
    );
  }
  if (eff.w > rimThick - 1.0) {
    errors.push(
      `Seal groove width (${String(eff.w)} mm) is too wide for the ${String(r1(rimThick))} mm rim; enable Seam lip, increase lip depth/wall, or narrow Groove width.`,
    );
  }
  if (eff.d > rim.maxGrooveDepth) {
    errors.push(
      `Seal groove depth (${String(eff.d)} mm) exceeds shell vertical margin (${String(r1(rim.maxGrooveDepth))} mm).`,
    );
  }
  return errors;
}

/** Builds a nested 2-loop annular perimeter band cleanly matching outer/inner corner styles. */
export function annularBandProfile(
  ox: number,
  oy: number,
  Ow: number,
  Ol: number,
  cornerStyle: CornerStyle,
  cornerSize: number,
  insetOuter: number,
  insetInner: number,
): ProfileShapes {
  const outer = {
    x: r3(ox + insetOuter),
    y: r3(oy + insetOuter),
    w: r3(Ow - 2 * insetOuter),
    h: r3(Ol - 2 * insetOuter),
  };
  const inner = {
    x: r3(ox + insetInner),
    y: r3(oy + insetInner),
    w: r3(Ow - 2 * insetInner),
    h: r3(Ol - 2 * insetInner),
  };
  if (cornerStyle === 'rounded' && cornerSize >= 0.4) {
    const rOut = r3(cornerSize - insetOuter);
    const rIn = r3(cornerSize - insetInner);
    if (rOut >= 0.4 && rIn >= 0.4) {
      return {
        roundedRects: [
          { ...outer, r: rOut },
          { ...inner, r: rIn },
        ],
      };
    }
  }
  if (cornerStyle === 'chamfered' && cornerSize >= 0.4) {
    const k = 2 - Math.SQRT2;
    const cOut = r3(cornerSize - insetOuter * k);
    const cIn = r3(cornerSize - insetInner * k);
    if (cOut >= 0.4 && cIn >= 0.4) {
      return {
        chamferedRects: [
          { ...outer, c: cOut },
          { ...inner, c: cIn },
        ],
      };
    }
  }
  return { rects: [outer, inner] };
}

function bandInsets(rim: BoxSealRimGeometry, width: number): { outer: number; inner: number } {
  const rimThick = rim.rimOuterExpand + rim.rimInnerInset;
  const center = -rim.rimOuterExpand + rimThick / 2;
  return { outer: r3(center - width / 2), inner: r3(center + width / 2) };
}

function emitShellGroove(
  b: RuggedPlanBuilder,
  s: BoxSealParams,
  rim: BoxSealRimGeometry,
  body: string,
  ox: number,
  oy: number,
  rimZ: number,
  cutDir: 'positive' | 'negative',
  label: string,
): void {
  const rimThick = rim.rimOuterExpand + rim.rimInnerInset;
  const { w, d } = effectiveSealDims(s, rimThick);
  const planeId = b.plane('XY', rimZ, `${label} plane`);
  const topBand = bandInsets(rim, w);
  if (s.profile === 'oring') {
    const dUpper = r3(d * 0.62);
    const seatBand = bandInsets(rim, Math.max(0.8, r3(w * 0.72)));
    b.step({
      body,
      name: `${label} Entrance`,
      op: 'cut',
      base: 'XY',
      planeId,
      ...annularBandProfile(
        ox,
        oy,
        rim.Ow,
        rim.Ol,
        rim.cornerStyle,
        rim.cornerSize,
        topBand.outer,
        topBand.inner,
      ),
      distance: dUpper,
      direction: cutDir,
    });
    b.step({
      body,
      name: `${label} Seat`,
      op: 'cut',
      base: 'XY',
      planeId,
      ...annularBandProfile(
        ox,
        oy,
        rim.Ow,
        rim.Ol,
        rim.cornerStyle,
        rim.cornerSize,
        seatBand.outer,
        seatBand.inner,
      ),
      distance: d,
      direction: cutDir,
    });
    return;
  }
  b.step({
    body,
    name: label,
    op: 'cut',
    base: 'XY',
    planeId,
    ...annularBandProfile(
      ox,
      oy,
      rim.Ow,
      rim.Ol,
      rim.cornerStyle,
      rim.cornerSize,
      topBand.outer,
      topBand.inner,
    ),
    distance: d,
    direction: cutDir,
  });
}

function emitOringCordBody(
  b: RuggedPlanBuilder,
  s: BoxSealParams,
  rim: BoxSealRimGeometry,
  gx: number,
  gy: number,
  bandW: number,
  full: { readonly outer: number; readonly inner: number },
): void {
  const edgeBand = bandInsets(rim, r3(Math.max(0.5, bandW * 0.78)));
  const t = r3(s.thickness);
  b.step({
    body: 'seal-gasket',
    name: 'O-Ring Cord Base',
    op: 'new',
    base: 'XY',
    ...annularBandProfile(
      gx,
      gy,
      rim.Ow,
      rim.Ol,
      rim.cornerStyle,
      rim.cornerSize,
      edgeBand.outer,
      edgeBand.inner,
    ),
    distance: r3(t * 0.3),
    direction: 'positive',
  });
  b.step({
    body: 'seal-gasket',
    name: 'O-Ring Cord Core',
    op: 'add',
    base: 'XY',
    planeId: b.plane('XY', r3(t * 0.22), 'O-ring core start'),
    ...annularBandProfile(
      gx,
      gy,
      rim.Ow,
      rim.Ol,
      rim.cornerStyle,
      rim.cornerSize,
      full.outer,
      full.inner,
    ),
    distance: r3(t * 0.56),
    direction: 'positive',
  });
  b.step({
    body: 'seal-gasket',
    name: 'O-Ring Cord Crown',
    op: 'add',
    base: 'XY',
    planeId: b.plane('XY', r3(t * 0.72), 'O-ring crown start'),
    ...annularBandProfile(
      gx,
      gy,
      rim.Ow,
      rim.Ol,
      rim.cornerStyle,
      rim.cornerSize,
      edgeBand.outer,
      edgeBand.inner,
    ),
    distance: r3(t * 0.28),
    direction: 'positive',
  });
}

function emitSeparateSealBody(
  b: RuggedPlanBuilder,
  s: BoxSealParams,
  rim: BoxSealRimGeometry,
  gasketOrigin: { readonly x: number; readonly y: number },
): void {
  const rimThick = rim.rimOuterExpand + rim.rimInnerInset;
  const { w } = effectiveSealDims(s, rimThick);
  const gx = gasketOrigin.x;
  const gy = gasketOrigin.y;
  const bandW = r3(Math.max(0.6, w - 0.2));
  const full = bandInsets(rim, bandW);
  if (s.profile === 'oring') {
    emitOringCordBody(b, s, rim, gx, gy, bandW, full);
    return;
  }
  b.step({
    body: 'seal-gasket',
    name: s.profile === 'foam-channel' ? 'Foam Seal Strip' : 'Seal Gasket Ring',
    op: 'new',
    base: 'XY',
    ...annularBandProfile(
      gx,
      gy,
      rim.Ow,
      rim.Ol,
      rim.cornerStyle,
      rim.cornerSize,
      full.outer,
      full.inner,
    ),
    distance: r3(s.thickness),
    direction: 'positive',
  });
}

/** Emits parametric case/lid seal grooves (or tongue-and-groove) and optional separate gasket body. */
export function emitBoxSeal(
  b: RuggedPlanBuilder,
  s: BoxSealParams,
  rim: BoxSealRimGeometry,
  gasketOrigin: { readonly x: number; readonly y: number },
): { readonly extraBodies: number; readonly summaryText: string } {
  if (s.profile === 'none') return { extraBodies: 0, summaryText: '' };
  const rimThick = rim.rimOuterExpand + rim.rimInnerInset;
  const { w, d } = effectiveSealDims(s, rimThick);
  if (s.profile === 'tongue-groove') {
    const primaryIsBottom = s.placement !== 'lid';
    const grooveBody = primaryIsBottom ? rim.bottomBody : rim.lidBody;
    const tongueBody = primaryIsBottom ? rim.lidBody : rim.bottomBody;
    const gx = primaryIsBottom ? rim.bottomOriginX : rim.lidOriginX;
    const gy = primaryIsBottom ? rim.bottomOriginY : rim.lidOriginY;
    const tx = primaryIsBottom ? rim.lidOriginX : rim.bottomOriginX;
    const ty = primaryIsBottom ? rim.lidOriginY : rim.bottomOriginY;
    const grooveZ = primaryIsBottom ? rim.bottomRimZ : rim.lidRimZ;
    const grooveDir = primaryIsBottom ? 'negative' : rim.lidCutDirection;
    const tongueZ = primaryIsBottom ? rim.lidRimZ : rim.bottomRimZ;
    const tongueDir = primaryIsBottom ? rim.lidTongueDirection : 'positive';
    emitShellGroove(b, s, rim, grooveBody, gx, gy, grooveZ, grooveDir, 'Seal Tongue Groove');
    const tongueBand = bandInsets(rim, Math.max(0.6, r3(w - 0.4)));
    b.step({
      body: tongueBody,
      name: 'Seal Mating Tongue',
      op: 'add',
      base: 'XY',
      planeId: b.plane('XY', tongueZ, 'Seal tongue base'),
      ...annularBandProfile(
        tx,
        ty,
        rim.Ow,
        rim.Ol,
        rim.cornerStyle,
        rim.cornerSize,
        tongueBand.outer,
        tongueBand.inner,
      ),
      distance: Math.max(0.5, r3(d - 0.3)),
      direction: tongueDir,
    });
  } else {
    if (s.placement === 'bottom' || s.placement === 'both') {
      emitShellGroove(
        b,
        s,
        rim,
        rim.bottomBody,
        rim.bottomOriginX,
        rim.bottomOriginY,
        rim.bottomRimZ,
        'negative',
        'Bottom Seal Groove',
      );
    }
    if (s.placement === 'lid' || s.placement === 'both') {
      emitShellGroove(
        b,
        s,
        rim,
        rim.lidBody,
        rim.lidOriginX,
        rim.lidOriginY,
        rim.lidRimZ,
        rim.lidCutDirection,
        'Lid Seal Groove',
      );
    }
  }
  if (s.exportBody) {
    emitSeparateSealBody(b, s, rim, gasketOrigin);
  }
  return {
    extraBodies: s.exportBody ? 1 : 0,
    summaryText: `seal ${s.profile} (${String(w)}×${String(d)} mm, ${s.placement}${s.exportBody ? ', +gasket body' : ''})`,
  };
}
