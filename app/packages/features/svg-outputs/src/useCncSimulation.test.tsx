// @vitest-environment jsdom
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ComputeWorkerRequest, ComputeWorkerResponse } from '@3da/compute';
import { CNC_DEPTH_WARNING_SLACK_MM } from '@3da/core';
import { analyzeCncGcode } from './cncSimulation';
import { CNC_SIM_JOB_KIND } from './cncSimulationJob';
import { CncSimulationPanel } from './CncSimulationPanel';
import type { CncStockBounds } from './types';
import { CNC_SIM_START_ERROR, useCncSimulation } from './useCncSimulation';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class FakeWorker {
  static instances: FakeWorker[] = [];
  static throwOnConstruct = false;

  readonly url: string;
  readonly options: WorkerOptions | undefined;
  readonly posted: ComputeWorkerRequest[] = [];
  terminated = false;
  terminateCalls = 0;
  onmessage: ((event: MessageEvent<ComputeWorkerResponse>) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onmessageerror: ((event: Event) => void) | null = null;

  constructor(url: string | URL, options?: WorkerOptions) {
    if (FakeWorker.throwOnConstruct) {
      throw new Error('Worker blocked');
    }
    this.url = String(url);
    this.options = options;
    FakeWorker.instances.push(this);
  }

  postMessage(message: ComputeWorkerRequest): void {
    this.posted.push(message);
  }

  terminate(): void {
    this.terminated = true;
    this.terminateCalls += 1;
  }

  emitMessage(data: ComputeWorkerResponse): void {
    this.onmessage?.(new MessageEvent('message', { data }));
  }

  emitError(): void {
    this.onerror?.(new Event('error'));
  }
}

function walkByTestId(root: HTMLElement, testId: string): HTMLElement | null {
  if (root.getAttribute('data-testid') === testId) return root;
  for (const child of Array.from(root.children)) {
    if (child instanceof HTMLElement) {
      const hit = walkByTestId(child, testId);
      if (hit) return hit;
    }
  }
  return null;
}

function getByTestId(root: HTMLElement, testId: string): HTMLElement {
  const el = walkByTestId(root, testId);
  if (!el) throw new Error(`Missing data-testid="${testId}"`);
  return el;
}

function makeStock(w = 60, h = 40, z = 6): CncStockBounds {
  return { minX: 0, minY: 0, maxX: w, maxY: h, widthMm: w, heightMm: h, thicknessMm: z };
}

function Harness(props: {
  readonly gcode: string;
  readonly stock: CncStockBounds;
  readonly onBack: () => void;
  readonly onExport: () => void;
}): ReactElement {
  const sim = useCncSimulation({
    gcode: props.gcode,
    stock: props.stock,
    onBack: props.onBack,
  });
  return (
    <CncSimulationPanel
      fileName="bracket.nc"
      loading={sim.loading}
      progress={sim.progress}
      error={sim.error}
      analysis={sim.analysis}
      simState={sim.simState}
      showMode={sim.showMode}
      onShowModeChange={sim.setShowMode}
      onJumpToMove={sim.jumpToMove}
      onBack={props.onBack}
      onExport={props.onExport}
    />
  );
}

describe('useCncSimulation', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
    FakeWorker.instances = [];
    FakeWorker.throwOnConstruct = false;
    vi.stubGlobal('Worker', FakeWorker);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    container?.remove();
    root = null;
    container = null;
    vi.unstubAllGlobals();
  });

  function mountHarness(gcode: string, stock: CncStockBounds, onExport = vi.fn()) {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    const onBack = vi.fn();
    act(() => {
      root?.render(<Harness gcode={gcode} stock={stock} onBack={onBack} onExport={onExport} />);
    });
    return { el: container, onBack, onExport };
  }

  it('spawns a module worker, updates progress bar, ignores stale ids, and renders result', async () => {
    const gcode = ['G21', 'G90', 'M6 T1', 'G0 Z5', 'G1 Z-2 F300', 'G1 X30 F800', 'M30'].join('\n');
    const stock = makeStock();
    const expected = analyzeCncGcode(gcode, stock, undefined, CNC_DEPTH_WARNING_SLACK_MM);
    const { el } = mountHarness(gcode, stock);

    expect(FakeWorker.instances).toHaveLength(1);
    const w1 = FakeWorker.instances[0];
    expect(w1?.options?.type).toBe('module');
    expect(w1?.url).toContain('cncSimulation.worker');
    expect(w1?.posted).toEqual([
      {
        kind: 'run',
        id: 1,
        jobKind: CNC_SIM_JOB_KIND,
        cancelBuffer: undefined,
        input: {
          gcode,
          stock,
          depthSlackMm: CNC_DEPTH_WARNING_SLACK_MM,
        },
      },
    ]);

    expect(getByTestId(el, 'machine-sim-loading').textContent).toBe('Reading the file...');
    const progressEl = getByTestId(el, 'machine-sim-progress');
    expect(progressEl.getAttribute('role')).toBe('progressbar');
    expect(progressEl.getAttribute('aria-valuenow')).toBe('0');

    act(() => {
      w1?.emitMessage({ kind: 'progress', id: 1, done: 20_000, total: 50_000 });
    });
    expect(progressEl.getAttribute('aria-valuenow')).toBe('40');
    const fill = progressEl.firstElementChild as HTMLElement | null;
    expect(fill?.style.width).toBe('40%');

    // Stale id messages must be ignored.
    act(() => {
      w1?.emitMessage({ kind: 'progress', id: 999, done: 49_000, total: 50_000 });
      w1?.emitMessage({ kind: 'result', id: 999, output: expected });
    });
    expect(progressEl.getAttribute('aria-valuenow')).toBe('40');
    expect(walkByTestId(el, 'machine-sim-removed')).toBeNull();

    // Matching id result completes loading.
    await act(async () => {
      w1?.emitMessage({ kind: 'result', id: 1, output: expected });
      await Promise.resolve();
    });
    expect(walkByTestId(el, 'machine-sim-progress')).toBeNull();
    expect(getByTestId(el, 'machine-sim-removed').getAttribute('data-removed-mm3')).toBe('0');
  });

  it('cancels and terminates the worker when inputs change or on unmount, ignoring late replies', async () => {
    const gcode1 = 'G21\nG90\nM6 T1\nG1 Z-1 F300\nG1 X20 F800';
    const gcode2 = 'G21\nG90\nM6 T1\nG1 Z-2 F300\nG1 X40 F800';
    const stock1 = makeStock(60, 40, 6);
    const stock2 = makeStock(80, 50, 6);

    const { el, onBack, onExport } = mountHarness(gcode1, stock1);
    const w1 = FakeWorker.instances[0];
    expect(w1).toBeDefined();

    // Update gcode: w1 should get cancel + terminate, w2 starts with id 2.
    act(() => {
      root?.render(<Harness gcode={gcode2} stock={stock1} onBack={onBack} onExport={onExport} />);
    });
    expect(w1?.posted).toContainEqual({ kind: 'cancel', id: 1 });
    expect(w1?.terminateCalls).toBe(1);
    expect(FakeWorker.instances).toHaveLength(2);
    const w2 = FakeWorker.instances[1];
    expect(w2?.posted[0]).toMatchObject({
      kind: 'run',
      id: 2,
      jobKind: CNC_SIM_JOB_KIND,
      input: { gcode: gcode2 },
    });

    // Late message from terminated w1 must be ignored.
    const lateAnalysis = analyzeCncGcode(gcode1, stock1);
    await act(async () => {
      w1?.emitMessage({ kind: 'result', id: 1, output: lateAnalysis });
      await Promise.resolve();
    });
    expect(walkByTestId(el, 'machine-sim-loading')).not.toBeNull();

    // Update stock: w2 should get cancel + terminate, w3 starts with id 3.
    act(() => {
      root?.render(<Harness gcode={gcode2} stock={stock2} onBack={onBack} onExport={onExport} />);
    });
    expect(w2?.posted).toContainEqual({ kind: 'cancel', id: 2 });
    expect(w2?.terminateCalls).toBe(1);
    expect(FakeWorker.instances).toHaveLength(3);
    const w3 = FakeWorker.instances[2];
    expect(w3?.posted[0]).toMatchObject({
      kind: 'run',
      id: 3,
      jobKind: CNC_SIM_JOB_KIND,
      input: { stock: stock2 },
    });

    // Unmount terminates w3 cleanly.
    act(() => {
      root?.unmount();
    });
    root = null;
    expect(w3?.posted).toContainEqual({ kind: 'cancel', id: 3 });
    expect(w3?.terminateCalls).toBe(1);
  });

  it('shows error state and keeps Export working on worker error or spawn failure', async () => {
    const gcode = 'G21\nG90\nM6 T1\nG1 Z-1 F300';
    const stock = makeStock();

    // Case 1: worker posts error response
    const onExport1 = vi.fn();
    const mount1 = mountHarness(gcode, stock, onExport1);
    await act(async () => {
      FakeWorker.instances[0]?.emitMessage({ kind: 'error', id: 1, message: 'bad gcode' });
      await Promise.resolve();
    });
    expect(getByTestId(mount1.el, 'machine-sim-error').textContent).toBe(CNC_SIM_START_ERROR);
    expect(walkByTestId(mount1.el, 'machine-sim-loading')).toBeNull();
    const exportBtn1 = getByTestId(mount1.el, 'machine-sim-export') as HTMLButtonElement;
    expect(exportBtn1.disabled).toBe(false);
    act(() => {
      exportBtn1.click();
    });
    expect(onExport1).toHaveBeenCalledTimes(1);

    act(() => {
      root?.unmount();
    });
    root = null;

    // Case 2: worker.onerror fires
    const mount2 = mountHarness(gcode, stock);
    await act(async () => {
      FakeWorker.instances[1]?.emitError();
      await Promise.resolve();
    });
    expect(getByTestId(mount2.el, 'machine-sim-error').textContent).toBe(CNC_SIM_START_ERROR);

    act(() => {
      root?.unmount();
    });
    root = null;

    // Case 3: new Worker(...) throws
    FakeWorker.throwOnConstruct = true;
    const onExport3 = vi.fn();
    const mount3 = mountHarness(gcode, stock, onExport3);
    expect(getByTestId(mount3.el, 'machine-sim-error').textContent).toBe(CNC_SIM_START_ERROR);
    const exportBtn3 = getByTestId(mount3.el, 'machine-sim-export') as HTMLButtonElement;
    expect(exportBtn3.disabled).toBe(false);
    act(() => {
      exportBtn3.click();
    });
    expect(onExport3).toHaveBeenCalledTimes(1);
  });
});
