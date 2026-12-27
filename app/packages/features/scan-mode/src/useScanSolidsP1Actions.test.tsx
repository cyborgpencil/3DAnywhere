// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDocument, type FeatureHostContext, type ScanNode } from '@3da/core';
import type { ScanSessionBridge, ScanSessionUiState } from './scanSessionBridge';
import type { ScanMeshData } from './scanTypes';
import { useScanSolidsP1Actions } from './useScanSolidsP1Actions';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makeBoxMesh(): ScanMeshData {
  const positions = new Float32Array([
    0, 0, 0, 10, 0, 0, 10, 10, 0, 0, 10, 0, 0, 0, 10, 10, 0, 10, 10, 10, 10, 0, 10, 10,
  ]);
  const indices = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 0, 4, 7, 0, 7, 3, 1, 2,
    6, 1, 6, 5,
  ]);
  return { positions, indices };
}

function makeFakeHost(): FeatureHostContext {
  const doc = createDocument();
  return {
    document: {
      getDocument: () => doc,
      nextId: () => 'id_1',
      store: { dispatchBatch: vi.fn() },
    },
  } as unknown as FeatureHostContext;
}

describe('useScanSolidsP1Actions overlay stability', () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    container?.remove();
    root = null;
    container = null;
  });

  it('publishes the relief preview overlay once even when s object identity changes', () => {
    const mesh = makeBoxMesh();
    const scanNode: ScanNode = {
      id: 'scan_1',
      name: 'Box Scan',
      parentId: null,
      visible: true,
      locked: false,
      kind: 'scan',
      fileName: 'box.stl',
      format: 'stl',
      sourceUnits: 'mm',
      pointCount: 8,
      displayedPointCount: 8,
      hasNormals: false,
      hasColors: false,
      triangleCount: 12,
      boundsMm: { minX: 0, minY: 0, minZ: 0, maxX: 10, maxY: 10, maxZ: 10 },
      cropBoxMm: null,
      outlierSigma: null,
      decimationTargetFaces: null,
      reconstructed: false,
      byteLength: 1024,
      colorHex: '#2ec4c6',
      opacity: 1,
      transform: {
        positionMm: { x: 0, y: 0, z: 0 },
        rotationDeg: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
      },
    };
    const setPreviewOverlay = vi.fn();
    const bridge = {
      getScanRecord: () => ({ cloud: { mesh } }),
      setPreviewOverlay,
    } as unknown as ScanSessionBridge;
    const host = makeFakeHost();

    function Probe(props: { readonly tick: number }) {
      const s = {
        active: true,
        activeTool: 'solids',
        activeScan: scanNode,
        scans: [scanNode],
        tick: props.tick,
      } as unknown as ScanSessionUiState;
      const res = useScanSolidsP1Actions({
        host,
        bridge,
        s,
        tab: 'relief',
        effectiveSketchId: null,
        targetSolidId: null,
      });
      return <div data-relief={String(res.p1Slice.reliefLegendStops.length)} />;
    }

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    act(() => {
      root?.render(<Probe tick={1} />);
    });
    expect(setPreviewOverlay).toHaveBeenCalledTimes(1);

    act(() => {
      root?.render(<Probe tick={2} />);
    });
    act(() => {
      root?.render(<Probe tick={3} />);
    });
    expect(setPreviewOverlay).toHaveBeenCalledTimes(1);
  });
});
