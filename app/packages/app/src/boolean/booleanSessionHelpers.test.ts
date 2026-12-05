import { describe, expect, it } from 'vitest';
import type { BooleanFeature } from '@3da/core';
import type { RebuildResult } from '@3da/kernel';
import type { BooleanDraft } from '../../../features/boolean/src/session';
import {
  booleanDraftMatchesFeature,
  booleanPreviewError,
  booleanToolPreviewTone,
  computePreviewStats,
  friendlyBooleanError,
  NO_SHARED_VOLUME_MESSAGE,
} from './booleanSessionHelpers';

const DRAFT: BooleanDraft = {
  operation: 'intersect',
  targetBodyId: 'a',
  toolBodyIds: ['b'],
  keepTools: false,
};

const FEATURE: BooleanFeature = {
  id: 'bo-1',
  name: 'Boolean 1',
  suppressed: false,
  kind: 'boolean',
  operation: 'intersect',
  targetBodyId: 'a',
  toolBodyIds: ['b'],
  keepTools: false,
};

const BODIES = [
  { featureId: 'a', name: 'Body 1', volumeMm3: 100 },
  { featureId: 'b', name: 'Body 2', volumeMm3: 100 },
];

function failedResult(featureId: string, message: string): RebuildResult {
  return {
    status: 'rolled-back',
    shapes: [],
    rolledBackToLastGood: true,
    error: { code: 'volume-check-failed', message, featureId },
    featureReports: [
      {
        featureId,
        status: 'failed',
        skipped: false,
        cached: false,
        handleId: null,
        volumeMm3: 0,
        message,
      },
    ],
  } as unknown as RebuildResult;
}

describe('booleanSessionHelpers', () => {
  it('shows the whole result ghost only once target and tools are picked and the preview did not fail', () => {
    const ok = computePreviewStats(DRAFT, BODIES, null, null);
    expect(booleanToolPreviewTone(DRAFT, ok)).toBe('add');
    expect(booleanToolPreviewTone(null, ok)).toBeNull();
    expect(booleanToolPreviewTone({ ...DRAFT, toolBodyIds: [] }, ok)).toBeNull();
    expect(booleanToolPreviewTone({ ...DRAFT, targetBodyId: null }, ok)).toBeNull();
    const failed = computePreviewStats(
      DRAFT,
      BODIES,
      failedResult('preview-boolean', 'Intersect produced zero volume.'),
      null,
    );
    expect(failed.status).toBe('error');
    expect(booleanToolPreviewTone(DRAFT, failed)).toBeNull();
  });

  it('words an empty Intersect as "No shared volume" and leaves other errors alone', () => {
    expect(friendlyBooleanError('intersect', 'Intersect produced zero volume.')).toBe(
      NO_SHARED_VOLUME_MESSAGE,
    );
    expect(friendlyBooleanError('subtract', 'Intersect produced zero volume.')).toBe(
      'Intersect produced zero volume.',
    );
    const stats = computePreviewStats(
      DRAFT,
      BODIES,
      failedResult('preview-boolean', 'Intersect produced zero volume.'),
      null,
    );
    expect(stats.message).toBe(NO_SHARED_VOLUME_MESSAGE);
  });

  it('reads the preview error for a new Boolean and for a re-edited one', () => {
    expect(booleanPreviewError(null, null, 'union')).toBeNull();
    expect(
      booleanPreviewError(
        failedResult('preview-boolean', 'Intersect produced zero volume.'),
        null,
        'intersect',
      ),
    ).toBe(NO_SHARED_VOLUME_MESSAGE);
    expect(
      booleanPreviewError(
        failedResult('bo-1', 'Subtract removed the entire target body.'),
        'bo-1',
        'subtract',
      ),
    ).toBe('Subtract removed the entire target body.');
    const ok = { status: 'ok', shapes: [], featureReports: [] } as unknown as RebuildResult;
    expect(booleanPreviewError(ok, null, 'union')).toBeNull();
  });

  it('matches a draft to its stored Boolean only when every field is equal', () => {
    expect(booleanDraftMatchesFeature(DRAFT, FEATURE)).toBe(true);
    expect(booleanDraftMatchesFeature({ ...DRAFT, operation: 'union' }, FEATURE)).toBe(false);
    expect(booleanDraftMatchesFeature({ ...DRAFT, keepTools: true }, FEATURE)).toBe(false);
    expect(booleanDraftMatchesFeature({ ...DRAFT, toolBodyIds: ['b', 'c'] }, FEATURE)).toBe(false);
    expect(booleanDraftMatchesFeature({ ...DRAFT, targetBodyId: 'c' }, FEATURE)).toBe(false);
  });
});
