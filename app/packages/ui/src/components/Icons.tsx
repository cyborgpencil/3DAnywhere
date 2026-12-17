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
  | 'glyph'
  | 'extrude'
  | 'revolve'
  | 'fillet'
  | 'chamfer'
  | 'hole'
  | 'shell'
  | 'boolean'
  | 'bridge'
  | 'split'
  | 'pattern'
  | 'features'
  | 'select'
  | 'move'
  | 'align'
  | 'rotate'
  | 'scale'
  | 'measure'
  | 'snap'
  | 'settings'
  | 'plus'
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
  | 'eyeOff'
  | 'fitAll'
  | 'zoomIn'
  | 'zoomOut'
  | 'rollLeft'
  | 'rollRight'
  | 'iso'
  | 'lookAt'
  | 'chevl'
  | 'chevr'
  | 'keypad'
  | 'warning'
  | 'modify'
  | 'hatch'
  | 'strokeOutline'
  | 'project'
  | 'polygon'
  | 'mirror'
  | 'trim'
  | 'ellipse'
  | 'trash'
  | 'lasso'
  | 'trace'
  | 'machine'
  | 'text'
  | 'plane';

const ICON_PATHS: Readonly<Record<UiIconName, string>> = {
  construct: 'M5 19l3-3M10.5 13.5l3-3M16 8l3-3',
  check: 'M5 12l5 5 9-10',
  x: 'M6 6l12 12M18 6L6 18',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3',
  redo: 'M15 14l5-5-5-5M20 9H9a5 5 0 000 10h3',
  menu: 'M4 6h16M4 12h16M4 18h16',
  line: 'M5 19L19 5M3.5 19a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M17.5 5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0',
  rect: 'M5 6h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z',
  circle: 'M12 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14zM12 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2z',
  node: 'M12 10a2 2 0 1 0 0 4a2 2 0 1 0 0-4zM12 3v4M12 17v4M3 12h4M17 12h4',
  arc: 'M4 18A10 10 0 0 1 20 10',
  spline: 'M3 17C7 3 11 21 21 7',
  polygon: 'M12 3l8 6-3 11H7L4 9z',
  lasso:
    'M6 15c-2.5-4.5 1.5-10.5 7.5-10 4.5.4 6.5 4.2 4.5 7.8-1.5 2.7-4.5 3.2-6 4.7-.8.8-.5 2.2.8 2.5',
  dim: 'M4 8v8M20 8v8M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3',
  constraint: 'M6 18L18 6M8 6H6v2M16 18h2v-2M4 12h3M17 12h3',
  glyph: 'M4 7h7M4 7l3-3M13 17h7M20 17l-3 3M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  extrude: 'M4 16l8 4 8-4M4 16V9l8-4 8 4v7M12 13v7M4 9l8 4 8-4',
  revolve: 'M12 3v18M7 6a5 6 0 0 0 0 12M17 6a5 6 0 0 1 0 12',
  fillet: 'M4 20V10a6 6 0 0 1 6-6h10',
  chamfer: 'M4 20V9l5-5h11',
  hole: 'M5 12a7 7 0 1 0 14 0a7 7 0 1 0-14 0M9.5 12a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0',
  shell:
    'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 8h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z',
  boolean: 'M4 12a5 5 0 1 0 10 0a5 5 0 1 0-10 0M10 12a5 5 0 1 0 10 0a5 5 0 1 0-10 0',
  bridge: 'M4 7h6v10H4zM14 7h6v10h-6zM10 10h4v4h-4z',
  split: 'M12 3v18M4 7h5v10H4zM15 7h5v10h-5z',
  pattern: 'M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h6v6h-6z',
  features: 'M4 6h16M4 12h16M4 18h10',
  select: 'M5 3l12 8-5 1 3 6-2 1-3-6-4 3z',
  move: 'M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M21 12l-3-3M21 12l-3 3',
  align: 'M4 5v14M7.5 7h12.5v4H7.5zM7.5 13h8.5v4H7.5z',
  rotate: 'M20 12a8 8 0 1 1-3-6.2M20 4v5h-5',
  scale: 'M3 11h10v10H3zM13 11l8-8M15 3h6v6',
  measure: 'M3 17L17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2',
  snap: 'M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0M12 2v5M12 17v5M2 12h5M17 12h5',
  settings:
    'M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0M12 2l1.5 3 3.3-.8.8 3.3 3 1.5-1.8 2.9 1.8 2.9-3 1.5-.8 3.3-3.3-.8L12 22l-1.5-3-3.3.8-.8-3.3-3-1.5L5.2 12 3.4 9.1l3-1.5.8-3.3 3.3.8z',
  plus: 'M12 5v14M5 12h14',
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
  fitAll: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  zoomIn: 'M11 5a6 6 0 1 0 0 12a6 6 0 1 0 0-12zM16 16l5 5M8 11h6M11 8v6',
  zoomOut: 'M11 5a6 6 0 1 0 0 12a6 6 0 1 0 0-12zM16 16l5 5M8 11h6',
  rollLeft: 'M4 12a8 8 0 1 0 3-6.2M4 4v5h5',
  rollRight: 'M20 12a8 8 0 1 1-3-6.2M20 4v5h-5',
  iso: 'M4 8l8-4 8 4-8 4zM4 8v8l8 4 8-4V8',
  lookAt:
    'M5 12a7 7 0 1 0 14 0a7 7 0 1 0-14 0M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0M12 2v3M12 19v3M2 12h3M19 12h3',
  chevl: 'M15 6l-6 6 6 6',
  chevr: 'M9 6l6 6-6 6',
  keypad:
    'M4 4h3v3H4zM10.5 4h3v3h-3zM17 4h3v3h-3zM4 10.5h3v3H4zM10.5 10.5h3v3h-3zM17 10.5h3v3h-3zM4 17h3v3H4zM10.5 17h3v3h-3zM17 17h3v3h-3z',
  warning: 'M12 3l9 16H3zM12 10v4M12 17v.5',
  modify: 'M4 20V8a4 4 0 0 1 4-4h12M9 20v-8a3 3 0 0 1 3-3h8',
  hatch:
    'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM4 12l8-8M4 20l16-16M12 20l8-8',
  strokeOutline: 'M4 16c4-9 12-9 16 0M6.5 18.5c3-6.5 8-6.5 11 0M4 16l2.5 2.5M20 16l-2.5 2.5',
  project: 'M12 4v10M8 10l4 4 4-4M5 19h14',
  mirror: 'M12 3v18M9 7L4 17h5zM15 7l5 10h-5z',
  trim: 'M6 7a2 2 0 1 0 0 4a2 2 0 1 0 0-4zM6 13a2 2 0 1 0 0 4a2 2 0 1 0 0-4zM7.8 9.8L19 16M7.8 14.2L19 8',
  ellipse: 'M3 12a9 5.5 0 1 0 18 0a9 5.5 0 1 0-18 0',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  trace:
    'M3.5 5.5a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2zM7 16c2-7 4-7 5-3s3 3 5-4',
  machine: 'M12 3v10M8 13h8v4H8zM4 20h16',
  text: 'M5 6h14M12 6v13M9 19h6',
  plane: 'M3 14l9 5 9-5-9-5-9 5zM7.5 14l4.5 2.5L16.5 14',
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
