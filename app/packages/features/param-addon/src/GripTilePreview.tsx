import type { ReactElement } from 'react';
import type { DisplayUnit, Vec2Mm } from '@3da/core';
import { readGripPatternParams } from './gripPatternFields';
import { getGripTileSpec } from './gripPatternTiles';
import type { GripPatternParams, GripTileContourSpec } from './gripPatternTypes';
import { mmToParamDisplay } from './paramUnits';

export type GripTilePreviewProps = {
  readonly values: Readonly<Record<string, number | string | boolean>>;
  readonly displayUnit?: DisplayUnit | undefined;
};

function rotateTilePt(pt: Vec2Mm, deg: number): Vec2Mm {
  if (Math.abs(deg) <= 1e-4) return pt;
  const rad = (-deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return { x: pt.x * c - pt.y * s, y: pt.x * s + pt.y * c };
}

function buildCellPolygonPoints(
  poly: readonly Vec2Mm[],
  cx: number,
  cy: number,
  cellW: number,
  cellH: number,
  rotDeg: number,
): string {
  return poly
    .map((raw) => {
      const pt = rotateTilePt(raw, rotDeg);
      // Tile coordinates define +y pointing along +Z (upward); invert Y for SVG screen space.
      const sx = (cx + pt.x * cellW).toFixed(1);
      const sy = (cy - pt.y * cellH).toFixed(1);
      return `${sx},${sy}`;
    })
    .join(' ');
}

function buildTileInstances(poly: readonly Vec2Mm[], rowStagger: number, rotDeg: number): string[] {
  const cellW = 46;
  const cellH = 29;
  const rowCentersY = [54, 23];
  const baseLeftX = 30;
  const instances: string[] = [];
  for (let row = 0; row < rowCentersY.length; row += 1) {
    const cy = rowCentersY[row] ?? 38;
    const staggerPx = (row % 2) * rowStagger * cellW;
    for (let col = 0; col < 3; col += 1) {
      const cx = baseLeftX + col * cellW + staggerPx;
      if (cx < 8 || cx > 154) continue;
      instances.push(buildCellPolygonPoints(poly, cx, cy, cellW, cellH, rotDeg));
    }
  }
  return instances;
}

function formatPreviewSummary(
  params: GripPatternParams,
  tile: GripTileContourSpec,
  isSmooth: boolean,
  unit: DisplayUnit,
): string {
  if (isSmooth) return 'Smooth cylindrical wall (no grip relief).';
  const offsetPct = String(Math.round(tile.rowStagger * 100));
  const depthDisp = String(mmToParamDisplay(params.depthMm, unit));
  if (params.spacingMode === 'count') {
    return `Count ${String(params.countAround)} × ${String(params.rows)} · Depth ${depthDisp} ${unit} · Offset ${offsetPct}%`;
  }
  const pitchU = String(mmToParamDisplay(params.pitchAroundMm, unit));
  const pitchV = String(mmToParamDisplay(params.pitchAlongMm, unit));
  return `Pitch ${pitchU} × ${pitchV} ${unit} · Depth ${depthDisp} ${unit} · Offset ${offsetPct}%`;
}

function GripTilePreviewSvg(props: {
  readonly label: string;
  readonly isSmooth: boolean;
  readonly isCut: boolean;
  readonly instances: readonly string[];
}): ReactElement {
  return (
    <svg
      className="paddon-grip-preview__svg"
      viewBox="0 0 180 76"
      role="img"
      aria-label={`Live 2D grip tile preview: ${props.label}`}
    >
      <rect x="2" y="2" width="176" height="72" rx="6" className="paddon-grip-preview__frame" />
      {props.isSmooth ? (
        <>
          <line
            x1="14"
            y1="38"
            x2="146"
            y2="38"
            strokeDasharray="4 4"
            className="paddon-grip-preview__guide"
          />
          <text x="80" y="42" textAnchor="middle" className="paddon-grip-preview__empty-text">
            Smooth wall
          </text>
        </>
      ) : (
        <>
          <line
            x1="8"
            y1="23"
            x2="154"
            y2="23"
            strokeDasharray="3 3"
            className="paddon-grip-preview__guide"
          />
          <line
            x1="8"
            y1="54"
            x2="154"
            y2="54"
            strokeDasharray="3 3"
            className="paddon-grip-preview__guide"
          />
          {props.instances.map((points, idx) => (
            <polygon
              key={idx}
              points={points}
              className={`paddon-grip-preview__tile${props.isCut ? ' paddon-grip-preview__tile--cut' : ''}`}
            />
          ))}
        </>
      )}
      <text x="167" y="42" textAnchor="middle" className="paddon-grip-preview__axis">
        ↑+Z
      </text>
    </svg>
  );
}

/** Compact live 2D tile preview for any parametric tool exposing `gripPattern`. */
export function GripTilePreview(props: GripTilePreviewProps): ReactElement {
  const unit = props.displayUnit ?? 'mm';
  const params = readGripPatternParams(props.values);
  const tile = getGripTileSpec(params.pattern);
  const poly = tile.polygon ?? [];
  const isSmooth = tile.id === 'none' || poly.length < 3;
  const isCut = !isSmooth && params.relief === 'cut';
  const badgeText = isSmooth ? 'Smooth' : isCut ? 'Cut' : 'Raised';
  const rotDeg = tile.helixMode === 'cross-knurl' ? params.helixAngleDeg * 0.25 : 0;
  const instances = isSmooth ? [] : buildTileInstances(poly, tile.rowStagger, rotDeg);

  return (
    <div
      className="paddon-grip-preview"
      data-testid="param-addon-grip-tile-preview"
      data-grip-pattern={tile.id}
      data-grip-relief={params.relief}
    >
      <div className="paddon-grip-preview__head">
        <span className="paddon-grip-preview__title">Tile preview · {tile.label}</span>
        <span
          className={`paddon-grip-preview__badge${isCut ? ' paddon-grip-preview__badge--cut' : ''}`}
        >
          {badgeText}
        </span>
      </div>
      <GripTilePreviewSvg
        label={tile.label}
        isSmooth={isSmooth}
        isCut={isCut}
        instances={instances}
      />
      <div className="paddon-grip-preview__meta">
        {formatPreviewSummary(params, tile, isSmooth, unit)}
      </div>
    </div>
  );
}
