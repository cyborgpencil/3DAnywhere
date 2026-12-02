import type { ReactElement } from 'react';

/** Small screen-fixed XYZ axis triad at the bottom left of the canvas. */
export function AxisTriad(): ReactElement {
  return (
    <svg className="axis-triad" data-testid="axis-triad" viewBox="0 0 76 64" aria-hidden="true">
      <path
        d="M38 42 L74 60"
        stroke="#e5534b"
        strokeWidth="2.2"
        strokeLinecap="round"
        fill="none"
        data-axis="x"
      />
      <path
        d="M38 42 L2 60"
        stroke="#57ab5a"
        strokeWidth="2.2"
        strokeLinecap="round"
        fill="none"
        data-axis="y"
      />
      <path
        d="M38 42 L38 2"
        stroke="#539bf5"
        strokeWidth="2.2"
        strokeLinecap="round"
        fill="none"
        data-axis="z"
      />
    </svg>
  );
}
