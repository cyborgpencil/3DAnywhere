import {
  toWorkspaceJson,
  type BooleanFeature,
  type BridgeFeature,
  type CutFeature,
  type ExtrudeFeature,
  type Feature,
  type FilletFeature,
  type HoleFeature,
  type LinearPatternFeature,
  type NodeId,
  type RevolveFeature,
  type SplitFeature,
  type WorkspaceJson,
  type WorkspaceToolPanel,
} from '@3da/core';
import type { BooleanSession } from '../boolean/useBooleanSession';
import type { BridgeSession } from '../bridge/useBridgeSession';
import type { FilletSession } from '../fillet/useFilletSession';
import type { HoleSession } from '../hole/useHoleSession';
import type { ExtrudeSession } from '../model/useExtrudeSession';
import type { PatternSession } from '../pattern/usePatternSession';
import type { RevolveSession } from '../revolve/useRevolveSession';
import type { SolidExtraFeature } from '../solid-tools/solidToolsHelpers';
import { isSolidExtraFeature, type SolidToolsSession } from '../solid-tools/useSolidToolsSession';
import type { SplitSession } from '../split/useSplitSession';

/** The slice of each Part tool session the workspace needs (DESIGN.md §10, workspace section). */
export type ToolPanelSessions = {
  readonly extrude: Pick<
    ExtrudeSession,
    'draft' | 'editingFeatureId' | 'openExtrude' | 'updateDraft'
  >;
  readonly revolve: Pick<
    RevolveSession,
    'draft' | 'editingFeatureId' | 'openRevolve' | 'updateDraft'
  >;
  readonly hole: Pick<HoleSession, 'draft' | 'editingFeatureId' | 'openHole' | 'updateDraft'>;
  readonly fillet: Pick<FilletSession, 'draft' | 'editingFeatureId' | 'openFillet' | 'updateDraft'>;
  readonly bridge?: Pick<BridgeSession, 'draft' | 'openBridge' | 'updateDraft'> | undefined;
  readonly solidTools?:
    | Pick<
        SolidToolsSession,
        'draft' | 'editingFeatureId' | 'openTool' | 'openFeature' | 'patchDraft'
      >
    | undefined;
  readonly booleanSession: Pick<BooleanSession, 'open' | 'editingFeatureId' | 'openBoolean'>;
  readonly split: Pick<SplitSession, 'open' | 'editingFeatureId' | 'openSplit'>;
  readonly pattern?: Pick<PatternSession, 'open' | 'editingFeatureId' | 'openPattern'> | undefined;
};

/**
 * One Part tool panel the workspace can capture and reopen. A new tool adds one adapter to
 * `buildToolPanelAdapters`; nothing else in the workspace code knows the tool.
 */
export type ToolPanelAdapter = {
  /** Panel ids this adapter owns (`fillet` and `chamfer` share one session). */
  readonly tools: readonly string[];
  /** The open panel and its values, or null when this tool has none open. */
  readonly capture: () => WorkspaceToolPanel | null;
  /** Step 1 of a restore: reopens the tool on its feature. False when the feature does not fit. */
  readonly reopen: (
    tool: string,
    feature: Feature | undefined,
    panel?: WorkspaceToolPanel,
  ) => boolean;
  /** Step 2: puts the saved values back. True when done, false while the tool is still opening. */
  readonly applyDraft: (panel: WorkspaceToolPanel) => boolean;
};

const BLOCKED_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

function sameShape(saved: WorkspaceJson, current: unknown): boolean {
  if (current === undefined || current === null) return true;
  if (Array.isArray(current)) return Array.isArray(saved);
  if (typeof current === 'object') {
    return typeof saved === 'object' && saved !== null && !Array.isArray(saved);
  }
  return typeof saved === typeof current;
}

/**
 * The saved draft as a patch for `updateDraft`. A key whose saved value has another type than the
 * freshly opened draft's value is dropped, as is any prototype key, so a damaged or hostile file
 * can only change fields the tool already has.
 */
export function restoreDraft<D extends object>(
  saved: WorkspaceJson,
  current: D,
  omitKeys?: ReadonlySet<string>,
): Partial<D> {
  if (typeof saved !== 'object' || saved === null || Array.isArray(saved)) return {};
  const patch: Record<string, WorkspaceJson> = {};
  const fields = new Map<string, unknown>(Object.entries(current));
  for (const [key, value] of Object.entries(saved)) {
    if (BLOCKED_KEYS.has(key) || omitKeys?.has(key) || !sameShape(value, fields.get(key))) {
      continue;
    }
    patch[key] = value;
  }
  // The patch holds only JSON values accepted above; `Partial<D>` is the shape `updateDraft` takes.
  return patch as Partial<D>;
}

type DraftSession<D extends object> = {
  readonly draft: D | null;
  readonly editingFeatureId: NodeId | null;
  readonly updateDraft: (patch: Partial<D>) => void;
};

export function draftAdapter<D extends object, F extends Feature>(config: {
  readonly tools: readonly string[];
  readonly toolOf: (draft: D) => string;
  readonly session: DraftSession<D>;
  readonly isFeature: (feature: Feature) => feature is F;
  readonly open: (tool: string, feature: F | undefined) => void;
}): ToolPanelAdapter {
  const { session } = config;
  return {
    tools: config.tools,
    capture: () => {
      const draft = session.draft;
      if (draft === null) return null;
      return {
        tool: config.toolOf(draft),
        draft: toWorkspaceJson(draft),
        editingFeatureId: session.editingFeatureId,
      };
    },
    reopen: (tool, feature) => {
      if (feature !== undefined && !config.isFeature(feature)) return false;
      config.open(tool, feature);
      return true;
    },
    applyDraft: (panel) => {
      const draft = session.draft;
      if (typeof panel.draft !== 'object' || panel.draft === null) return true;
      if (draft === null) return false;
      session.updateDraft(restoreDraft(panel.draft, draft));
      return true;
    },
  };
}

export function openAdapter<F extends Feature>(config: {
  readonly tool: string;
  readonly session: {
    readonly open: boolean;
    readonly editingFeatureId: NodeId | null | undefined;
  };
  readonly isFeature: (feature: Feature) => feature is F;
  readonly open: (feature: F | undefined) => void;
}): ToolPanelAdapter {
  return {
    tools: [config.tool],
    capture: () =>
      config.session.open
        ? {
            tool: config.tool,
            draft: null,
            editingFeatureId: config.session.editingFeatureId ?? null,
          }
        : null,
    reopen: (_tool, feature) => {
      if (feature !== undefined && !config.isFeature(feature)) return false;
      config.open(feature);
      return true;
    },
    applyDraft: () => true,
  };
}

const isExtrudeOrCut = (feature: Feature): feature is ExtrudeFeature | CutFeature =>
  feature.kind === 'extrude' || feature.kind === 'cut';
const isRevolve = (feature: Feature): feature is RevolveFeature => feature.kind === 'revolve';
const isHole = (feature: Feature): feature is HoleFeature => feature.kind === 'hole';
const isFillet = (feature: Feature): feature is FilletFeature => feature.kind === 'fillet';
const isBoolean = (feature: Feature): feature is BooleanFeature => feature.kind === 'boolean';
const isSplit = (feature: Feature): feature is SplitFeature => feature.kind === 'split';
const isPattern = (feature: Feature): feature is LinearPatternFeature =>
  feature.kind === 'linear-pattern';
const isBridge = (feature: Feature): feature is BridgeFeature => feature.kind === 'bridge';

const SOLID_TOOLS_NAMES: readonly SolidExtraFeature['kind'][] = [
  'shell',
  'draft',
  'sweep',
  'loft',
  'circular-pattern',
  'mirror-body',
  'direct-edit',
];

function solidToolsAdapter(
  solidTools: NonNullable<ToolPanelSessions['solidTools']>,
): ToolPanelAdapter {
  return {
    tools: SOLID_TOOLS_NAMES,
    capture: () => {
      const draft = solidTools.draft;
      if (!draft) return null;
      return {
        tool: draft.kind,
        draft: toWorkspaceJson(draft.data),
        editingFeatureId: draft.data.editingFeatureId ?? solidTools.editingFeatureId,
      };
    },
    reopen: (tool, feature) => {
      if (feature !== undefined) {
        if (!isSolidExtraFeature(feature)) return false;
        solidTools.openFeature(feature);
        return true;
      }
      if (!SOLID_TOOLS_NAMES.includes(tool as SolidExtraFeature['kind'])) return false;
      solidTools.openTool(tool as SolidExtraFeature['kind']);
      return true;
    },
    applyDraft: (panel) => {
      const current = solidTools.draft;
      if (typeof panel.draft !== 'object' || panel.draft === null) return true;
      if (!current || current.kind !== panel.tool) return false;
      solidTools.patchDraft(restoreDraft(panel.draft, current.data, new Set(['editingFeatureId'])));
      return true;
    },
  };
}

function bridgePanelAdapter(bridge: NonNullable<ToolPanelSessions['bridge']>): ToolPanelAdapter {
  return draftAdapter({
    tools: ['bridge'],
    toolOf: () => 'bridge',
    session: {
      get draft() {
        return bridge.draft;
      },
      get editingFeatureId() {
        return bridge.draft?.editingFeatureId ?? null;
      },
      updateDraft: (patch) => {
        bridge.updateDraft(patch);
      },
    },
    isFeature: isBridge,
    open: (_tool, feature) => {
      bridge.openBridge(feature);
    },
  });
}

/** The adapters for every Part tool panel, in the order they are checked. */
export function buildToolPanelAdapters(sessions: ToolPanelSessions): readonly ToolPanelAdapter[] {
  return [
    draftAdapter({
      tools: ['extrude'],
      toolOf: () => 'extrude',
      session: sessions.extrude,
      isFeature: isExtrudeOrCut,
      open: (_tool, feature) => {
        sessions.extrude.openExtrude(feature);
      },
    }),
    draftAdapter({
      tools: ['revolve'],
      toolOf: () => 'revolve',
      session: sessions.revolve,
      isFeature: isRevolve,
      open: (_tool, feature) => {
        sessions.revolve.openRevolve(feature);
      },
    }),
    draftAdapter({
      tools: ['hole'],
      toolOf: () => 'hole',
      session: sessions.hole,
      isFeature: isHole,
      open: (_tool, feature) => {
        sessions.hole.openHole(feature);
      },
    }),
    draftAdapter({
      tools: ['fillet', 'chamfer'],
      toolOf: (draft) => (draft.mode === 'chamfer' ? 'chamfer' : 'fillet'),
      session: sessions.fillet,
      isFeature: isFillet,
      open: (tool, feature) => {
        sessions.fillet.openFillet(tool === 'chamfer' ? 'chamfer' : 'fillet', feature);
      },
    }),
    openAdapter({
      tool: 'boolean',
      session: sessions.booleanSession,
      isFeature: isBoolean,
      open: (feature) => {
        sessions.booleanSession.openBoolean(feature);
      },
    }),
    openAdapter({
      tool: 'split',
      session: sessions.split,
      isFeature: isSplit,
      open: (feature) => {
        sessions.split.openSplit(feature);
      },
    }),
    ...(sessions.bridge ? [bridgePanelAdapter(sessions.bridge)] : []),
    ...(sessions.solidTools ? [solidToolsAdapter(sessions.solidTools)] : []),
    ...(sessions.pattern
      ? [
          openAdapter({
            tool: 'pattern',
            session: sessions.pattern,
            isFeature: isPattern,
            open: (feature) => {
              sessions.pattern?.openPattern(feature);
            },
          }),
        ]
      : []),
  ];
}

/** The open Part tool panel and its values, or null when none is open. */
export function captureToolPanel(adapters: readonly ToolPanelAdapter[]): WorkspaceToolPanel | null {
  for (const adapter of adapters) {
    const panel = adapter.capture();
    if (panel !== null) return panel;
  }
  return null;
}

/** True when an adapter owns this tool id (tools without one reopen as Select, G6). */
export function hasToolPanelAdapter(adapters: readonly ToolPanelAdapter[], tool: string): boolean {
  return adapters.some((item) => item.tools.includes(tool));
}

/**
 * Step 1 of a restore: reopens the tool (on its feature when the panel was re-editing one).
 * Returns false when the tool is unknown or its feature is gone.
 */
export function reopenToolPanel(
  adapters: readonly ToolPanelAdapter[],
  panel: WorkspaceToolPanel,
  features: readonly Feature[],
): boolean {
  const feature =
    panel.editingFeatureId !== null
      ? features.find((item) => item.id === panel.editingFeatureId)
      : undefined;
  if (panel.editingFeatureId !== null && feature === undefined) return false;
  const adapter = adapters.find((item) => item.tools.includes(panel.tool));
  return adapter !== undefined && adapter.reopen(panel.tool, feature, panel);
}

/**
 * Step 2, once the reopened tool has its draft: puts the saved values back. Returns true when
 * done (or nothing to do), false while the tool is still opening (lazy tools load first).
 */
export function applyToolPanelDraft(
  adapters: readonly ToolPanelAdapter[],
  panel: WorkspaceToolPanel,
): boolean {
  const adapter = adapters.find((item) => item.tools.includes(panel.tool));
  return adapter === undefined ? true : adapter.applyDraft(panel);
}
