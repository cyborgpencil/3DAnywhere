/** A 2D point (image pixels, millimetres on the measured plane, or sheet millimetres). */
export type Point2 = { readonly x: number; readonly y: number };

/** Row-major 3x3 projective transform `[h11,h12,h13,h21,h22,h23,h31,h32,h33]` (`h33 = 1`). */
export type Homography = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

/** Grayscale image view: `data.length === width * height`, one byte per pixel. */
export type GrayImage = {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array | Uint8ClampedArray;
};

/** One detected fiducial marker; `corners` run clockwise from the marker's own top-left in image pixels. */
export type DetectedMarker = {
  readonly id: number;
  readonly corners: readonly [Point2, Point2, Point2, Point2];
};
