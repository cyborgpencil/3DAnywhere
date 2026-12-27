import { useMemo, useState } from 'react';
import type { FeatureHostContext, Vec3, Vec3Mm } from '@3da/core';
import type {
  ScanAnalysisPin,
  ScanAnalysisQualitySlice,
  ScanAnalysisSourceItem,
  ScanAnalysisTab,
  ScanDirectionChoice,
  ScanLegendStop,
} from './scanAnalysisTypes';
import type { ScanModeFeatureApi, ScanSessionUiState } from './scanSessionBridge';

export type QualityComputeOutput = {
  readonly colors: Float32Array | null;
  readonly zebraShader: { readonly stripeCount: number; readonly angleDeg: number } | null;
  readonly summaryText: string | null;
  readonly legendStops: readonly ScanLegendStop[];
  readonly worstPin: ScanAnalysisPin | null;
  readonly error: string | null;
};

const EMPTY_QUALITY: QualityComputeOutput = {
  colors: null,
  zebraShader: null,
  summaryText: null,
  legendStops: [],
  worstPin: null,
  error: null,
};

export function isQualityAnalysisTab(tab: ScanAnalysisTab): boolean {
  return (
    tab === 'zebra' ||
    tab === 'curvature' ||
    tab === 'draft' ||
    tab === 'undercut' ||
    tab === 'overhang'
  );
}

function collectDirectionChoices(host: FeatureHostContext): readonly ScanDirectionChoice[] {
  const doc = host.document.getDocument();
  const base: ScanDirectionChoice[] = [
    { id: 'base:Z', label: 'Z axis', dir: { x: 0, y: 0, z: 1 } },
    { id: 'base:X', label: 'X axis', dir: { x: 1, y: 0, z: 0 } },
    { id: 'base:Y', label: 'Y axis', dir: { x: 0, y: 1, z: 0 } },
  ];
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'plane')
      base.push({ id: `plane:${node.id}`, label: node.name, dir: node.normal });
    else if (node.kind === 'axis')
      base.push({ id: `axis:${node.id}`, label: node.name, dir: node.direction });
  }
  return base;
}

function resolveSourceCenter(src: ScanAnalysisSourceItem | null): Vec3Mm {
  if (!src) return { x: 0, y: 0, z: 0 };
  const p = src.mesh.positions;
  const n = Math.max(1, Math.floor(p.length / 3));
  let x = 0;
  let y = 0;
  let z = 0;
  for (let i = 0; i < n; i += 1) {
    x += p[i * 3] ?? 0;
    y += p[i * 3 + 1] ?? 0;
    z += p[i * 3 + 2] ?? 0;
  }
  return {
    x: x / n + (src.transform?.positionMm.x ?? 0),
    y: y / n + (src.transform?.positionMm.y ?? 0),
    z: z / n + (src.transform?.positionMm.z ?? 0),
  };
}

function runSurfaceQuality(args: {
  readonly api: ScanModeFeatureApi;
  readonly tab: ScanAnalysisTab;
  readonly src: ScanAnalysisSourceItem;
  readonly zebraStripeCount: number;
  readonly zebraAngleDeg: number;
  readonly zebraCreaseDeg: number;
  readonly curvatureMode: 'mean' | 'gaussian';
}): QualityComputeOutput | null {
  const { api, tab, src } = args;
  if (tab === 'zebra' && api.computeZebraQualityMetrics) {
    const z = api.computeZebraQualityMetrics(src.mesh, {
      stripeCount: args.zebraStripeCount,
      angleDeg: args.zebraAngleDeg,
      creaseThresholdDeg: args.zebraCreaseDeg,
      sourceTransform: src.transform,
    });
    return {
      colors: null,
      zebraShader: { stripeCount: args.zebraStripeCount, angleDeg: args.zebraAngleDeg },
      summaryText: `Creases ${String(z.creaseEdgeCount)} / ${String(z.totalEdgeCount)} edges · Max dihedral ${z.maxDihedralDeg.toFixed(1)}°`,
      legendStops: z.legendStops,
      worstPin: null,
      error: null,
    };
  }
  if (tab === 'curvature' && api.computeCurvatureHeatmap) {
    const c = api.computeCurvatureHeatmap(src.mesh, {
      mode: args.curvatureMode,
      sourceTransform: src.transform,
    });
    return {
      colors: c.vertexColors,
      zebraShader: null,
      summaryText: `${args.curvatureMode === 'mean' ? 'Mean H' : 'Gauss K'} ${c.minCurvature.toFixed(2)}..${c.maxCurvature.toFixed(2)}${c.minRadiusMm ? ` · Min R ~${c.minRadiusMm.toFixed(1)} mm` : ''}`,
      legendStops: c.legendStops,
      worstPin: c.worstPt
        ? {
            id: 'worst-curv',
            positionMm: c.worstPt,
            label: `Max ${Math.max(Math.abs(c.minCurvature), Math.abs(c.maxCurvature)).toFixed(2)}`,
            valueMm: c.maxCurvature,
            kind: 'worst-pos',
          }
        : null,
      error: null,
    };
  }
  return null;
}

function runMfgQuality(args: {
  readonly api: ScanModeFeatureApi;
  readonly tab: ScanAnalysisTab;
  readonly src: ScanAnalysisSourceItem;
  readonly chosenDir: Vec3;
  readonly draftThresholdDeg: number;
  readonly overhangThresholdDeg: number;
}): QualityComputeOutput | null {
  const { api, tab, src, chosenDir } = args;
  if (tab === 'draft' && api.computeDraftAnalysis) {
    const d = api.computeDraftAnalysis(src.mesh, {
      pullDirection: chosenDir,
      draftThresholdDeg: args.draftThresholdDeg,
      sourceTransform: src.transform,
    });
    return {
      colors: d.vertexColors,
      zebraShader: null,
      summaryText: `Pos ${d.positivePct.toFixed(0)}% · Marg ${d.marginalPct.toFixed(0)}% · Neg ${d.negativePct.toFixed(0)}% · Min ${d.minDraftDeg.toFixed(1)}°`,
      legendStops: d.legendStops,
      worstPin: d.worstPt
        ? {
            id: 'worst-draft',
            positionMm: d.worstPt,
            label: `Draft ${d.minDraftDeg.toFixed(1)}°`,
            valueMm: d.minDraftDeg,
            kind: 'worst-neg',
          }
        : null,
      error: null,
    };
  }
  if (tab === 'undercut' && api.computeUndercutAnalysis) {
    const u = api.computeUndercutAnalysis(src.mesh, {
      pullDirection: chosenDir,
      sourceTransform: src.transform,
    });
    return {
      colors: u.vertexColors,
      zebraShader: null,
      summaryText: `Undercut ${String(u.undercutTriCount)} tris (${u.undercutAreaPct.toFixed(1)}%) · Neg draft ${String(u.negativeDraftTriCount)}`,
      legendStops: u.legendStops,
      worstPin: u.worstPt
        ? {
            id: 'worst-undercut',
            positionMm: u.worstPt,
            label: 'Undercut',
            valueMm: u.undercutAreaPct,
            kind: 'interference',
          }
        : null,
      error: null,
    };
  }
  if (tab === 'overhang' && api.computePrintOverhangAnalysis) {
    const o = api.computePrintOverhangAnalysis(src.mesh, {
      buildDirection: chosenDir,
      overhangThresholdDeg: args.overhangThresholdDeg,
      sourceTransform: src.transform,
    });
    return {
      colors: o.vertexColors,
      zebraShader: null,
      summaryText: `Overhang ${String(o.overhangTriCount)} tris (${o.overhangAreaPct.toFixed(1)}%) · Max ${o.maxOverhangDeg.toFixed(1)}° · Bed ${String(o.bedContactTriCount)}`,
      legendStops: o.legendStops,
      worstPin: o.worstPt
        ? {
            id: 'worst-overhang',
            positionMm: o.worstPt,
            label: `Over ${o.maxOverhangDeg.toFixed(0)}°`,
            valueMm: o.maxOverhangDeg,
            kind: 'thin-wall',
          }
        : null,
      error: null,
    };
  }
  return null;
}

function useQualityFormState() {
  const [zebraStripeCount, setZebraStripeCount] = useState(14);
  const [zebraAngleDeg, setZebraAngleDeg] = useState(0);
  const [zebraCreaseDeg, setZebraCreaseDeg] = useState(15);
  const [curvatureMode, setCurvatureMode] = useState<'mean' | 'gaussian'>('mean');
  const [directionId, setDirectionId] = useState('base:Z');
  const [directionFlip, setDirectionFlip] = useState(false);
  const [draftThresholdDeg, setDraftThresholdDeg] = useState(2);
  const [overhangThresholdDeg, setOverhangThresholdDeg] = useState(45);
  return {
    zebraStripeCount,
    setZebraStripeCount,
    zebraAngleDeg,
    setZebraAngleDeg,
    zebraCreaseDeg,
    setZebraCreaseDeg,
    curvatureMode,
    setCurvatureMode,
    directionId,
    setDirectionId,
    directionFlip,
    setDirectionFlip,
    draftThresholdDeg,
    setDraftThresholdDeg,
    overhangThresholdDeg,
    setOverhangThresholdDeg,
  };
}

function makeQualitySlice(
  qf: ReturnType<typeof useQualityFormState>,
  directionChoices: readonly ScanDirectionChoice[],
  qualityOut: QualityComputeOutput,
): ScanAnalysisQualitySlice {
  return {
    zebraStripeCount: qf.zebraStripeCount,
    zebraAngleDeg: qf.zebraAngleDeg,
    zebraCreaseDeg: qf.zebraCreaseDeg,
    curvatureMode: qf.curvatureMode,
    directionChoices,
    directionId: qf.directionId,
    directionFlip: qf.directionFlip,
    draftThresholdDeg: qf.draftThresholdDeg,
    overhangThresholdDeg: qf.overhangThresholdDeg,
    summaryText: qualityOut.summaryText,
    legendStops: qualityOut.legendStops,
    onChangeZebraStripeCount: qf.setZebraStripeCount,
    onChangeZebraAngleDeg: qf.setZebraAngleDeg,
    onChangeZebraCreaseDeg: qf.setZebraCreaseDeg,
    onChangeCurvatureMode: qf.setCurvatureMode,
    onChangeDirectionId: qf.setDirectionId,
    onToggleDirectionFlip: () => {
      qf.setDirectionFlip((v) => !v);
    },
    onChangeDraftThresholdDeg: qf.setDraftThresholdDeg,
    onChangeOverhangThresholdDeg: qf.setOverhangThresholdDeg,
  };
}

function buildDirectionHandle(
  activeTool: ScanSessionUiState['activeTool'],
  tab: ScanAnalysisTab,
  src: ScanAnalysisSourceItem | null,
  directionChoices: readonly ScanDirectionChoice[],
  directionId: string,
  directionFlip: boolean,
  chosenDir: Vec3,
) {
  if (
    activeTool !== 'analyze' ||
    !src ||
    (tab !== 'draft' && tab !== 'undercut' && tab !== 'overhang')
  )
    return null;
  const prefix = tab === 'overhang' ? 'Build' : 'Pull';
  const rawLabel = (directionChoices.find((d) => d.id === directionId)?.label ?? 'Z').replace(
    ' axis',
    '',
  );
  return {
    originMm: resolveSourceCenter(src),
    dir: chosenDir,
    label: `${prefix} ${directionFlip ? '-' : '+'}${rawLabel}`,
  };
}

/** F6.6 — State + computation hook for Zebra, Curvature, Draft, Undercut, and Overhang. */
export function useScanAnalysisQualityActions(
  host: FeatureHostContext,
  s: ScanSessionUiState,
  tab: ScanAnalysisTab,
  src: ScanAnalysisSourceItem | null,
) {
  const qf = useQualityFormState();
  const directionChoices = useMemo(() => collectDirectionChoices(host), [host]);
  const chosenDir = useMemo<Vec3>(() => {
    const raw = directionChoices.find((d) => d.id === qf.directionId)?.dir ??
      directionChoices[0]?.dir ?? { x: 0, y: 0, z: 1 };
    const sign = qf.directionFlip ? -1 : 1;
    return { x: raw.x * sign, y: raw.y * sign, z: raw.z * sign };
  }, [directionChoices, qf.directionFlip, qf.directionId]);
  const qualityOut = useMemo<QualityComputeOutput>(() => {
    if (s.activeTool !== 'analyze' || !src || !s.feature || !isQualityAnalysisTab(tab))
      return EMPTY_QUALITY;
    try {
      return (
        runSurfaceQuality({
          api: s.feature,
          tab,
          src,
          zebraStripeCount: qf.zebraStripeCount,
          zebraAngleDeg: qf.zebraAngleDeg,
          zebraCreaseDeg: qf.zebraCreaseDeg,
          curvatureMode: qf.curvatureMode,
        }) ??
        runMfgQuality({
          api: s.feature,
          tab,
          src,
          chosenDir,
          draftThresholdDeg: qf.draftThresholdDeg,
          overhangThresholdDeg: qf.overhangThresholdDeg,
        }) ??
        EMPTY_QUALITY
      );
    } catch (err: unknown) {
      return {
        ...EMPTY_QUALITY,
        error: err instanceof Error ? err.message : 'Quality analysis failed.',
      };
    }
  }, [
    chosenDir,
    qf.curvatureMode,
    qf.draftThresholdDeg,
    qf.overhangThresholdDeg,
    qf.zebraAngleDeg,
    qf.zebraCreaseDeg,
    qf.zebraStripeCount,
    s.activeTool,
    s.feature,
    src,
    tab,
  ]);
  const directionHandle = useMemo(
    () =>
      buildDirectionHandle(
        s.activeTool,
        tab,
        src,
        directionChoices,
        qf.directionId,
        qf.directionFlip,
        chosenDir,
      ),
    [chosenDir, directionChoices, qf.directionFlip, qf.directionId, s.activeTool, src, tab],
  );
  return {
    qualityOut,
    qualitySlice: makeQualitySlice(qf, directionChoices, qualityOut),
    directionHandle,
  };
}
