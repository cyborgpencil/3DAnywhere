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

export type ElectronicsWorkspaceView = 'schematic' | 'pcb' | 'pcb3d' | 'mfg' | 'library' | 'sim';

export type PcbToolId = 'select' | 'route' | 'via' | 'ripup' | 'hole';

export const PCB_TOOL_LABELS: Readonly<Record<PcbToolId, string>> = {
  select: 'Select PCB',
  route: 'Route Trace',
  via: 'Place Via',
  ripup: 'Rip-up',
  hole: 'Mount Hole',
};

const PCB_TOOL_SPECS: readonly {
  readonly id: PcbToolId;
  readonly testId: string;
  readonly label: string;
  readonly icon: LeftRailPartAction['icon'];
  readonly tip: string;
}[] = [
  {
    id: 'select',
    testId: 'rail-pcb-select',
    label: 'Select',
    icon: 'select',
    tip: 'Select / move footprint or highlight net',
  },
  {
    id: 'route',
    testId: 'rail-pcb-route',
    label: 'Route',
    icon: 'line',
    tip: 'Manual 45/90 deg copper routing',
  },
  {
    id: 'via',
    testId: 'rail-pcb-via',
    label: 'Via',
    icon: 'circle',
    tip: 'Place plated via and flip layer',
  },
  {
    id: 'ripup',
    testId: 'rail-pcb-ripup',
    label: 'Rip-up',
    icon: 'x',
    tip: 'Remove trace segment or via',
  },
  {
    id: 'hole',
    testId: 'rail-pcb-hole',
    label: 'Hole',
    icon: 'hole',
    tip: 'Place M3 mounting hole',
  },
];

/** Builds left-rail actions when Electronics Mode shows the 2D PCB workspace. */
export function buildElectronicsPcbRailActions(args: {
  readonly activeTool: PcbToolId;
  readonly hasFootprintSelection: boolean;
  readonly isLocked: boolean;
  readonly onTool: (tool: PcbToolId) => void;
  readonly onRotate: () => void;
  readonly onFlip: () => void;
  readonly onToggleLock: () => void;
}): readonly LeftRailPartAction[] {
  const tools: LeftRailPartAction[] = PCB_TOOL_SPECS.map((s) => ({
    id: `pcb-${s.id}`,
    testId: s.testId,
    label: s.label,
    tooltipLabel: s.tip,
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
      'pcb-rotate',
      'rail-pcb-rotate',
      'Rotate',
      'Rotate footprint 90 deg (R)',
      'rotate',
      args.isLocked ? 'Footprint is locked' : 'Select a footprint first',
      args.hasFootprintSelection && !args.isLocked,
      args.onRotate,
      'R',
    ),
    editAction(
      'pcb-flip',
      'rail-pcb-flip',
      'Flip',
      'Mirror footprint to Top/Bottom',
      'mirror',
      args.isLocked ? 'Footprint is locked' : 'Select a footprint first',
      args.hasFootprintSelection && !args.isLocked,
      args.onFlip,
    ),
    editAction(
      'pcb-lock',
      'rail-pcb-lock',
      args.isLocked ? 'Unlock' : 'Lock',
      'Lock or unlock footprint placement',
      args.isLocked ? 'unlock' : 'lock',
      'Select a footprint first',
      args.hasFootprintSelection,
      args.onToggleLock,
    ),
  ];
}

/** Builds left-rail actions when Electronics Mode shows the 3D PCB enclosure-sync view. */
export function buildElectronicsPcb3dRailActions(args: {
  readonly onPush2dTo3d: () => void;
  readonly onPull3dTo2d: () => void;
  readonly onRunClearance: () => void;
  readonly onExportStl: () => void;
  readonly onExportStep: () => void;
}): readonly LeftRailPartAction[] {
  return [
    editAction(
      'pcb3d-push',
      'rail-pcb3d-push',
      'Push 3D',
      'Push 2D PCB to 3D view & linked sketch',
      'plus',
      '',
      true,
      args.onPush2dTo3d,
    ),
    editAction(
      'pcb3d-pull',
      'rail-pcb3d-pull',
      'Pull 2D',
      'Pull 3D outline & locked parts to 2D PCB',
      'mirror',
      '',
      true,
      args.onPull3dTo2d,
    ),
    editAction(
      'pcb3d-clash',
      'rail-pcb3d-clash',
      'Clash',
      'Run enclosure clearance & collision check',
      'circle',
      '',
      true,
      args.onRunClearance,
    ),
    editAction(
      'pcb3d-stl',
      'rail-pcb3d-stl',
      'STL',
      'Export populated 3D PCB as binary STL',
      'rect',
      '',
      true,
      args.onExportStl,
    ),
    editAction(
      'pcb3d-step',
      'rail-pcb3d-step',
      'STEP',
      'Export populated 3D PCB as OCCT STEP',
      'rect',
      '',
      true,
      args.onExportStep,
    ),
  ];
}

/** Builds left-rail actions when Electronics Mode shows the Manufacturing & CAM view. */
export function buildElectronicsMfgRailActions(args: {
  readonly onExportGerberZip: () => void;
  readonly onExportBom: () => void;
  readonly onExportCplTop: () => void;
  readonly onExportDrawingsPdf: () => void;
  readonly onToggleFlipDowels: () => void;
  readonly dowelsEnabled: boolean;
  readonly onSendToCam: () => void;
}): readonly LeftRailPartAction[] {
  return [
    editAction(
      'mfg-gerber',
      'rail-mfg-gerber',
      'Gerber',
      'Export Gerber RS-274X + Excellon ZIP',
      'rect',
      '',
      true,
      args.onExportGerberZip,
    ),
    editAction(
      'mfg-bom',
      'rail-mfg-bom',
      'BOM',
      'Export grouped BOM CSV',
      'text',
      '',
      true,
      args.onExportBom,
    ),
    editAction(
      'mfg-cpl',
      'rail-mfg-cpl',
      'CPL',
      'Export Top Pick-and-Place CPL CSV',
      'circle',
      '',
      true,
      args.onExportCplTop,
    ),
    editAction(
      'mfg-pdf',
      'rail-mfg-pdf',
      'PDF',
      'Export Schematic, Board & Assembly PDF',
      'rect',
      '',
      true,
      args.onExportDrawingsPdf,
    ),
    {
      ...editAction(
        'mfg-dowels',
        'rail-mfg-dowels',
        'Dowels',
        'Toggle 2-sided CNC flip alignment dowel holes',
        'hole',
        '',
        true,
        args.onToggleFlipDowels,
      ),
      active: args.dowelsEnabled,
    },
    editAction(
      'mfg-cam',
      'rail-mfg-cam',
      'CAM',
      'Send PCB copper isolation & drills to CAM Mode',
      'plus',
      '',
      true,
      args.onSendToCam,
    ),
  ];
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
