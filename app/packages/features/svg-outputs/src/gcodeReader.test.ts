import { describe, expect, it } from 'vitest';
import {
  CNC_SIM_DEFAULT_CUT_FEED_MM_PER_MIN,
  CNC_SIM_RAPID_FEED_MM_PER_MIN,
  parseGcode,
} from './gcodeReader';

describe('gcodeReader', () => {
  it('parses modal G0/G1, X/Y/Z carry-over, comments, M6 tool changes, and line numbers', () => {
    const nc = [
      '; header comment',
      'G21 G90 G17 G54',
      'M5',
      'M6 T1 (first tool)',
      'M3 S12000',
      'G0 Z5.000',
      'X10.000 Y20.000',
      'Z1.000 ; approach',
      'G1 Z-1.000 F300',
      'X30.000 F800',
      'Y40.000 (modal G1 and F800)',
      'M5',
      'M6 T2',
      'M3 S10000',
      'G0 Z5.000',
      'G1 Z-2.000 F350',
      'M30',
      '',
    ].join('\n');

    const parsed = parseGcode(nc);
    expect(parsed.totalLines).toBe(17);
    expect(parsed.skippedLines).toBe(0);
    expect(parsed.toolChangeCount).toBe(2);
    expect(parsed.lastRpm).toBe(10000);
    expect(parsed.moves).toHaveLength(8);

    expect(parsed.moves[0]).toEqual({
      line: 6,
      kind: 'rapid',
      from: { x: 0, y: 0, z: 0 },
      to: { x: 0, y: 0, z: 5 },
      tool: 1,
      feed: CNC_SIM_RAPID_FEED_MM_PER_MIN,
      toolChangesBefore: 1,
    });
    expect(parsed.moves[1]).toEqual({
      line: 7,
      kind: 'rapid',
      from: { x: 0, y: 0, z: 5 },
      to: { x: 10, y: 20, z: 5 },
      tool: 1,
      feed: CNC_SIM_RAPID_FEED_MM_PER_MIN,
      toolChangesBefore: 0,
    });
    expect(parsed.moves[3]).toEqual({
      line: 9,
      kind: 'cut',
      from: { x: 10, y: 20, z: 1 },
      to: { x: 10, y: 20, z: -1 },
      tool: 1,
      feed: 300,
      toolChangesBefore: 0,
    });
    expect(parsed.moves[5]).toEqual({
      line: 11,
      kind: 'cut',
      from: { x: 30, y: 20, z: -1 },
      to: { x: 30, y: 40, z: -1 },
      tool: 1,
      feed: 800,
      toolChangesBefore: 0,
    });
    expect(parsed.moves[6]).toEqual({
      line: 15,
      kind: 'rapid',
      from: { x: 30, y: 40, z: -1 },
      to: { x: 30, y: 40, z: 5 },
      tool: 2,
      feed: CNC_SIM_RAPID_FEED_MM_PER_MIN,
      toolChangesBefore: 1,
    });
  });

  it('ignores unknown words, defaults cut feed to 800, and counts G2/G3 as skipped lines', () => {
    const nc = ['G90 Q99', 'g1 x5 y5', 'G2 X10 Y5 I2.5 J0', 'G03 X5 Y5 I-2.5 J0', 'X15'].join('\n');

    const parsed = parseGcode(nc);
    expect(parsed.skippedLines).toBe(2);
    expect(parsed.moves).toHaveLength(2);
    expect(parsed.moves[0]?.feed).toBe(CNC_SIM_DEFAULT_CUT_FEED_MM_PER_MIN);
    expect(parsed.moves[1]?.line).toBe(5);
    expect(parsed.moves[1]?.to).toEqual({ x: 15, y: 5, z: 0 });
  });
});
