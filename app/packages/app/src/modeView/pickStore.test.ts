import { describe, expect, it } from 'vitest';
import { createPickStore } from './pickStore';

describe('pickStore', () => {
  it('picks, adds and removes ghost sketches', () => {
    const store = createPickStore();
    store.pickSketch('a', 'replace');
    store.pickSketch('b', 'add');
    expect([...store.getSnapshot().pickedSketchIds]).toEqual(['a', 'b']);
    store.pickSketch('a', 'add'); // Shift+click on a picked one removes it
    expect([...store.getSnapshot().pickedSketchIds]).toEqual(['b']);
    store.pickSketch('c', 'replace');
    expect([...store.getSnapshot().pickedSketchIds]).toEqual(['c']);
    store.clearPicked();
    expect(store.getSnapshot().pickedSketchIds.size).toBe(0);
  });

  it('notifies only on a real change and resets everything', () => {
    const store = createPickStore();
    let calls = 0;
    store.subscribe(() => {
      calls += 1;
    });
    store.setHoverSketch('a');
    store.setHoverSketch('a');
    store.setChip({ x: 1, y: 2, text: 'Sketch 1' });
    store.setChip({ x: 1, y: 2, text: 'Sketch 1' });
    expect(calls).toBe(2);
    store.reset();
    expect(store.getSnapshot()).toMatchObject({ hoverSketchId: null, chip: null });
    expect(calls).toBe(3);
  });
});
