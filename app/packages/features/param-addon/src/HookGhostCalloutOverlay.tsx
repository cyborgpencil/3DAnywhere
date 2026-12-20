import type { ReactElement } from 'react';
import type { DisplayUnit, ParametricValues } from '@3da/core';
import { buildHookCalloutSpecs, calloutMatchesField } from './hookCalloutData';
import { layoutHookCallouts, type HookCalloutLayoutItem } from './hookCalloutLayout';
import type { WorldToScreenProjector } from './LBracketGhostOverlay';

export type HookGhostCalloutOverlayProps = {
  readonly values: ParametricValues;
  readonly displayUnit: DisplayUnit;
  readonly activeFieldKey: string | null;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly projectWorldToScreen: WorldToScreenProjector;
};

function CalloutLeaderGroup(props: {
  readonly item: HookCalloutLayoutItem;
  readonly activeFieldKey: string | null;
}): ReactElement {
  const { item, activeFieldKey } = props;
  const active = calloutMatchesField(
    {
      id: item.id,
      label: item.label,
      anchorMm: { x: 0, y: 0, z: 0 },
      fieldKeys: item.fieldKeys,
      group: item.group,
      preferredSide: 'left',
    },
    activeFieldKey,
  );
  const stroke = active ? '#ff9f1c' : 'rgba(46, 196, 198, 0.85)';
  const sw = active ? 2.4 : 1.3;
  return (
    <g>
      {item.spanPx ? (
        <line
          x1={item.spanPx[0]}
          y1={item.spanPx[1]}
          x2={item.spanPx[2]}
          y2={item.spanPx[3]}
          stroke={stroke}
          strokeWidth={active ? 2 : 1.2}
          strokeDasharray="4 3"
          opacity={active ? 1 : 0.72}
        />
      ) : null}
      <line
        x1={item.anchorX}
        y1={item.anchorY}
        x2={item.leaderX2}
        y2={item.leaderY2}
        stroke={stroke}
        strokeWidth={sw}
      />
      <circle
        data-testid={`hook-anchor-${item.id}`}
        cx={item.anchorX}
        cy={item.anchorY}
        r={active ? 4.2 : 3}
        fill={active ? '#ff9f1c' : '#2ec4c6'}
        stroke="#15181b"
        strokeWidth={1}
      />
    </g>
  );
}

/** Projects live dimension and anatomy callouts with short leaders onto the Parametric Hook ghost. */
export function HookGhostCalloutOverlay(props: HookGhostCalloutOverlayProps): ReactElement | null {
  const { values, displayUnit, activeFieldKey, viewport, projectWorldToScreen } = props;
  const { callouts, hullMm } = buildHookCalloutSpecs(values, displayUnit);
  const items = layoutHookCallouts(callouts, hullMm, viewport, projectWorldToScreen);
  if (items.length === 0) return null;

  return (
    <div className="hook-ghost-callout-overlay" data-testid="hook-ghost-callout-overlay">
      <svg width={viewport.width} height={viewport.height} aria-hidden="true">
        {items.map((item) => (
          <CalloutLeaderGroup key={item.id} item={item} activeFieldKey={activeFieldKey} />
        ))}
      </svg>
      {items.map((item) => {
        const active = item.fieldKeys.includes(activeFieldKey ?? '');
        return (
          <div
            key={item.id}
            data-testid={`hook-callout-${item.id}`}
            data-active={active ? 'true' : 'false'}
            data-group={item.group}
            data-anchor-x={item.anchorX}
            data-anchor-y={item.anchorY}
            className={`hook-callout-badge${active ? ' hook-callout-badge--active' : ''}`}
            style={{
              left: item.left,
              top: item.top,
              width: item.width,
              height: item.height,
            }}
          >
            {item.label}
          </div>
        );
      })}
    </div>
  );
}
