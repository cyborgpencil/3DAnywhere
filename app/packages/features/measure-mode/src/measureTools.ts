import type { LeftRailPartAction } from '@3da/ui';
import type { MeasureToolId } from './measureTypes';

/** Static description of one measuring tool: its label, hint and how many points it takes. */
export type MeasureToolSpec = {
  readonly id: MeasureToolId;
  readonly label: string;
  readonly hint: string;
  readonly icon: LeftRailPartAction['icon'];
  /** Exact number of picks, or `null` for a tool finished with Enter / Finish. */
  readonly fixed: number | null;
  /** Picks per unit for variable tools (a polyline point is 1, a hole is 3 edge points). */
  readonly group: number;
  /** Minimum picks before Finish works on a variable tool. */
  readonly min: number;
};

/** The six Phase 1 measuring tools in rail order. */
export const MEASURE_TOOL_SPECS: readonly MeasureToolSpec[] = [
  {
    id: 'p2p',
    label: 'Distance',
    hint: 'Pick two points: distance with dX and dY',
    icon: 'dim',
    fixed: 2,
    group: 1,
    min: 2,
  },
  {
    id: 'polyline',
    label: 'Polyline',
    hint: 'Pick points along a path, then Finish: cumulative length',
    icon: 'line',
    fixed: null,
    group: 1,
    min: 2,
  },
  {
    id: 'circle',
    label: 'Circle',
    hint: 'Pick 3 points on a circle: diameter, radius and center',
    icon: 'circle',
    fixed: 3,
    group: 3,
    min: 3,
  },
  {
    id: 'hole2hole',
    label: 'Hole to hole',
    hint: 'Pick 3 edge points on each of two holes: center distance',
    icon: 'hole',
    fixed: 6,
    group: 3,
    min: 6,
  },
  {
    id: 'bolt',
    label: 'Bolt circle',
    hint: 'Pick 3 edge points on each hole (3 or more holes), then Finish: bolt circle diameter',
    icon: 'pattern',
    fixed: null,
    group: 3,
    min: 9,
  },
  {
    id: 'angle',
    label: 'Angle',
    hint: 'Pick a first point, the vertex, then a second point',
    icon: 'arc',
    fixed: 3,
    group: 3,
    min: 3,
  },
  {
    id: 'area',
    label: 'Area',
    hint: 'Pick 3 or more corners, then Finish: polygon area and perimeter',
    icon: 'polygon',
    fixed: null,
    group: 1,
    min: 3,
  },
  {
    id: 'box',
    label: 'Box',
    hint: 'Pick points around a part, then Finish: bounding and min rotated box',
    icon: 'rect',
    fixed: null,
    group: 1,
    min: 2,
  },
  {
    id: 'arc',
    label: 'Arc',
    hint: 'Pick start, middle and end on an arc: arc length and radius',
    icon: 'arc',
    fixed: 3,
    group: 3,
    min: 3,
  },
  {
    id: 'fillet',
    label: 'Fillet',
    hint: 'Pick 3 points on a corner fillet: radius and nearest gauge',
    icon: 'fillet',
    fixed: 3,
    group: 3,
    min: 3,
  },
  {
    id: 'count',
    label: 'Count',
    hint: 'Tap each feature to number it, then Finish: total count',
    icon: 'node',
    fixed: null,
    group: 1,
    min: 1,
  },
  {
    id: 'note',
    label: 'Note',
    hint: 'Pick target point then callout spot: text note',
    icon: 'pen',
    fixed: 2,
    group: 2,
    min: 2,
  },
];

/** Looks up a tool spec by id. */
export function getMeasureToolSpec(id: MeasureToolId): MeasureToolSpec {
  const spec = MEASURE_TOOL_SPECS.find((item) => item.id === id);
  if (!spec) throw new Error(`Unknown measure tool: ${id}`);
  return spec;
}

/** True when a variable tool has enough whole groups of picks to finish. */
export function canFinishTool(id: MeasureToolId, pickCount: number): boolean {
  const spec = getMeasureToolSpec(id);
  if (spec.fixed !== null) return false;
  return pickCount >= spec.min && pickCount % spec.group === 0;
}

/** Inputs for the Measure left rail. */
export type MeasureModeRailHandlers = {
  readonly cameraOn: boolean;
  readonly hasPhoto: boolean;
  readonly calibrated: boolean;
  readonly step: 'calibrate' | 'measure';
  readonly tool: MeasureToolId | null;
  readonly onCamera: () => void;
  readonly onOpenPhoto: () => void;
  readonly onCalibrate: () => void;
  readonly onTool: (id: MeasureToolId) => void;
};

const NEEDS_PHOTO = 'Open a photo or use the camera first';
const NEEDS_SCALE = 'Calibrate the photo scale first';

function action(
  id: string,
  label: string,
  tooltip: string,
  icon: LeftRailPartAction['icon'],
  enabled: boolean,
  active: boolean,
  disabledReason: string,
  onTap: () => void,
): LeftRailPartAction {
  return {
    id: `measure.${id}`,
    testId: `rail-measure-${id}`,
    label,
    tooltipLabel: tooltip,
    icon,
    enabled,
    active,
    disabledReason,
    onTap,
  };
}

/** The Measure left rail: Camera, Photo, Calibrate, then the measuring tools. */
export function buildMeasureModeRailActions(
  h: MeasureModeRailHandlers,
): readonly LeftRailPartAction[] {
  const head: LeftRailPartAction[] = [
    action('camera', 'Camera', 'Live camera, then Freeze', 'eye', true, h.cameraOn, '', h.onCamera),
    action('photo', 'Photo', 'Open a photo file', 'folder', true, false, '', h.onOpenPhoto),
    action(
      'calibrate',
      'Calibrate',
      'Set the photo scale (two points, known object or fiducial sheet)',
      'snap',
      h.hasPhoto,
      h.hasPhoto && h.step === 'calibrate',
      NEEDS_PHOTO,
      h.onCalibrate,
    ),
  ];
  const tools = MEASURE_TOOL_SPECS.map((spec) =>
    action(
      spec.id,
      spec.label,
      spec.hint,
      spec.icon,
      h.calibrated,
      h.calibrated && h.step === 'measure' && h.tool === spec.id,
      h.hasPhoto ? NEEDS_SCALE : NEEDS_PHOTO,
      () => {
        h.onTool(spec.id);
      },
    ),
  );
  return [...head, ...tools];
}
