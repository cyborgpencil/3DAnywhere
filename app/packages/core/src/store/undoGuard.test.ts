import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_MAX_UNDO_BYTES,
  DEFAULT_MAX_UNDO_DEPTH,
  createCommand,
  createDocument,
  createDocumentStore,
  resetFeatureFlags,
  setDisplayUnitCommand,
  setFeatureFlagOverride,
} from '../index';

describe('undoGuard memory bounds (P1-F)', () => {
  afterEach(() => {
    resetFeatureFlags();
  });

  it('caps a 1,000-command session at 200 entries with flat memory when memoryFlagGuards is on', () => {
    setFeatureFlagOverride('memoryFlagGuards', true);
    const store = createDocumentStore(createDocument());

    let bytesAt250 = 0;
    let bytesAt500 = 0;
    let bytesAt750 = 0;
    for (let i = 1; i <= 1_000; i += 1) {
      expect(store.dispatch(setDisplayUnitCommand(i % 2 === 1 ? 'in' : 'mm'))).toBe(true);
      const snap = store.getHistorySnapshot();
      expect(snap.undoDepth).toBeLessThanOrEqual(DEFAULT_MAX_UNDO_DEPTH);
      expect(snap.undoBytes).toBeLessThanOrEqual(DEFAULT_MAX_UNDO_BYTES);
      if (i === 250) bytesAt250 = snap.undoBytes;
      if (i === 500) bytesAt500 = snap.undoBytes;
      if (i === 750) bytesAt750 = snap.undoBytes;
    }

    const finalSnap = store.getHistorySnapshot();
    expect(finalSnap.undoDepth).toBe(200);
    expect(bytesAt250).toBeGreaterThan(0);
    expect(bytesAt500).toBe(bytesAt250);
    expect(bytesAt750).toBe(bytesAt250);
    expect(finalSnap.undoBytes).toBe(bytesAt250);

    // Undoing all 200 retained entries leaves undo stack empty and allows clean redo back.
    for (let i = 0; i < 200; i += 1) {
      expect(store.undo()).toBe('document');
    }
    expect(store.undo()).toBe('noop');
    expect(store.getHistorySnapshot().undoBytes).toBe(0);

    for (let i = 0; i < 200; i += 1) {
      expect(store.redo()).toBe('document');
    }
    expect(store.getHistorySnapshot().undoDepth).toBe(200);
    expect(store.getHistorySnapshot().undoBytes).toBe(bytesAt250);
  });

  it('enforces the patch-size byte cap while keeping at least one newest entry', () => {
    setFeatureFlagOverride('memoryFlagGuards', true);
    const store = createDocumentStore(createDocument(), {
      maxUndoDepth: 200,
      maxUndoBytes: 4096,
    });

    for (let i = 0; i < 30; i += 1) {
      const payload = `step-${String(i)}-${'x'.repeat(256)}`;
      store.dispatch(
        createCommand(`bulk-${String(i)}`, `Bulk ${String(i)}`, (draft) => {
          draft.name = payload;
        }),
      );
    }

    const snap = store.getHistorySnapshot();
    expect(snap.undoDepth).toBeGreaterThanOrEqual(1);
    expect(snap.undoDepth).toBeLessThan(30);
    expect(snap.undoBytes).toBeLessThanOrEqual(4096);

    // replaceDocument resets undoBytes to 0 cleanly.
    store.replaceDocument(createDocument({ name: 'Reset' }));
    expect(store.getHistorySnapshot().undoDepth).toBe(0);
    expect(store.getHistorySnapshot().undoBytes).toBe(0);
  });

  it('leaves default document store uncapped when memoryFlagGuards is off unless maxUndoDepth is passed', () => {
    setFeatureFlagOverride('memoryFlagGuards', false);
    const store = createDocumentStore(createDocument());
    for (let i = 0; i < 220; i += 1) {
      store.dispatch(setDisplayUnitCommand(i % 2 === 0 ? 'in' : 'mm'));
    }
    expect(store.getHistorySnapshot().undoDepth).toBe(220);

    const capped = createDocumentStore(createDocument(), { maxUndoDepth: 5 });
    for (let i = 0; i < 12; i += 1) {
      capped.dispatch(setDisplayUnitCommand(i % 2 === 0 ? 'in' : 'mm'));
    }
    expect(capped.getHistorySnapshot().undoDepth).toBe(5);
  });
});
