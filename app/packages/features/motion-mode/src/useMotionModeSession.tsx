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
  removeMotionJointCommand,
  removeMotionKeyCommand,
  setMotionDurationCommand,
  setMotionKeyCommand,
  type Command,
  type FeatureHostContext,
  type MotionJoint,
  type MotionProjectData,
  type NodeId,
  type ProjectDocument,
  type TimeCursorStore,
  type Vec3,
  type WorldSolidMesh,
} from '@3da/core';
import type { LeftRailPartAction } from '@3da/ui';
import type * as MotionModeApi from './index';
import type {
  MotionJointDraft,
  MotionPartBounds,
  MotionPartOption,
  MotionToolId,
} from './motionFormat';

export type MotionModeFeatureApi = Pick<
  typeof MotionModeApi,
  | 'applyJointPreset'
  | 'buildMotionModeRailActions'
  | 'buildSwingCycleKeys'
  | 'defaultJointName'
  | 'draftProblem'
  | 'emptyJointDraft'
  | 'jointFromDraft'
  | 'listMotionParts'
> & {
  readonly computePartBounds: (
    doc: ProjectDocument,
    solids: readonly WorldSolidMesh[],
  ) => Readonly<Record<NodeId, MotionPartBounds>>;
  readonly computePartCenters: (
    doc: ProjectDocument,
    solids: readonly WorldSolidMesh[],
  ) => Readonly<Record<NodeId, Vec3>>;
};

export type MotionChromeRenderProps = {
  readonly activeTool: MotionToolId | null;
  readonly motion: MotionProjectData | undefined;
  readonly parts: readonly MotionPartOption[];
  readonly centers: Readonly<Record<NodeId, Vec3>>;
  readonly bounds: Readonly<Record<NodeId, MotionPartBounds>>;
  readonly draft: MotionJointDraft | null;
  readonly timeCursor: TimeCursorStore;
  readonly poseOverrides: Readonly<Record<NodeId, number>>;
  readonly onChangeDraft: (draft: MotionJointDraft) => void;
  readonly onCreateJoint: () => void;
  readonly onCloseTool: () => void;
  readonly onPose: (jointId: NodeId, value: number) => void;
  readonly onKey: (jointId: NodeId, value: number) => void;
  readonly onRemoveKey: (jointId: NodeId) => void;
  readonly onDeleteJoint: (jointId: NodeId) => void;
  readonly onSwingKeys: (joint: MotionJoint) => void;
  readonly onAutoRigBox: () => void;
  readonly onSetDuration: (durationSec: number) => void;
};

export type MotionBoxPreviewState = {
  readonly title: string;
  readonly motion: MotionProjectData;
};

export type MotionBoxPreviewSlice = {
  readonly previewActive: boolean;
  readonly autoRigBox: () => Promise<void>;
  readonly startBoxPreview: (motion: MotionProjectData, title: string) => Promise<void>;
  readonly stopBoxPreview: () => void;
  readonly renderPreviewChrome: () => ReactNode;
};

type PoseOverrides = Readonly<Record<NodeId, number>>;
const NO_OVERRIDES: PoseOverrides = {};

/** Feature-owned Motion Mode state hook (call before `useMotionDisplay` / `useBoxMotionPreview`). */
export function useMotionSessionState(deps: {
  readonly doc: ProjectDocument;
  readonly solids: readonly WorldSolidMesh[];
  readonly loadFeature: () => Promise<MotionModeFeatureApi>;
}) {
  const { doc, solids, loadFeature } = deps;
  const [active, setActive] = useState(false);
  const [activeTool, setActiveTool] = useState<MotionToolId | null>(null);
  const [draft, setDraft] = useState<MotionJointDraft | null>(null);
  const [overrides, setOverrides] = useState<PoseOverrides>(NO_OVERRIDES);
  const [preview, setPreview] = useState<MotionBoxPreviewState | null>(null);
  const [feature, setFeature] = useState<MotionModeFeatureApi | null>(null);

  const ensureLoaded = useCallback(async () => {
    if (feature) return feature;
    const loaded = await loadFeature();
    setFeature(loaded);
    return loaded;
  }, [feature, loadFeature]);

  const clearOverrides = useCallback(() => {
    setOverrides((cur) => (Object.keys(cur).length === 0 ? cur : NO_OVERRIDES));
  }, []);

  const draftJoint = useMemo<MotionJoint | null>(() => {
    if (!feature || !active || !draft || feature.draftProblem(draft) !== null) return null;
    return feature.jointFromDraft(draft, '__draft__', 'Draft');
  }, [active, draft, feature]);

  const parts = useMemo(() => (feature ? feature.listMotionParts(doc) : []), [doc, feature]);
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

  return {
    active,
    setActive,
    activeTool,
    setActiveTool,
    draft,
    setDraft,
    overrides,
    setOverrides,
    clearOverrides,
    preview,
    setPreview,
    feature,
    ensureLoaded,
    draftJoint,
    parts,
    bounds,
    centers,
  };
}

export type MotionSessionState = ReturnType<typeof useMotionSessionState>;

function useMotionEdits(
  host: FeatureHostContext,
  doc: ProjectDocument,
  timeSecOf: () => number,
  clear: () => void,
) {
  const keyJoint = useCallback(
    (jointId: NodeId, value: number) => {
      host.document.store.dispatch(setMotionKeyCommand(jointId, timeSecOf(), value));
      clear();
    },
    [clear, host.document.store, timeSecOf],
  );
  const removeKey = useCallback(
    (jointId: NodeId) => {
      host.document.store.dispatch(removeMotionKeyCommand(jointId, timeSecOf()));
    },
    [host.document.store, timeSecOf],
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
      host.document.store.dispatchBatch('Key joints', commands);
      clear();
      host.toast.show(`Keyed ${String(commands.length)} joint${commands.length === 1 ? '' : 's'}`);
    },
    [clear, doc.motion, host.document.store, host.toast, timeSecOf],
  );
  const deleteJoint = useCallback(
    (jointId: NodeId) => {
      host.document.store.dispatch(removeMotionJointCommand(jointId));
    },
    [host.document.store],
  );
  const setDuration = useCallback(
    (durationSec: number) => {
      host.document.store.dispatch(setMotionDurationCommand(durationSec));
    },
    [host.document.store],
  );
  const swingKeys = useCallback(
    (joint: MotionJoint, feature: MotionModeFeatureApi | null) => {
      if (!feature || joint.kind === 'fixed') return;
      const keys = feature.buildSwingCycleKeys(joint, doc.motion?.durationSec ?? 5);
      host.document.store.dispatchBatch(
        `Swing keys (${joint.name})`,
        keys.map((k) => setMotionKeyCommand(joint.id, k.t, k.value)),
      );
      clear();
      host.toast.show(`Added open & close swing keys for ${joint.name}`);
    },
    [clear, doc.motion?.durationSec, host.document.store, host.toast],
  );
  return { keyJoint, removeKey, keyAll, deleteJoint, setDuration, swingKeys };
}

function useMotionModeLifecycle(
  host: FeatureHostContext,
  s: MotionSessionState,
  timeCursor: TimeCursorStore,
  openTool: (tool: MotionToolId) => void,
) {
  const autoOpenJoint = useRef(false);
  const {
    active,
    activeTool,
    feature,
    ensureLoaded,
    parts,
    setActive,
    setActiveTool,
    setDraft,
    setOverrides,
  } = s;

  const exit = useCallback(() => {
    timeCursor.pause();
    setActive(false);
    setActiveTool(null);
    setDraft(null);
    setOverrides(NO_OVERRIDES);
  }, [setActive, setActiveTool, setDraft, setOverrides, timeCursor]);

  const enter = useCallback(async () => {
    autoOpenJoint.current = (host.document.getDocument().motion?.joints.length ?? 0) === 0;
    setActive(true);
    await ensureLoaded();
  }, [ensureLoaded, host.document, setActive]);

  useEffect(() => {
    if (!active || !feature || activeTool !== null || !autoOpenJoint.current) return;
    autoOpenJoint.current = false;
    if (parts.length >= 2) openTool('joint');
  }, [active, activeTool, feature, openTool, parts.length]);

  useEffect(
    () =>
      host.modeHost.registerSlot({
        id: 'motion-session',
        modeId: 'motion',
        isActive: () => active,
        cancel: exit,
      }),
    [active, exit, host.modeHost],
  );

  return { exit, enter };
}

function useMotionToolHandlers(
  host: FeatureHostContext,
  doc: ProjectDocument,
  s: MotionSessionState,
  timeCursor: TimeCursorStore,
) {
  const {
    activeTool,
    draft,
    feature,
    parts,
    centers,
    bounds,
    setActiveTool,
    setDraft,
    setOverrides,
    clearOverrides,
  } = s;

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

  const { exit, enter } = useMotionModeLifecycle(host, s, timeCursor, openTool);

  const createJoint = useCallback(() => {
    if (!feature || !draft || feature.draftProblem(draft) !== null) return;
    const name = feature.defaultJointName(draft.kind, doc.motion?.joints ?? []);
    const joint = feature.jointFromDraft(draft, host.document.nextId(), name);
    if (draft.autoKeys && joint.kind !== 'fixed') {
      const keys = feature.buildSwingCycleKeys(joint, doc.motion?.durationSec ?? 5);
      host.document.store.dispatchBatch(`Add ${joint.name} with keys`, [
        addMotionJointCommand(joint),
        ...keys.map((k) => setMotionKeyCommand(joint.id, k.t, k.value)),
      ]);
    } else {
      host.document.store.dispatch(addMotionJointCommand(joint));
    }
    setDraft(null);
    setActiveTool('pose');
    host.toast.show(`Added ${joint.name}`);
  }, [doc.motion?.durationSec, doc.motion?.joints, draft, feature, host, setActiveTool, setDraft]);

  const closeTool = useCallback(() => {
    setActiveTool(null);
    setDraft(null);
    clearOverrides();
  }, [clearOverrides, setActiveTool, setDraft]);

  const pose = useCallback(
    (jointId: NodeId, value: number) => {
      setOverrides((cur) => ({ ...cur, [jointId]: value }));
    },
    [setOverrides],
  );

  return { exit, openTool, enter, createJoint, closeTool, pose };
}

export type MotionFeatureSessionDeps<TDisplay> = {
  readonly host: FeatureHostContext;
  readonly doc: ProjectDocument;
  readonly state: MotionSessionState;
  readonly timeCursor: TimeCursorStore;
  readonly display: TDisplay;
  readonly boxPreview: MotionBoxPreviewSlice;
  readonly renderChrome: (props: MotionChromeRenderProps) => ReactNode;
};

function useMotionRailAndChrome<TDisplay>(deps: {
  readonly doc: ProjectDocument;
  readonly s: MotionSessionState;
  readonly timeCursor: TimeCursorStore;
  readonly boxPreview: MotionBoxPreviewSlice;
  readonly renderChromeEl: MotionFeatureSessionDeps<TDisplay>['renderChrome'];
  readonly playing: boolean;
  readonly keyframe: () => void;
  readonly h: ReturnType<typeof useMotionToolHandlers>;
  readonly edits: ReturnType<typeof useMotionEdits>;
}) {
  const { doc, s, timeCursor, boxPreview, renderChromeEl, playing, keyframe, h, edits } = deps;
  const railActions = useMemo<readonly LeftRailPartAction[]>(
    () =>
      s.feature
        ? s.feature.buildMotionModeRailActions({
            activeTool: s.activeTool,
            playing,
            jointCount: doc.motion?.joints.length ?? 0,
            onOpenJoint: () => {
              h.openTool('joint');
            },
            onOpenPose: () => {
              h.openTool('pose');
            },
            onKeyframe: keyframe,
            onTogglePlayback: timeCursor.togglePlay,
            onOpenJoints: () => {
              h.openTool('joints');
            },
          })
        : [],
    [
      doc.motion?.joints.length,
      h,
      keyframe,
      playing,
      s.activeTool,
      s.feature,
      timeCursor.togglePlay,
    ],
  );
  const renderChrome = useCallback(
    (): ReactNode =>
      s.active
        ? renderChromeEl({
            activeTool: s.activeTool,
            motion: doc.motion,
            parts: s.parts,
            centers: s.centers,
            bounds: s.bounds,
            draft: s.draft,
            timeCursor,
            poseOverrides: s.overrides,
            onChangeDraft: s.setDraft,
            onCreateJoint: h.createJoint,
            onCloseTool: h.closeTool,
            onPose: h.pose,
            onKey: edits.keyJoint,
            onRemoveKey: edits.removeKey,
            onDeleteJoint: edits.deleteJoint,
            onSwingKeys: (joint) => {
              edits.swingKeys(joint, s.feature);
            },
            onAutoRigBox: () => {
              void boxPreview.autoRigBox();
            },
            onSetDuration: edits.setDuration,
          })
        : null,
    [boxPreview, doc.motion, edits, h, renderChromeEl, s, timeCursor],
  );
  return { railActions, renderChrome };
}

/** Feature-owned Motion Mode (`Alt+7`) session hook using `FeatureHostContext`. */
export function useMotionModeSession<TDisplay>(deps: MotionFeatureSessionDeps<TDisplay>) {
  const {
    host,
    doc,
    state: s,
    timeCursor,
    display,
    boxPreview,
    renderChrome: renderChromeEl,
  } = deps;
  const timeSecOf = useCallback(() => timeCursor.getState().timeSec, [timeCursor]);
  const edits = useMotionEdits(host, doc, timeSecOf, s.clearOverrides);
  const h = useMotionToolHandlers(host, doc, s, timeCursor);
  const keyframe = useCallback(() => {
    edits.keyAll(s.overrides);
  }, [edits, s.overrides]);
  const playing = useSyncExternalStore(timeCursor.subscribe, () => timeCursor.getState().playing);
  const { railActions, renderChrome } = useMotionRailAndChrome({
    doc,
    s,
    timeCursor,
    boxPreview,
    renderChromeEl,
    playing,
    keyframe,
    h,
    edits,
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
    motionDisplay: display,
  };
}
