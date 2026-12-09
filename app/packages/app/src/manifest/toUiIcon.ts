import type { UiIconName } from '@3da/ui';

const ICON_MAP: Readonly<Record<string, UiIconName>> = {
  line: 'line',
  rect: 'rect',
  circle: 'circle',
  node: 'node',
  point: 'node',
  arc: 'arc',
  ellipse: 'ellipse',
  spline: 'spline',
  polygon: 'polygon',
  mirror: 'mirror',
  trim: 'trim',
  dim: 'dim',
  constraint: 'constraint',
  extrude: 'extrude',
  revolve: 'revolve',
  fillet: 'fillet',
  chamfer: 'chamfer',
  hole: 'hole',
  boolean: 'boolean',
  bridge: 'bridge',
  split: 'split',
  shell: 'shell',
  draft: 'modify',
  sweep: 'extrude',
  loft: 'modify',
  pattern: 'pattern',
  modify: 'modify',
  hatch: 'hatch',
  strokeOutline: 'strokeOutline',
  project: 'project',
  cube: 'cube',
};

/** Maps a manifest/tool IconId string to a built UiIconName (fallback: 'node'). */
export function toUiIcon(icon: string): UiIconName {
  return ICON_MAP[icon] ?? 'node';
}
