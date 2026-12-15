import type { IdGenerator } from '../document/ids';
import type { ProjectDocument } from '../document/types';
import type { WorkspaceJson } from '../document/workspace';
import type { DocumentStore } from '../store/documentStore';
import type { ToolManager } from '../tools/manager';
import type { ModeId, ModeSessionSlot } from '../tools/modes';
import type { KernelJobsPort } from './kernelPort';
import type { PickingPort } from './pickingPort';
import type { ViewportPort } from './viewportPort';

export type FeatureToastTone = 'success' | 'warn';

export type FeatureToastPort = {
  readonly show: (text: string, tone?: FeatureToastTone) => void;
  readonly clear: () => void;
};

export type FeatureDocumentPort = {
  readonly store: DocumentStore;
  readonly getDocument: () => ProjectDocument;
  readonly nextId: IdGenerator;
  readonly toolManager: ToolManager;
};

export type FeatureModeHostPort = {
  readonly registerSlot: (slot: ModeSessionSlot) => () => void;
  readonly cancelActive: (exceptModeId?: ModeId) => void;
  readonly getModeState: (modeId: ModeId) => WorkspaceJson | undefined;
  readonly setModeState: (modeId: ModeId, state: WorkspaceJson | undefined) => void;
};

/** Composite host context passed to feature-owned session hooks. */
export type FeatureHostContext = {
  readonly document: FeatureDocumentPort;
  readonly viewport: ViewportPort;
  readonly picking: PickingPort;
  readonly kernel: KernelJobsPort;
  readonly modeHost: FeatureModeHostPort;
  readonly toast: FeatureToastPort;
};
