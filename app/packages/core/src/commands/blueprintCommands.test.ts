import { describe, expect, it } from 'vitest';
import { createDocument } from '../document/factory';
import { MAX_BLUEPRINT_BOXES, DEFAULT_BLUEPRINT_VIEW } from '../document/blueprintTypes';
import {
  addBlueprintBoxCommand,
  addBlueprintCommand,
  createBlueprintBox,
  removeBlueprintBoxCommand,
  removeBlueprintCommand,
  renameBlueprintCommand,
  setBlueprintBoxModelCommand,
  setBlueprintBoxViewCommand,
} from './blueprintCommands';
import {
  assertValidDocumentBlueprint,
  autoArrangeBlueprintBoxes,
  chooseBlueprintModelPlacement,
  nextBlueprintName,
} from '../document/blueprintValidation';

function withBlueprint() {
  let doc = createDocument();
  doc = addBlueprintCommand({ id: 'bp-1', name: 'Blueprint 1', boxes: [] }).apply(doc).nextDoc;
  return doc;
}

describe('blueprint commands', () => {
  it('adds, renames and removes blueprints in the Blueprints list', () => {
    let doc = withBlueprint();
    expect(doc.blueprints).toHaveLength(1);
    expect(nextBlueprintName(doc)).toBe('Blueprint 2');
    doc = renameBlueprintCommand('bp-1', '  Bracket sheet ').apply(doc).nextDoc;
    expect(doc.blueprints?.[0]?.name).toBe('Bracket sheet');
    expect(nextBlueprintName(doc)).toBe('Blueprint 1');
    expect(() => renameBlueprintCommand('bp-1', '   ')).toThrow();
    doc = removeBlueprintCommand('bp-1').apply(doc).nextDoc;
    expect(doc.blueprints).toEqual([]);
  });

  it('adds up to three boxes and refuses a fourth', () => {
    let doc = withBlueprint();
    for (const id of ['b1', 'b2', 'b3']) {
      doc = addBlueprintBoxCommand('bp-1', createBlueprintBox(id)).apply(doc).nextDoc;
    }
    expect(doc.blueprints?.[0]?.boxes).toHaveLength(MAX_BLUEPRINT_BOXES);
    expect(() => addBlueprintBoxCommand('bp-1', createBlueprintBox('b4')).apply(doc)).toThrow(
      /at most 3/,
    );
  });

  it('places and clears a model, removes a box, and saves an independent box view', () => {
    let doc = withBlueprint();
    doc = addBlueprintBoxCommand('bp-1', createBlueprintBox('b1')).apply(doc).nextDoc;
    doc = addBlueprintBoxCommand('bp-1', createBlueprintBox('b2')).apply(doc).nextDoc;
    doc = setBlueprintBoxModelCommand('bp-1', 'b1', 'body-7', 'Body 7').apply(doc).nextDoc;
    const view = { dir: { x: 0, y: 0, z: 1 }, up: { x: 0, y: 1, z: 0 }, zoom: 2 };
    doc = setBlueprintBoxViewCommand('bp-1', 'b2', view).apply(doc).nextDoc;
    const boxes = doc.blueprints?.[0]?.boxes ?? [];
    expect(boxes[0]?.modelRowId).toBe('body-7');
    expect(boxes[0]?.modelName).toBe('Body 7');
    expect(boxes[0]?.view).toEqual(DEFAULT_BLUEPRINT_VIEW);
    expect(boxes[1]?.view).toEqual(view);
    doc = setBlueprintBoxModelCommand('bp-1', 'b1', null, null).apply(doc).nextDoc;
    expect(doc.blueprints?.[0]?.boxes[0]?.modelRowId).toBeNull();
    doc = removeBlueprintBoxCommand('bp-1', 'b1').apply(doc).nextDoc;
    expect(doc.blueprints?.[0]?.boxes.map((b) => b.id)).toEqual(['b2']);
  });

  it('rejects invalid views and invalid blueprints', () => {
    expect(() =>
      setBlueprintBoxViewCommand('bp-1', 'b1', {
        dir: { x: 0, y: 0, z: 0 },
        up: { x: 0, y: 0, z: 1 },
        zoom: 1,
      }),
    ).toThrow();
    expect(() =>
      setBlueprintBoxViewCommand('bp-1', 'b1', { ...DEFAULT_BLUEPRINT_VIEW, zoom: Number.NaN }),
    ).toThrow();
    expect(() => {
      assertValidDocumentBlueprint({
        id: 'x',
        name: 'Four',
        boxes: ['a', 'b', 'c', 'd'].map(createBlueprintBox),
      });
    }).toThrow();
    expect(() => {
      assertValidDocumentBlueprint({
        id: 'x',
        name: 'Dup',
        boxes: [createBlueprintBox('a'), createBlueprintBox('a')],
      });
    }).toThrow(/unique/);
  });
});

describe('blueprint auto-arrange and model placement', () => {
  it('lays out 1 centered, 2 side by side and 3 as two on top and one centered below', () => {
    expect(autoArrangeBlueprintBoxes(0)).toEqual([]);
    const one = autoArrangeBlueprintBoxes(1);
    expect(one).toHaveLength(1);
    expect((one[0]?.x ?? 0) + (one[0]?.w ?? 0) / 2).toBeCloseTo(0.5, 5);
    const two = autoArrangeBlueprintBoxes(2);
    expect(two[0]?.y).toBe(two[1]?.y);
    expect((two[0]?.x ?? 0) + (two[0]?.w ?? 0)).toBeLessThan(two[1]?.x ?? 0);
    const three = autoArrangeBlueprintBoxes(3);
    expect(three[0]?.y).toBe(three[1]?.y);
    expect(three[2]?.y ?? 0).toBeGreaterThan((three[0]?.y ?? 0) + (three[0]?.h ?? 0));
    expect((three[2]?.x ?? 0) + (three[2]?.w ?? 0) / 2).toBeCloseTo(0.5, 5);
    expect(autoArrangeBlueprintBoxes(9)).toHaveLength(3);
    for (const r of three) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(1);
      expect(r.y + r.h).toBeLessThanOrEqual(1);
    }
    // No two boxes overlap.
    for (let i = 0; i < three.length; i += 1) {
      for (let j = i + 1; j < three.length; j += 1) {
        const a = three[i];
        const b = three[j];
        if (!a || !b) continue;
        const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        expect(overlap).toBe(false);
      }
    }
  });

  it('chooses the selected empty box, then the first empty box, then a new box, then full', () => {
    const empty = (id: string) => createBlueprintBox(id);
    const filled = (id: string) => ({ ...createBlueprintBox(id), modelRowId: 'm', modelName: 'M' });
    expect(chooseBlueprintModelPlacement([], null)).toEqual({ kind: 'new-box' });
    expect(chooseBlueprintModelPlacement([empty('a'), empty('b')], 'b')).toEqual({
      kind: 'fill',
      boxId: 'b',
    });
    expect(chooseBlueprintModelPlacement([filled('a'), empty('b')], 'a')).toEqual({
      kind: 'fill',
      boxId: 'b',
    });
    expect(chooseBlueprintModelPlacement([filled('a')], 'a')).toEqual({ kind: 'new-box' });
    expect(chooseBlueprintModelPlacement([filled('a'), filled('b'), filled('c')], 'a')).toEqual({
      kind: 'full',
    });
  });
});
