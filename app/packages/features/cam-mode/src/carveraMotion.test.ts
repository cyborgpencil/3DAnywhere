import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetFeatureFlags } from '@3da/core';
import { CarveraLink } from './carveraLink';
import { createMockCarvera } from './carveraMockTransport';
import {
  CARVERA_AIR_LASER_OFFSET_MM,
  CARVERA_AIR_SWITCHES,
  CARVERA_CONTINUOUS_JOG_KEEPALIVE_MS,
  CARVERA_RT,
  buildCarveraProbeMCode,
  buildContinuousJogCommand,
  buildG53MoveCommand,
  buildJogKeepaliveBytes,
  buildLaserCommand,
  buildManualToolChangeCommand,
  buildPowerCommand,
  buildSleepCommand,
  buildStepperCommand,
  buildSwitchCommand,
  buildToolLengthProbeCommand,
  emptyLaserGoggleChecklist,
  isLaserGoggleChecklistComplete,
} from './carveraMotion';
import { decodeMakeraFrames, MAKERA_FRAME_TYPE } from './carveraProtocol';

const FAST = { probeWaitMs: 2, replyWindowMs: 5, pollHz: 50 } as const;

describe('Carvera Air Phase 2 protocol builders', () => {
  afterEach(() => {
    resetFeatureFlags();
  });

  it('builds continuous jog commands and keepalive bytes for makera and smoothie modes', () => {
    expect(buildContinuousJogCommand('X', 1, 600)).toBe('$J -c X1000 F600');
    expect(buildContinuousJogCommand('Y', -1, 5000)).toBe('$J -c Y-1000 F3000');
    expect(CARVERA_CONTINUOUS_JOG_KEEPALIVE_MS).toBeLessThan(400);

    const makeraBytes = buildJogKeepaliveBytes('makera');
    const decoded = decodeMakeraFrames(makeraBytes);
    expect(decoded.frames).toHaveLength(2);
    expect(decoded.frames[0]?.frameType).toBe(MAKERA_FRAME_TYPE.REALTIME);
    expect(decoded.frames[0]?.payload[0]).toBe(CARVERA_RT.STATUS);
    expect(decoded.frames[1]?.payload[0]).toBe(CARVERA_RT.JOG_KEEPALIVE);

    expect(Array.from(buildJogKeepaliveBytes('smoothie'))).toEqual([0x3f, 0x31]);
  });

  it('builds G53, steppers, M490.2 manual tool change, M460-M469 probing, Air switches, power and laser', () => {
    expect(() => buildG53MoveCommand({})).toThrow(/at least one finite axis/);
    expect(buildG53MoveCommand({ x: -100, z: -10 })).toBe('G53 G0 X-100 Z-10');
    expect(buildG53MoveCommand({ y: -50 }, 900)).toBe('G53 G1 Y-50 F900');

    expect(buildStepperCommand('enable')).toBe('M17');
    expect(buildStepperCommand('disable')).toBe('M18');
    expect(buildStepperCommand('disable-m84')).toBe('M84');

    expect(buildManualToolChangeCommand()).toBe('M490.2');
    expect(buildManualToolChangeCommand(3)).toBe('M490.2 T3');
    expect(buildManualToolChangeCommand(3)).not.toContain('M490.4');
    expect(buildToolLengthProbeCommand()).toBe('M491');

    expect(buildCarveraProbeMCode('M460', 80)).toBe('M460 F80');
    expect(buildCarveraProbeMCode('M469', 500)).toBe('M469 F100');

    expect(CARVERA_AIR_SWITCHES).toHaveLength(7);
    expect(buildSwitchCommand('powerfan', true)).toBe('M801');
    expect(buildSwitchCommand('powerfan', false)).toBe('M802');
    expect(buildSwitchCommand('beep', true)).toBe('M861');
    expect(buildSwitchCommand('beep', false)).toBe('M862');

    expect(buildPowerCommand(12, true)).toBe('power on 12');
    expect(buildPowerCommand(24, false)).toBe('power off 24');
    expect(buildSleepCommand()).toBe('sleep');

    expect(CARVERA_AIR_LASER_OFFSET_MM).toEqual({ x: 0, y: 0, z: -7.0 });
    expect(buildLaserCommand('enable')).toBe('M321');
    expect(buildLaserCommand('disable')).toBe('M322');
    expect(buildLaserCommand('test-on')).toBe('M323 S0.01');
    expect(buildLaserCommand('test-off')).toBe('M324');
    expect(buildLaserCommand('scale', 0.5)).toBe('M325 S0.50');

    const checks = emptyLaserGoggleChecklist();
    expect(isLaserGoggleChecklistComplete(checks)).toBe(false);
    expect(
      isLaserGoggleChecklistComplete({
        gogglesWorn: true,
        enclosureClear: true,
        stopUnderstood: true,
      }),
    ).toBe(true);
  });
});

describe('CarveraLink Phase 2 real-time, keepalive and direct hardware control', () => {
  afterEach(() => {
    resetFeatureFlags();
  });

  it('sends ! ~ Ctrl-X Ctrl-Y even when camDirectSend is false and blocks direct commands', async () => {
    for (const wire of ['makera', 'smoothie'] as const) {
      const mock = createMockCarvera({ wireMode: wire });
      const link = new CarveraLink({ transport: mock.transport, ...FAST });
      await link.connect();
      await vi.waitFor(() => {
        expect(link.getSnapshot().status).not.toBeNull();
      });

      await link.holdFeed();
      expect(mock.getState()).toBe('Hold');
      await link.resumeCycle();
      expect(mock.getState()).toBe('Idle');
      await link.cancelAction();
      expect(mock.realtime).toContain(CARVERA_RT.CANCEL);
      await link.emergencyStop();
      expect(mock.getState()).toBe('Alarm');

      await expect(
        link.sendDirectCommand('$J X1 F600', { directSendAllowed: false }),
      ).rejects.toThrow(/camDirectSend=false/);
      await link.unlock();
      expect(mock.getState()).toBe('Idle');

      await link.disconnect();
    }
  });

  it('runs continuous jog with <400ms keepalive and cancels cleanly on release or Hold/STOP', async () => {
    for (const wire of ['makera', 'smoothie'] as const) {
      const mock = createMockCarvera({ wireMode: wire });
      const link = new CarveraLink({ transport: mock.transport, ...FAST });
      await link.connect();
      await vi.waitFor(() => {
        expect(link.getSnapshot().status).not.toBeNull();
      });

      await link.startContinuousJog('X', 1, 600, { directSendAllowed: true, keepaliveMs: 50 });
      expect(link.getSnapshot().continuousJogActive).toBe(true);
      expect(mock.received).toContain('$J -c X1000 F600');
      expect(mock.getState()).toBe('Run');

      await vi.waitFor(() => {
        expect(mock.keepaliveCount()).toBeGreaterThanOrEqual(2);
      });

      await link.stopContinuousJog();
      expect(link.getSnapshot().continuousJogActive).toBe(false);
      expect(mock.realtime).toContain(CARVERA_RT.CANCEL);
      expect(mock.getState()).toBe('Idle');

      await link.startContinuousJog('Z', -1, 300, { directSendAllowed: true, keepaliveMs: 50 });
      await link.holdFeed();
      expect(link.getSnapshot().continuousJogActive).toBe(false);
      expect(mock.getState()).toBe('Hold');

      await link.disconnect();
    }
  });

  it('executes G53, steppers, M3/M5, M490.2, probing, switches, power and laser when directSendAllowed', async () => {
    const mock = createMockCarvera({ wireMode: 'makera' });
    const link = new CarveraLink({ transport: mock.transport, ...FAST });
    await link.connect();
    await vi.waitFor(() => {
      expect(link.getSnapshot().status).not.toBeNull();
    });

    await link.sendDirectCommand(buildG53MoveCommand({ x: -100, y: -50 }), {
      directSendAllowed: true,
    });
    await link.sendDirectCommand('M3 S12000', { directSendAllowed: true });
    expect(mock.getSpindleRpm()).toBe(12000);
    await link.sendDirectCommand(buildManualToolChangeCommand(4), { directSendAllowed: true });
    expect(mock.getToolNum()).toBe(4);
    await link.sendDirectCommand(buildCarveraProbeMCode('M461', 80), { directSendAllowed: true });
    await link.sendDirectCommand(buildSwitchCommand('powerfan', true), { directSendAllowed: true });
    await link.sendDirectCommand(buildPowerCommand(24, false), { directSendAllowed: true });
    await link.sendDirectCommand(buildLaserCommand('enable'), { directSendAllowed: true });

    await link.holdFeed();
    await vi.waitFor(() => {
      expect(link.getSnapshot().status?.state).toBe('Hold');
    });
    // Safe off commands M5 and M322 remain allowed during Hold (non-Alarm).
    await link.sendDirectCommand('M5', { directSendAllowed: true, allowWhileHold: true });
    await link.sendDirectCommand('M322', { directSendAllowed: true, allowWhileHold: true });
    expect(mock.getSpindleRpm()).toBe(0);

    await link.emergencyStop();
    await vi.waitFor(() => {
      expect(link.getSnapshot().status?.halted).toBe(true);
    });
    await expect(link.sendDirectCommand('M321', { directSendAllowed: true })).rejects.toThrow(
      /Alarm|halted/i,
    );

    await link.disconnect();
  });
});
