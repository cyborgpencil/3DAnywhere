import {
  isModeId,
  toWorkspaceJson,
  type ModeId,
  type ModeSessionSlot,
  type WorkspaceJson,
} from '@3da/core';

/**
 * Shared coordinator for active tool/panel sessions and per-mode UI state across mode switches
 * (Chunk 0 shared mode framework).
 */
export type ModeSessionHost = {
  readonly registerSlot: (slot: ModeSessionSlot) => () => void;
  readonly cancelActive: (exceptModeId?: ModeId) => void;
  readonly getModeState: (modeId: ModeId) => WorkspaceJson | undefined;
  readonly setModeState: (modeId: ModeId, state: WorkspaceJson | undefined) => void;
  readonly captureSlotStates: (modeId: ModeId) => void;
  readonly restoreModeStates: (states: Readonly<Record<string, WorkspaceJson>> | undefined) => void;
  readonly snapshotModeStates: () => Readonly<Record<string, WorkspaceJson>> | undefined;
  readonly resetMode: (modeId: ModeId) => void;
  readonly reset: () => void;
};

const BLOCKED_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

export function createModeSessionHost(): ModeSessionHost {
  const slots = new Map<string, ModeSessionSlot>();
  const modeStates = new Map<ModeId, WorkspaceJson>();

  const captureSlotStates = (modeId: ModeId): void => {
    for (const slot of slots.values()) {
      if (slot.modeId !== modeId || !slot.captureState) continue;
      modeStates.set(modeId, toWorkspaceJson(slot.captureState()));
    }
  };

  return {
    registerSlot: (slot) => {
      slots.set(slot.id, slot);
      const saved = modeStates.get(slot.modeId);
      if (saved !== undefined && slot.restoreState) slot.restoreState(saved);
      return () => {
        slots.delete(slot.id);
      };
    },
    cancelActive: (exceptModeId) => {
      for (const slot of slots.values()) {
        if (exceptModeId !== undefined && slot.modeId === exceptModeId) continue;
        if (slot.isActive()) slot.cancel();
      }
    },
    getModeState: (modeId) => modeStates.get(modeId),
    setModeState: (modeId, state) => {
      if (state === undefined) modeStates.delete(modeId);
      else modeStates.set(modeId, toWorkspaceJson(state));
    },
    captureSlotStates,
    restoreModeStates: (states) => {
      modeStates.clear();
      if (!states) return;
      for (const [key, value] of Object.entries(states)) {
        if (BLOCKED_KEYS.has(key) || !isModeId(key)) continue;
        const safe = toWorkspaceJson(value);
        modeStates.set(key, safe);
        for (const slot of slots.values()) {
          if (slot.modeId === key && slot.restoreState) slot.restoreState(safe);
        }
      }
    },
    snapshotModeStates: () => {
      if (modeStates.size === 0) return undefined;
      const out: Record<string, WorkspaceJson> = {};
      for (const [key, value] of modeStates.entries()) {
        out[key] = value;
      }
      return out;
    },
    resetMode: (modeId) => {
      modeStates.delete(modeId);
      for (const slot of slots.values()) {
        if (slot.modeId === modeId && slot.isActive()) {
          slot.cancel();
        }
      }
    },
    reset: () => {
      modeStates.clear();
    },
  };
}
