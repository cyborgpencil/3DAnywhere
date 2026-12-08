import type { PointerEvent as ReactPointerEvent, ReactElement } from 'react';
import './model-chrome.css';

export type MoveAxisLabelOverlay = {
  readonly axis: 'x' | 'y' | 'z';
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
  readonly highlighted: boolean;
};

export type MoveReadoutOverlay = {
  readonly x: number;
  readonly y: number;
  readonly badge: string;
  readonly valueText: string;
  readonly snapText?: string | undefined;
  readonly ctrlHintText?: string | undefined;
};

export type MoveGizmoHandleAnchors = {
  readonly centerX: number;
  readonly centerY: number;
  readonly xTipX: number;
  readonly xTipY: number;
  readonly yTipX: number;
  readonly yTipY: number;
  readonly zTipX: number;
  readonly zTipY: number;
  readonly planeXyX: number;
  readonly planeXyY: number;
  readonly rotXX?: number | undefined;
  readonly rotXY?: number | undefined;
  readonly rotYX?: number | undefined;
  readonly rotYY?: number | undefined;
  readonly rotZX?: number | undefined;
  readonly rotZY?: number | undefined;
};

export type MoveGizmoOverlayProps = {
  readonly active: boolean;
  readonly hoveredHandle: string | null;
  readonly activeHandle: string | null;
  readonly labels: readonly MoveAxisLabelOverlay[];
  readonly readout: MoveReadoutOverlay | null;
  readonly anchors?: MoveGizmoHandleAnchors | null | undefined;
  readonly deltaMm?: { readonly x: number; readonly y: number; readonly z: number } | undefined;
  readonly rotationDeg?: { readonly x: number; readonly y: number; readonly z: number } | undefined;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly onHoverPointer: (point: { x: number; y: number }) => void;
  readonly onHoverEnd: () => void;
  readonly onDragStart: (
    point: { x: number; y: number },
    modifiers: { ctrl: boolean; shift: boolean },
  ) => boolean;
  readonly onDragMove: (
    point: { x: number; y: number },
    modifiers: { ctrl: boolean; shift: boolean },
  ) => void;
  readonly onDragEnd: () => void;
  readonly onRightClickCancel: () => void;
};

function localPoint(event: ReactPointerEvent<HTMLDivElement>): { x: number; y: number } {
  const rect = event.currentTarget.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function tryReleaseCapture(el: HTMLDivElement, pointerId: number): void {
  try {
    if (el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId);
  } catch {
    // Ignore release errors for synthetic pointer events.
  }
}

function clampReadoutPos(
  x: number,
  y: number,
  viewport: { readonly width: number; readonly height: number },
): { readonly left: number; readonly top: number } {
  const top = Math.max(54, Math.min(y, Math.max(54, viewport.height - 96)));
  // Keep the readout chip clear of the bottom-right view cube & fan cluster.
  const rightMargin = top >= viewport.height - 310 ? 570 : 280;
  const maxLeft = Math.max(108, viewport.width - rightMargin);
  const left = Math.max(108, Math.min(x, maxLeft));
  return { left, top };
}

function buildAnchorDataAttrs(
  anchors: MoveGizmoHandleAnchors | null | undefined,
  deltaMm: MoveGizmoOverlayProps['deltaMm'],
  rotationDeg: MoveGizmoOverlayProps['rotationDeg'],
): Record<string, string> {
  const r = (v: number | undefined): string => (v === undefined ? '' : String(Math.round(v)));
  return {
    'data-delta-x': deltaMm ? String(deltaMm.x) : '0',
    'data-delta-y': deltaMm ? String(deltaMm.y) : '0',
    'data-delta-z': deltaMm ? String(deltaMm.z) : '0',
    'data-rot-x': rotationDeg ? String(rotationDeg.x) : '0',
    'data-rot-y': rotationDeg ? String(rotationDeg.y) : '0',
    'data-rot-z': rotationDeg ? String(rotationDeg.z) : '0',
    'data-center-x': r(anchors?.centerX),
    'data-center-y': r(anchors?.centerY),
    'data-x-tip-x': r(anchors?.xTipX),
    'data-x-tip-y': r(anchors?.xTipY),
    'data-y-tip-x': r(anchors?.yTipX),
    'data-y-tip-y': r(anchors?.yTipY),
    'data-z-tip-x': r(anchors?.zTipX),
    'data-z-tip-y': r(anchors?.zTipY),
    'data-plane-xy-x': r(anchors?.planeXyX),
    'data-plane-xy-y': r(anchors?.planeXyY),
    'data-rot-x-x': r(anchors?.rotXX),
    'data-rot-x-y': r(anchors?.rotXY),
    'data-rot-y-x': r(anchors?.rotYX),
    'data-rot-y-y': r(anchors?.rotYY),
    'data-rot-z-x': r(anchors?.rotZX),
    'data-rot-z-y': r(anchors?.rotZY),
  };
}

function buildPointerHandlers(props: MoveGizmoOverlayProps) {
  return {
    onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button === 2) {
        event.preventDefault();
        event.stopPropagation();
        props.onRightClickCancel();
        return;
      }
      if (event.button !== 0) return;
      const started = props.onDragStart(localPoint(event), {
        ctrl: event.ctrlKey,
        shift: event.shiftKey,
      });
      if (started) {
        event.preventDefault();
        event.stopPropagation();
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Synthetic events may disallow pointer capture.
        }
      }
    },
    onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => {
      const pt = localPoint(event);
      if (props.activeHandle !== null) {
        event.preventDefault();
        event.stopPropagation();
        props.onDragMove(pt, { ctrl: event.ctrlKey, shift: event.shiftKey });
        return;
      }
      props.onHoverPointer(pt);
    },
    onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => {
      if (props.activeHandle === null) return;
      event.stopPropagation();
      tryReleaseCapture(event.currentTarget, event.pointerId);
      props.onDragEnd();
    },
    onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => {
      if (props.activeHandle === null) return;
      tryReleaseCapture(event.currentTarget, event.pointerId);
      props.onDragEnd();
    },
    onPointerLeave: () => {
      if (props.activeHandle === null) props.onHoverEnd();
    },
    onContextMenu: (event: React.MouseEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.stopPropagation();
      props.onRightClickCancel();
    },
  };
}

function ReadoutChip({
  readout,
  viewport,
}: {
  readonly readout: MoveReadoutOverlay;
  readonly viewport: { readonly width: number; readonly height: number };
}): ReactElement {
  const pos = clampReadoutPos(readout.x, readout.y, viewport);
  return (
    <div
      className="move-readout-chip"
      data-testid="move-readout-chip"
      style={{ left: pos.left, top: pos.top }}
    >
      <span className="move-readout-chip__axis">{readout.badge}</span>
      <span>{readout.valueText}</span>
      {readout.snapText ? (
        <span className="move-readout-chip__meta">· {readout.snapText}</span>
      ) : null}
      {readout.ctrlHintText ? (
        <>
          <kbd className="move-readout-chip__kbd">Ctrl</kbd>
          <span className="move-readout-chip__meta">{readout.ctrlHintText}</span>
        </>
      ) : null}
    </div>
  );
}

/** Interactive pointer overlay, axis labels, and live delta readout chip for the 3D move gizmo. */
export function MoveGizmoOverlay(props: MoveGizmoOverlayProps): ReactElement | null {
  if (!props.active) return null;
  const cursorClass =
    props.activeHandle !== null
      ? ' move-gizmo-layer--grabbing'
      : props.hoveredHandle !== null
        ? ' move-gizmo-layer--grab'
        : '';

  return (
    <div
      className={`move-gizmo-layer${cursorClass}`}
      data-testid="move-gizmo-layer"
      data-gizmo-hovered={props.hoveredHandle ?? ''}
      data-gizmo-dragging={props.activeHandle ?? ''}
      {...buildAnchorDataAttrs(props.anchors, props.deltaMm, props.rotationDeg)}
      {...buildPointerHandlers(props)}
    >
      {props.labels.map((label) =>
        label.visible ? (
          <span
            key={label.axis}
            className={`move-gizmo-label move-gizmo-label--${label.axis}${label.highlighted ? ' move-gizmo-label--hi' : ''}`}
            style={{ left: label.x, top: label.y }}
            aria-hidden="true"
          >
            {label.axis.toUpperCase()}
          </span>
        ) : null,
      )}
      {props.readout ? <ReadoutChip readout={props.readout} viewport={props.viewport} /> : null}
    </div>
  );
}
