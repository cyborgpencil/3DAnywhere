import type { CSSProperties, ReactElement } from 'react';
import type { CameraState } from '@3da/core';
import type { RevolveDraft } from '../../../features/revolve/src/index';
import { useLiveOverlayCamera } from '../camera/useCameraSelectors';
import type { BodyMeshView } from '../model/rebuildController';
import { getLoadedWorldView } from '../world/worldViewLoader';
import {
  revolveAngleText,
  revolveAxisSegment,
  revolveAxisText,
  revolveFallbackAnchor,
} from './revolveOverlayGeometry';

type Viewport = { readonly width: number; readonly height: number };
type ScreenPt = { readonly x: number; readonly y: number };

const AXIS_COLOR = '#ff8a3d';

const pillStyle = (left: number, top: number): CSSProperties => ({
  position: 'absolute',
  left,
  top,
  background: '#0f1113',
  border: `1px solid ${AXIS_COLOR}`,
  borderRadius: 8,
  padding: '5px 9px',
  font: '12px/1.2 Inter, system-ui, sans-serif',
  color: 'var(--color-text, #e8eaed)',
  whiteSpace: 'nowrap',
  boxShadow: '0 4px 12px #000a',
});

function clampPt(p: ScreenPt, viewport: Viewport): ScreenPt {
  return {
    x: Math.min(Math.max(8, p.x), viewport.width - 200),
    y: Math.min(Math.max(8, p.y), viewport.height - 70),
  };
}

function project(
  draft: RevolveDraft,
  meshes: readonly BodyMeshView[],
  camera: CameraState,
  viewport: Viewport,
): { seg: { x1: number; y1: number; x2: number; y2: number } | null; anchor: ScreenPt } | null {
  const worldView = getLoadedWorldView();
  if (!worldView) return null;
  const world = revolveAxisSegment(draft, meshes);
  if (world) {
    const a = worldView.projectWorldToScreen(world.a, camera, viewport);
    const b = worldView.projectWorldToScreen(world.b, camera, viewport);
    if (a.visible && b.visible) {
      const top = a.y < b.y ? a : b;
      return { seg: { x1: a.x, y1: a.y, x2: b.x, y2: b.y }, anchor: { x: top.x, y: top.y } };
    }
  }
  const p = worldView.projectWorldToScreen(revolveFallbackAnchor(meshes), camera, viewport);
  return p.visible ? { seg: null, anchor: { x: p.x, y: p.y - 40 } } : null;
}

/** Orange revolve axis line, `Axis ·` label and angle pill on the canvas (frame `solid-10`). */
export function RevolveCanvasOverlay(props: {
  readonly draft: RevolveDraft;
  readonly meshes: readonly BodyMeshView[];
  readonly camera: CameraState;
  readonly viewport: Viewport;
}): ReactElement | null {
  const camera = useLiveOverlayCamera(props.camera);
  const axisText = revolveAxisText(props.draft);
  const placed = axisText ? project(props.draft, props.meshes, camera, props.viewport) : null;
  if (!axisText || !placed) return null;
  const at = clampPt({ x: placed.anchor.x + 10, y: placed.anchor.y - 12 }, props.viewport);
  return (
    <div
      data-testid="revolve-canvas-overlay"
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        zIndex: 7,
      }}
    >
      {placed.seg ? (
        <svg
          width={props.viewport.width}
          height={props.viewport.height}
          data-testid="revolve-axis-line"
        >
          <line {...placed.seg} stroke={AXIS_COLOR} strokeWidth={2} strokeDasharray="8 6" />
        </svg>
      ) : null}
      <div data-testid="revolve-axis-label" style={pillStyle(at.x, at.y)}>
        <span style={{ color: AXIS_COLOR, fontWeight: 700 }}>Axis</span> · {axisText}
      </div>
      <div data-testid="revolve-angle-pill" style={pillStyle(at.x, at.y + 30)}>
        <span style={{ color: AXIS_COLOR, fontWeight: 700 }}>
          {revolveAngleText(props.draft).split(' · ')[0]}
        </span>{' '}
        · {revolveAngleText(props.draft).split(' · ')[1]}
      </div>
    </div>
  );
}
