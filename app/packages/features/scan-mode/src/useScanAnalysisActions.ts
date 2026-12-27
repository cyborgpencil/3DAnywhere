import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FeatureHostContext, Vec3, Vec3Mm, WorldScanClipPlane } from '@3da/core';
import type {
  ScanAnalysisChromeProps,
  ScanAnalysisOverlayState,
  ScanAnalysisPin,
  ScanAnalysisSourceItem,
  ScanAnalysisTab,
  ScanClearanceResult,
  ScanDeviationResult,
  ScanHeatmapPalette,
  ScanSectionCutSpec,
  ScanWallThicknessResult,
} from './scanAnalysisTypes';
import type { ScanSessionBridge, ScanSessionUiState } from './scanSessionBridge';

function toClipPlane(cut: ScanSectionCutSpec): WorldScanClipPlane | null {
  if (!cut.enabled) return null;
  const axis = cut.plane === 'XY' ? 'Z' : cut.plane === 'XZ' ? 'Y' : 'X';
  return { axis, offsetMm: cut.offsetMm, flip: cut.flip };
}

function cutBoundsForSource(src: ScanAnalysisSourceItem | null, cut: ScanSectionCutSpec) {
  if (!src) return { minMm: -30, maxMm: 30, originMm: { x: 0, y: 0, z: cut.offsetMm } };
  const p = src.mesh.positions;
  const off = cut.plane === 'XY' ? 2 : cut.plane === 'XZ' ? 1 : 0;
  let minV = Number.POSITIVE_INFINITY;
  let maxV = Number.NEGATIVE_INFINITY;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  const n = Math.max(1, Math.floor(p.length / 3));
  for (let i = 0; i < n; i += 1) {
    const x = p[i * 3] ?? 0;
    const y = p[i * 3 + 1] ?? 0;
    const z = p[i * 3 + 2] ?? 0;
    cx += x;
    cy += y;
    cz += z;
    const coord = off === 0 ? x : off === 1 ? y : z;
    if (coord < minV) minV = coord;
    if (coord > maxV) maxV = coord;
  }
  const shift = src.transform?.positionMm;
  const o: Vec3Mm = {
    x: cx / n + (shift?.x ?? 0),
    y: cy / n + (shift?.y ?? 0),
    z: cz / n + (shift?.z ?? 0),
  };
  const sOff = off === 0 ? (shift?.x ?? 0) : off === 1 ? (shift?.y ?? 0) : (shift?.z ?? 0);
  if (off === 0)
    return { minMm: minV + sOff, maxMm: maxV + sOff, originMm: { ...o, x: cut.offsetMm } };
  if (off === 1)
    return { minMm: minV + sOff, maxMm: maxV + sOff, originMm: { ...o, y: cut.offsetMm } };
  return { minMm: minV + sOff, maxMm: maxV + sOff, originMm: { ...o, z: cut.offsetMm } };
}

function buildWorstPin(
  tab: ScanAnalysisTab,
  dev: ScanDeviationResult | null,
  clr: ScanClearanceResult | null,
  thick: ScanWallThicknessResult | null,
): ScanAnalysisPin | null {
  if (tab === 'deviation' && dev) {
    const usePos = Math.abs(dev.maxMm) >= Math.abs(dev.minMm);
    const pt = usePos ? dev.worstPosPt : dev.worstNegPt;
    if (!pt) return null;
    const v = usePos ? dev.maxMm : dev.minMm;
    return {
      id: `worst-${usePos ? 'pos' : 'neg'}`,
      positionMm: pt,
      label: `${v >= 0 ? '+' : ''}${v.toFixed(2)} mm`,
      valueMm: v,
      kind: usePos ? 'worst-pos' : 'worst-neg',
    };
  }
  if ((tab === 'clearance' || tab === 'interference') && clr) {
    const pt = clr.worstInterferencePt ?? clr.worstLowClearancePt;
    if (!pt) return null;
    const isHit = Boolean(clr.worstInterferencePt);
    const v = isHit ? clr.worstInterferenceMm : clr.worstLowClearanceMm;
    return {
      id: isHit ? 'worst-hit' : 'worst-low',
      positionMm: pt,
      label: `${isHit ? 'Hit ' : 'Clr '}${v.toFixed(2)} mm`,
      valueMm: v,
      kind: isHit ? 'interference' : 'low-clr',
    };
  }
  if (tab === 'thickness' && thick?.thinnestPt) {
    return {
      id: 'worst-thin',
      positionMm: thick.thinnestPt,
      label: `Wall ${thick.minThicknessMm.toFixed(2)} mm`,
      valueMm: thick.minThicknessMm,
      kind: 'thin-wall',
    };
  }
  return null;
}

function useAnalysisComputed(
  s: ScanSessionUiState,
  host: FeatureHostContext,
  src: ScanAnalysisSourceItem | null,
  target: ScanAnalysisSourceItem | null,
  opts: {
    readonly tab: ScanAnalysisTab;
    readonly regionSetId: string | null;
    readonly toleranceMm: number;
    readonly targetClearanceMm: number;
    readonly minWallMm: number;
    readonly palette: ScanHeatmapPalette;
  },
) {
  return useMemo(() => {
    const api = s.feature;
    if (s.activeTool !== 'analyze' || !src || !api) {
      return { dev: null, clr: null, thick: null, colors: null, error: null };
    }
    const selSet = opts.regionSetId
      ? host.document.getDocument().scanRe?.selections?.find((x) => x.id === opts.regionSetId)
      : undefined;
    const filter = selSet ? new Set(selSet.triangleIndices) : undefined;
    try {
      if (opts.tab === 'thickness' && api.computeWallThicknessHeatmap) {
        const thick = api.computeWallThicknessHeatmap(src.mesh, {
          minWallMm: opts.minWallMm,
          palette: opts.palette,
          sourceTransform: src.transform,
          sourceTriangleFilter: filter,
        });
        return { dev: null, clr: null, thick, colors: thick.vertexColors, error: null };
      }
      if (!target) {
        return {
          dev: null,
          clr: null,
          thick: null,
          colors: null,
          error: 'Select a reference mesh.',
        };
      }
      if (opts.tab === 'deviation' && api.computeDeviationHeatmap) {
        const dev = api.computeDeviationHeatmap(src.mesh, target.mesh, {
          toleranceMm: opts.toleranceMm,
          palette: opts.palette,
          sourceTransform: src.transform,
          targetTransform: target.transform,
          sourceTriangleFilter: filter,
        });
        return { dev, clr: null, thick: null, colors: dev.vertexColors, error: null };
      }
      if (
        (opts.tab === 'clearance' || opts.tab === 'interference') &&
        api.computeClearanceAndInterference
      ) {
        const clr = api.computeClearanceAndInterference(src.mesh, target.mesh, {
          targetClearanceMm: opts.targetClearanceMm,
          mode: opts.tab,
          palette: opts.palette,
          sourceTransform: src.transform,
          targetTransform: target.transform,
          sourceTriangleFilter: filter,
        });
        return { dev: null, clr, thick: null, colors: clr.vertexColors, error: null };
      }
      return { dev: null, clr: null, thick: null, colors: null, error: null };
    } catch (err: unknown) {
      return {
        dev: null,
        clr: null,
        thick: null,
        colors: null,
        error: err instanceof Error ? err.message : 'Analysis failed.',
      };
    }
  }, [host.document, opts, s.activeTool, s.feature, src, target]);
}

function useAnalysisState() {
  const [tab, setTab] = useState<ScanAnalysisTab>('deviation');
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [targetId, setTargetId] = useState<string | null>(null);
  const [regionSetId, setRegionSetId] = useState<string | null>(null);
  const [toleranceMm, setToleranceMm] = useState(0.25);
  const [targetClearanceMm, setTargetClearanceMm] = useState(0.3);
  const [minWallMm, setMinWallMm] = useState(8.0);
  const [palette, setPalette] = useState<ScanHeatmapPalette>('cb-diverging');
  const [probeActive, setProbeActive] = useState(false);
  const [pins, setPins] = useState<readonly ScanAnalysisPin[]>([]);
  const [heatmapCleared, setHeatmapCleared] = useState(false);
  const [sectionCut, setSectionCut] = useState<ScanSectionCutSpec>({
    enabled: false,
    plane: 'XY',
    offsetMm: 10,
    flip: false,
  });
  return {
    tab,
    setTab,
    sourceId,
    setSourceId,
    targetId,
    setTargetId,
    regionSetId,
    setRegionSetId,
    toleranceMm,
    setToleranceMm,
    targetClearanceMm,
    setTargetClearanceMm,
    minWallMm,
    setMinWallMm,
    palette,
    setPalette,
    probeActive,
    setProbeActive,
    pins,
    setPins,
    heatmapCleared,
    setHeatmapCleared,
    sectionCut,
    setSectionCut,
  };
}

function worldPositionsForSource(src: ScanAnalysisSourceItem): Float32Array {
  const tf = src.transform;
  const p = src.mesh.positions;
  if (!tf) return p;
  const rx = (tf.rotationDeg.x * Math.PI) / 180;
  const ry = (tf.rotationDeg.y * Math.PI) / 180;
  const rz = (tf.rotationDeg.z * Math.PI) / 180;
  const hasRot = Math.abs(rx) > 1e-6 || Math.abs(ry) > 1e-6 || Math.abs(rz) > 1e-6;
  const tx = tf.positionMm.x;
  const ty = tf.positionMm.y;
  const tz = tf.positionMm.z;
  if (!hasRot && Math.abs(tx) < 1e-6 && Math.abs(ty) < 1e-6 && Math.abs(tz) < 1e-6) return p;
  const out = new Float32Array(p.length);
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  for (let i = 0; i < p.length; i += 3) {
    let x = p[i] ?? 0;
    let y = p[i + 1] ?? 0;
    let z = p[i + 2] ?? 0;
    if (hasRot) {
      const y1 = y * cx - z * sx;
      const z1 = y * sx + z * cx;
      const x2 = x * cy + z1 * sy;
      const z2 = -x * sy + z1 * cy;
      x = x2 * cz - y1 * sz;
      y = x2 * sz + y1 * cz;
      z = z2;
    }
    out[i] = x + tx;
    out[i + 1] = y + ty;
    out[i + 2] = z + tz;
  }
  return out;
}

function useAnalysisHeatmapSync(
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  src: ScanAnalysisSourceItem | null,
  colors: Float32Array | null,
  heatmapCleared: boolean,
  sectionCut: ScanSectionCutSpec,
) {
  const publishedRef = useRef(false);
  useEffect(() => {
    if (s.activeTool !== 'analyze' || !src || !colors || heatmapCleared) {
      if (publishedRef.current) {
        publishedRef.current = false;
        bridge.setPreviewOverlay(null);
      }
      return;
    }
    publishedRef.current = true;
    const scanNodeId = src.id.startsWith('scan:') ? src.id.slice(5) : (s.activeScan?.id ?? src.id);
    const wp = worldPositionsForSource(src);
    const wn = src.transform ? undefined : src.mesh.normals;
    const hm = {
      positions: wp,
      indices: src.mesh.indices,
      ...(wn ? { normals: wn } : {}),
      vertexColors: colors,
      clipPlane: toClipPlane(sectionCut),
    };
    bridge.setPreviewOverlay({ scanId: scanNodeId, heatmapMesh: hm });
  }, [bridge, colors, heatmapCleared, s.activeScan?.id, s.activeTool, sectionCut, src]);
}

function makePanelProps(
  st: ReturnType<typeof useAnalysisState>,
  sources: readonly ScanAnalysisSourceItem[],
  src: ScanAnalysisSourceItem | null,
  target: ScanAnalysisSourceItem | null,
  selectionSets: readonly { readonly id: string; readonly name: string }[],
  bounds: { readonly minMm: number; readonly maxMm: number },
  computed: ReturnType<typeof useAnalysisComputed>,
  handlers: {
    readonly onPinWorst: () => void;
    readonly onClearHeatmap: () => void;
    readonly onOpenInParts: () => void;
    readonly onClose: () => void;
  },
): ScanAnalysisChromeProps {
  return {
    tab: st.tab,
    sources,
    sourceId: src?.id ?? null,
    targetId: target?.id ?? null,
    selectionSets,
    regionSetId: st.regionSetId,
    toleranceMm: st.toleranceMm,
    targetClearanceMm: st.targetClearanceMm,
    minWallMm: st.minWallMm,
    palette: st.palette,
    sectionCut: st.sectionCut,
    cutMinMm: Number(bounds.minMm.toFixed(1)),
    cutMaxMm: Number(bounds.maxMm.toFixed(1)),
    probeActive: st.probeActive,
    hasActiveHeatmap: Boolean(computed.colors) && !st.heatmapCleared,
    deviationResult: computed.dev,
    clearanceResult: computed.clr,
    thicknessResult: computed.thick,
    pinCount: st.pins.length,
    error: computed.error,
    onChangeTab: (next) => {
      st.setHeatmapCleared(false);
      st.setTab(next);
    },
    onChangeSourceId: (id) => {
      st.setHeatmapCleared(false);
      st.setSourceId(id);
    },
    onChangeTargetId: (id) => {
      st.setHeatmapCleared(false);
      st.setTargetId(id);
    },
    onChangeRegionSetId: st.setRegionSetId,
    onChangeToleranceMm: st.setToleranceMm,
    onChangeTargetClearanceMm: st.setTargetClearanceMm,
    onChangeMinWallMm: st.setMinWallMm,
    onChangePalette: st.setPalette,
    onChangeSectionCut: st.setSectionCut,
    onToggleProbe: () => {
      st.setProbeActive((v) => !v);
    },
    onPinWorst: handlers.onPinWorst,
    onClearPins: () => {
      st.setPins([]);
    },
    onClearHeatmap: handlers.onClearHeatmap,
    onOpenInParts: handlers.onOpenInParts,
    onClose: handlers.onClose,
  };
}

function useAnalysisDerived(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  st: ReturnType<typeof useAnalysisState>,
) {
  const sources = useMemo<readonly ScanAnalysisSourceItem[]>(
    () =>
      s.activeTool === 'analyze' && bridge.listAnalysisSources ? bridge.listAnalysisSources() : [],
    [bridge, s.activeTool],
  );
  const src = useMemo(
    () => sources.find((x) => x.id === st.sourceId) ?? sources[sources.length - 1] ?? null,
    [sources, st.sourceId],
  );
  const target = useMemo(
    () =>
      sources.find((x) => x.id === st.targetId && x.id !== src?.id) ??
      sources.find((x) => x.id !== src?.id) ??
      null,
    [sources, src?.id, st.targetId],
  );
  const opts = useMemo(
    () => ({
      tab: st.tab,
      regionSetId: st.regionSetId,
      toleranceMm: st.toleranceMm,
      targetClearanceMm: st.targetClearanceMm,
      minWallMm: st.minWallMm,
      palette: st.palette,
    }),
    [st.minWallMm, st.palette, st.regionSetId, st.tab, st.targetClearanceMm, st.toleranceMm],
  );
  const computed = useAnalysisComputed(s, host, src, target, opts);
  const bounds = useMemo(() => cutBoundsForSource(src, st.sectionCut), [src, st.sectionCut]);
  const selectionSets = useMemo(
    () =>
      (host.document.getDocument().scanRe?.selections ?? [])
        .filter((x) => !src || x.scanId === src.id.replace(/^scan:/, ''))
        .map((x) => ({ id: x.id, name: x.name })),
    [host.document, src],
  );
  return { sources, src, target, computed, bounds, selectionSets };
}

function buildAnalysisOverlayState(
  activeTool: ScanSessionUiState['activeTool'],
  st: ReturnType<typeof useAnalysisState>,
  originMm: Vec3Mm,
): ScanAnalysisOverlayState {
  const normal: Vec3 =
    st.sectionCut.plane === 'XY'
      ? { x: 0, y: 0, z: 1 }
      : st.sectionCut.plane === 'XZ'
        ? { x: 0, y: 1, z: 0 }
        : { x: 1, y: 0, z: 0 };
  return {
    pins: st.pins,
    probeActive: activeTool === 'analyze' && st.probeActive,
    cutHandle:
      activeTool === 'analyze' && st.sectionCut.enabled
        ? { originMm, normal, offsetMm: st.sectionCut.offsetMm, plane: st.sectionCut.plane }
        : null,
  };
}

/** Non-destructive Deviation, Clearance, Interference & Wall-Thickness analysis hook (F6.1, F6.2). */
export function useScanAnalysisActions(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  onExitToParts: () => void,
) {
  const st = useAnalysisState();
  const { sources, src, target, computed, bounds, selectionSets } = useAnalysisDerived(
    host,
    bridge,
    s,
    st,
  );
  useAnalysisHeatmapSync(bridge, s, src, computed.colors, st.heatmapCleared, st.sectionCut);

  const pinWorst = useCallback(() => {
    const pin = buildWorstPin(st.tab, computed.dev, computed.clr, computed.thick);
    if (!pin) return;
    st.setPins((cur) => [...cur.filter((p) => p.id !== pin.id), pin]);
  }, [computed.clr, computed.dev, computed.thick, st]);

  const handleProbePoint = useCallback(
    (worldPt: Vec3Mm): boolean => {
      if (!st.probeActive || !target || !s.feature?.probeDeviationAtPoint) return false;
      const hit = s.feature.probeDeviationAtPoint(worldPt, target.mesh, {
        targetTransform: target.transform,
      });
      st.setPins((cur) => [
        ...cur,
        {
          id: `probe-${String(cur.length + 1)}`,
          positionMm: worldPt,
          label: `${hit.valueMm >= 0 ? '+' : ''}${hit.valueMm.toFixed(2)} mm`,
          valueMm: hit.valueMm,
          kind: 'probe',
        },
      ]);
      return true;
    },
    [s.feature, st, target],
  );

  const overlayState = useMemo(
    () => buildAnalysisOverlayState(s.activeTool, st, bounds.originMm),
    [bounds.originMm, s.activeTool, st],
  );

  const panelProps = useMemo(
    () =>
      makePanelProps(st, sources, src, target, selectionSets, bounds, computed, {
        onPinWorst: pinWorst,
        onClearHeatmap: () => {
          st.setHeatmapCleared(true);
          bridge.setPreviewOverlay(null);
        },
        onOpenInParts: onExitToParts,
        onClose: () => {
          s.setActiveTool(null);
        },
      }),
    [bounds, bridge, computed, onExitToParts, pinWorst, s, selectionSets, sources, src, st, target],
  );

  return {
    panelProps,
    overlayState,
    handleProbePoint,
    setCutOffsetMm: (offsetMm: number) => {
      st.setSectionCut((c) => ({ ...c, offsetMm }));
    },
  };
}
