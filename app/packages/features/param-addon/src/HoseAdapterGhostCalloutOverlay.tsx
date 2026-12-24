import type { ReactElement } from 'react';
import type { DisplayUnit, ParametricValues } from '@3da/core';
import type { HookCalloutSpec } from './hookCalloutData';
import { layoutHookCallouts, type HookCalloutLayoutItem } from './hookCalloutLayout';
import type { WorldToScreenProjector } from './LBracketGhostOverlay';
import { formatParamLength } from './paramUnits';
import {
  computeVevorHoseAdapterGeometry,
  readVevorHoseAdapterDims,
  type VevorHoseAdapterGeometry,
} from './vevorHoseAdapterDims';

export type HoseAdapterGhostCalloutOverlayProps = {
  readonly values: ParametricValues;
  readonly displayUnit: DisplayUnit;
  readonly activeFieldKey: string | null;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly projectWorldToScreen: WorldToScreenProjector;
};

function buildCalloutsList(
  g: VevorHoseAdapterGeometry,
  fmt: (mm: number) => string,
): readonly HookCalloutSpec[] {
  const { dims } = g;
  const rOut = g.rSpigotOut;
  const mouthHalfX = dims.endShape === 'round' ? g.rMouthOut : g.rectOuterW / 2;
  const mouthHalfY = dims.endShape === 'round' ? g.rMouthOut : g.rectOuterH / 2;
  const flangeHalfX = dims.endShape === 'round' ? g.rFlangeOut : g.rectFlangeW / 2;
  const flangeHalfY = dims.endShape === 'round' ? g.rFlangeOut : g.rectFlangeH / 2;
  const angleText =
    g.loftHalfAngleMinDeg === g.loftHalfAngleMaxDeg
      ? `${String(g.loftHalfAngleMaxDeg)}°`
      : `${String(g.loftHalfAngleMinDeg)}°–${String(g.loftHalfAngleMaxDeg)}°`;
  return [
    {
      id: 'spigot-tip',
      label: `${fmt(g.chamferMm)}×45° · Ø${fmt(g.spigotOD)} OD`,
      anchorMm: { x: -rOut, y: 0, z: g.zTotal },
      fieldKeys: ['hoseSpigotOD', 'wallThickness'],
      group: 'stock',
      preferredSide: 'left',
    },
    {
      id: 'retention-bead',
      label:
        dims.clampBeadHeight > 0
          ? `Bead +${fmt(dims.clampBeadHeight)} @ ${fmt(18)}`
          : 'Retention bead OFF',
      anchorMm: { x: g.beadPeakR, y: 0, z: g.zBeadCenter },
      fieldKeys: ['clampBeadHeight'],
      group: 'stock',
      preferredSide: 'right',
    },
    {
      id: 'spigot-length',
      label: `Spigot ${fmt(dims.hoseSpigotLength)}`,
      anchorMm: { x: rOut, y: 0, z: (g.zLoftTop + g.zTotal) / 2 },
      fieldKeys: ['hoseSpigotLength'],
      group: 'stock',
      preferredSide: 'right',
    },
    {
      id: 'transition-loft',
      label: `Loft ${fmt(dims.transitionLength)} · ${angleText}`,
      anchorMm: { x: (mouthHalfX + rOut) / 2, y: 0, z: (g.zFlangeTop + g.zLoftTop) / 2 },
      fieldKeys: ['transitionLength'],
      group: 'stock',
      preferredSide: 'right',
    },
    {
      id: 'mouth-shape',
      label:
        dims.endShape === 'round'
          ? `Ø${fmt(dims.roundEndID)} ID bellmouth`
          : `${fmt(g.rectInnerW)}×${fmt(g.rectInnerH)} R${fmt(g.rectInnerR)}`,
      anchorMm: { x: -mouthHalfX, y: -mouthHalfY * 0.4, z: g.zFlangeTop },
      fieldKeys: ['endShape', 'rectWidth', 'rectHeight', 'rectCornerRadius', 'roundEndID'],
      group: 'endA',
      preferredSide: 'left',
    },
    {
      id: 'flange',
      label:
        dims.flangeWidth > 0
          ? `Flange ${fmt(dims.flangeWidth)}×${fmt(dims.flangeThickness)}${g.holes.length > 0 ? ' · 4× M5' : ''}`
          : 'Flange OFF',
      anchorMm: { x: flangeHalfX, y: -flangeHalfY * 0.5, z: g.zFlangeTop / 2 },
      fieldKeys: ['flangeWidth', 'flangeThickness', 'mountingHoles'],
      group: 'endB',
      preferredSide: 'right',
    },
  ];
}

function buildHoseAdapterCalloutSpecs(values: ParametricValues, displayUnit: DisplayUnit) {
  const g = computeVevorHoseAdapterGeometry(readVevorHoseAdapterDims(values));
  const fmt = (mm: number) => formatParamLength(mm, displayUnit);
  const rOut = g.rSpigotOut;
  const flangeHalfX = g.dims.endShape === 'round' ? g.rFlangeOut : g.rectFlangeW / 2;
  const flangeHalfY = g.dims.endShape === 'round' ? g.rFlangeOut : g.rectFlangeH / 2;
  const hullMm = [
    { x: -flangeHalfX, y: -flangeHalfY, z: 0 },
    { x: flangeHalfX, y: -flangeHalfY, z: 0 },
    { x: flangeHalfX, y: flangeHalfY, z: 0 },
    { x: -flangeHalfX, y: flangeHalfY, z: 0 },
    { x: -rOut, y: -rOut, z: g.zTotal },
    { x: rOut, y: -rOut, z: g.zTotal },
    { x: rOut, y: rOut, z: g.zTotal },
    { x: -rOut, y: rOut, z: g.zTotal },
  ];
  return { callouts: buildCalloutsList(g, fmt), hullMm };
}

function CalloutLeader(props: {
  readonly item: HookCalloutLayoutItem;
  readonly active: boolean;
}): ReactElement {
  const { item, active } = props;
  const stroke = active ? '#ff9f1c' : 'rgba(46, 196, 198, 0.85)';
  return (
    <g>
      <line
        x1={item.anchorX}
        y1={item.anchorY}
        x2={item.leaderX2}
        y2={item.leaderY2}
        stroke={stroke}
        strokeWidth={active ? 2.4 : 1.3}
      />
      <circle
        data-testid={`hose-adapter-anchor-${item.id}`}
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

/** Projects live dimension and anatomy callouts onto the 6 in VEVOR hose adapter ghost preview. */
export function HoseAdapterGhostCalloutOverlay(
  props: HoseAdapterGhostCalloutOverlayProps,
): ReactElement | null {
  const { values, displayUnit, activeFieldKey, viewport, projectWorldToScreen } = props;
  const { callouts, hullMm } = buildHoseAdapterCalloutSpecs(values, displayUnit);
  const items = layoutHookCallouts(callouts, hullMm, viewport, projectWorldToScreen);
  if (items.length === 0) return null;

  return (
    <div className="hook-ghost-callout-overlay" data-testid="hose-adapter-ghost-callout-overlay">
      <svg width={viewport.width} height={viewport.height} aria-hidden="true">
        {items.map((item) => (
          <CalloutLeader
            key={item.id}
            item={item}
            active={Boolean(activeFieldKey && item.fieldKeys.includes(activeFieldKey))}
          />
        ))}
      </svg>
      {items.map((item) => {
        const active = Boolean(activeFieldKey && item.fieldKeys.includes(activeFieldKey));
        return (
          <div
            key={item.id}
            data-testid={`hose-adapter-callout-${item.id}`}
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
