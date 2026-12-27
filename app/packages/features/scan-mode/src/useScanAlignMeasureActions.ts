import { useCallback, useMemo, useState } from 'react';
import type { FeatureHostContext, PlaneNode, Vec3, Vec3Mm } from '@3da/core';
import type { Datum321Result } from './scanAlignment';
import type { PinnedScanMeasurement } from './scanMeasure';
import type { ScanSessionBridge, ScanSessionUiState } from './scanSessionBridge';
import { buildUpdateLinkedSliceSketchCommands } from './scanSlice';
import type { FittedPrimitive } from './scanPrimitives';
import type { ScanPointPair } from './scanRegistration';
import type { ScanSliceResult } from './scanTypes';
import { useScanAlignActions } from './useScanAlignActions';
import { useScanMeasureActions } from './useScanMeasureActions';

export type ScanViewportOverlayState = {
  readonly activeTool: ScanSessionUiState['activeTool'];
  readonly datumOriginMm: Vec3Mm | null;
  readonly datumFrame: Datum321Result['datumFrame'] | null;
  readonly datumPicks: readonly { readonly label: string; readonly point: Vec3Mm }[];
  readonly measurePicks: readonly Vec3Mm[];
  readonly pinnedMeasures: readonly PinnedScanMeasurement[];
  readonly gapPair: { readonly a: Vec3Mm; readonly b: Vec3Mm; readonly label: string } | null;
  readonly pickingActive: boolean;
  readonly sliceHandle: {
    readonly originMm: Vec3Mm;
    readonly normal: Vec3;
    readonly offsetMm: number;
  } | null;
  readonly sliceLoops3D: readonly (readonly Vec3[])[];
  readonly sliceOpenChains3D: readonly (readonly Vec3[])[];
  readonly registerPairs?: readonly ScanPointPair[] | undefined;
  readonly primitivePreview?: FittedPrimitive | null | undefined;
  readonly offsetLoops3D?: readonly (readonly Vec3[])[] | undefined;
};

function useLinkedSliceInfo(
  host: FeatureHostContext,
  activeScan: ScanSessionUiState['activeScan'],
) {
  const doc = host.document.getDocument();
  const datumPlanes = useMemo<readonly PlaneNode[]>(
    () =>
      Object.values(doc.nodes).filter(
        (n): n is PlaneNode => n.kind === 'plane' && n.source.kind !== 'base',
      ),
    [doc.nodes],
  );
  const linkedSliceFeature = useMemo(() => {
    if (!activeScan) return null;
    return (
      doc.scanRe?.features?.find(
        (f) => f.kind === 'scan-section-slice' && f.scanId === activeScan.id,
      ) ?? null
    );
  }, [doc.scanRe?.features, activeScan]);
  const linkedSketchName = useMemo(() => {
    const sid = linkedSliceFeature?.params.sketchId;
    if (typeof sid !== 'string') return null;
    const node = doc.nodes[sid];
    return node?.kind === 'sketch' ? node.name : null;
  }, [doc.nodes, linkedSliceFeature]);
  return { datumPlanes, linkedSliceFeature, linkedSketchName };
}

function useSliceNormalAndLink(
  host: FeatureHostContext,
  s: ScanSessionUiState,
  sliceResult: ScanSliceResult | null,
) {
  const [pickingSliceNormal, setPickingSliceNormal] = useState(false);
  const [, setSliceNormalPts] = useState<readonly Vec3[]>([]);
  const { datumPlanes, linkedSliceFeature, linkedSketchName } = useLinkedSliceInfo(
    host,
    s.activeScan,
  );
  const updateLinkedSliceSketch = useCallback(() => {
    if (!s.activeScan || !linkedSliceFeature || !sliceResult) return;
    const planeId = linkedSliceFeature.params.planeId;
    const sketchId = linkedSliceFeature.params.sketchId;
    if (typeof planeId !== 'string' || typeof sketchId !== 'string') return;
    const cmds = buildUpdateLinkedSliceSketchCommands(
      host.document.getDocument(),
      linkedSliceFeature.id,
      s.activeScan.id,
      planeId,
      sketchId,
      sliceResult,
      host.document.nextId,
    );
    if (cmds.length > 0) {
      host.document.store.dispatchBatch('Update linked scan slice sketch', cmds);
      host.toast.show('Updated linked section sketch');
    }
  }, [host.document, host.toast, linkedSliceFeature, s.activeScan, sliceResult]);
  const handleSliceNormalPick = useCallback(
    (ptWorldMm: Vec3Mm) => {
      setSliceNormalPts((cur) => {
        const next = cur.length >= 2 ? [ptWorldMm] : [...cur, ptWorldMm];
        const [a, b] = next;
        if (a && b) {
          const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
          if (len > 1e-4) {
            const normal = { x: (b.x - a.x) / len, y: (b.y - a.y) / len, z: (b.z - a.z) / len };
            s.setSliceOpts((o) => ({
              ...o,
              sourceMode: 'picked-normal',
              customOriginMm: a,
              customNormal: normal,
              offsetMm: 0,
            }));
            setPickingSliceNormal(false);
          }
        }
        return next;
      });
    },
    [s],
  );
  return {
    pickingSliceNormal,
    togglePickSliceNormal: () => {
      setPickingSliceNormal((v) => !v);
    },
    datumPlanes,
    linkedSketchName,
    updateLinkedSliceSketch,
    handleSliceNormalPick,
  };
}

/** Composes Scan Mode Align (F2.1), Measure/Caliper (F3.5), and Linked Slice (F3.1) session hooks. */
export function useScanAlignMeasureActions(
  host: FeatureHostContext,
  bridge: ScanSessionBridge,
  s: ScanSessionUiState,
  sliceResult: ScanSliceResult | null,
) {
  const align = useScanAlignActions(host, bridge, s);
  const measure = useScanMeasureActions(host, bridge, s);
  const sliceLink = useSliceNormalAndLink(host, s, sliceResult);

  const onViewportPickPoint = useCallback(
    (ptWorldMm: Vec3Mm) => {
      if (s.activeTool === 'align' && align.handleDatumPick(ptWorldMm)) return;
      if (s.activeTool === 'measure' && measure.handleMeasurePick(ptWorldMm)) return;
      if (s.activeTool === 'slice' && sliceLink.pickingSliceNormal) {
        sliceLink.handleSliceNormalPick(ptWorldMm);
      }
    },
    [align, measure, s.activeTool, sliceLink],
  );

  const overlayState = useMemo<ScanViewportOverlayState>(() => {
    const datumPicks: { readonly label: string; readonly point: Vec3Mm }[] = [];
    align.primaryPts.forEach((p, i) => datumPicks.push({ label: `P${String(i + 1)}`, point: p }));
    align.secondaryPts.forEach((p, i) => datumPicks.push({ label: `A${String(i + 1)}`, point: p }));
    if (align.tertiaryPt) datumPicks.push({ label: 'O1', point: align.tertiaryPt });
    const sliceHandle =
      s.activeTool === 'slice' && sliceResult?.frame
        ? {
            originMm: sliceResult.frame.originMm,
            normal: sliceResult.frame.normal,
            offsetMm: sliceResult.offsetMm,
          }
        : null;
    return {
      activeTool: s.activeTool,
      datumOriginMm: align.datumPreview?.datumFrame.originMm ?? null,
      datumFrame: align.datumPreview?.datumFrame ?? null,
      datumPicks,
      measurePicks: measure.measurePicks,
      pinnedMeasures: measure.pinnedMeasures,
      gapPair: measure.gapResult
        ? {
            a: measure.gapResult.pointAMm,
            b: measure.gapResult.pointBMm,
            label: `Gap ${measure.gapResult.minGapMm.toFixed(2)} mm`,
          }
        : null,
      pickingActive:
        (s.activeTool === 'align' && align.datumPickTarget !== null) ||
        (s.activeTool === 'measure' && measure.measureTool !== 'gap') ||
        (s.activeTool === 'slice' && sliceLink.pickingSliceNormal),
      sliceHandle,
      sliceLoops3D: s.activeTool === 'slice' ? (sliceResult?.loops3D ?? []) : [],
      sliceOpenChains3D: s.activeTool === 'slice' ? (sliceResult?.openChains3D ?? []) : [],
    };
  }, [align, measure, s.activeTool, sliceLink.pickingSliceNormal, sliceResult]);

  return { ...align, ...measure, ...sliceLink, onViewportPickPoint, overlayState };
}
