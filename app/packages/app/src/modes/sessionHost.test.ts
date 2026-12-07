import { describe, expect, it, vi } from 'vitest';
import { createModeSessionHost } from './sessionHost';

describe('ModeSessionHost', () => {
  it('cancels active slots in other modes when switching and captures/restores per-mode state', () => {
    const host = createModeSessionHost();
    const cancelMesh = vi.fn();
    const cancelPart = vi.fn();
    let meshState = { selectionLevel: 'face' };

    const unsubMesh = host.registerSlot({
      id: 'mesh-slot',
      modeId: 'mesh',
      isActive: () => true,
      cancel: cancelMesh,
      captureState: () => meshState,
      restoreState: (next) => {
        if (typeof next === 'object' && next !== null && !Array.isArray(next)) {
          const lvl = (next as { selectionLevel?: string }).selectionLevel;
          if (lvl) meshState = { selectionLevel: lvl };
        }
      },
    });
    host.registerSlot({
      id: 'part-slot',
      modeId: 'part',
      isActive: () => false,
      cancel: cancelPart,
    });

    host.captureSlotStates('mesh');
    expect(host.getModeState('mesh')).toEqual({ selectionLevel: 'face' });

    host.cancelActive('part');
    expect(cancelMesh).toHaveBeenCalledTimes(1);
    expect(cancelPart).not.toHaveBeenCalled();

    const snap = host.snapshotModeStates();
    expect(snap).toEqual({ mesh: { selectionLevel: 'face' } });

    host.reset();
    expect(host.snapshotModeStates()).toBeUndefined();

    const hostile = JSON.parse(
      '{"mesh":{"selectionLevel":"edge"},"__proto__":{"bad":true}}',
    ) as Record<string, { readonly selectionLevel: string }>;
    host.restoreModeStates(hostile);
    expect(meshState).toEqual({ selectionLevel: 'edge' });
    expect(host.snapshotModeStates()).toEqual({ mesh: { selectionLevel: 'edge' } });

    unsubMesh();
  });
});
