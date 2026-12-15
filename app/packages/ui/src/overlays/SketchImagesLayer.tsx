import type { Point2D } from '@3da/core';
import type { ReactElement } from 'react';

export type RenderSketchImage = {
  readonly id: string;
  readonly name: string;
  readonly href: string;
  readonly centerPx: Point2D;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly rotationDeg: number;
  readonly opacity: number;
  readonly locked: boolean;
  readonly selected?: boolean | undefined;
};

/** 2D SVG layer rendering reference images above the grid and beneath sketch lines. */
export function SketchImagesLayer({
  images,
}: {
  readonly images?: readonly RenderSketchImage[] | undefined;
}): ReactElement | null {
  if (!images || images.length === 0) {
    return null;
  }
  return (
    <g data-testid="sketch-images">
      {images.map((img) => {
        const w = Math.max(1, img.widthPx);
        const h = Math.max(1, img.heightPx);
        const borderOpacity = Math.min(0.85, Math.max(0.25, img.opacity));
        const transform = `translate(${img.centerPx.x.toFixed(2)} ${img.centerPx.y.toFixed(2)}) rotate(${(-img.rotationDeg).toFixed(3)})`;
        return (
          <g
            key={img.id}
            transform={transform}
            data-testid={`sketch-image-${img.id}`}
            data-locked={img.locked ? 'true' : 'false'}
            data-selected={img.selected ? 'true' : 'false'}
            data-opacity={img.opacity.toFixed(2)}
            pointerEvents="none"
          >
            <image
              href={img.href}
              x={-w / 2}
              y={-h / 2}
              width={w}
              height={h}
              opacity={img.opacity}
              preserveAspectRatio="none"
              pointerEvents="none"
            />
            <rect
              x={-w / 2}
              y={-h / 2}
              width={w}
              height={h}
              fill="none"
              stroke={img.selected ? '#ff9f1c' : img.locked ? '#ff8a3d' : '#8b939b'}
              strokeWidth={img.selected ? 3 : 1.2}
              strokeDasharray={img.selected ? undefined : '6 4'}
              opacity={img.selected ? 1 : borderOpacity}
              pointerEvents="none"
            />
          </g>
        );
      })}
    </g>
  );
}
