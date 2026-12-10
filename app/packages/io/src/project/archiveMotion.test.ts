import { describe, expect, it } from 'vitest';
import {
  addMotionJointCommand,
  createDocument,
  createDocumentStore,
  setMotionKeyCommand,
  type MotionJoint,
} from '@3da/core';
import { ImportSafetyError } from '../safety/caps';
import { packProjectArchive, unpackProjectArchive } from './archive';

const hinge: MotionJoint = {
  id: 'j1',
  name: 'Hinge 1',
  kind: 'revolute',
  parentId: 'base',
  childId: 'arm',
  anchor: { x: 0, y: 20, z: 12 },
  axis: { x: 1, y: 0, z: 0 },
  min: 0,
  max: 85,
  value: 35,
};

function packWith(mutate: (store: ReturnType<typeof createDocumentStore>) => void) {
  const store = createDocumentStore(createDocument({ name: 'Hinged.3da' }));
  mutate(store);
  return packProjectArchive({ document: store.getDocument(), savedAt: 1 });
}

describe('project archive motion data', () => {
  it('round-trips joints and keyframe tracks in a .3da archive', () => {
    const packed = packWith((store) => {
      store.dispatch(addMotionJointCommand(hinge));
      store.dispatch(setMotionKeyCommand('j1', 0, 0));
      store.dispatch(setMotionKeyCommand('j1', 2, 85));
    });
    const reopened = unpackProjectArchive(packed);
    expect(reopened.document.motion).toEqual({
      durationSec: 5,
      joints: [hinge],
      tracks: [
        {
          jointId: 'j1',
          keys: [
            { t: 0, value: 0 },
            { t: 2, value: 85 },
          ],
        },
      ],
    });
  });

  it('opens documents without motion data unchanged', () => {
    const reopened = unpackProjectArchive(packWith(() => undefined));
    expect(reopened.document.motion).toBeUndefined();
  });

  it('rejects malformed motion data on open', () => {
    const bad = (joint: unknown) => () =>
      unpackProjectArchive(
        packWith((store) => {
          store.dispatch(addMotionJointCommand(hinge));
          const doc = store.getDocument();
          store.replaceDocument(
            { ...doc, motion: { durationSec: 5, joints: [joint as MotionJoint], tracks: [] } },
            'Corrupt',
          );
        }),
      );
    expect(bad({ ...hinge, kind: 'ball' })).toThrow(ImportSafetyError);
    expect(bad({ ...hinge, axis: { x: 1, y: 'up', z: 0 } })).toThrow(ImportSafetyError);
    expect(bad({ ...hinge, value: Number.NaN })).toThrow(ImportSafetyError);
    expect(bad(hinge)).not.toThrow();
  });
});
