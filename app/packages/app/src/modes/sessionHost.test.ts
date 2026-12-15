import { describe, expect, it, vi } from 'vitest';
import { createModeSessionHost } from './sessionHost';

describe('ModeSessionHost.resetMode', () => {
  it('clears saved state and cancels only the targeted mode slot', () => {
    const host = createModeSessionHost();
    const cancelCam = vi.fn();
    const cancelMesh = vi.fn();

    host.registerSlot({
      id: 'cam-slot',
      modeId: 'cam',
      isActive: () => true,
      cancel: cancelCam,
    });
    host.registerSlot({
      id: 'mesh-slot',
      modeId: 'mesh',
      isActive: () => true,
      cancel: cancelMesh,
    });
    host.setModeState('cam', { tool: '2.5d' });
    host.setModeState('mesh', { tool: 'subdivide' });

    host.resetMode('cam');

    expect(cancelCam).toHaveBeenCalledTimes(1);
    expect(cancelMesh).not.toHaveBeenCalled();
    expect(host.getModeState('cam')).toBeUndefined();
    expect(host.getModeState('mesh')).toEqual({ tool: 'subdivide' });
  });
});
