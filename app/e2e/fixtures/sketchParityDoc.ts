import {
  addNodeCommand,
  createDocument,
  createDocumentStore,
  findBasePlaneId,
  setActiveSketchCommand,
  type Command,
  type IdGenerator,
  type ProjectDocument,
} from '@3da/core';

function createSeqIds(): IdGenerator {
  let i = 0;
  return () => {
    i += 1;
    return `id-${String(i)}`;
  };
}

/** Builds a deterministic expected ProjectDocument starting from the standard test reset state. */
export function buildExpectedResetDoc(
  buildCommands: (sketchId: string, nextId: IdGenerator) => readonly Command[],
): ProjectDocument {
  const nextId = createSeqIds();
  const baseDoc = createDocument({ idGenerator: nextId });
  const store = createDocumentStore(baseDoc);
  const xyPlane = findBasePlaneId(baseDoc, 'XY');
  if (!xyPlane) {
    throw new Error('Missing XY plane');
  }
  const sketchId = nextId();
  store.dispatchBatch('Init Sketch 1', [
    addNodeCommand({
      id: sketchId,
      kind: 'sketch',
      name: 'Sketch 1',
      parentId: baseDoc.activeComponentId,
      visible: true,
      locked: false,
      planeId: xyPlane,
      entities: {},
      dimensions: {},
      constraints: {},
    }),
    setActiveSketchCommand(sketchId),
  ]);
  store.replaceDocument(store.getDocument(), 'Test reset');
  store.dispatchBatch('Expected commands', buildCommands(sketchId, nextId));
  return store.getDocument();
}
