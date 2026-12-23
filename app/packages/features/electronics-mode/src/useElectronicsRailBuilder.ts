import type { ElectronicsProjectData } from '@3da/core';
import type { LeftRailPartAction } from '@3da/ui';
import {
  buildElectronicsMfgRailActions,
  buildElectronicsPcb3dRailActions,
  buildElectronicsPcbRailActions,
  buildElectronicsRailActions,
  type ElectronicsToolId,
  type ElectronicsWorkspaceView,
  type PcbToolId,
} from './electronicsTools';
import { toggleFlipDowelHoles } from './model/designBlocksAndDowels';

function buildMfgActions(args: Parameters<typeof buildElectronicsActiveRailActions>[0]) {
  const dowelsEnabled = (args.data.pcb2d.flipDowels?.length ?? 0) > 0;
  return buildElectronicsMfgRailActions({
    onExportGerberZip: args.onExportGerberZip,
    onExportBom: () => {
      args.onExportBomCsv(args.data.activeVariantId);
    },
    onExportCplTop: () => {
      args.onExportCplCsv('top', args.data.activeVariantId);
    },
    onExportDrawingsPdf: () => {
      args.onExportDrawingsPdf(args.data.activeVariantId);
    },
    dowelsEnabled,
    onToggleFlipDowels: () => {
      args.onCommit(toggleFlipDowelHoles(args.data, !dowelsEnabled), 'Toggle flip dowels');
    },
    onSendToCam: () => {
      args.onSendPcbToCam({ profileId: 'carvera-air', side: 'top' });
    },
  });
}

export function buildElectronicsActiveRailActions(args: {
  readonly data: ElectronicsProjectData;
  readonly workspaceView: ElectronicsWorkspaceView;
  readonly tool: ElectronicsToolId;
  readonly pcbTool: PcbToolId;
  readonly selectedPartCount: number;
  readonly hasAnySelection: boolean;
  readonly selectedFootprintIds: readonly string[];
  readonly onSetTool: (tool: ElectronicsToolId) => void;
  readonly onSetPcbTool: (tool: PcbToolId) => void;
  readonly onSelectLibraryPart: (id: string) => void;
  readonly onRotateSelection: () => void;
  readonly onMirrorSelection: () => void;
  readonly onDeleteSelection: () => void;
  readonly onRotateFootprint: () => void;
  readonly onFlipFootprint: () => void;
  readonly onToggleFootprintLock: () => void;
  readonly onPush2dTo3d: () => void;
  readonly onPull3dTo2d: () => void;
  readonly onRunClearance: () => void;
  readonly onExportStl: () => void;
  readonly onExportStep: () => void;
  readonly onExportGerberZip: () => void;
  readonly onExportBomCsv: (variantId?: string) => void;
  readonly onExportCplCsv: (side: 'top' | 'bottom', variantId?: string) => void;
  readonly onExportDrawingsPdf: (variantId?: string) => void;
  readonly onSendPcbToCam: (opts: {
    readonly profileId: 'carvera-air' | 'cncest-3040';
    readonly side: 'top' | 'bottom';
  }) => void;
  readonly onCommit: (next: ElectronicsProjectData, label: string) => void;
}): readonly LeftRailPartAction[] {
  if (args.workspaceView === 'mfg') return buildMfgActions(args);
  if (args.workspaceView === 'pcb3d') {
    return buildElectronicsPcb3dRailActions({
      onPush2dTo3d: args.onPush2dTo3d,
      onPull3dTo2d: args.onPull3dTo2d,
      onRunClearance: args.onRunClearance,
      onExportStl: args.onExportStl,
      onExportStep: args.onExportStep,
    });
  }
  const selectedFp = args.data.pcb2d.footprints.find((f) => f.id === args.selectedFootprintIds[0]);
  return args.workspaceView === 'pcb'
    ? buildElectronicsPcbRailActions({
        activeTool: args.pcbTool,
        hasFootprintSelection: args.selectedFootprintIds.length > 0,
        isLocked: selectedFp?.locked ?? false,
        onTool: args.onSetPcbTool,
        onRotate: args.onRotateFootprint,
        onFlip: args.onFlipFootprint,
        onToggleLock: args.onToggleFootprintLock,
      })
    : buildElectronicsRailActions({
        activeTool: args.tool,
        hasSelection: args.hasAnySelection,
        hasPartSelection: args.selectedPartCount > 0,
        onTool: (nextTool) => {
          args.onSetTool(nextTool);
          if (nextTool === 'power') args.onSelectLibraryPart('pwr-3v3');
        },
        onRotate: args.onRotateSelection,
        onMirror: args.onMirrorSelection,
        onDelete: args.onDeleteSelection,
      });
}
