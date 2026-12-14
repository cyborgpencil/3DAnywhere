import { describe, expect, it } from 'vitest';
import type { CamProjectData } from '@3da/core';
import { validateCamProjectData } from './validateCam';

function baseCamProject(opOverride: Record<string, unknown> = {}): CamProjectData {
  return {
    setup: {
      mode: 'bbox-margin',
      marginXyMm: 2,
      marginZTopMm: 1,
      marginZBottomMm: 0,
      wcsOrigin: 'stock-top-center',
      wcsCode: 'G54',
      machine: 'carvera-air',
      safeZMm: 5,
    },
    tools: [
      {
        id: 'tool-ball-3',
        name: '3 mm Ball Nose',
        kind: 'ball',
        toolNumber: 2,
        diameterMm: 3,
        fluteLengthMm: 12,
        flutes: 2,
        spindleRpm: 12000,
        feedMmMin: 600,
        plungeMmMin: 200,
      },
    ],
    operations: [
      {
        id: 'op-flowline-1',
        name: '3D Flowline Finishing',
        suppressed: false,
        kind: 'flowline-finishing',
        toolId: 'tool-ball-3',
        targetBodyIds: ['body-1'],
        stepoverMm: 1.2,
        stepdownMm: 1,
        stockToLeaveMm: 0.05,
        climb: true,
        rampLeadIn: false,
        flowlineFaceIds: [0, 3],
        flowlineGuideAId: 'body-1:edge:1',
        flowlineGuideBId: 'body-1:edge:3',
        flowlineDirection: 'along',
        ...opOverride,
      },
    ],
  };
}

describe('validateCamProjectData (flowline-finishing)', () => {
  it('accepts valid flowline-finishing operation fields', () => {
    expect(() => {
      validateCamProjectData(baseCamProject());
    }).not.toThrow();
    expect(() => {
      validateCamProjectData(baseCamProject({ flowlineDirection: 'across', flowlineFaceIds: [] }));
    }).not.toThrow();
  });

  it('rejects invalid flowlineDirection and negative or non-integer flowlineFaceIds', () => {
    expect(() => {
      validateCamProjectData(baseCamProject({ flowlineDirection: 'diagonal' }));
    }).toThrow(/flowlineDirection/);
    expect(() => {
      validateCamProjectData(baseCamProject({ flowlineFaceIds: [-1] }));
    }).toThrow(/flowlineFaceIds/);
    expect(() => {
      validateCamProjectData(baseCamProject({ flowlineFaceIds: [1.5] }));
    }).toThrow(/flowlineFaceIds/);
  });
});
