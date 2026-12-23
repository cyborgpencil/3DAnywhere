import type { LeftRailPartAction } from '@3da/ui';

export type ElectronicsToolId =
  'select' | 'place' | 'wire' | 'bus' | 'label' | 'power' | 'noconnect';

export const ELECTRONICS_TOOL_LABELS: Readonly<Record<ElectronicsToolId, string>> = {
  select: 'Select',
  place: 'Place Part',
  wire: 'Wire',
  bus: 'Bus',
  label: 'Net Label',
  power: 'Power / GND',
  noconnect: 'No-Connect',
};

const TOOL_SPECS: readonly {
  readonly id: ElectronicsToolId;
  readonly testId: string;
  readonly label: string;
  readonly icon: LeftRailPartAction['icon'];
  readonly tip?: string;
}[] = [
  { id: 'select', testId: 'rail-elec-select', label: 'Select', icon: 'select' },
  {
    id: 'place',
    testId: 'rail-elec-place',
    label: 'Place',
    icon: 'plus',
    tip: 'Place selected library part',
  },
  {
    id: 'wire',
    testId: 'rail-elec-wire',
    label: 'Wire',
    icon: 'line',
    tip: 'Draw orthogonal wire',
  },
  {
    id: 'bus',
    testId: 'rail-elec-bus',
    label: 'Bus',
    icon: 'spline',
    tip: 'Draw ranged bus (e.g. DATA[0..7])',
  },
  { id: 'label', testId: 'rail-elec-label', label: 'Label', icon: 'text', tip: 'Place net label' },
  {
    id: 'power',
    testId: 'rail-elec-power',
    label: 'Power',
    icon: 'node',
    tip: 'Place +3V3 / +5V / GND symbol',
  },
  {
    id: 'noconnect',
    testId: 'rail-elec-nc',
    label: 'NC (X)',
    icon: 'x',
    tip: 'Place No-Connect flag',
  },
];

function editAction(
  id: string,
  testId: string,
  label: string,
  tooltipLabel: string,
  icon: LeftRailPartAction['icon'],
  disabledReason: string,
  enabled: boolean,
  onTap: () => void,
  shortcut?: string,
): LeftRailPartAction {
  return {
    id,
    testId,
    label,
    tooltipLabel,
    icon,
    ...(shortcut ? { shortcut } : {}),
    disabledReason,
    enabled,
    active: false,
    onTap,
  };
}

/** Builds left-rail actions for Electronics Mode (Phase 1 Schematic). */
export function buildElectronicsRailActions(args: {
  readonly activeTool: ElectronicsToolId;
  readonly hasSelection: boolean;
  readonly hasPartSelection: boolean;
  readonly onTool: (tool: ElectronicsToolId) => void;
  readonly onRotate: () => void;
  readonly onMirror: () => void;
  readonly onDelete: () => void;
}): readonly LeftRailPartAction[] {
  const tools: LeftRailPartAction[] = TOOL_SPECS.map((s) => ({
    id: s.id,
    testId: s.testId,
    label: s.label,
    ...(s.tip ? { tooltipLabel: s.tip } : {}),
    icon: s.icon,
    disabledReason: '',
    enabled: true,
    active: args.activeTool === s.id,
    onTap: () => {
      args.onTool(s.id);
    },
  }));
  return [
    ...tools,
    editAction(
      'rotate',
      'rail-elec-rotate',
      'Rotate',
      'Rotate selected part 90 deg (R)',
      'rotate',
      'Select a part first',
      args.hasPartSelection || args.activeTool === 'place',
      args.onRotate,
      'R',
    ),
    editAction(
      'mirror',
      'rail-elec-mirror',
      'Mirror',
      'Mirror selected part',
      'mirror',
      'Select a part first',
      args.hasPartSelection,
      args.onMirror,
    ),
    editAction(
      'delete',
      'rail-elec-delete',
      'Delete',
      'Delete selection (Del)',
      'trash',
      'Select an item first',
      args.hasSelection,
      args.onDelete,
      'Del',
    ),
  ];
}
