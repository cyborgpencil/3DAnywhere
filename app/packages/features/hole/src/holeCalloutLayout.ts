export type HoleCalloutInput = {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export type HoleCalloutPos = {
  readonly id: string;
  readonly left: number;
  readonly top: number;
};

const PAD = 12;
const GAP = 8;

function clampBox(
  box: { left: number; top: number; width: number; height: number },
  viewport: { readonly width: number; readonly height: number },
  minLeft: number,
): void {
  const maxLeft = Math.max(minLeft, viewport.width - box.width - PAD);
  const maxTop = Math.max(PAD, viewport.height - box.height - 54);
  box.left = Math.min(Math.max(minLeft, box.left), maxLeft);
  box.top = Math.min(Math.max(PAD, box.top), maxTop);
}

/**
 * Clamps dimension badges inside the viewport (clear of any left Hole card on narrow screens)
 * and nudges colliding pairs vertically/horizontally so callouts never overlap each other.
 */
export function layoutHoleCallouts(
  items: readonly HoleCalloutInput[],
  viewport: { readonly width: number; readonly height: number },
  avoidMinLeft?: number,
): Record<string, HoleCalloutPos> {
  const minLeft = avoidMinLeft ?? (viewport.width < 1000 ? 378 : PAD);
  const boxes = items.map((item) => ({
    id: item.id,
    left: item.x,
    top: item.y,
    width: item.width,
    height: item.height,
  }));
  for (const b of boxes) {
    clampBox(b, viewport, minLeft);
  }
  for (let pass = 0; pass < 6; pass += 1) {
    let moved = false;
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i];
        const b = boxes[j];
        if (!a || !b) continue;
        const ox = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
        const oy = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
        if (ox > -GAP && oy > -GAP) {
          moved = true;
          const pushY = oy + GAP;
          if (b.top >= a.top) {
            b.top += pushY;
          } else {
            a.top += pushY;
          }
          clampBox(a, viewport, minLeft);
          clampBox(b, viewport, minLeft);
          // If vertical space clamped and still colliding, separate horizontally
          const stillOx = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
          const stillOy = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
          if (stillOx > -GAP && stillOy > -GAP) {
            const pushX = stillOx + GAP;
            if (b.left >= a.left) {
              b.left += pushX;
            } else {
              a.left += pushX;
            }
            clampBox(a, viewport, minLeft);
            clampBox(b, viewport, minLeft);
          }
        }
      }
    }
    if (!moved) break;
  }
  const out: Record<string, HoleCalloutPos> = {};
  for (const b of boxes) {
    out[b.id] = { id: b.id, left: Math.round(b.left), top: Math.round(b.top) };
  }
  return out;
}
