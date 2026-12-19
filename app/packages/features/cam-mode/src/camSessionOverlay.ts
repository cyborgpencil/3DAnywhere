import type { CamOverlaySpec, CamStockBox } from '@3da/core';
import type {
  CamFeatureSessionBridge,
  CamPanelKind,
  CamRunnerStateSlice,
} from './camSessionBridge';

function sampleRotaryAngleAt(
  segments: readonly NonNullable<CamOverlaySpec['segments']>[number][],
  progress01: number,
): number {
  if (segments.length === 0) return 0;
  const clamped = Math.max(0, Math.min(1, progress01));
  const scaled = clamped * segments.length;
  const idx = Math.min(segments.length - 1, Math.floor(scaled));
  const prevA = idx > 0 ? (segments[idx - 1]?.aDeg ?? 0) : (segments[0]?.aDeg ?? 0);
  const seg = segments[idx];
  const endA = seg?.aDeg ?? prevA;
  const frac = clamped >= 1 ? 1 : scaled - idx;
  return prevA + (endA - prevA) * frac;
}

function resolveOverlayToolId(s: CamRunnerStateSlice, panel: CamPanelKind): string {
  if (panel === 'roughing') return s.roughingDraft?.toolId ?? s.activeToolId;
  if (panel === 'drilling') return s.drillingDraft?.toolId ?? s.activeToolId;
  if (panel === 'rotary') return s.draft4Axis?.toolId ?? s.activeToolId;
  return s.finishingDraft?.toolId ?? s.activeToolId;
}

export function buildCarvedStockVisual(
  s: CamRunnerStateSlice,
  stockPreview: CamStockBox | null,
): CamOverlaySpec['heightfield'] | null {
  if (!s.simResult || !stockPreview) return null;
  const isWood = /^(wood|plywood|mdf)/i.test(s.setupMeta?.materialId ?? '');
  return {
    stock: stockPreview,
    nx: s.simResult.heightfield.nx,
    ny: s.simResult.heightfield.ny,
    heights: s.simResult.heightfield.heights,
    gougeMask: s.simResult.heightfield.gougeMask,
    dirtyRect: s.simResult.heightfield.dirtyRect,
    materialTone: isWood ? 'wood' : 'metal',
  };
}

export function buildCamOverlaySpec(args: {
  readonly s: CamRunnerStateSlice;
  readonly bridge: CamFeatureSessionBridge;
  readonly panel: CamPanelKind;
  readonly stockPreview: CamStockBox;
  readonly tools: ReturnType<CamFeatureSessionBridge['resolveCamProject']>['tools'];
  readonly simProgress01: number;
  readonly cylProgress01: number;
  readonly cleanStockView: boolean;
  readonly showMillHeadAndHolder?: boolean | undefined;
  readonly simPlaying?: boolean | undefined;
}): CamOverlaySpec {
  const {
    s,
    bridge,
    panel,
    stockPreview,
    tools,
    simProgress01,
    cylProgress01,
    cleanStockView,
    showMillHeadAndHolder,
    simPlaying,
  } = args;
  const segments = s.result?.segments ?? [];
  const hasRotary = segments.some((seg) => seg.aDeg !== undefined);
  const showSimStock = Boolean(s.simResult && (panel === 'simulate' || cleanStockView));
  const stockMesh =
    panel === 'simulate' || cleanStockView
      ? (s.simResult?.stockMesh ?? s.cylSimResult?.stockMesh)
      : (s.cylSimResult?.stockMesh ?? undefined);
  const rotaryAngleDeg =
    panel === 'rotary' && hasRotary && cylProgress01 > 0 && cylProgress01 < 1
      ? sampleRotaryAngleAt(segments, cylProgress01)
      : undefined;
  const activeProgress = panel === 'rotary' ? cylProgress01 : simProgress01;
  const isWood = /^(wood|plywood|mdf)/i.test(s.setupMeta?.materialId ?? '');
  return {
    stock: stockPreview,
    segments,
    stockMesh,
    heightfield:
      showSimStock && s.simResult
        ? {
            stock: stockPreview,
            nx: s.simResult.heightfield.nx,
            ny: s.simResult.heightfield.ny,
            heights: s.simResult.heightfield.heights,
            gougeMask: s.simResult.heightfield.gougeMask,
            dirtyRect: s.simResult.heightfield.dirtyRect,
            materialTone: isWood ? 'wood' : 'metal',
          }
        : null,
    cleanStockView: showSimStock && cleanStockView,
    simBackend: panel === 'simulate' ? s.simResult?.simBackend : undefined,
    guideCurves: s.flowlineGuideCurves.length > 0 ? s.flowlineGuideCurves : undefined,
    rotaryAngleDeg,
    machine: bridge.buildCamMachineVisual({
      stockPreview,
      panel,
      toolId:
        (panel === 'simulate' || cleanStockView) && s.simResult?.activeToolId
          ? s.simResult.activeToolId
          : resolveOverlayToolId(s, panel),
      segments,
      simProgress01: activeProgress,
      hasSimMesh: Boolean(stockMesh),
      tools,
      fixturePreset: s.setupMeta?.fixturePreset,
      showPlateGrid: s.setupMeta?.showPlateGrid,
      plateGridKind: s.setupMeta?.plateGridKind,
      showMillHeadAndHolder,
      showInCleanView: cleanStockView && (simPlaying || (simProgress01 > 0 && simProgress01 < 1)),
      simToolTipMm:
        panel === 'simulate' || cleanStockView ? s.simResult?.activeToolTipMm : undefined,
    }),
  };
}
