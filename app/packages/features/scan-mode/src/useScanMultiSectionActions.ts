import { useCallback, useMemo, useState } from 'react';
import type { FeatureHostContext } from '@3da/core';
import type {
  MultiSectionResult,
  MultiSectionScanEntry,
  ScanSectionSeriesMode,
} from './scanMultiSection';
import type { ScanSessionBridge, ScanSessionUiState } from './scanSessionBridge';

function collectSectionEntries(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
): MultiSectionScanEntry[] {
  if (!s.activeScan) return [];
  const doc = host.document.getDocument();
  const selSet = s.sliceOpts.selectionSetId
    ? doc.scanRe?.selections?.find((x) => x.id === s.sliceOpts.selectionSetId)
    : undefined;
  const filter = selSet ? new Set(selSet.triangleIndices) : undefined;
  const scanNodes = s.sliceOpts.includeAllVisibleScans
    ? s.scans.filter((n) => n.visible)
    : [s.activeScan];
  const entries: MultiSectionScanEntry[] = [];
  for (const node of scanNodes) {
    const rec = bridge.getScanRecord(node);
    if (!rec) continue;
    entries.push({
      scanId: node.id,
      cloud: rec.cloud,
      transform: node.transform,
      colorHex: node.colorHex,
      triangleFilter: node.id === s.activeScan.id ? filter : undefined,
    });
  }
  return entries;
}

function evaluateMultiSection(
  mode: ScanSectionSeriesMode,
  entries: readonly MultiSectionScanEntry[],
  s: ScanSessionUiState,
  rangeStartMm: number,
  rangeEndMm: number,
  sectionCount: number,
  radialAxis: 'X' | 'Y' | 'Z',
  radialSweepDeg: number,
): MultiSectionResult | null {
  if (mode === 'single' || !s.activeScan || !s.feature || entries.length === 0) return null;
  try {
    if (mode === 'parallel' && s.feature.computeParallelSections) {
      return s.feature.computeParallelSections(entries, {
        baseOptions: s.sliceOpts,
        startOffsetMm: rangeStartMm,
        endOffsetMm: rangeEndMm,
        count: sectionCount,
      });
    }
    if (mode === 'stacked' && s.feature.computeStackedSections) {
      return s.feature.computeStackedSections(entries, {
        baseOptions: s.sliceOpts,
        startOffsetMm: rangeStartMm,
        endOffsetMm: rangeEndMm,
        count: sectionCount,
      });
    }
    if (mode === 'silhouette' && s.feature.computeSilhouetteOutline) {
      return s.feature.computeSilhouetteOutline(entries, {
        baseOptions: s.sliceOpts,
        simplifyTolMm: s.sliceOpts.simplifyTolMm,
      });
    }
    if (mode === 'radial' && s.feature.computeRadialSections) {
      const b = s.activeScan.boundsMm;
      const t = s.activeScan.transform?.positionMm;
      const origin = {
        x: (b.minX + b.maxX) * 0.5 + (t?.x ?? 0),
        y: (b.minY + b.maxY) * 0.5 + (t?.y ?? 0),
        z: (b.minZ + b.maxZ) * 0.5 + (t?.z ?? 0),
      };
      const dir =
        radialAxis === 'X'
          ? { x: 1, y: 0, z: 0 }
          : radialAxis === 'Y'
            ? { x: 0, y: 1, z: 0 }
            : { x: 0, y: 0, z: 1 };
      return s.feature.computeRadialSections(entries, {
        axisOriginMm: origin,
        axisDirection: dir,
        startAngleDeg: 0,
        sweepDeg: radialSweepDeg,
        count: sectionCount,
        simplifyTolMm: s.sliceOpts.simplifyTolMm,
        includeAllVisibleScans: s.sliceOpts.includeAllVisibleScans,
        selectionSetId: s.sliceOpts.selectionSetId,
      });
    }
  } catch {
    return null;
  }
  return null;
}

function computeDefaultParallelRange(
  scan: NonNullable<ScanSessionUiState['activeScan']>,
  plane: ScanSessionUiState['sliceOpts']['plane'],
): { readonly start: number; readonly end: number } {
  const b = scan.boundsMm;
  const t = scan.transform?.positionMm;
  const lo =
    plane === 'XY'
      ? b.minZ + (t?.z ?? 0)
      : plane === 'XZ'
        ? b.minY + (t?.y ?? 0)
        : b.minX + (t?.x ?? 0);
  const hi =
    plane === 'XY'
      ? b.maxZ + (t?.z ?? 0)
      : plane === 'XZ'
        ? b.maxY + (t?.y ?? 0)
        : b.maxX + (t?.x ?? 0);
  const pad = (hi - lo) * 0.1;
  return { start: Number((lo + pad).toFixed(1)), end: Number((hi - pad).toFixed(1)) };
}

/** State and handlers for Parallel, Radial, Silhouette, and Stacked sections (F3.6). */
export function useScanMultiSectionActions(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
) {
  const [sectionMode, setSectionMode] = useState<ScanSectionSeriesMode>('single');
  const [rangeStartMm, setRangeStartMm] = useState(0);
  const [rangeEndMm, setRangeEndMm] = useState(20);
  const [sectionCount, setSectionCount] = useState(4);
  const [radialAxis, setRadialAxis] = useState<'X' | 'Y' | 'Z'>('Z');
  const [radialSweepDeg, setRadialSweepDeg] = useState(180);

  const changeSectionMode = useCallback(
    (mode: ScanSectionSeriesMode) => {
      setSectionMode(mode);
      if (!s.activeScan || (mode !== 'parallel' && mode !== 'stacked')) return;
      const range = computeDefaultParallelRange(s.activeScan, s.sliceOpts.plane);
      setRangeStartMm(range.start);
      setRangeEndMm(range.end);
    },
    [s.activeScan, s.sliceOpts.plane],
  );

  const multiResult = useMemo<MultiSectionResult | null>(() => {
    if (sectionMode === 'single' || s.activeTool !== 'slice') return null;
    const entries = collectSectionEntries(host, bridge, s);
    return evaluateMultiSection(
      sectionMode,
      entries,
      s,
      rangeStartMm,
      rangeEndMm,
      sectionCount,
      radialAxis,
      radialSweepDeg,
    );
  }, [
    bridge,
    host,
    radialAxis,
    radialSweepDeg,
    rangeEndMm,
    rangeStartMm,
    s,
    sectionCount,
    sectionMode,
  ]);

  const sendMultiSectionSketches = useCallback(() => {
    if (!s.activeScan || !multiResult || !s.feature?.buildMultiSectionSketchCommands) return;
    const built = s.feature.buildMultiSectionSketchCommands(
      host.document.getDocument(),
      s.activeScan.id,
      multiResult,
      host.document.nextId,
    );
    if (built.commands.length === 0) return;
    host.document.store.dispatchBatch(`Create ${multiResult.mode} scan sketches`, built.commands);
    const msg =
      multiResult.mode === 'silhouette'
        ? `Created silhouette sketch (${String(multiResult.outerLoopCount)} outer, ${String(multiResult.holeLoopCount)} hole)`
        : multiResult.mode === 'stacked'
          ? `Created stacked sketch (${String(multiResult.totalLoopCount)} loops)`
          : `Created ${String(built.sketchIds.length)} ${multiResult.mode} section sketches`;
    host.toast.show(msg);
  }, [host.document, host.toast, multiResult, s.activeScan, s.feature]);

  return {
    sectionMode,
    setSectionMode: changeSectionMode,
    rangeStartMm,
    setRangeStartMm,
    rangeEndMm,
    setRangeEndMm,
    sectionCount,
    setSectionCount,
    radialAxis,
    setRadialAxis,
    radialSweepDeg,
    setRadialSweepDeg,
    multiResult,
    sendMultiSectionSketches,
  };
}
