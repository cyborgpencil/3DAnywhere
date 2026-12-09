import type { LeftRailPartAction } from '@3da/ui';

export type SvgModeRailHandlers = {
  readonly layersOpen: boolean;
  readonly offsetOpen: boolean;
  readonly hatchOpen: boolean;
  readonly strokeOutlineOpen: boolean;
  readonly combineRegionsOpen: boolean;
  readonly traceOpen: boolean;
  readonly machineOpen: boolean;
  readonly hasSketch: boolean;
  readonly hasExtrudeRegions: boolean;
  readonly onToggleLayers: () => void;
  readonly onOpenOffset: () => void;
  readonly onOpenHatch: () => void;
  readonly onOpenStrokeOutline: () => void;
  readonly onOpenCombineRegions: () => void;
  readonly onOpenTrace: () => void;
  readonly onOpenSvgExtrude: () => void;
  readonly onOpenMachine: () => void;
};

function sketchScopedAction(
  h: SvgModeRailHandlers,
  id: string,
  testId: string,
  label: string,
  tooltipLabel: string,
  icon: LeftRailPartAction['icon'],
  active: boolean,
  onTap: () => void,
): LeftRailPartAction {
  return {
    id,
    testId,
    label,
    tooltipLabel,
    icon,
    enabled: h.hasSketch,
    active,
    disabledReason: 'Open a sketch first',
    onTap,
  };
}

function buildSvgSketchActions(h: SvgModeRailHandlers): readonly LeftRailPartAction[] {
  return [
    sketchScopedAction(
      h,
      'svg.layers',
      'rail-svg-layers',
      'Layers',
      'Sketch layers (Features panel)',
      'layers',
      h.layersOpen,
      h.onToggleLayers,
    ),
    sketchScopedAction(
      h,
      'svg.offset',
      'rail-svg-offset',
      'Offset',
      'Offset closed regions',
      'modify',
      h.offsetOpen,
      h.onOpenOffset,
    ),
    sketchScopedAction(
      h,
      'svg.hatch',
      'rail-svg-hatch',
      'Hatch',
      'Hatch fill',
      'hatch',
      h.hatchOpen,
      h.onOpenHatch,
    ),
    sketchScopedAction(
      h,
      'svg.outline',
      'rail-svg-stroke-outline',
      'Outline',
      'Stroke to outline',
      'strokeOutline',
      h.strokeOutlineOpen,
      h.onOpenStrokeOutline,
    ),
    sketchScopedAction(
      h,
      'svg.combine',
      'rail-svg-combine-regions',
      'Combine',
      'Combine regions',
      'boolean',
      h.combineRegionsOpen,
      h.onOpenCombineRegions,
    ),
    sketchScopedAction(
      h,
      'svg.trace',
      'rail-svg-trace',
      'Trace',
      'Trace image into sketch geometry',
      'trace',
      h.traceOpen,
      h.onOpenTrace,
    ),
  ];
}

/** Builds the SVG Mode (Alt+4) left-rail actions matching design/svg-mode/mockups/. */
export function buildSvgModeRailActions(h: SvgModeRailHandlers): readonly LeftRailPartAction[] {
  const extrudeReason = h.hasSketch
    ? 'Draw or import a closed region first'
    : 'Open a sketch first';
  return [
    ...buildSvgSketchActions(h),
    {
      id: 'svg.extrude',
      testId: 'rail-svg-extrude',
      label: 'Extrude',
      tooltipLabel: 'Extrude closed SVG regions in Part mode',
      icon: 'extrude',
      enabled: h.hasSketch && h.hasExtrudeRegions,
      active: false,
      disabledReason: extrudeReason,
      onTap: h.onOpenSvgExtrude,
    },
    sketchScopedAction(
      h,
      'svg.machine',
      'rail-svg-machine',
      'Machine',
      'Export for machine & 2.5D simulation',
      'machine',
      h.machineOpen,
      h.onOpenMachine,
    ),
  ];
}
