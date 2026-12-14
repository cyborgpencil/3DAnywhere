import { describe, expect, it } from 'vitest';
import { createDocument } from '@3da/core';
import { packProjectArchive, unpackProjectArchive } from './archive';

const VALID_SETUP = {
  mode: 'bbox-margin' as const,
  marginXyMm: 2,
  marginZTopMm: 1,
  marginZBottomMm: 0,
  wcsOrigin: 'stock-top-center' as const,
  wcsCode: 'G54' as const,
  safeZMm: 5,
  machine: 'carvera-air' as const,
};

describe('project archive CAM thread milling validation', () => {
  it('round-trips a thread-mill CAM operation and thread tool inside a .3da archive', () => {
    const doc = createDocument({ name: 'ThreadedHub.3da' });
    const withCam = {
      ...doc,
      cam: {
        setup: VALID_SETUP,
        tools: [
          {
            id: 'tool-thread-m6',
            name: '6 mm 60° Single-Point Thread Mill',
            kind: 'thread' as const,
            toolNumber: 5,
            diameterMm: 6,
            fluteLengthMm: 16,
            tipAngleDeg: 60,
            flutes: 3,
            spindleRpm: 10000,
            feedMmMin: 350,
            plungeMmMin: 150,
          },
        ],
        operations: [
          {
            id: 'op-thread-1',
            name: 'M10x1.5 Thread',
            kind: 'thread-mill' as const,
            toolId: 'tool-thread-m6',
            targetBodyIds: [],
            suppressed: false,
            rampLeadIn: false,
            stepoverMm: 0.4,
            stepdownMm: 1.5,
            cutDepthMm: 6,
            stockToLeaveMm: 0,
            finishPassMm: 0,
            angleDeg: 0,
            climb: true,
            threadKind: 'internal' as const,
            threadMajorDiaMm: 10,
            threadPitchMm: 1.5,
            threadDepthMm: 0.92,
            threadEndZMm: 6,
            threadPasses: 2,
            threadCenterXMm: 0,
            threadCenterYMm: 0,
          },
        ],
      },
    };
    const packed = packProjectArchive({ document: withCam, savedAt: 1 });
    const reopened = unpackProjectArchive(packed);
    expect(reopened.document.cam?.operations[0]?.kind).toBe('thread-mill');
    expect(reopened.document.cam?.operations[0]?.threadPitchMm).toBe(1.5);
    expect(reopened.document.cam?.tools[0]?.kind).toBe('thread');
  });

  it('rejects invalid threadKind or non-positive threadPitchMm in a .3da archive', () => {
    const doc = createDocument({ name: 'BadThread.3da' });
    const badCam = {
      ...doc,
      cam: {
        setup: VALID_SETUP,
        tools: [],
        operations: [
          {
            id: 'op-bad-thread',
            name: 'Bad Thread',
            kind: 'thread-mill',
            toolId: 'tool-thread-m6',
            targetBodyIds: [],
            stepoverMm: 0.4,
            stepdownMm: 1.5,
            cutDepthMm: 6,
            stockToLeaveMm: 0,
            finishPassMm: 0,
            angleDeg: 0,
            climb: true,
            threadKind: 'diagonal',
            threadPitchMm: -1,
          },
        ],
      },
    } as unknown as typeof doc;
    expect(() =>
      unpackProjectArchive(packProjectArchive({ document: badCam, savedAt: 1 })),
    ).toThrow(/thread/i);
  });
});
