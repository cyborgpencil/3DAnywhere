import type { ReactElement } from 'react';

export type UiIconName =
  | 'construct'
  | 'check'
  | 'x'
  | 'grid'
  | 'undo'
  | 'redo'
  | 'menu'
  | 'line'
  | 'rect'
  | 'circle'
  | 'node'
  | 'arc'
  | 'spline'
  | 'dim'
  | 'constraint'
  | 'extrude'
  | 'layers'
  | 'eye'
  | 'hand'
  | 'pen'
  | 'lock'
  | 'unlock'
  | 'chevd'
  | 'chevu'
  | 'backspace'
  | 'dock'
  | 'home'
  | 'pan'
  | 'cube'
  | 'search'
  | 'folder'
  | 'eyeOff';

const ICON_PATHS: Readonly<Record<UiIconName, string>> = {
  construct: 'M3 9l9-5 9 5-9 5zM3 15l9 5 9-5',
  check: 'M5 12l5 5 9-10',
  x: 'M6 6l12 12M18 6L6 18',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3',
  redo: 'M15 14l5-5-5-5M20 9H9a5 5 0 000 10h3',
  menu: 'M4 6h16M4 12h16M4 18h16',
  line: 'M5 19L19 5M5 19h0M19 5h0',
  rect: 'M4 6h16v12H4z',
  circle: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16z',
  node: 'M12 10a2 2 0 1 0 0 4a2 2 0 1 0 0-4zM12 3v4M12 17v4M3 12h4M17 12h4',
  arc: 'M4 18A9 9 0 0 1 20 18',
  spline: 'M3 17C7 3 11 21 21 7',
  dim: 'M4 8v8M20 8v8M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3',
  constraint: 'M5 5h5v5H5zM14 14h5v5h-5zM10 10l4 4',
  extrude: 'M4 18h11l5-4H9zM12 12V3M9 6l3-3 3 3',
  layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z',
  hand: 'M8 13V5a1.5 1.5 0 0 1 3 0v6M11 11V4a1.5 1.5 0 0 1 3 0v7M14 11V5a1.5 1.5 0 0 1 3 0v8c0 4-2 7-6 7s-6-3-7-6l-1-3a1.5 1.5 0 0 1 3-1l1 2',
  pen: 'M4 20l3-1 12-12-2-2L5 17zM15 5l2 2',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z',
  unlock: 'M7 11V8a5 5 0 0 1 9.4-2.4M5 11h14v9H5z',
  chevd: 'M6 9l6 6 6-6',
  chevu: 'M6 15l6-6 6 6',
  backspace: 'M21 6H9l-6 6 6 6h12zM12 9l5 6M17 9l-5 6',
  dock: 'M4 5h16v14H4zM14 5v14',
  home: 'M4 12l8-8 8 8M6 10v9h4v-5h4v5h4v-9',
  pan: 'M12 3v18M3 12h18M8 7l4-4 4 4M8 17l4 4 4-4M7 8l-4 4 4 4M17 8l4 4-4 4',
  cube: 'M12 3l9 5v8l-9 5-9-5V8zM12 13l9-5M12 13v10M12 13L3 8',
  search: 'M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM20 20l-4-4',
  folder: 'M3 7h6l2 2h10v10H3z',
  eyeOff:
    'M3 3l18 18M10.6 10.6A3 3 0 0 0 13.4 13.4M9.9 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a16 16 0 0 1-3.2 3.9M6.1 6.1A16 16 0 0 0 2 12s4 7 10 7a10 10 0 0 0 4.2-.9',
};

export type UiIconProps = {
  readonly name: UiIconName;
  readonly size?: number | undefined;
  readonly color?: string | undefined;
  readonly strokeWidth?: number | undefined;
};

/** Crisp 24x24 stroke SVG icon matching the mockup-kit vector definitions. */
export function UiIcon({
  name,
  size = 20,
  color = 'currentColor',
  strokeWidth = 1.8,
}: UiIconProps): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}
