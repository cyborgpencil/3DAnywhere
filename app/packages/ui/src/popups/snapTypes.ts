export type SnapTypeEntry = {
  readonly key:
    | 'grid'
    | 'node'
    | 'midpoint'
    | 'center'
    | 'faceCenter'
    | 'intersection'
    | 'onCurve'
    | 'perpendicular'
    | 'tangent'
    | 'alignment';
  readonly label: string;
};

export const SNAP_TYPE_LIST: readonly SnapTypeEntry[] = [
  { key: 'grid', label: 'Grid' },
  { key: 'node', label: 'Node / Endpoint' },
  { key: 'midpoint', label: 'Midpoint' },
  { key: 'center', label: 'Center' },
  { key: 'faceCenter', label: 'Face center' },
  { key: 'intersection', label: 'Intersection' },
  { key: 'onCurve', label: 'On curve (nearest)' },
  { key: 'perpendicular', label: 'Perpendicular' },
  { key: 'tangent', label: 'Tangent' },
  { key: 'alignment', label: 'Horizontal / Vertical alignment' },
];
