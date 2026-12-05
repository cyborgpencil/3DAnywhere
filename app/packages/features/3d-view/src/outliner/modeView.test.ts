import { describe, expect, it } from 'vitest';
import { createDocument, type BodyNode, type ProjectDocument, type SketchNode } from '@3da/core';
import { buildOutlinerRows } from './tree';
import { ghostNodeIds, isNodeDrawn, modeViewTag, otherModeKind, type ModeView } from './modeView';

function docWithSketchAndBody(): { doc: ProjectDocument; sketchId: string; bodyId: string } {
  const base = createDocument();
  const parentId = base.activeComponentId;
  const planeId = Object.keys(base.nodes).find((id) => base.nodes[id]?.kind === 'plane') ?? '';
  const sketch: SketchNode = {
    id: 'sk-1',
    kind: 'sketch',
    name: 'Sketch 1',
    parentId,
    visible: true,
    locked: false,
    planeId,
    entities: {},
    dimensions: {},
    constraints: {},
  };
  const body: BodyNode = {
    id: 'bd-1',
    kind: 'body',
    name: 'Body 1',
    parentId,
    visible: true,
    locked: false,
    sourceFeatureId: null,
  };
  const component = base.nodes[parentId];
  if (component?.kind !== 'component') throw new Error('component expected');
  const doc: ProjectDocument = {
    ...base,
    nodes: {
      ...base.nodes,
      [parentId]: { ...component, childIds: [...component.childIds, sketch.id, body.id] },
      [sketch.id]: sketch,
      [body.id]: body,
    },
  };
  return { doc, sketchId: sketch.id, bodyId: body.id };
}

const none = new Set<string>();

describe('mode view (auto-hide the other mode, ghost on unhide)', () => {
  it('maps each mode to the node kind it hides', () => {
    expect(otherModeKind('part')).toBe('sketch');
    expect(otherModeKind('sketch')).toBe('body');
  });

  it('tags other-mode objects auto-hidden until their eye is turned on, then ghosted', () => {
    const { doc, sketchId, bodyId } = docWithSketchAndBody();
    const part: ModeView = { mode: 'part', shown: none };
    expect(modeViewTag(doc, sketchId, part)).toBe('auto-hidden');
    expect(modeViewTag(doc, bodyId, part)).toBeNull();
    expect(modeViewTag(doc, sketchId, { mode: 'part', shown: new Set([sketchId]) })).toBe(
      'ghosted',
    );
    const sketch: ModeView = { mode: 'sketch', shown: none };
    expect(modeViewTag(doc, bodyId, sketch)).toBe('auto-hidden');
    expect(modeViewTag(doc, sketchId, sketch)).toBeNull();
    expect(modeViewTag(doc, sketchId, undefined)).toBeNull();
  });

  it('draws an other-mode object only when ghosted and its own flag is on', () => {
    const { doc, sketchId, bodyId } = docWithSketchAndBody();
    const shown = new Set([sketchId, bodyId]);
    expect(isNodeDrawn(doc, sketchId, { mode: 'part', shown: none })).toBe(false);
    expect(isNodeDrawn(doc, sketchId, { mode: 'part', shown })).toBe(true);
    expect(isNodeDrawn(doc, bodyId, { mode: 'part', shown: none })).toBe(true);
    expect(isNodeDrawn(doc, bodyId, { mode: 'sketch', shown: none })).toBe(false);
    const hiddenSketch = {
      ...doc,
      nodes: { ...doc.nodes, [sketchId]: { ...doc.nodes[sketchId], visible: false } },
    } as ProjectDocument;
    expect(isNodeDrawn(hiddenSketch, sketchId, { mode: 'part', shown })).toBe(false);
    expect(modeViewTag(hiddenSketch, sketchId, { mode: 'part', shown })).toBeNull();
  });

  it('lists ghosted nodes of the other kind only', () => {
    const { doc, sketchId, bodyId } = docWithSketchAndBody();
    expect(ghostNodeIds(doc, { mode: 'part', shown: new Set([sketchId, bodyId]) })).toEqual([
      sketchId,
    ]);
    expect(ghostNodeIds(doc, { mode: 'sketch', shown: new Set([bodyId]) })).toEqual([bodyId]);
    expect(ghostNodeIds(doc, { mode: 'sketch', shown: none })).toEqual([]);
  });

  it('puts the tag and the eye state on Outliner rows', () => {
    const { doc, sketchId, bodyId } = docWithSketchAndBody();
    const row = (view: ModeView, id: string) =>
      buildOutlinerRows(doc, '', view).find((item) => item.id === id);
    const hidden = row({ mode: 'part', shown: none }, sketchId);
    expect(hidden?.modeTag).toBe('auto-hidden');
    expect(hidden?.visible).toBe(false);
    const ghosted = row({ mode: 'part', shown: new Set([sketchId]) }, sketchId);
    expect(ghosted?.modeTag).toBe('ghosted');
    expect(ghosted?.visible).toBe(true);
    expect(row({ mode: 'part', shown: none }, bodyId)?.modeTag).toBeNull();
    expect(row({ mode: 'sketch', shown: none }, bodyId)?.visible).toBe(false);
    expect(buildOutlinerRows(doc, '')[0]?.modeTag).toBeNull();
  });
});
