import type { ReactElement } from 'react';
import type { DisplayUnit, ParametricObjectDefinition, ParametricValues } from '@3da/core';
import { clampBadgePos } from './ghostBadgePos';
import type { WorldToScreenProjector } from './LBracketGhostOverlay';
import { formatParamFieldLabel } from './paramUnits';
import {
  TOPHAT_REGION_LABEL,
  buildTophatHighlight,
  tophatRegionForField,
} from './tophatHighlightGeometry';

/** Semi-transparent yellow (#facc15 at ~40 % opacity) used for the active-field highlight. */
export const TOPHAT_HIGHLIGHT_COLOR = '#facc15';
export const TOPHAT_HIGHLIGHT_OPACITY = 0.4;

export type TophatGhostOverlayProps = {
  readonly values: ParametricValues;
  readonly definition: ParametricObjectDefinition;
  readonly displayUnit: DisplayUnit;
  readonly activeFieldKey: string | null;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly projectWorldToScreen: WorldToScreenProjector;
};

function projectPolygon(
  points: readonly { readonly x: number; readonly y: number; readonly z: number }[],
  project: WorldToScreenProjector,
): string {
  const out: string[] = [];
  for (const p of points) {
    const scr = project(p);
    if (!scr || !scr.visible) return '';
    out.push(`${scr.x.toFixed(1)},${scr.y.toFixed(1)}`);
  }
  return out.join(' ');
}

/**
 * Highlights the Tophat Bracket region (Bottom, Bottom holes, Top, Side holes, Inside bore) that the
 * focused, hovered or edited field controls, with one short "Editing" callout. Projected through the
 * live overlay camera, so it follows pan, zoom and Top-locked Ortho moves.
 */
export function TophatGhostOverlay(props: TophatGhostOverlayProps): ReactElement | null {
  const { values, definition, displayUnit, activeFieldKey, viewport, projectWorldToScreen } = props;
  const region = tophatRegionForField(activeFieldKey);
  if (!region || !activeFieldKey) return null;
  const hl = buildTophatHighlight(values, region);
  const shapes = hl.polygons
    .map((poly, idx) => ({ idx, points: projectPolygon(poly, projectWorldToScreen) }))
    .filter((s) => s.points.length > 0);
  const anchor = projectWorldToScreen(hl.anchor);
  const field = definition.fields.find((f) => f.key === activeFieldKey);
  const fieldText = field ? formatParamFieldLabel(field, displayUnit) : activeFieldKey;
  const pos = clampBadgePos(
    anchor,
    viewport,
    viewport.width < 1000 ? 440 : Math.round(viewport.width * 0.6),
    Math.round(viewport.height * 0.3),
  );
  return (
    <div className="tophat-ghost-overlay" data-testid="tophat-ghost-overlay" data-region={region}>
      <svg width={viewport.width} height={viewport.height} aria-hidden="true">
        <g
          data-testid="tophat-highlight"
          data-region={region}
          data-shape-count={shapes.length}
          fill={TOPHAT_HIGHLIGHT_COLOR}
          opacity={TOPHAT_HIGHLIGHT_OPACITY}
        >
          {shapes.map((s) => (
            <polygon
              key={s.idx}
              data-testid="tophat-highlight-shape"
              points={s.points}
              stroke="none"
            />
          ))}
        </g>
      </svg>
      <div
        className="tophat-active-callout"
        data-testid="tophat-active-callout"
        data-anchor-x={anchor ? Math.round(anchor.x * 10) / 10 : ''}
        data-anchor-y={anchor ? Math.round(anchor.y * 10) / 10 : ''}
        style={{ left: pos.left, top: pos.top }}
      >
        {`Editing: ${TOPHAT_REGION_LABEL[region]} \u00b7 ${fieldText}`}
      </div>
    </div>
  );
}
