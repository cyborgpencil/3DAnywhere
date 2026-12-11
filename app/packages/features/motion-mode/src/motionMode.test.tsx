// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createDocument,
  createTimeCursorStore,
  type DocumentNode,
  type MotionJoint,
  type MotionProjectData,
  type ProjectDocument,
} from '@3da/core';
import {
  BoxAnimatePreviewBar,
  MotionJointPanel,
  MotionJointsPanel,
  MotionTransport,
  applyJointPreset,
  buildMotionModeRailActions,
  buildSwingCycleKeys,
  defaultJointName,
  draftProblem,
  emptyJointDraft,
  formatMotionTime,
  formatPoseValue,
  frontPivotAnchor,
  hasKeyAt,
  jointFromDraft,
  listMotionParts,
  poseRange,
  rearHingeAnchor,
  type MotionJointDraft,
  type MotionPartBounds,
  type MotionPartOption,
} from './index';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function findByTestId(root: Element, testId: string): HTMLElement | null {
  for (const child of Array.from(root.children)) {
    if (child.getAttribute('data-testid') === testId && child instanceof HTMLElement) return child;
    const nested = findByTestId(child, testId);
    if (nested) return nested;
  }
  return null;
}

const PARTS: readonly MotionPartOption[] = [
  { id: 'base', name: 'Base', kind: 'body' },
  { id: 'arm', name: 'Arm', kind: 'body' },
];

const HINGE: MotionJoint = {
  id: 'j1',
  name: 'Hinge 1',
  kind: 'revolute',
  parentId: 'base',
  childId: 'arm',
  anchor: { x: 0, y: 0, z: 0 },
  axis: { x: 0, y: 0, z: 1 },
  min: 0,
  max: 90,
  value: 0,
};

function docWithBodies(): ProjectDocument {
  const base = createDocument();
  const root = base.nodes[base.activeComponentId];
  if (root?.kind !== 'component') throw new Error('expected a component');
  const nodes: Record<string, DocumentNode> = { ...base.nodes };
  for (const [id, name] of [
    ['base', 'Base'],
    ['arm', 'Arm'],
  ] as const) {
    nodes[id] = { id, kind: 'body', name, sourceFeatureId: null } as unknown as DocumentNode;
  }
  nodes[root.id] = { ...root, childIds: [...root.childIds, 'base', 'arm'] };
  return { ...base, nodes };
}

describe('motion mode helpers', () => {
  it('names joints, formats time and values, and lists bodies as parts', () => {
    expect(defaultJointName('revolute', [])).toBe('Hinge 1');
    expect(defaultJointName('revolute', [HINGE])).toBe('Hinge 2');
    expect(defaultJointName('slider', [HINGE])).toBe('Slider 1');
    expect(formatMotionTime(2.46)).toBe('0:02.4');
    expect(formatMotionTime(75.2)).toBe('1:15.2');
    expect(formatPoseValue('revolute', 35)).toBe('35.0°');
    expect(formatPoseValue('slider', 12.34)).toBe('12.3mm');
    expect(formatPoseValue('fixed', 0)).toBe('fixed');
    expect(poseRange(HINGE)).toEqual({ min: 0, max: 90 });
    expect(poseRange({ ...HINGE, kind: 'slider', min: null, max: null })).toEqual({
      min: -100,
      max: 100,
    });
    expect(listMotionParts(docWithBodies()).map((p) => p.name)).toEqual(['Base', 'Arm']);
  });

  it('validates drafts and builds joints with oriented axes, parsed limits and a clamped pose', () => {
    const draft = emptyJointDraft('revolute', PARTS, { arm: { x: 5, y: 6, z: 7 } });
    expect(draft).toMatchObject({ parentId: 'base', childId: 'arm', anchor: { x: 5, y: 6, z: 7 } });
    expect(draftProblem(draft)).toBeNull();
    expect(draftProblem({ ...draft, childId: 'base' })).toMatch(/differ/);
    expect(draftProblem({ ...draft, parentId: '' })).toMatch(/Pick/);
    expect(draftProblem({ ...draft, min: '90', max: '10' })).toMatch(/above/);
    const joint = jointFromDraft(
      { ...draft, axis: 'x', flip: true, min: '0', max: '85', value: 120 },
      'j9',
      'Hinge 9',
    );
    expect(joint).toMatchObject({
      id: 'j9',
      axis: { x: -1, y: 0, z: 0 },
      min: 0,
      max: 85,
      value: 85,
    });
    expect(
      jointFromDraft({ ...draft, kind: 'fixed', min: '1', value: 9 }, 'f', 'Fixed 1'),
    ).toMatchObject({ min: null, max: null, value: 0 });
  });

  it('knows whether a joint has a key at the playhead', () => {
    const motion: MotionProjectData = {
      durationSec: 5,
      joints: [HINGE],
      tracks: [{ jointId: 'j1', keys: [{ t: 2, value: 40 }] }],
    };
    expect(hasKeyAt(motion, 'j1', 2.0004)).toBe(true);
    expect(hasKeyAt(motion, 'j1', 3)).toBe(false);
    expect(hasKeyAt(undefined, 'j1', 2)).toBe(false);
  });

  it('builds the five rail actions and disables the joint-dependent ones until a joint exists', () => {
    const noop = (): void => undefined;
    const handlers = {
      activeTool: null,
      playing: false,
      jointCount: 0,
      onOpenJoint: noop,
      onOpenPose: noop,
      onKeyframe: noop,
      onTogglePlayback: noop,
      onOpenJoints: noop,
    } as const;
    const empty = buildMotionModeRailActions(handlers);
    expect(empty.map((a) => a.label)).toEqual(['Joint', 'Pose', 'Keyframe', 'Playback', 'Joints']);
    expect(empty.map((a) => a.enabled)).toEqual([true, false, false, false, false]);
    expect(buildMotionModeRailActions({ ...handlers, jointCount: 1 }).every((a) => a.enabled)).toBe(
      true,
    );
  });
});

describe('motion mode panels', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    container?.remove();
    root = null;
    container = null;
  });

  function mount(element: React.ReactElement): HTMLDivElement {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(element);
    });
    return container;
  }

  it('Joint card: blocks OK until both parts are picked, then creates', () => {
    const onCreate = vi.fn();
    const onChangeDraft = vi.fn();
    const blank: MotionJointDraft = {
      ...emptyJointDraft('revolute', PARTS, {}),
      parentId: '',
      childId: '',
    };
    const host = mount(
      <MotionJointPanel
        draft={blank}
        parts={PARTS}
        centers={{}}
        onChangeDraft={onChangeDraft}
        onCreate={onCreate}
        onCancel={vi.fn()}
      />,
    );
    expect((findByTestId(host, 'motion-joint-create') as HTMLButtonElement).disabled).toBe(true);
    expect(findByTestId(host, 'motion-joint-problem')?.textContent).toMatch(/Pick/);
    act(() => {
      findByTestId(host, 'motion-kind-slider')?.click();
    });
    expect(onChangeDraft).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'slider', axis: 'x' }),
    );

    act(() => {
      root?.render(
        <MotionJointPanel
          draft={emptyJointDraft('revolute', PARTS, {})}
          parts={PARTS}
          centers={{}}
          onChangeDraft={onChangeDraft}
          onCreate={onCreate}
          onCancel={vi.fn()}
        />,
      );
    });
    const create = findByTestId(host, 'motion-joint-create') as HTMLButtonElement;
    expect(create.disabled).toBe(false);
    act(() => {
      create.click();
    });
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it('Joints panel: key diamond adds a key at the playhead, and delete removes the joint', () => {
    const timeCursor = createTimeCursorStore({ durationSec: 5, timeSec: 1 });
    const onKey = vi.fn();
    const onRemoveKey = vi.fn();
    const onDeleteJoint = vi.fn();
    const motion: MotionProjectData = { durationSec: 5, joints: [HINGE], tracks: [] };
    const props = {
      motion,
      parts: PARTS,
      timeCursor,
      poseOverrides: {},
      onPose: vi.fn(),
      onKey,
      onRemoveKey,
      onDeleteJoint,
      onClose: vi.fn(),
    } as const;
    const host = mount(<MotionJointsPanel view="joints" {...props} />);
    expect(findByTestId(host, 'motion-pose-time')?.textContent).toContain('0:01.0');
    act(() => {
      findByTestId(host, 'motion-key-j1')?.click();
    });
    expect(onKey).toHaveBeenCalledWith('j1', 0);
    act(() => {
      findByTestId(host, 'motion-delete-j1')?.click();
    });
    expect(onDeleteJoint).toHaveBeenCalledWith('j1');
    act(() => {
      root?.render(
        <MotionJointsPanel
          view="pose"
          {...props}
          motion={{ ...motion, tracks: [{ jointId: 'j1', keys: [{ t: 1, value: 20 }] }] }}
        />,
      );
    });
    act(() => {
      findByTestId(host, 'motion-key-j1')?.click();
    });
    expect(onRemoveKey).toHaveBeenCalledWith('j1');
    expect(findByTestId(host, 'motion-delete-j1')).toBeNull();
  });

  it('Transport: Space plays, arrows step 0.1 s, Home rewinds, and typing keeps the keys', () => {
    const timeCursor = createTimeCursorStore({ durationSec: 5, timeSec: 1 });
    const host = mount(
      <MotionTransport motion={undefined} timeCursor={timeCursor} onSetDuration={vi.fn()} />,
    );
    const press = (key: string, target: EventTarget = document.body): void => {
      act(() => {
        target.dispatchEvent(
          new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
        );
      });
    };
    press(' ');
    expect(timeCursor.getState().playing).toBe(true);
    press(' ');
    expect(timeCursor.getState().playing).toBe(false);
    press('ArrowRight');
    expect(timeCursor.getState().timeSec).toBeCloseTo(1.1, 6);
    press('ArrowLeft');
    press('ArrowLeft');
    expect(timeCursor.getState().timeSec).toBeCloseTo(0.9, 6);
    press('Home');
    expect(timeCursor.getState().timeSec).toBe(0);
    const input = findByTestId(host, 'motion-duration') as HTMLInputElement;
    press(' ', input);
    expect(timeCursor.getState().playing).toBe(false);
    expect(findByTestId(host, 'motion-time')?.textContent).toBe('0:00.0 / 0:05.0');
    act(() => {
      findByTestId(host, 'motion-play')?.click();
    });
    expect(timeCursor.getState().playing).toBe(true);
    act(() => {
      findByTestId(host, 'motion-reset')?.click();
    });
    expect(timeCursor.getState().playing).toBe(false);
    expect(timeCursor.getState().timeSec).toBe(0);
    act(() => {
      findByTestId(host, 'motion-step-fwd')?.click();
    });
    expect(timeCursor.getState().timeSec).toBeCloseTo(0.1, 6);
    act(() => {
      findByTestId(host, 'motion-step-back')?.click();
    });
    expect(timeCursor.getState().timeSec).toBeCloseTo(0, 6);
    timeCursor.pause();
  });

  it('Joint presets, Rear Hinge / Front Pivot anchors, Swing keys, Auto-rig Box, and BoxAnimatePreviewBar work end-to-end', () => {
    const lidBounds: MotionPartBounds = {
      min: { x: -40, y: -30, z: 26 },
      max: { x: 40, y: 30, z: 42 },
      center: { x: 0, y: 0, z: 34 },
    };
    expect(rearHingeAnchor(lidBounds)).toEqual({ x: 0, y: 30, z: 26 });
    expect(frontPivotAnchor(lidBounds)).toEqual({ x: 0, y: -30, z: 26 });

    const onChangeDraft = vi.fn();
    let draft: MotionJointDraft = emptyJointDraft('revolute', PARTS, {});
    draft = applyJointPreset(draft, 'hinge', lidBounds);
    expect(draft.min).toBe('-105');
    expect(draft.max).toBe('0');
    expect(draft.autoKeys).toBe(true);
    expect(draft.anchor).toEqual({ x: 0, y: 30, z: 26 });

    const jointHost = mount(
      <MotionJointPanel
        draft={draft}
        parts={PARTS}
        centers={{}}
        bounds={{ arm: lidBounds }}
        onChangeDraft={onChangeDraft}
        onCreate={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    act(() => {
      findByTestId(jointHost, 'motion-preset-latch')?.click();
    });
    expect(onChangeDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        preset: 'latch',
        min: '-75',
        max: '0',
        anchor: { x: 0, y: -30, z: 26 },
      }),
    );

    const hingeKeys = buildSwingCycleKeys({ ...HINGE, min: -105, max: 0 }, 5);
    expect(hingeKeys).toHaveLength(5);
    expect(hingeKeys[1]?.value).toBe(-105);
    expect(hingeKeys[3]?.value).toBe(0);

    const onSwingKeys = vi.fn();
    const onAutoRigBox = vi.fn();
    const timeCursor = createTimeCursorStore({ durationSec: 5, timeSec: 0 });
    const motion: MotionProjectData = { durationSec: 5, joints: [HINGE], tracks: [] };
    const jointsHost = mount(
      <MotionJointsPanel
        view="joints"
        motion={motion}
        parts={PARTS}
        timeCursor={timeCursor}
        poseOverrides={{}}
        onPose={vi.fn()}
        onKey={vi.fn()}
        onRemoveKey={vi.fn()}
        onDeleteJoint={vi.fn()}
        onSwingKeys={onSwingKeys}
        onAutoRigBox={onAutoRigBox}
        onClose={vi.fn()}
      />,
    );
    act(() => {
      findByTestId(jointsHost, 'motion-swing-j1')?.click();
      findByTestId(jointsHost, 'motion-autorig-box')?.click();
    });
    expect(onSwingKeys).toHaveBeenCalledWith(HINGE);
    expect(onAutoRigBox).toHaveBeenCalledTimes(1);

    const onEditInMotion = vi.fn();
    const onClose = vi.fn();
    const previewHost = mount(
      <BoxAnimatePreviewBar
        title="Rugged Storage Box"
        motion={motion}
        timeCursor={timeCursor}
        onEditInMotion={onEditInMotion}
        onClose={onClose}
      />,
    );
    expect(findByTestId(previewHost, 'box-animate-preview-badge')?.textContent).toContain(
      'preview only',
    );
    act(() => {
      findByTestId(previewHost, 'box-animate-step-fwd')?.click();
      findByTestId(previewHost, 'box-animate-edit-motion')?.click();
      findByTestId(previewHost, 'box-animate-close')?.click();
    });
    expect(timeCursor.getState().timeSec).toBeCloseTo(0.1, 6);
    expect(onEditInMotion).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
