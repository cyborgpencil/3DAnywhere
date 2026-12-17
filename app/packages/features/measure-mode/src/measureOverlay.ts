import type { Point2 } from '../../photo-calibration/src/index';
import { photoToScreen, type StageView } from './stageView';
import type { MeasureBuild } from './measureEngine';

/** Overlay colour for measurement geometry. */
const LINE = '#22d3c5';
/** Overlay colour for secondary reference geometry (axis box / nearest fillet gauge). */
const SECONDARY = '#94a3b8';
/** Overlay colour for the picks being made right now. */
const PENDING = '#ff9f1c';

/** One finished measurement ready to draw, with its pre-formatted headline label. */
export type OverlayItem = { readonly build: MeasureBuild; readonly label: string };

/** Everything the stage draws on top of the photo. */
export type OverlayScene = {
  readonly view: StageView;
  readonly items: readonly OverlayItem[];
  readonly picks: readonly Point2[];
  readonly pickColor: 'calibrate' | 'measure';
  readonly hover: Point2 | null;
};

function strokePath(
  ctx: CanvasRenderingContext2D,
  view: StageView,
  pts: readonly Point2[],
  closed: boolean,
): void {
  const first = pts[0];
  if (!first) return;
  const s0 = photoToScreen(view, first);
  ctx.beginPath();
  ctx.moveTo(s0.x, s0.y);
  for (let i = 1; i < pts.length; i += 1) {
    const p = pts[i];
    if (!p) continue;
    const s = photoToScreen(view, p);
    ctx.lineTo(s.x, s.y);
  }
  if (closed) ctx.closePath();
  ctx.stroke();
}

function drawLabel(ctx: CanvasRenderingContext2D, x: number, y: number, text: string): void {
  if (!text) return;
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(0,0,0,0.75)';
  ctx.strokeText(text, x + 6, y - 6);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, x + 6, y - 6);
}

function drawNumberedMarker(
  ctx: CanvasRenderingContext2D,
  view: StageView,
  pt: Point2,
  text: string,
): void {
  const s = photoToScreen(view, pt);
  ctx.fillStyle = '#22d3c5';
  ctx.strokeStyle = '#0c0d0f';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(s.x, s.y, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillStyle = '#0c0d0f';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, s.x, s.y + 0.5);
  ctx.textAlign = 'start';
  ctx.textBaseline = 'alphabetic';
}

function drawPick(ctx: CanvasRenderingContext2D, view: StageView, p: Point2, color: string): void {
  const s = photoToScreen(view, p);
  ctx.strokeStyle = 'rgba(0,0,0,0.8)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(s.x - 7, s.y);
  ctx.lineTo(s.x + 7, s.y);
  ctx.moveTo(s.x, s.y - 7);
  ctx.lineTo(s.x, s.y + 7);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(s.x - 7, s.y);
  ctx.lineTo(s.x + 7, s.y);
  ctx.moveTo(s.x, s.y - 7);
  ctx.lineTo(s.x, s.y + 7);
  ctx.stroke();
}

/** Draws measurements, the picks in progress and a live rubber band to the pointer. */
export function drawOverlay(ctx: CanvasRenderingContext2D, scene: OverlayScene): void {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const item of scene.items) {
    if (item.build.secondaryPaths) {
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = SECONDARY;
      ctx.lineWidth = 1.6;
      for (const path of item.build.secondaryPaths) {
        strokePath(ctx, scene.view, path.pts, path.closed);
      }
      ctx.restore();
    }
    for (const path of item.build.paths) {
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.lineWidth = 4;
      strokePath(ctx, scene.view, path.pts, path.closed);
      ctx.strokeStyle = LINE;
      ctx.lineWidth = 2;
      strokePath(ctx, scene.view, path.pts, path.closed);
    }
    if (item.build.markers) {
      for (const m of item.build.markers) {
        drawNumberedMarker(ctx, scene.view, m.pt, m.text);
      }
    }
    const a = photoToScreen(scene.view, item.build.anchor);
    drawLabel(ctx, a.x, a.y, item.label);
  }
  const color = scene.pickColor === 'calibrate' ? '#ffd166' : PENDING;
  const last = scene.picks[scene.picks.length - 1];
  if (scene.picks.length > 0) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    const pts = scene.hover && last ? [...scene.picks, scene.hover] : scene.picks;
    strokePath(ctx, scene.view, pts, false);
    ctx.setLineDash([]);
  }
  for (const p of scene.picks) drawPick(ctx, scene.view, p, color);
}

/** Draws a circular magnifier of the photo around `center` at screen position `at`. */
export function drawLoupe(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  center: Point2,
  at: Point2,
  radius = 56,
  zoom = 4,
): void {
  const span = (radius * 2) / zoom;
  ctx.save();
  ctx.beginPath();
  ctx.arc(at.x, at.y, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = '#000000';
  ctx.fillRect(at.x - radius, at.y - radius, radius * 2, radius * 2);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    source,
    center.x - span / 2,
    center.y - span / 2,
    span,
    span,
    at.x - radius,
    at.y - radius,
    radius * 2,
    radius * 2,
  );
  ctx.restore();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(at.x, at.y, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.strokeStyle = PENDING;
  ctx.beginPath();
  ctx.moveTo(at.x - radius * 0.45, at.y);
  ctx.lineTo(at.x + radius * 0.45, at.y);
  ctx.moveTo(at.x, at.y - radius * 0.45);
  ctx.lineTo(at.x, at.y + radius * 0.45);
  ctx.stroke();
}
