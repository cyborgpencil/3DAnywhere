import type { ReactElement } from 'react';
import type { CameraState, ProjectDocument } from '@3da/core';
import { useLiveOverlayCamera } from '../camera/useCameraSelectors';
import { getActivePlaneFrame, projectSketchToCanvas } from '../sketchProjection';

export function TextPreviewSvg(props: {
  readonly doc: ProjectDocument;
  readonly camera: CameraState;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly loops: readonly (readonly { readonly x: number; readonly y: number }[])[];
}): ReactElement | null {
  const { doc, viewport, loops } = props;
  const camera = useLiveOverlayCamera(props.camera);
  if (doc.activeSketchId === null || loops.length === 0) return null;
  const frame = getActivePlaneFrame(doc);
  return (
    <svg className="text-emboss-preview-svg" data-testid="text-emboss-preview" aria-hidden="true">
      {loops.map((loop, idx) => {
        const pts = loop
          .map((pt) => {
            const px = projectSketchToCanvas(pt, viewport, camera, frame);
            return `${px.x.toFixed(1)},${px.y.toFixed(1)}`;
          })
          .join(' ');
        return (
          <polygon
            key={idx}
            points={pts}
            fill="rgba(46, 196, 198, 0.14)"
            stroke="#2ec4c6"
            strokeWidth={1.6}
            data-testid="text-emboss-preview-loop"
          />
        );
      })}
    </svg>
  );
}
