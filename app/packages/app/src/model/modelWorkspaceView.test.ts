import { describe, expect, it } from 'vitest';
import { applySolidHits } from './modelWorkspaceView';
import type { ModelSelectionRef } from '@3da/render';

const body = (id: string): ModelSelectionRef => ({ kind: 'body', handleId: id });

describe('applySolidHits', () => {
  it('replace swaps the selection', () => {
    expect(applySolidHits([body('a')], [body('b')], 'replace')).toEqual([body('b')]);
  });
  it('a Shift click adds, and removes an element that is already selected', () => {
    const one = applySolidHits([body('a')], [body('b')], 'add');
    expect(one).toEqual([body('a'), body('b')]);
    expect(applySolidHits(one, [body('b')], 'add')).toEqual([body('a')]);
  });
  it('a Ctrl click toggles', () => {
    expect(applySolidHits([body('a')], [body('a')], 'toggle')).toEqual([]);
  });
  it('a Shift box only adds, a Ctrl box toggles', () => {
    expect(applySolidHits([body('a')], [body('a'), body('b')], 'add', true)).toEqual([
      body('a'),
      body('b'),
    ]);
    expect(applySolidHits([body('a')], [body('a'), body('b')], 'toggle', true)).toEqual([
      body('b'),
    ]);
  });
  it('an empty hit list keeps the selection in add mode', () => {
    expect(applySolidHits([body('a')], [], 'add')).toEqual([body('a')]);
  });
});
