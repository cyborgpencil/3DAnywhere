import { markerBits } from '../../photo-calibration/src/index';
import { buildFiducialLayoutForKit } from './photoTraceCalibrationKits';
import type { PhotoTraceCalibrationKit, PhotoTraceKitStlExport } from './photoTraceTypes';

function fmt(v: number): string {
  return String(Math.round(v * 1000) / 1000);
}

function sanitizeSlug(name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return clean || 'calibration-kit';
}

function markerSvgGroup(id: number, x: number, y: number, sizeMm: number): string {
  const cell = sizeMm / 6;
  const bits = markerBits(id);
  const parts = [
    `<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(sizeMm)}" height="${fmt(sizeMm)}" fill="#000"/>`,
  ];
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      if (bits[r]?.[c] === true) {
        parts.push(
          `<rect x="${fmt(x + (c + 1) * cell)}" y="${fmt(y + (r + 1) * cell)}" width="${fmt(cell)}" height="${fmt(cell)}" fill="#fff"/>`,
        );
      }
    }
  }
  return `<g id="kit-marker-${String(id)}" shape-rendering="crispEdges">${parts.join('')}</g>`;
}

/**
 * Generates a `1:1` mm printable SVG calibration sheet for any saved calibration kit.
 * Scale bars render exact calipered end stops + 2 fiducial tags; tile/mat kits render corner/grid tags.
 */
export function buildCalibrationKitSvg(kit: PhotoTraceCalibrationKit): {
  readonly svg: string;
  readonly filename: string;
} {
  const { layout, widthMm, heightMm } = buildFiducialLayoutForKit(kit);
  const slug = sanitizeSlug(kit.name);
  const label =
    kit.kind === 'scale-bar'
      ? `${kit.name} — Caliper length: ${fmt(kit.barLengthMm)} mm`
      : `${kit.name} — ${fmt(widthMm)} × ${fmt(heightMm)} mm`;
  const frameRect =
    kit.kind === 'scale-bar'
      ? `<rect x="0" y="0" width="${fmt(widthMm)}" height="${fmt(heightMm)}" fill="#f8f8f8" stroke="#000" stroke-width="0.4"/>`
      : `<rect x="0.25" y="0.25" width="${fmt(widthMm - 0.5)}" height="${fmt(heightMm - 0.5)}" fill="#fff" stroke="#000" stroke-width="0.4" stroke-dasharray="3,2"/>`;
  const checkSpan = Math.min(100, Math.max(20, widthMm - 20));
  const checkX0 = (widthMm - checkSpan) / 2;
  const checkY = kit.kind === 'scale-bar' ? heightMm - 4 : heightMm / 2 + 6;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(widthMm)}mm" height="${fmt(heightMm)}mm" viewBox="0 0 ${fmt(widthMm)} ${fmt(heightMm)}">`,
    `<rect x="0" y="0" width="${fmt(widthMm)}" height="${fmt(heightMm)}" fill="#fff"/>`,
    frameRect,
    `<text x="${fmt(widthMm / 2)}" y="${fmt(kit.kind === 'scale-bar' ? 4.2 : heightMm / 2 - 2)}" font-size="${kit.kind === 'scale-bar' ? '3.1' : '4.5'}" text-anchor="middle" font-family="sans-serif">${label}</text>`,
    ...layout.markers.map((m) =>
      markerSvgGroup(m.id, m.cornersMm[0].x, m.cornersMm[0].y, m.cornersMm[1].x - m.cornersMm[0].x),
    ),
    `<rect x="${fmt(checkX0)}" y="${fmt(checkY)}" width="${fmt(checkSpan)}" height="1.2" fill="#000"/>`,
    `<text x="${fmt(widthMm / 2)}" y="${fmt(checkY - 1.4)}" font-size="2.8" text-anchor="middle" font-family="sans-serif">Verify 100%: ${fmt(checkSpan)} mm bar</text>`,
    '</svg>',
  ];
  return { svg: parts.join('\n'), filename: `3da-kit-${slug}.svg` };
}

type Tri = readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number],
];

function pushQuadZ(
  tris: Tri[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  z: number,
  up: boolean,
): void {
  const a: readonly [number, number, number] = [x0, y0, z];
  const b: readonly [number, number, number] = [x1, y0, z];
  const c: readonly [number, number, number] = [x1, y1, z];
  const d: readonly [number, number, number] = [x0, y1, z];
  if (up) {
    tris.push([a, b, c], [a, c, d]);
  } else {
    tris.push([a, d, c], [a, c, b]);
  }
}

function collectSplitZLevels(
  heights: readonly (readonly number[])[],
  c: number,
  r: number,
  nx: number,
  ny: number,
): number[] {
  const levels = new Set<number>([0]);
  for (let dc = -1; dc <= 0; dc += 1) {
    for (let dr = -1; dr <= 0; dr += 1) {
      const cc = c + dc;
      const rr = r + dr;
      if (cc >= 0 && cc < nx && rr >= 0 && rr < ny) {
        levels.add(heights[rr]?.[cc] ?? 0);
      }
    }
  }
  return [...levels].sort((a, b) => a - b);
}

function emitSteppedWall(
  tris: Tri[],
  p0: readonly [number, number],
  p1: readonly [number, number],
  zLo: number,
  zHi: number,
  zLevels0: readonly number[],
  zLevels1: readonly number[],
  flip: boolean,
): void {
  const pts0 = zLevels0.filter((z) => z >= zLo && z <= zHi);
  const pts1 = zLevels1.filter((z) => z >= zLo && z <= zHi);
  const loop: (readonly [number, number, number])[] = [];
  for (const z of pts0) loop.push([p0[0], p0[1], z]);
  for (let i = pts1.length - 1; i >= 0; i -= 1) {
    loop.push([p1[0], p1[1], pts1[i] ?? zLo]);
  }
  if (loop.length < 3) return;
  const v0 = loop[0];
  if (!v0) return;
  for (let i = 1; i < loop.length - 1; i += 1) {
    const v1 = loop[i];
    const v2 = loop[i + 1];
    if (!v1 || !v2) continue;
    tris.push(flip ? [v0, v2, v1] : [v0, v1, v2]);
  }
}

/** Appends one closed watertight 2.5D heightfield solid laid flat on Z = 0. */
function appendHeightfieldSolid(
  tris: Tri[],
  xs: readonly number[],
  ys: readonly number[],
  heights: readonly (readonly number[])[],
): void {
  const nx = xs.length - 1;
  const ny = ys.length - 1;
  for (let r = 0; r < ny; r += 1) {
    for (let c = 0; c < nx; c += 1) {
      const h = heights[r]?.[c] ?? 0;
      const x0 = xs[c] ?? 0;
      const x1 = xs[c + 1] ?? 0;
      const y0 = ys[r] ?? 0;
      const y1 = ys[r + 1] ?? 0;
      pushQuadZ(tris, x0, y0, x1, y1, 0, false);
      pushQuadZ(tris, x0, y0, x1, y1, h, true);
    }
  }
  for (let r = 0; r < ny; r += 1) {
    const y0 = ys[r] ?? 0;
    const y1 = ys[r + 1] ?? 0;
    for (let c = 0; c <= nx; c += 1) {
      const hL = c === 0 ? 0 : (heights[r]?.[c - 1] ?? 0);
      const hR = c === nx ? 0 : (heights[r]?.[c] ?? 0);
      if (Math.abs(hL - hR) < 1e-6) continue;
      const x = xs[c] ?? 0;
      const z0 = collectSplitZLevels(heights, c, r, nx, ny);
      const z1 = collectSplitZLevels(heights, c, r + 1, nx, ny);
      emitSteppedWall(tris, [x, y0], [x, y1], Math.min(hL, hR), Math.max(hL, hR), z0, z1, hR > hL);
    }
  }
  for (let r = 0; r <= ny; r += 1) {
    const y = ys[r] ?? 0;
    for (let c = 0; c < nx; c += 1) {
      const hB = r === 0 ? 0 : (heights[r - 1]?.[c] ?? 0);
      const hT = r === ny ? 0 : (heights[r]?.[c] ?? 0);
      if (Math.abs(hB - hT) < 1e-6) continue;
      const x0 = xs[c] ?? 0;
      const x1 = xs[c + 1] ?? 0;
      const z0 = collectSplitZLevels(heights, c, r, nx, ny);
      const z1 = collectSplitZLevels(heights, c + 1, r, nx, ny);
      emitSteppedWall(tris, [x0, y], [x1, y], Math.min(hB, hT), Math.max(hB, hT), z0, z1, hB > hT);
    }
  }
}

function appendMarkerTileSolid(
  tris: Tri[],
  originX: number,
  originY: number,
  markerId: number,
  markerMm: number,
  baseZ: number,
  reliefZ: number,
  lipMm = 4,
): void {
  const cell = markerMm / 6;
  const xs: number[] = [originX];
  for (let i = 0; i <= 6; i += 1) xs.push(originX + lipMm + i * cell);
  xs.push(originX + lipMm * 2 + markerMm);

  const ys: number[] = [originY];
  for (let i = 0; i <= 6; i += 1) ys.push(originY + lipMm + i * cell);
  ys.push(originY + lipMm * 2 + markerMm);

  const bits = markerBits(markerId);
  const heights: number[][] = [];
  for (let ry = 0; ry < 8; ry += 1) {
    const row: number[] = [];
    for (let rx = 0; rx < 8; rx += 1) {
      if (ry === 0 || ry === 7 || rx === 0 || rx === 7) {
        row.push(baseZ);
      } else {
        const mc = rx - 1;
        const mr = ry - 1;
        const isBorder = mc === 0 || mc === 5 || mr === 0 || mr === 5;
        const isBlack = isBorder || bits[5 - mr]?.[mc] === false;
        row.push(isBlack ? baseZ + reliefZ : baseZ);
      }
    }
    heights.push(row);
  }
  appendHeightfieldSolid(tris, xs, ys, heights);
}

function appendScaleBarSolid(tris: Tri[], kit: PhotoTraceCalibrationKit): void {
  const len = kit.barLengthMm;
  const wid = kit.barWidthMm;
  const baseZ = kit.barThicknessMm;
  const stopZ = baseZ + 0.6;
  const reliefZ = baseZ + 0.4;
  const stopW = 3;
  const tag = Math.min(kit.markerSizeMm, wid - 4);
  const cell = tag / 6;
  const leftTagX0 = stopW + 2;
  const rightTagX0 = len - stopW - 2 - tag;
  const tagY0 = (wid - tag) / 2;

  const xs = [0, stopW, leftTagX0];
  for (let i = 1; i <= 6; i += 1) xs.push(leftTagX0 + i * cell);
  if (rightTagX0 > leftTagX0 + tag + 1) {
    xs.push(rightTagX0);
    for (let i = 1; i <= 6; i += 1) xs.push(rightTagX0 + i * cell);
  }
  xs.push(len - stopW, len);

  const ys = [0, tagY0];
  for (let i = 1; i <= 6; i += 1) ys.push(tagY0 + i * cell);
  ys.push(wid);

  const bitsL = markerBits(kit.markerIds[0] ?? 0);
  const bitsR = markerBits(kit.markerIds[1] ?? 1);
  const heights: number[][] = [];
  for (let r = 0; r < ys.length - 1; r += 1) {
    const yc = ((ys[r] ?? 0) + (ys[r + 1] ?? 0)) / 2;
    const row: number[] = [];
    for (let c = 0; c < xs.length - 1; c += 1) {
      const xc = ((xs[c] ?? 0) + (xs[c + 1] ?? 0)) / 2;
      if (xc < stopW || xc > len - stopW) {
        row.push(stopZ);
        continue;
      }
      const inLeft = xc >= leftTagX0 && xc <= leftTagX0 + tag && yc >= tagY0 && yc <= tagY0 + tag;
      const inRight =
        xc >= rightTagX0 && xc <= rightTagX0 + tag && yc >= tagY0 && yc <= tagY0 + tag;
      if (!inLeft && !inRight) {
        row.push(baseZ);
        continue;
      }
      const xOrigin = inLeft ? leftTagX0 : rightTagX0;
      const bits = inLeft ? bitsL : bitsR;
      const mc = Math.min(5, Math.max(0, Math.floor((xc - xOrigin) / cell)));
      const mr = Math.min(5, Math.max(0, Math.floor((yc - tagY0) / cell)));
      const isBlack = mc === 0 || mc === 5 || mr === 0 || mr === 5 || bits[5 - mr]?.[mc] === false;
      row.push(isBlack ? reliefZ : baseZ);
    }
    heights.push(row);
  }
  appendHeightfieldSolid(tris, xs, ys, heights);
}

function encodeBinaryStl(tris: readonly Tri[], label: string): Uint8Array {
  const bytes = new Uint8Array(84 + tris.length * 50);
  const header = `3DAnywhere Calibration Kit: ${label}`;
  for (let i = 0; i < Math.min(79, header.length); i += 1) {
    bytes[i] = header.charCodeAt(i) & 0x7f;
  }
  const view = new DataView(bytes.buffer);
  view.setUint32(80, tris.length, true);
  let off = 84;
  for (const [a, b, c] of tris) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    view.setFloat32(off, nx / len, true);
    view.setFloat32(off + 4, ny / len, true);
    view.setFloat32(off + 8, nz / len, true);
    const pts = [a, b, c];
    for (let k = 0; k < 3; k += 1) {
      const p = pts[k];
      if (!p) continue;
      view.setFloat32(off + 12 + k * 12, p[0], true);
      view.setFloat32(off + 16 + k * 12, p[1], true);
      view.setFloat32(off + 20 + k * 12, p[2], true);
    }
    view.setUint16(off + 48, 0, true);
    off += 50;
  }
  return bytes;
}

/**
 * Exports a watertight lay-flat (`Z = 0`) binary STL mesh for 3D-printing a custom calibration kit
 * with `0.4 mm` raised two-tone marker cells (and `0.6 mm` caliper end stops on scale bars).
 */
export function buildCalibrationKitStl(kit: PhotoTraceCalibrationKit): PhotoTraceKitStlExport {
  const tris: Tri[] = [];
  if (kit.kind === 'scale-bar') {
    appendScaleBarSolid(tris, kit);
  } else {
    const ids = kit.markerIds.slice(
      0,
      kit.kind === 'corner-tiles' ? 4 : kit.gridCols * kit.gridRows,
    );
    const lipMm = 4;
    const tileSide = kit.markerSizeMm + lipMm * 2;
    const gap = 8;
    const cols = kit.kind === 'corner-tiles' ? 2 : Math.max(2, kit.gridCols);
    ids.forEach((id, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      appendMarkerTileSolid(
        tris,
        col * (tileSide + gap),
        row * (tileSide + gap),
        id,
        kit.markerSizeMm,
        kit.tileThicknessMm,
        0.4,
        lipMm,
      );
    });
  }
  let maxX = 0;
  let maxY = 0;
  let maxZ = 0;
  for (const tri of tris) {
    for (const p of tri) {
      if (p[0] > maxX) maxX = p[0];
      if (p[1] > maxY) maxY = p[1];
      if (p[2] > maxZ) maxZ = p[2];
    }
  }
  return {
    stl: encodeBinaryStl(tris, kit.name),
    filename: `3da-kit-${sanitizeSlug(kit.name)}-layflat.stl`,
    triangleCount: tris.length,
    boundsMm: {
      width: Math.round(maxX * 100) / 100,
      height: Math.round(maxY * 100) / 100,
      thickness: Math.round(maxZ * 100) / 100,
    },
  };
}
