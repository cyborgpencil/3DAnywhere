import type { ReactElement } from 'react';

export type RenderGhostFlatBody = {
  readonly bodyId: string;
  readonly pathD: string;
};

export type GhostFlatLayerProps = {
  readonly bodies?: readonly RenderGhostFlatBody[] | undefined;
  readonly transform?: string | undefined;
};

/**
 * Renders projected 2D outlines of eye-on ghost bodies in face-on Sketch mode:
 * one non-interactive `<path>` per body with a light 30% outline and 6% footprint fill.
 */
export function GhostFlatLayer(props: GhostFlatLayerProps): ReactElement | null {
  if (!props.bodies || props.bodies.length === 0) return null;
  return (
    <g
      data-testid="ghost-flat-layer"
      transform={props.transform}
      style={{ pointerEvents: 'none' }}
      aria-hidden="true"
    >
      {props.bodies.map((body) => (
        <path
          key={body.bodyId}
          d={body.pathD}
          data-testid={`ghost-flat-${body.bodyId}`}
          data-ghost-flat="true"
          fill="#d9dde1"
          fillOpacity={0.06}
          fillRule="nonzero"
          stroke="#d9dde1"
          strokeOpacity={0.3}
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </g>
  );
}
