import { describe, expect, it } from 'vitest';
import { CNC_DEPTH_WARNING_SLACK_MM } from '@3da/core';
import { CNC_SIM_CHUNK_SIZE, CNC_SIM_MAX_MOVES, analyzeCncGcode } from './cncSimulation';
import { createCncSimJobRunner, type CncSimWorkerResponse } from './cncSimulationJob';
import type { CncStockBounds } from './types';

function makeStock(w = 60, h = 40, z = 6): CncStockBounds {
  return { minX: 0, minY: 0, maxX: w, maxY: h, widthMm: w, heightMm: h, thicknessMm: z };
}

function makeLargeProgram(moveCount: number): string {
  const lines: string[] = ['G21', 'G90', 'M6 T1', 'G0 Z5', 'G1 Z-1 F300'];
  const remaining = Math.max(0, moveCount - 2);
  for (let i = 0; i < remaining; i += 1) {
    const x = i % 2 === 0 ? 11 : 10;
    lines.push(`G1 X${String(x)} Y20 F800`);
  }
  lines.push('G0 Z5', 'M30');
  return lines.join('\n');
}

describe('cncSimulationJob', () => {
  it('posts ordered progress per chunk for a large program and matches analyzeCncGcode', async () => {
    const moveCount = CNC_SIM_CHUNK_SIZE * 2 + 5_000;
    const gcode = makeLargeProgram(moveCount);
    const stock = makeStock();
    const expected = analyzeCncGcode(gcode, stock, undefined, CNC_DEPTH_WARNING_SLACK_MM);

    const messages: CncSimWorkerResponse[] = [];
    const runner = createCncSimJobRunner((msg) => {
      messages.push(msg);
    });

    await runner.handleMessage({
      kind: 'analyze',
      id: 7,
      gcode,
      stock,
      depthSlackMm: CNC_DEPTH_WARNING_SLACK_MM,
    });

    const progress = messages.filter(
      (m): m is Extract<CncSimWorkerResponse, { readonly kind: 'progress' }> =>
        m.kind === 'progress',
    );
    const results = messages.filter(
      (m): m is Extract<CncSimWorkerResponse, { readonly kind: 'result' }> => m.kind === 'result',
    );
    const errors = messages.filter((m) => m.kind === 'error');

    expect(errors).toHaveLength(0);
    expect(results).toHaveLength(1);
    expect(progress.map((p) => p.done)).toEqual([
      0,
      CNC_SIM_CHUNK_SIZE,
      CNC_SIM_CHUNK_SIZE * 2,
      expected.parsed.moves.length,
    ]);
    for (const p of progress) {
      expect(p.id).toBe(7);
      expect(p.total).toBe(expected.parsed.moves.length);
    }
    expect(messages[messages.length - 1]?.kind).toBe('result');
    expect(results[0]?.id).toBe(7);
    expect(results[0]?.analysis).toEqual(expected);
  });

  it('honors depthSlackMm option consistently with analyzeCncGcode', async () => {
    const nc = [
      'G21',
      'G90',
      'M6 T1',
      'G0 Z5',
      'G0 X20 Y20',
      'G1 Z-6.2 F300',
      'G0 Z5',
      'G0 X30 Y20',
      'G1 Z-6.8 F300',
      'M30',
    ].join('\n');
    const stock = makeStock(60, 40, 6);

    const messages: CncSimWorkerResponse[] = [];
    const runner = createCncSimJobRunner((msg) => {
      messages.push(msg);
    });

    await runner.handleMessage({
      kind: 'analyze',
      id: 1,
      gcode: nc,
      stock,
      depthSlackMm: 1.0,
    });

    const result = messages.find(
      (m): m is Extract<CncSimWorkerResponse, { readonly kind: 'result' }> => m.kind === 'result',
    );
    expect(result?.analysis).toEqual(analyzeCncGcode(nc, stock, undefined, 1.0));
    expect(result?.analysis.belowBottomSeverity).toBe('note');
  });

  it('stops cooperatively on cancel after a chunk and posts no result', async () => {
    const moveCount = CNC_SIM_CHUNK_SIZE * 2 + 5_000;
    const gcode = makeLargeProgram(moveCount);
    const stock = makeStock();

    const messages: CncSimWorkerResponse[] = [];
    const runner = createCncSimJobRunner((msg) => {
      messages.push(msg);
      if (msg.kind === 'progress' && msg.done === CNC_SIM_CHUNK_SIZE) {
        void runner.handleMessage({ kind: 'cancel', id: 11 });
      }
    });

    await runner.handleMessage({
      kind: 'analyze',
      id: 11,
      gcode,
      stock,
      depthSlackMm: CNC_DEPTH_WARNING_SLACK_MM,
    });

    expect(messages.some((m) => m.kind === 'result')).toBe(false);
    expect(messages.some((m) => m.kind === 'error')).toBe(false);
    const doneValues = messages
      .filter(
        (m): m is Extract<CncSimWorkerResponse, { readonly kind: 'progress' }> =>
          m.kind === 'progress',
      )
      .map((m) => m.done);
    expect(doneValues).toEqual([0, CNC_SIM_CHUNK_SIZE]);
  });

  it('posts no result when cancelled before the post-parse yield completes', async () => {
    const gcode = makeLargeProgram(500);
    const stock = makeStock();
    const messages: CncSimWorkerResponse[] = [];
    const runner = createCncSimJobRunner((msg) => {
      messages.push(msg);
    });

    const runPromise = runner.handleMessage({
      kind: 'analyze',
      id: 12,
      gcode,
      stock,
      depthSlackMm: CNC_DEPTH_WARNING_SLACK_MM,
    });
    await runner.handleMessage({ kind: 'cancel', id: 12 });
    await runPromise;

    expect(messages.some((m) => m.kind === 'result')).toBe(false);
    expect(messages.some((m) => m.kind === 'error')).toBe(false);
  });

  it('returns the tooLong analysis when move count exceeds CNC_SIM_MAX_MOVES', async () => {
    const lines = new Array<string>(CNC_SIM_MAX_MOVES + 1).fill('G1 X1 F800');
    const gcode = lines.join('\n');
    const stock = makeStock();

    const messages: CncSimWorkerResponse[] = [];
    const runner = createCncSimJobRunner((msg) => {
      messages.push(msg);
    });

    await runner.handleMessage({
      kind: 'analyze',
      id: 99,
      gcode,
      stock,
      depthSlackMm: CNC_DEPTH_WARNING_SLACK_MM,
    });

    expect(messages).toHaveLength(1);
    const result = messages[0];
    expect(result?.kind).toBe('result');
    if (result?.kind === 'result') {
      expect(result.id).toBe(99);
      expect(result.analysis.tooLong).toBe(true);
      expect(result.analysis.timeline).toHaveLength(0);
    }
  });
});
