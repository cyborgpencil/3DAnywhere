// @vitest-environment jsdom
import { act, useState, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  addScanNodeCommand,
  createDocument,
  createDocumentStore,
  type FeatureHostContext,
  type ScanNode,
} from '@3da/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectFloatingFragments } from './scanCleanupOps';
import {
  applySelectionOp,
  buildTriangleAdjacency,
  findConnectedComponents,
  growSelection,
  invertSelection,
  selectTapToGrow,
  shrinkSelection,
} from './scanRegionSelect';
import { buildScanModeRailActions } from './scanModeTools';
import { buildPointCloudData, buildSampleScanPly, parseScanBytes } from './scanParsers';
import type {
  ScanModeFeatureApi,
  ScanSessionBridge,
  ScanWorkerRunnerSlice,
} from './scanSessionBridge';
import { buildSliceSketchCommands, computeSectionSlice } from './scanSlice';
import { useScanModeSession, useScanSessionState } from './useScanModeSession';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = null;
  container?.remove();
  container = null;
});

function createScanTestFixture() {
  const docInit = createDocument({ name: 'ScanSliceLoopTest' });
  const store = createDocumentStore(docInit);
  const sample = parseScanBytes('sample.ply', buildSampleScanPly(), 'mm').cloud;
  const node: ScanNode = {
    id: 'scan-1',
    kind: 'scan',
    name: 'Scan 1',
    fileName: 'sample.ply',
    parentId: store.getDocument().activeComponentId,
    visible: true,
    locked: false,
    format: 'ply',
    sourceUnits: 'mm',
    pointCount: sample.pointCount,
    displayedPointCount: sample.displayedPositions.length / 3,
    hasNormals: Boolean(sample.normals),
    hasColors: Boolean(sample.colors),
    triangleCount: 0,
    boundsMm: sample.boundsMm,
    cropBoxMm: null,
    outlierSigma: null,
    decimationTargetFaces: null,
    reconstructed: false,
    byteLength: 16,
  };
  store.dispatch(addScanNodeCommand(node));

  let idSeq = 1;
  const host: FeatureHostContext = {
    document: {
      store,
      getDocument: () => store.getDocument(),
      nextId: () => `id-${String(++idSeq)}`,
      toolManager: {} as FeatureHostContext['document']['toolManager'],
    },
    viewport: {} as FeatureHostContext['viewport'],
    picking: {} as FeatureHostContext['picking'],
    kernel: {} as FeatureHostContext['kernel'],
    modeHost: {
      registerSlot: () => () => undefined,
      cancelActive: () => undefined,
      getModeState: () => undefined,
      setModeState: () => undefined,
    },
    toast: { show: vi.fn(), clear: vi.fn() },
  };

  const featureApi: ScanModeFeatureApi = {
    applySelectionOp,
    buildPointCloudData,
    buildSampleScanPly,
    buildScanModeRailActions,
    buildSliceSketchCommands,
    buildTriangleAdjacency,
    computeSectionSlice,
    detectFloatingFragments,
    findConnectedComponents,
    growSelection,
    invertSelection,
    selectTapToGrow,
    shrinkSelection,
  };

  return { store, sample, host, featureApi };
}

type HarnessApi = ReturnType<typeof useScanModeSession>;

function mountSessionHarness() {
  const { store, sample, host, featureApi } = createScanTestFixture();
  const overlayCalls: Array<Parameters<ScanSessionBridge['setPreviewOverlay']>[0]> = [];
  const latestRef: { current: HarnessApi | null } = { current: null };

  const runner: ScanWorkerRunnerSlice = {
    busy: false,
    progressPct: 0,
    error: null,
    cancelJob: vi.fn(),
    runWorkerJob: vi.fn(() => Promise.resolve(null)),
  };

  function Harness(): ReactElement {
    // Reproducing the external store subscription re-render triggered whenever setPreviewOverlay updates.
    const [, setOverlayTick] = useState(0);
    const state = useScanSessionState({
      doc: store.getDocument(),
      loadFeature: () => Promise.resolve(featureApi),
      getLoadedFeature: () => featureApi,
    });
    // Pass a fresh bridge object each render (as when parent re-renders with new inline closures).
    const bridge: ScanSessionBridge = {
      getScanRecord: () => ({ cloud: sample }),
      setPreviewOverlay: (overlay) => {
        overlayCalls.push(overlay);
        if (overlay !== null) {
          setOverlayTick((n) => n + 1);
        }
      },
      commitImportedScan: () => ({ scanId: 'scan-1', cloud: sample }),
      applyCloudUpdate: () => undefined,
      exportScanAsMeshFile: () =>
        Promise.resolve({
          fileName: 'scan.stl',
          triangleCount: 0,
          mesh: {
            positions: new Float32Array(0),
            indices: new Uint32Array(0),
            normals: new Float32Array(0),
          },
        }),
      exitToSketch: () => undefined,
    };
    const session = useScanModeSession({ host, state, runner, bridge });
    latestRef.current = session;
    return <div data-testid="scan-session-probe">{session.activeTool ?? 'none'}</div>;
  }

  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root?.render(<Harness />);
  });
  return { latestRef, overlayCalls };
}

describe('useScanModeSession overlay stability', () => {
  it('opens slice and crop tools without triggering a setPreviewOverlay render loop', async () => {
    const { latestRef, overlayCalls } = mountSessionHarness();

    await act(async () => {
      await latestRef.current?.enter();
    });
    const beforeSlice = overlayCalls.length;

    act(() => {
      latestRef.current?.openTool('slice');
    });
    expect(latestRef.current?.activeTool).toBe('slice');
    expect(latestRef.current?.chromeProps?.sliceLoopCount).toBeGreaterThan(0);
    expect(overlayCalls.length - beforeSlice).toBe(1);
    expect(overlayCalls[overlayCalls.length - 1]?.sectionSlice?.loops.length).toBeGreaterThan(0);

    const beforeOffsetChange = overlayCalls.length;
    act(() => {
      latestRef.current?.chromeProps?.onChangeSliceOpts({
        plane: 'XY',
        offsetMm: 10,
        flip: false,
      });
    });
    expect(overlayCalls.length - beforeOffsetChange).toBe(1);
    expect(overlayCalls[overlayCalls.length - 1]?.sectionSlice?.offsetMm).toBe(10);

    const beforeCrop = overlayCalls.length;
    act(() => {
      latestRef.current?.openTool('crop');
    });
    expect(latestRef.current?.activeTool).toBe('crop');
    expect(overlayCalls.length - beforeCrop).toBe(1);
    expect(overlayCalls[overlayCalls.length - 1]?.cropBox).toBeDefined();
  });
});
