import type { ReactElement } from 'react';
import type { Point2D, Vec2Mm } from '@3da/core';
import type { SketchPathChain, StrokeOutlineChainResult } from './strokeOutlineTypes';
import './hatch.css';

export type StrokeOutlineOverlayProps = {
  readonly width: number;
  readonly height: number;
  readonly chains: readonly SketchPathChain[];
  readonly pickedChainIds: readonly string[];
  readonly hoveredChainId: string | null;
  readonly chainResults: readonly StrokeOutlineChainResult[];
  readonly loopCount: number;
  readonly segmentCount: number;
  readonly exceededCap: boolean;
  readonly toScreen: (ptMm: Vec2Mm) => Point2D;
};

function pointsToSvgPath(
  pts: readonly Vec2Mm[],
  closed: boolean,
  toScreen: (ptMm: Vec2Mm) => Point2D,
): string {
  if (pts.length === 0) return '';
  const cmds = pts.map((pt, idx) => {
    const px = toScreen(pt);
    return `${idx === 0 ? 'M' : 'L'}${px.x.toFixed(1)} ${px.y.toFixed(1)}`;
  });
  return closed ? `${cmds.join('')}Z` : cmds.join('');
}

/** Renders hovered/picked chain highlights and live turquoise stroke-outline preview loops. */
export function StrokeOutlineOverlay(props: StrokeOutlineOverlayProps): ReactElement {
  const {
    width,
    height,
    chains,
    pickedChainIds,
    hoveredChainId,
    chainResults,
    loopCount,
    segmentCount,
    exceededCap,
    toScreen,
  } = props;
  const pickedSet = new Set(pickedChainIds);

  return (
    <svg
      className="hatch-overlay"
      width={width}
      height={height}
      viewBox={`0 0 ${String(width)} ${String(height)}`}
      data-testid="stroke-outline-overlay"
      aria-hidden="true"
    >
      {chains.map((chain) => {
        const picked = pickedSet.has(chain.id);
        const hovered = hoveredChainId === chain.id;
        return (
          <path
            key={chain.id}
            data-testid={`stroke-outline-chain-${chain.id}`}
            data-picked={picked ? 'true' : 'false'}
            data-hovered={hovered ? 'true' : 'false'}
            d={pointsToSvgPath(chain.pointsMm, chain.closed, toScreen)}
            fill="none"
            stroke={hovered || picked ? '#2ec4c6' : 'transparent'}
            strokeWidth={hovered ? 3 : 2}
            strokeOpacity={hovered ? 0.85 : 0.55}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      })}
      {!exceededCap && chainResults.length > 0 ? (
        <g
          data-testid="stroke-outline-preview"
          data-loop-count={loopCount}
          data-segment-count={segmentCount}
        >
          {chainResults.map((cr) => (
            <path
              key={cr.chainId}
              d={cr.loops.map((loop) => pointsToSvgPath(loop, true, toScreen)).join(' ')}
              fill="rgba(46, 196, 198, 0.18)"
              fillRule="evenodd"
              stroke="#2ec4c6"
              strokeWidth={1.6}
              strokeLinejoin="round"
            />
          ))}
        </g>
      ) : null}
    </svg>
  );
}
