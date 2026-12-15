import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  addMotionJointCommand,
  evaluateJointValues,
  isFeatureEnabled,
  removeMotionJointCommand,
  removeMotionKeyCommand,
  setMotionDurationCommand,
  setMotionKeyCommand,
  type Command,
  type MotionJoint,
  type NodeId,
  type ProjectDocument,
  type TimeCursorStore,
  type Vec3,
} from '@3da/core';
import type { WorldSolidMesh } from '@3da/render';
import type { LeftRailPartAction } from '@3da/ui';
import type { AppRuntime } from '../runtime';
import { LazyMotionChrome } from './LazyMotionChrome';
import type { MotionJointDraft, MotionPartOption, MotionToolId } from './motionModeFeature';
import { loadMotionModeFeature, type MotionModeFeatureModule } from './motionModeLoader';
import type { PartBounds } from './motionPartCenters';
import { useBoxMotionPreview, type BoxPreviewState } from './useBoxMotionPreview';
import { useMotionDisplay } from './useMotionDisplay';

export type MotionModeSessionDeps = {
  readonly runtime: AppRuntime;
  readonly doc: ProjectDocument;
  readonly solids: readonly WorldSolidMesh[];
  readonly showToast: (text: string, tone?: 'success' | 'warn') => void;
};

type PoseOverrides = Readonly<Record<NodeId, number>>;
const NO_OVERRIDES: PoseOverrides = {};

function useMotionFeature() {
  const [feature, setFeature] = useState<MotionModeFeatureModule | null>(null);
  const ensureLoaded = useCallback(async () => {
    if (feature) return feature;
    const loaded = await loadMotionModeFeature();
    setFeature(loaded);
    return loaded;
  }, [feature]);
  return { feature, ensureLoaded };
}

/** Joint, key and length edits: authored data, so each one is a single undoable command. */
function useMotionEdits(deps: MotionModeSessionDeps, timeSecOf: () => number, clear: () => void) {
  const { runtime, doc, showToast } = deps;
  const keyJoint = useCallback(
    (jointId: NodeId, value: number) => {
      runtime.store.dispatch(setMotionKeyCommand(jointId, timeSecOf(), value));
      clear();
    },
    [clear, runtime.store, timeSecOf],
  );
  const removeKey = useCallback(
    (jointId: NodeId) => {
      runtime.store.dispatch(removeMotionKeyCommand(jointId, timeSecOf()));
    },
    [runtime.store, timeSecOf],
  );
  const keyAll = useCallback(
    (overrides: PoseOverrides) => {
      const t = timeSecOf();
      const values = evaluateJointValues(doc.motion, t);
      const commands: Command[] = [];
      for (const joint of doc.motion?.joints ?? []) {
        if (joint.kind === 'fixed') continue;
        commands.push(
          setMotionKeyCommand(joint.id, t, overrides[joint.id] ?? values.get(joint.id) ?? 0),
        );
      }
      if (commands.length === 0) return;
      runtime.store.dispatchBatch('Key joints', commands);
      clear();
      showToast(`Keyed ${String(commands.length)} joint${commands.length === 1 ? '' : 's'}`);
    },
    [clear, doc.motion, runtime.store, showToast, timeSecOf],
  );
  const deleteJoint = useCallback(
    (jointId: NodeId) => {
      runtime.store.dispatch(removeMotionJointCommand(jointId));
    },
    [runtime.store],
  );
  const setDuration = useCallback(
    (durationSec: number) => {
      runtime.store.dispatch(setMotionDurationCommand(durationSec));
    },
    [runtime.store],
  );
  const swingKeys = useCallback(
    (joint: MotionJoint, feature: MotionModeFeatureModule | null) => {
      if (!feature || joint.kind === 'fixed') return;
      const keys = feature.buildSwingCycleKeys(joint, doc.motion?.durationSec ?? 5);
      runtime.store.dispatchBatch(
        `Swing keys (${joint.name})`,
        keys.map((k) => setMotionKeyCommand(joint.id, k.t, k.value)),
      );
      clear();
      showToast(`Added open & close swing keys for ${joint.name}`);
    },
    [clear, doc.motion?.durationSec, runtime.store, showToast],
  );
  return { keyJoint, removeKey, keyAll, deleteJoint, setDuration, swingKeys };
}

function useMotionRailActions(
  feature: MotionModeFeatureModule | null,
  state: {
    readonly activeTool: MotionToolId | null;
    readonly playing: boolean;
    readonly jointCount: number;
  },
  handlers: {
    readonly openTool: (tool: MotionToolId) => void;
    readonly keyframe: () => void;
    readonly togglePlayback: () => void;
  },
): readonly LeftRailPartAction[] {
  const { activeTool, playing, jointCount } = state;
  const { openTool, keyframe, togglePlayback } = handlers;
  return useMemo(
    () =>
      feature
        ? feature.buildMotionModeRailActions({
            activeTool,
            playing,
            jointCount,
            onOpenJoint: () => {
              openTool('joint');
            },
            onOpenPose: () => {
              openTool('pose');
            },
            onKeyframe: keyframe,
            onTogglePlayback: togglePlayback,
            onOpenJoints: () => {
              openTool('joints');
            },
          })
        : [],
    [activeTool, feature, jointCount, keyframe, openTool, playing, togglePlayback],
  );
}

type ToolState = {
  readonly active: boolean;
  readonly activeTool: MotionToolId | null;
  readonly draft: MotionJointDraft | null;
  readonly overrides: PoseOverrides;
  readonly setActive: (v: boolean) => void;
  readonly setActiveTool: (v: MotionToolId | null) => void;
  readonly setDraft: (v: MotionJointDraft | null) => void;
  readonly setOverrides: (v: PoseOverrides | ((cur: PoseOverrides) => PoseOverrides)) => void;
  readonly clearOverrides: () => void;
};

function useMotionToolState(): ToolState {
  const [active, setActive] = useState(false);
  const [activeTool, setActiveTool] = useState<MotionToolId | null>(null);
  const [draft, setDraft] = useState<MotionJointDraft | null>(null);
  const [overrides, setOverrides] = useState<PoseOverrides>(NO_OVERRIDES);
  const clearOverrides = useCallback(() => {
    setOverrides((cur) => (Object.keys(cur).length === 0 ? cur : NO_OVERRIDES));
  }, []);
  return {
    active,
    activeTool,
    draft,
    overrides,
    setActive,
    setActiveTool,
    setDraft,
    setOverrides,
    clearOverrides,
  };
}

function useMotionModeLifecycle(
  deps: MotionModeSessionDeps,
  s: ToolState,
  feature: MotionModeFeatureModule | null,
  ensureLoaded: () => Promise<MotionModeFeatureModule>,
  timeCursor: TimeCursorStore,
  openTool: (tool: MotionToolId) => void,
  partsCount: number,
) {
  const autoOpenJoint = useRef(false);
  const { runtime } = deps;
  const { active, activeTool, setActive, setActiveTool, setDraft, setOverrides } = s;

  const exit = useCallback(() => {
    timeCursor.pause();
    setActive(false);
    setActiveTool(null);
    setDraft(null);
    setOverrides(NO_OVERRIDES);
  }, [setActive, setActiveTool, setDraft, setOverrides, timeCursor]);

  const enter = useCallback(async () => {
    if (!isFeatureEnabled('motionMode')) return;
    autoOpenJoint.current = (runtime.store.getDocument().motion?.joints.length ?? 0) === 0;
    setActive(true);
    await ensureLoaded();
  }, [ensureLoaded, runtime.store, setActive]);

  useEffect(() => {
    if (!active || !feature || activeTool !== null || !autoOpenJoint.current) return;
    autoOpenJoint.current = false;
    if (partsCount >= 2) openTool('joint');
  }, [active, activeTool, feature, openTool, partsCount]);

  useEffect(
    () =>
      runtime.modeHost.registerSlot({
        id: 'motion-session',
        modeId: 'motion',
        isActive: () => active,
        cancel: exit,
      }),
    [active, exit, runtime.modeHost],
  );

  return { exit, enter };
}

/** Enter, exit, tool switching, joint creation and posing for the Motion session. */
function useMotionToolHandlers(
  deps: MotionModeSessionDeps,
  s: ToolState,
  feature: MotionModeFeatureModule | null,
  ensureLoaded: () => Promise<MotionModeFeatureModule>,
  timeCursor: TimeCursorStore,
  partData: {
    readonly parts: readonly MotionPartOption[];
    readonly centers: Readonly<Record<NodeId, Vec3>>;
    readonly bounds: Readonly<Record<NodeId, PartBounds>>;
  },
) {
  const { runtime, doc, showToast } = deps;
  const { activeTool, draft, setActiveTool, setDraft, clearOverrides } = s;
  const { parts, centers, bounds } = partData;

  const openTool = useCallback(
    (tool: MotionToolId) => {
      if (!feature) return;
      clearOverrides();
      const next = activeTool === tool ? null : tool;
      let nextDraft = next === 'joint' ? feature.emptyJointDraft('revolute', parts, centers) : null;
      if (nextDraft && nextDraft.childId && bounds[nextDraft.childId]) {
        nextDraft = feature.applyJointPreset(nextDraft, 'custom', bounds[nextDraft.childId]);
      }
      setDraft(nextDraft);
      setActiveTool(next);
    },
    [activeTool, bounds, centers, clearOverrides, feature, parts, setActiveTool, setDraft],
  );

  const { exit, enter } = useMotionModeLifecycle(
    deps,
    s,
    feature,
    ensureLoaded,
    timeCursor,
    openTool,
    parts.length,
  );

  const createJoint = useCallback(() => {
    if (!feature || !draft || feature.draftProblem(draft) !== null) return;
    const name = feature.defaultJointName(draft.kind, doc.motion?.joints ?? []);
    const joint = feature.jointFromDraft(draft, runtime.nextId(), name);
    if (draft.autoKeys && joint.kind !== 'fixed') {
      const keys = feature.buildSwingCycleKeys(joint, doc.motion?.durationSec ?? 5);
      runtime.store.dispatchBatch(`Add ${joint.name} with keys`, [
        addMotionJointCommand(joint),
        ...keys.map((k) => setMotionKeyCommand(joint.id, k.t, k.value)),
      ]);
    } else {
      runtime.store.dispatch(addMotionJointCommand(joint));
    }
    setDraft(null);
    setActiveTool('pose');
    showToast(`Added ${joint.name}`);
  }, [
    doc.motion?.durationSec,
    doc.motion?.joints,
    draft,
    feature,
    runtime,
    setActiveTool,
    setDraft,
    showToast,
  ]);

  const closeTool = useCallback(() => {
    setActiveTool(null);
    setDraft(null);
    clearOverrides();
  }, [clearOverrides, setActiveTool, setDraft]);
  const pose = useCallback(
    (jointId: NodeId, value: number) => {
      s.setOverrides((cur) => ({ ...cur, [jointId]: value }));
    },
    [s],
  );
  return { exit, openTool, enter, createJoint, closeTool, pose };
}

function useMotionPartGeometry(
  doc: ProjectDocument,
  solids: readonly WorldSolidMesh[],
  active: boolean,
  activeTool: MotionToolId | null,
  feature: MotionModeFeatureModule | null,
) {
  const bounds = useMemo(
    () =>
      active && feature && activeTool === 'joint' ? feature.computePartBounds(doc, solids) : {},
    [active, activeTool, doc, feature, solids],
  );
  const centers = useMemo(() => {
    if (!active || !feature) return {};
    const out: Record<NodeId, Vec3> = {};
    for (const [id, b] of Object.entries(bounds)) out[id] = b.center;
    return Object.keys(out).length > 0 ? out : feature.computePartCenters(doc, solids);
  }, [active, bounds, doc, feature, solids]);
  return { bounds, centers };
}

function useMotionChromeRenderer(deps: {
  readonly s: ToolState;
  readonly motion: ProjectDocument['motion'];
  readonly parts: readonly MotionPartOption[];
  readonly bounds: Readonly<Record<NodeId, PartBounds>>;
  readonly centers: Readonly<Record<NodeId, Vec3>>;
  readonly timeCursor: TimeCursorStore;
  readonly h: ReturnType<typeof useMotionToolHandlers>;
  readonly edits: ReturnType<typeof useMotionEdits>;
  readonly feature: MotionModeFeatureModule | null;
  readonly onAutoRigBox: () => void;
}) {
  const { s, motion, parts, bounds, centers, timeCursor, h, edits, feature, onAutoRigBox } = deps;
  return useCallback(
    (): ReactNode =>
      s.active ? (
        <LazyMotionChrome
          activeTool={s.activeTool}
          motion={motion}
          parts={parts}
          centers={centers}
          bounds={bounds}
          draft={s.draft}
          timeCursor={timeCursor}
          poseOverrides={s.overrides}
          onChangeDraft={s.setDraft}
          onCreateJoint={h.createJoint}
          onCloseTool={h.closeTool}
          onPose={h.pose}
          onKey={edits.keyJoint}
          onRemoveKey={edits.removeKey}
          onDeleteJoint={edits.deleteJoint}
          onSwingKeys={(joint) => {
            edits.swingKeys(joint, feature);
          }}
          onAutoRigBox={onAutoRigBox}
          onSetDuration={edits.setDuration}
        />
      ) : null,
    [s, motion, parts, centers, bounds, timeCursor, h, edits, feature, onAutoRigBox],
  );
}

/**
 * Motion Mode (`Alt+7`): Joint, Pose, Keyframe, Playback and Joints on a left rail with a bottom
 * playback bar. Playback and posing are display-only (`TimeCursorStore` + `DisplayScene`); joints,
 * keys and the timeline length live in `document.motion` and are undoable. Part and Sketch always
 * show the canonical `t = 0` geometry.
 */
export function useMotionModeSession(deps: MotionModeSessionDeps) {
  const { doc, solids } = deps;
  const s = useMotionToolState();
  const { feature, ensureLoaded } = useMotionFeature();
  const draftJoint = useMemo<MotionJoint | null>(() => {
    if (!feature || !s.active || !s.draft || feature.draftProblem(s.draft) !== null) return null;
    return feature.jointFromDraft(s.draft, '__draft__', 'Draft');
  }, [feature, s.active, s.draft]);
  const [preview, setPreview] = useState<BoxPreviewState | null>(null);
  const { timeCursor, display } = useMotionDisplay(
    {
      doc,
      solids,
      active: s.active,
      draftJoint,
      overrides: s.overrides,
      previewMotion: preview?.motion ?? null,
    },
    s.clearOverrides,
  );
  const timeSecOf = useCallback(() => timeCursor.getState().timeSec, [timeCursor]);
  const edits = useMotionEdits(deps, timeSecOf, s.clearOverrides);
  const parts = useMemo(() => (feature ? feature.listMotionParts(doc) : []), [doc, feature]);
  const { bounds, centers } = useMotionPartGeometry(doc, solids, s.active, s.activeTool, feature);
  const h = useMotionToolHandlers(deps, s, feature, ensureLoaded, timeCursor, {
    parts,
    centers,
    bounds,
  });
  const boxPreview = useBoxMotionPreview({
    runtime: deps.runtime,
    doc,
    motionActive: s.active,
    preview,
    setPreview,
    timeCursor,
    ensureLoaded,
    enterMotionMode: h.enter,
    showToast: deps.showToast,
  });
  const keyframe = useCallback(() => {
    edits.keyAll(s.overrides);
  }, [edits, s.overrides]);
  const playing = useSyncExternalStore(timeCursor.subscribe, () => timeCursor.getState().playing);
  const railActions = useMotionRailActions(
    feature,
    { activeTool: s.activeTool, playing, jointCount: doc.motion?.joints.length ?? 0 },
    { openTool: h.openTool, keyframe, togglePlayback: timeCursor.togglePlay },
  );
  const renderChrome = useMotionChromeRenderer({
    s,
    motion: doc.motion,
    parts,
    bounds,
    centers,
    timeCursor,
    h,
    edits,
    feature,
    onAutoRigBox: () => {
      void boxPreview.autoRigBox();
    },
  });
  return {
    active: s.active,
    previewActive: boxPreview.previewActive,
    activeTool: s.activeTool,
    railActions,
    enter: h.enter,
    exit: h.exit,
    startBoxPreview: boxPreview.startBoxPreview,
    stopBoxPreview: boxPreview.stopBoxPreview,
    renderChrome,
    renderPreviewChrome: boxPreview.renderPreviewChrome,
    motionDisplay: isFeatureEnabled('motionMode') ? display : undefined,
  };
}

export type MotionModeSession = ReturnType<typeof useMotionModeSession>;
