import {
  type CamFixturePresetId,
  type CamPlateGridKind,
  type CamStockBox,
  type Vec3Mm,
} from '@3da/core';
import { formatShareExportToast, shareExportFile, type ShareExportResult } from '@3da/io';
import type { CamOverlaySpec, CamToolpathSegment } from '@3da/render';
import type { LeftRailPartAction } from '@3da/ui';
import type { CamPanelKind } from './CamPanelsChrome';
import type { CamFeatureModule } from './camLoader';

const RAIL_SPECS = [
  {
    id: 'setup' as const,
    label: 'Setup',
    tip: 'Stock & WCS Setup',
    icon: 'cube' as const,
    key: 'W',
  },
  {
    id: 'tools' as const,
    label: 'Tools',
    tip: 'Tool Library',
    icon: 'settings' as const,
    key: 'T',
  },
  {
    id: 'ops25d' as const,
    label: '2.5D',
    tip: '2.5D Operations',
    icon: 'rect' as const,
    key: '2',
  },
  {
    id: 'roughing' as const,
    label: 'Roughing',
    tip: '3D Pocket Roughing & Contour',
    icon: 'boolean' as const,
    key: 'R',
  },
  {
    id: 'finishing' as const,
    label: 'Finishing',
    tip: '3D Finishing Toolpath',
    icon: 'layers' as const,
    key: 'F',
  },
  {
    id: 'drilling' as const,
    label: 'Drilling',
    tip: '3D Drilling (G81/G83)',
    icon: 'hole' as const,
    key: 'D',
  },
  {
    id: 'rotary' as const,
    label: '4-Axis',
    tip: '4th-Axis Rotary (3+1 / Wrap G93)',
    icon: 'revolve' as const,
    key: '4',
  },
  {
    id: 'simulate' as const,
    label: 'Simulate',
    tip: '3D Material-Removal Simulation',
    icon: 'eye' as const,
    key: 'M',
  },
  {
    id: 'ops' as const,
    label: 'Ops',
    tip: 'Operations Manager',
    icon: 'features' as const,
    key: 'O',
  },
  {
    id: 'laser' as const,
    label: 'Laser',
    tip: 'Diode Laser (xTool D1 Pro)',
    icon: 'pattern' as const,
    key: 'L',
  },
  {
    id: 'controller' as const,
    label: 'Air Ctrl',
    tip: 'Carvera Air Controller',
    icon: 'cube' as const,
    key: 'K',
  },
];

export function buildCamRailActions(deps: {
  readonly panel: CamPanelKind;
  readonly hasNc: boolean;
  readonly hasToolpath: boolean;
  readonly hasOps: boolean;
  readonly onOpenPanel: (kind: CamPanelKind) => void;
  readonly onPost: () => void;
}): readonly LeftRailPartAction[] {
  const items: LeftRailPartAction[] = RAIL_SPECS.map((s) => {
    const enabled = s.id !== 'simulate' || deps.hasToolpath;
    return {
      id: s.id,
      testId: `rail-cam-${s.id}`,
      label: s.label,
      tooltipLabel: s.tip,
      icon: s.icon,
      shortcut: s.key,
      disabledReason: enabled ? '' : 'Generate a toolpath first',
      enabled,
      active: deps.panel === s.id,
      onTap: () => {
        deps.onOpenPanel(s.id);
      },
    };
  });
  const postEnabled = deps.hasNc || deps.hasOps;
  items.push({
    id: 'post',
    testId: 'rail-cam-post',
    label: 'Post .nc',
    tooltipLabel: 'Post & Export .nc',
    icon: 'folder',
    shortcut: 'P',
    disabledReason: 'Generate a toolpath first',
    enabled: postEnabled,
    active: deps.panel === 'post',
    onTap: () => {
      deps.onOpenPanel('post');
    },
  });
  return items;
}

function sampleToolpathTip(
  segments: readonly CamToolpathSegment[],
  progress01: number,
  homeMm: Vec3Mm,
): Vec3Mm {
  if (segments.length === 0) return homeMm;
  const clamped = Math.max(0, Math.min(1, progress01));
  const scaled = clamped * segments.length;
  const idx = Math.min(segments.length - 1, Math.floor(scaled));
  const seg = segments[idx];
  if (!seg) return homeMm;
  const frac = clamped >= 1 ? 1 : scaled - idx;
  return {
    x: seg.start.x + (seg.end.x - seg.start.x) * frac,
    y: seg.start.y + (seg.end.y - seg.start.y) * frac,
    z: seg.start.z + (seg.end.z - seg.start.z) * frac,
  };
}

export function downloadNcText(filename: string, text: string): void {
  if (typeof Blob === 'undefined' || typeof URL.createObjectURL !== 'function') return;
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(href);
  }, 1000);
}

export async function shareNcText(filename: string, text: string): Promise<string | null> {
  const file = new File([text], filename, { type: 'text/plain;charset=utf-8' });
  const result: ShareExportResult = await shareExportFile(file);
  return formatShareExportToast(filename, result);
}

/** Builds retained Three.js overlay machine visual (spindle, cutter tip, stock visibility). */
export function buildCamMachineVisual(args: {
  readonly stockPreview: CamStockBox;
  readonly panel: CamPanelKind;
  readonly toolId: string;
  readonly segments: readonly CamToolpathSegment[];
  readonly simProgress01: number;
  readonly hasSimMesh: boolean;
  readonly tools: ReturnType<CamFeatureModule['resolveCamProject']>['tools'];
  readonly fixturePreset?: CamFixturePresetId | undefined;
  readonly showPlateGrid?: boolean | undefined;
  readonly plateGridKind?: CamPlateGridKind | undefined;
  readonly showMillHeadAndHolder?: boolean | undefined;
  readonly showInCleanView?: boolean | undefined;
  readonly simToolTipMm?: Vec3Mm | undefined;
}): CamOverlaySpec['machine'] {
  const activeTool = args.tools.find((t) => t.id === args.toolId) ?? args.tools[0];
  const toolDiameterMm = activeTool?.diameterMm ?? 3.175;
  const toolLengthMm = activeTool?.fluteLengthMm ? Math.max(27, activeTool.fluteLengthMm + 2) : 27;
  const homeMm: Vec3Mm = {
    x: args.stockPreview.wcsOriginMm.x,
    y: args.stockPreview.wcsOriginMm.y,
    z: args.stockPreview.max.z + 18,
  };
  const hasRotary = args.panel === 'rotary' || args.segments.some((s) => s.aDeg !== undefined);
  const rawTip =
    args.simToolTipMm && (args.panel === 'simulate' || args.showInCleanView)
      ? args.simToolTipMm
      : (args.panel === 'simulate' || args.panel === 'rotary' || args.showInCleanView) &&
          args.segments.length > 0
        ? sampleToolpathTip(args.segments, args.simProgress01, homeMm)
        : homeMm;
  const toolTipMm: Vec3Mm =
    hasRotary && args.panel === 'rotary' && args.segments.length > 0
      ? { x: rawTip.x, y: 0, z: Math.max(0, Math.hypot(rawTip.y, rawTip.z)) }
      : rawTip;
  return {
    toolDiameterMm,
    toolLengthMm,
    toolTipMm,
    rotaryFixture: hasRotary,
    showStockBlock: !(args.hasSimMesh && (args.panel === 'simulate' || hasRotary)),
    fixturePreset: args.fixturePreset,
    showPlateGrid: args.showPlateGrid,
    plateGridKind: args.plateGridKind,
    showMillHeadAndHolder: args.showMillHeadAndHolder,
    showInCleanView: args.showInCleanView,
    toolKind: activeTool?.kind,
    tipDiameterMm: activeTool?.tipDiameterMm,
    tipAngleDeg: activeTool?.tipAngleDeg,
    taperAngleDeg: activeTool?.taperAngleDeg,
  };
}
