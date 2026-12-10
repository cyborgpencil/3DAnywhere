import { describe, expect, it } from 'vitest';
import { createDocumentStore } from '../store/documentStore';
import { createDocument } from '../document/factory';
import {
  addMotionJointCommand,
  removeMotionJointCommand,
  removeMotionKeyCommand,
  setMotionDurationCommand,
  setMotionKeyCommand,
  updateMotionJointCommand,
} from './motionCommands';
import type { MotionJoint } from '../document/motionTypes';

const hinge: MotionJoint = {
  id: 'j1',
  name: 'Hinge 1',
  kind: 'revolute',
  parentId: 'a',
  childId: 'b',
  anchor: { x: 0, y: 0, z: 0 },
  axis: { x: 0, y: 0, z: 1 },
  min: 0,
  max: 90,
  value: 0,
};

function makeStore() {
  return createDocumentStore(createDocument());
}

describe('motion commands', () => {
  it('adds, updates and removes joints with undo', () => {
    const store = makeStore();
    store.dispatch(addMotionJointCommand(hinge));
    expect(store.getDocument().motion?.joints).toHaveLength(1);
    store.dispatch(updateMotionJointCommand('j1', { name: 'Door hinge', max: 120 }));
    expect(store.getDocument().motion?.joints[0]).toMatchObject({
      name: 'Door hinge',
      max: 120,
      id: 'j1',
    });
    store.dispatch(setMotionKeyCommand('j1', 1, 30));
    store.dispatch(removeMotionJointCommand('j1'));
    expect(store.getDocument().motion?.joints).toHaveLength(0);
    expect(store.getDocument().motion?.tracks).toHaveLength(0);
    store.undo();
    expect(store.getDocument().motion?.joints).toHaveLength(1);
    expect(store.getDocument().motion?.tracks).toHaveLength(1);
  });

  it('keeps keys sorted, replaces a key within 1 ms and drops an emptied track', () => {
    const store = makeStore();
    store.dispatch(addMotionJointCommand(hinge));
    store.dispatch(setMotionKeyCommand('j1', 3, 60));
    store.dispatch(setMotionKeyCommand('j1', 1, 10));
    store.dispatch(setMotionKeyCommand('j1', 1.0004, 15));
    expect(store.getDocument().motion?.tracks[0]?.keys).toEqual([
      { t: 1, value: 15 },
      { t: 3, value: 60 },
    ]);
    store.dispatch(setMotionKeyCommand('missing', 2, 1));
    expect(store.getDocument().motion?.tracks).toHaveLength(1);
    store.dispatch(removeMotionKeyCommand('j1', 1));
    store.dispatch(removeMotionKeyCommand('j1', 3));
    expect(store.getDocument().motion?.tracks).toHaveLength(0);
  });

  it('clamps keys into the timeline and onto a shortened one', () => {
    const store = makeStore();
    store.dispatch(addMotionJointCommand(hinge));
    store.dispatch(setMotionKeyCommand('j1', 99, 80));
    expect(store.getDocument().motion?.tracks[0]?.keys[0]?.t).toBe(5);
    store.dispatch(setMotionDurationCommand(2));
    expect(store.getDocument().motion?.durationSec).toBe(2);
    expect(store.getDocument().motion?.tracks[0]?.keys[0]?.t).toBe(2);
    store.dispatch(setMotionDurationCommand(-1));
    expect(store.getDocument().motion?.durationSec).toBe(5);
  });
});
