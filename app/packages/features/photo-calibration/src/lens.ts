import { applyHomography, solveHomography } from './homography';
import type { Point2 } from './types';

/** Radial Brown-Conrady camera distortion profile (`k1`, `k2`) saved per device camera. */
export type LensProfile = {
  readonly id: string;
  readonly cameraLabel: string;
  readonly width: number;
  readonly height: number;
  readonly fx: number;
  readonly fy: number;
  readonly cx: number;
  readonly cy: number;
  readonly k1: number;
  readonly k2: number;
  readonly rmsPx: number;
  readonly calibratedAt: string;
};

/** One detected checkerboard view used to fit a {@link LensProfile}. */
export type CheckerboardView = {
  readonly corners: readonly Point2[];
  readonly cols: number;
  readonly rows: number;
  readonly squareMm: number;
};

const STORAGE_KEY = '3da-lens-profiles-v1';

/** Applies radial distortion (`k1`, `k2`) to an ideal pinhole pixel coordinate. */
export function distortPoint(profile: LensProfile, undistorted: Point2): Point2 {
  const xn = (undistorted.x - profile.cx) / profile.fx;
  const yn = (undistorted.y - profile.cy) / profile.fy;
  const r2 = xn * xn + yn * yn;
  const factor = 1 + profile.k1 * r2 + profile.k2 * r2 * r2;
  return {
    x: profile.cx + xn * factor * profile.fx,
    y: profile.cy + yn * factor * profile.fy,
  };
}

/**
 * Inverts radial distortion (`k1`, `k2`) on an observed image pixel using fixed-point iteration
 * (converges to sub-1e-6 px across normal camera lenses).
 */
export function undistortPoint(profile: LensProfile, distorted: Point2): Point2 {
  if (profile.k1 === 0 && profile.k2 === 0) return distorted;
  const xd = (distorted.x - profile.cx) / profile.fx;
  const yd = (distorted.y - profile.cy) / profile.fy;
  let xn = xd;
  let yn = yd;
  for (let i = 0; i < 12; i += 1) {
    const r2 = xn * xn + yn * yn;
    const factor = 1 + profile.k1 * r2 + profile.k2 * r2 * r2;
    if (Math.abs(factor) < 0.25) break;
    const nextX = xd / factor;
    const nextY = yd / factor;
    const step = Math.hypot(nextX - xn, nextY - yn);
    xn = nextX;
    yn = nextY;
    if (step < 1e-8) break;
  }
  return { x: profile.cx + xn * profile.fx, y: profile.cy + yn * profile.fy };
}

function boardObjectPoints(cols: number, rows: number, squareMm: number): readonly Point2[] {
  const pts: Point2[] = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      pts.push({ x: c * squareMm, y: r * squareMm });
    }
  }
  return pts;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function evaluateBoardsRms(
  boards: readonly { readonly obj: readonly Point2[]; readonly obs: readonly Point2[] }[],
  profile: LensProfile,
): number {
  let sqErr = 0;
  let totalPts = 0;
  for (const board of boards) {
    const undistorted = board.obs.map((p) => undistortPoint(profile, p));
    const h = solveHomography(board.obj, undistorted);
    if (h === null) return Infinity;
    for (let i = 0; i < board.obj.length; i += 1) {
      const objPt = board.obj[i];
      const obsPt = board.obs[i];
      if (!objPt || !obsPt) continue;
      const pred = distortPoint(profile, applyHomography(h, objPt));
      sqErr += (pred.x - obsPt.x) ** 2 + (pred.y - obsPt.y) ** 2;
      totalPts += 1;
    }
  }
  return totalPts > 0 ? Math.sqrt(sqErr / totalPts) : Infinity;
}

type BoardPair = { readonly obj: readonly Point2[]; readonly obs: readonly Point2[] };
type ProfileFactory = (k1: number, k2: number, rmsPx?: number) => LensProfile;

function buildResidualVector(
  boards: readonly BoardPair[],
  makeProf: ProfileFactory,
  k1: number,
  k2: number,
): number[] | null {
  const prof = makeProf(k1, k2);
  const res: number[] = [];
  for (const board of boards) {
    const undistorted = board.obs.map((p) => undistortPoint(prof, p));
    const h = solveHomography(board.obj, undistorted);
    if (h === null) return null;
    for (let i = 0; i < board.obj.length; i += 1) {
      const objPt = board.obj[i];
      const obsPt = board.obs[i];
      if (!objPt || !obsPt) continue;
      const pred = distortPoint(prof, applyHomography(h, objPt));
      res.push(pred.x - obsPt.x, pred.y - obsPt.y);
    }
  }
  return res;
}

function solveGaussNewtonStep(
  boards: readonly BoardPair[],
  makeProf: ProfileFactory,
  k1: number,
  k2: number,
): { readonly dk1: number; readonly dk2: number } | null {
  const eps = 1e-4;
  const r0 = buildResidualVector(boards, makeProf, k1, k2);
  const r1 = buildResidualVector(boards, makeProf, k1 + eps, k2);
  const r2 = buildResidualVector(boards, makeProf, k1, k2 + eps);
  if (!r0 || !r1 || !r2) return null;
  let j00 = 0;
  let j01 = 0;
  let j11 = 0;
  let g0 = 0;
  let g1 = 0;
  for (let i = 0; i < r0.length; i += 1) {
    const e = r0[i] ?? 0;
    const d1 = ((r1[i] ?? 0) - e) / eps;
    const d2 = ((r2[i] ?? 0) - e) / eps;
    j00 += d1 * d1;
    j01 += d1 * d2;
    j11 += d2 * d2;
    g0 += d1 * e;
    g1 += d2 * e;
  }
  const a00 = j00 + 1e-3;
  const a11 = j11 + 1e-3;
  const det = a00 * a11 - j01 * j01;
  if (Math.abs(det) < 1e-12) return null;
  return { dk1: -(a11 * g0 - j01 * g1) / det, dk2: -(a00 * g1 - j01 * g0) / det };
}

/**
 * Fits `(k1, k2)` radial distortion from one or more detected checkerboard views by directly
 * minimizing planar homography reprojection RMS over `(k1, k2)`.
 */
export function fitLensProfile(
  views: readonly CheckerboardView[],
  imageSize: { readonly width: number; readonly height: number },
  cameraLabel = 'Default camera',
): LensProfile | null {
  if (views.length === 0 || imageSize.width <= 0 || imageSize.height <= 0) return null;
  const f = 0.9 * Math.max(imageSize.width, imageSize.height);
  const cx = imageSize.width / 2;
  const cy = imageSize.height / 2;
  const validViews = views.filter(
    (v) => v.cols >= 2 && v.rows >= 2 && v.squareMm > 0 && v.corners.length === v.cols * v.rows,
  );
  if (validViews.length === 0) return null;
  const boards = validViews.map((v) => ({
    obj: boardObjectPoints(v.cols, v.rows, v.squareMm),
    obs: v.corners,
  }));
  const makeProf: ProfileFactory = (k1, k2, rmsPx = 0) => ({
    id: `lens-${Date.now().toString(36)}`,
    cameraLabel: cameraLabel.trim() || 'Default camera',
    width: imageSize.width,
    height: imageSize.height,
    fx: f,
    fy: f,
    cx,
    cy,
    k1,
    k2,
    rmsPx,
    calibratedAt: new Date().toISOString(),
  });

  let bestK1 = 0;
  let bestK2 = 0;
  let bestRms = evaluateBoardsRms(boards, makeProf(0, 0));
  for (let k1 = -0.5; k1 <= 0.5001; k1 += 0.05) {
    const rms = evaluateBoardsRms(boards, makeProf(k1, 0));
    if (rms < bestRms) {
      bestRms = rms;
      bestK1 = k1;
    }
  }
  for (let iter = 0; iter < 15; iter += 1) {
    const step = solveGaussNewtonStep(boards, makeProf, bestK1, bestK2);
    if (!step) break;
    let accepted = false;
    for (const alpha of [1, 0.5, 0.25, 0.1]) {
      const ck1 = clamp(bestK1 + step.dk1 * alpha, -0.8, 0.8);
      const ck2 = clamp(bestK2 + step.dk2 * alpha, -0.8, 0.8);
      const rms = evaluateBoardsRms(boards, makeProf(ck1, ck2));
      if (rms < bestRms) {
        bestRms = rms;
        bestK1 = ck1;
        bestK2 = ck2;
        accepted = true;
        break;
      }
    }
    if (!accepted || Math.hypot(step.dk1, step.dk2) < 1e-5) break;
  }
  return Number.isFinite(bestRms) ? makeProf(bestK1, bestK2, bestRms) : null;
}

/**
 * Corrects perspective parallax on a raised face `zOffsetMm` above the reference plane when the
 * camera sits `cameraHeightMm` above the reference plane: scales radially toward `principalMm`.
 */
export function applyParallaxScale(
  ptMm: Point2,
  principalMm: Point2,
  zOffsetMm: number,
  cameraHeightMm: number,
): Point2 {
  if (!Number.isFinite(zOffsetMm) || !Number.isFinite(cameraHeightMm)) return ptMm;
  if (zOffsetMm === 0 || cameraHeightMm <= Math.abs(zOffsetMm)) return ptMm;
  const scale = (cameraHeightMm - zOffsetMm) / cameraHeightMm;
  return {
    x: principalMm.x + (ptMm.x - principalMm.x) * scale,
    y: principalMm.y + (ptMm.y - principalMm.y) * scale,
  };
}

/** Loads saved camera lens profiles from localStorage (`[]` when unavailable). */
export function loadLensProfiles(): readonly LensProfile[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is LensProfile =>
        typeof p === 'object' &&
        p !== null &&
        typeof (p as LensProfile).id === 'string' &&
        typeof (p as LensProfile).k1 === 'number' &&
        typeof (p as LensProfile).k2 === 'number',
    );
  } catch {
    return [];
  }
}

/** Saves or replaces a camera lens profile in localStorage. */
export function saveLensProfile(profile: LensProfile): readonly LensProfile[] {
  const next = [...loadLensProfiles().filter((p) => p.id !== profile.id), profile];
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore private-browsing storage errors cleanly.
  }
  return next;
}

/** Removes a saved camera lens profile by id from localStorage. */
export function deleteLensProfile(id: string): readonly LensProfile[] {
  const next = loadLensProfiles().filter((p) => p.id !== id);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore private-browsing storage errors cleanly.
  }
  return next;
}
