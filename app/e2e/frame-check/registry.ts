import type { Page } from '@playwright/test';
import type { HarnessClient, InputDriver } from '../drivers/index.ts';
import { runDesk01Scenario, runSpb07GridScenario } from './scenarios/desktop.ts';
import {
  runBridge02PickNodesScenario,
  runBridge03PreviewPanelScenario,
} from './scenarios/bridge.ts';
import {
  runCmd01SearchScenario,
  runCmd02SearchDisabledScenario,
} from './scenarios/commandSearch.ts';
import {
  runErr01RebuildFailedScenario,
  runErr02KernelCrashScenario,
  runErr03StorageFullScenario,
  runErr04CorruptFileScenario,
  runErr05DiagnosticsShareScenario,
} from './scenarios/errors.ts';
import {
  runDesktopExtras02Scenario,
  runDesktopExtras03Scenario,
  runFeatureAudit01Scenario,
  runSvg02Scenario,
  runSvgWider01Scenario,
  runSvgWider02Scenario,
  runSvgWider03Scenario,
} from './scenarios/menusAndSvg.ts';
import { runMotion05ModeDesktopScenario } from './scenarios/motionMode.ts';
import {
  runCamV125dScenario,
  runCamV1PostExportScenario,
  runCamV1ToolLibraryScenario,
} from './scenarios/camV1.ts';
import {
  runCamV201HeightmapSimScenario,
  runCamV202RoughReliefScenario,
  runCamV203AdaptiveRestChamferScenario,
} from './scenarios/camV2.ts';
import { runOffset03Scenario, runOffset04Scenario } from './scenarios/offset.ts';
import {
  runProj03ListDesktopScenario,
  runProj04NewDesktopScenario,
  runProj05DeleteDesktopScenario,
} from './scenarios/projectScreen.ts';
import {
  runExtrude01Scenario,
  runExtrude02Scenario,
  runProjectFiles01Scenario,
  runProjectFiles02Scenario,
  runSelection01Scenario,
  runSelection02Scenario,
  runTimeline01Scenario,
} from './scenarios/projectTimeline.ts';
import {
  runSet01MenuScenario,
  runSet02StorageDiagnosticsScenario,
  runSet03AboutAndUpdateScenario,
} from './scenarios/settings.ts';
import { runSketchTools04OffsetScenario } from './scenarios/sketchTools.ts';
import { runSvgMode01Scenario, runSvgMode04TraceScenario } from './scenarios/svgMode.ts';
import {
  runScan01OverviewScenario,
  runScan02CropCleanScenario,
  runScan03DecimateReconstructScenario,
  runScan04SliceToSketchScenario,
} from './scenarios/scanMode.ts';
import {
  runMeshMode01Scenario,
  runMeshMode05Scenario,
  runMeshMode06Scenario,
  runMeshMode08Scenario,
} from './scenarios/meshMode.ts';
import {
  runCamV301WaterlinePencilScenario,
  runCamV3024AxisRotaryScenario,
  runCamV303ProbeSendScenario,
} from './scenarios/camV3.ts';
import {
  runCamLaserD101GenerateScenario,
  runCamLaserD102SimulateScenario,
  runCamLaserD103ConnectScenario,
} from './scenarios/camLaserD1.ts';
import {
  runCamV401ConnectFilesScenario,
  runCamV402JogSpindleScenario,
  runCamV403ProbeSettingsScenario,
} from './scenarios/camV4Connect.ts';
import {
  runMoveGizmo01DragAxisSnapScenario,
  runMoveGizmo02PlaneNumericScenario,
  runSpb06MoveWidgetScenario,
  runViewCube01RotateLockScenario,
  runViewSync01PerspScenario,
  runViewSync02OrthoScenario,
  runViewSync03CubeDragScenario,
  runViewport02AfterScenario,
} from './scenarios/view3d.ts';

export type FrameScenarioContext = {
  readonly page: Page;
  readonly harness: HarnessClient;
  readonly driver: InputDriver;
};

export type FrameScenarioEntry = {
  readonly id: string;
  readonly aliases: readonly string[];
  readonly htmlRelPath: string;
  readonly is3d: boolean;
  readonly smoke?: boolean | undefined;
  readonly run: (ctx: FrameScenarioContext) => Promise<void>;
};

export const FRAME_SCENARIOS: readonly FrameScenarioEntry[] = [
  {
    id: 'desk-01-sketch-main',
    aliases: ['desk-01', 'desktop/mockups/desk-01-sketch-main.html'],
    htmlRelPath: 'desktop/mockups/desk-01-sketch-main.html',
    is3d: false,
    smoke: true,
    run: runDesk01Scenario,
  },
  {
    id: 'spb-07-locked-view-grid-and-settings',
    aliases: [
      'spb-07',
      'grid-visible',
      'sketch-part-batch/mockups/spb-07-locked-view-grid-and-settings.html',
    ],
    htmlRelPath: 'sketch-part-batch/mockups/spb-07-locked-view-grid-and-settings.html',
    is3d: false,
    smoke: true,
    run: runSpb07GridScenario,
  },
  {
    id: 'proj-03-list-desktop',
    aliases: ['proj-03', 'project-screen/mockups/proj-03-list-desktop.html'],
    htmlRelPath: 'project-screen/mockups/proj-03-list-desktop.html',
    is3d: false,
    run: runProj03ListDesktopScenario,
  },
  {
    id: 'proj-04-new-desktop',
    aliases: ['proj-04', 'project-screen/mockups/proj-04-new-desktop.html'],
    htmlRelPath: 'project-screen/mockups/proj-04-new-desktop.html',
    is3d: false,
    run: runProj04NewDesktopScenario,
  },
  {
    id: 'proj-05-delete-desktop',
    aliases: ['proj-05', 'project-screen/mockups/proj-05-delete-desktop.html'],
    htmlRelPath: 'project-screen/mockups/proj-05-delete-desktop.html',
    is3d: false,
    run: runProj05DeleteDesktopScenario,
  },
  {
    id: 'offset-03-linked-after-change',
    aliases: ['offset-03', 'offset-tool/mockups/offset-03-linked-after-change.html'],
    htmlRelPath: 'offset-tool/mockups/offset-03-linked-after-change.html',
    is3d: false,
    smoke: true,
    run: runOffset03Scenario,
  },
  {
    id: 'offset-04-fixed-copy-warning',
    aliases: ['offset-04', 'offset-tool/mockups/offset-04-fixed-copy-warning.html'],
    htmlRelPath: 'offset-tool/mockups/offset-04-fixed-copy-warning.html',
    is3d: false,
    smoke: true,
    run: runOffset04Scenario,
  },
  {
    id: 'sketch-tools-04-offset',
    aliases: ['sketch-tools-04', 'sketch-tools/mockups/sketch-tools-04-offset.html'],
    htmlRelPath: 'sketch-tools/mockups/sketch-tools-04-offset.html',
    is3d: false,
    run: runSketchTools04OffsetScenario,
  },
  {
    id: 'project-files-01-files-menu',
    aliases: ['project-files-01', 'project-files/mockups/project-files-01-files-menu.html'],
    htmlRelPath: 'project-files/mockups/project-files-01-files-menu.html',
    is3d: false,
    run: runProjectFiles01Scenario,
  },
  {
    id: 'project-files-02-restore-and-import-rejected',
    aliases: [
      'project-files-02',
      'project-files/mockups/project-files-02-restore-and-import-rejected.html',
    ],
    htmlRelPath: 'project-files/mockups/project-files-02-restore-and-import-rejected.html',
    is3d: false,
    run: runProjectFiles02Scenario,
  },
  {
    id: 'timeline-01-rollback-suppress-menu',
    aliases: ['timeline-01', 'timeline/mockups/timeline-01-rollback-suppress-menu.html'],
    htmlRelPath: 'timeline/mockups/timeline-01-rollback-suppress-menu.html',
    is3d: true,
    run: runTimeline01Scenario,
  },
  {
    id: 'selection-01-face-filter-hover',
    aliases: ['selection-01', 'selection/mockups/selection-01-face-filter-hover.html'],
    htmlRelPath: 'selection/mockups/selection-01-face-filter-hover.html',
    is3d: true,
    run: runSelection01Scenario,
  },
  {
    id: 'selection-02-window-box',
    aliases: ['selection-02', 'selection/mockups/selection-02-window-box.html'],
    htmlRelPath: 'selection/mockups/selection-02-window-box.html',
    is3d: false,
    run: runSelection02Scenario,
  },
  {
    id: 'extrude-01-closed-profile',
    aliases: ['extrude-01', 'extrude/mockups/extrude-01-closed-profile.html'],
    htmlRelPath: 'extrude/mockups/extrude-01-closed-profile.html',
    is3d: true,
    run: runExtrude01Scenario,
  },
  {
    id: 'extrude-02-open-sketch-thickness',
    aliases: ['extrude-02', 'extrude/mockups/extrude-02-open-sketch-thickness.html'],
    htmlRelPath: 'extrude/mockups/extrude-02-open-sketch-thickness.html',
    is3d: true,
    run: runExtrude02Scenario,
  },
  {
    id: 'desktop-extras-02-box-select-hover-status',
    aliases: [
      'desktop-extras-02',
      'desktop-extras/mockups/desktop-extras-02-box-select-hover-status.html',
    ],
    htmlRelPath: 'desktop-extras/mockups/desktop-extras-02-box-select-hover-status.html',
    is3d: false,
    run: runDesktopExtras02Scenario,
  },
  {
    id: 'desktop-extras-03-selection-context-menu',
    aliases: [
      'desktop-extras-03',
      'desktop-extras/mockups/desktop-extras-03-selection-context-menu.html',
    ],
    htmlRelPath: 'desktop-extras/mockups/desktop-extras-03-selection-context-menu.html',
    is3d: false,
    run: runDesktopExtras03Scenario,
  },
  {
    id: 'feature-audit-01-measure-construct',
    aliases: ['feature-audit-01', 'feature-audit/mockups/feature-audit-01-measure-construct.html'],
    htmlRelPath: 'feature-audit/mockups/feature-audit-01-measure-construct.html',
    is3d: false,
    run: runFeatureAudit01Scenario,
  },
  {
    id: 'svg-02-drag-drop',
    aliases: ['svg-02', 'svg/mockups/svg-02-drag-drop.html'],
    htmlRelPath: 'svg/mockups/svg-02-drag-drop.html',
    is3d: false,
    run: runSvg02Scenario,
  },
  {
    id: 'svg-wider-01-import-dialog',
    aliases: ['svg-wider-01', 'svg-wider/mockups/svg-wider-01-import-dialog.html'],
    htmlRelPath: 'svg-wider/mockups/svg-wider-01-import-dialog.html',
    is3d: false,
    run: runSvgWider01Scenario,
  },
  {
    id: 'svg-wider-02-import-report',
    aliases: ['svg-wider-02', 'svg-wider/mockups/svg-wider-02-import-report.html'],
    htmlRelPath: 'svg-wider/mockups/svg-wider-02-import-report.html',
    is3d: false,
    run: runSvgWider02Scenario,
  },
  {
    id: 'svg-wider-03-export-dialog',
    aliases: ['svg-wider-03', 'svg-wider/mockups/svg-wider-03-export-dialog.html'],
    htmlRelPath: 'svg-wider/mockups/svg-wider-03-export-dialog.html',
    is3d: false,
    run: runSvgWider03Scenario,
  },
  {
    id: 'viewport-02-after',
    aliases: ['viewport-02', 'viewport/mockups/viewport-02-after.html'],
    htmlRelPath: 'viewport/mockups/viewport-02-after.html',
    is3d: true,
    run: runViewport02AfterScenario,
  },
  {
    id: 'view-sync-01-persp',
    aliases: ['view-sync-01', 'view-sync/mockups/view-sync-01-persp.html'],
    htmlRelPath: 'view-sync/mockups/view-sync-01-persp.html',
    is3d: true,
    run: runViewSync01PerspScenario,
  },
  {
    id: 'view-sync-02-ortho',
    aliases: ['view-sync-02', 'view-sync/mockups/view-sync-02-ortho.html'],
    htmlRelPath: 'view-sync/mockups/view-sync-02-ortho.html',
    is3d: true,
    run: runViewSync02OrthoScenario,
  },
  {
    id: 'view-sync-03-cube-drag',
    aliases: ['view-sync-03', 'view-sync/mockups/view-sync-03-cube-drag.html'],
    htmlRelPath: 'view-sync/mockups/view-sync-03-cube-drag.html',
    is3d: true,
    run: runViewSync03CubeDragScenario,
  },
  {
    id: 'move-gizmo-01-drag-axis-snap',
    aliases: ['move-gizmo-01', 'move-gizmo/mockups/move-gizmo-01-drag-axis-snap.html'],
    htmlRelPath: 'move-gizmo/mockups/move-gizmo-01-drag-axis-snap.html',
    is3d: true,
    run: runMoveGizmo01DragAxisSnapScenario,
  },
  {
    id: 'spb-06-move-widget-plane-unlock-origin',
    aliases: [
      'spb-06',
      'move-gizmo-visible',
      'sketch-part-batch/mockups/spb-06-move-widget-plane-unlock-origin.html',
    ],
    htmlRelPath: 'sketch-part-batch/mockups/spb-06-move-widget-plane-unlock-origin.html',
    is3d: false,
    run: runSpb06MoveWidgetScenario,
  },
  {
    id: 'move-gizmo-02-plane-numeric',
    aliases: ['move-gizmo-02', 'move-gizmo/mockups/move-gizmo-02-plane-numeric.html'],
    htmlRelPath: 'move-gizmo/mockups/move-gizmo-02-plane-numeric.html',
    is3d: true,
    run: runMoveGizmo02PlaneNumericScenario,
  },
  {
    id: 'view-cube-01-rotate-lock',
    aliases: ['view-cube-01', 'view-cube/mockups/view-cube-01-rotate-lock.html'],
    htmlRelPath: 'view-cube/mockups/view-cube-01-rotate-lock.html',
    is3d: true,
    run: runViewCube01RotateLockScenario,
  },
  {
    id: 'bridge-02-pick-nodes',
    aliases: ['bridge-02', 'bridge-tool/mockups/bridge-02-pick-nodes.html'],
    htmlRelPath: 'bridge-tool/mockups/bridge-02-pick-nodes.html',
    is3d: true,
    run: runBridge02PickNodesScenario,
  },
  {
    id: 'bridge-03-preview-panel',
    aliases: ['bridge-03', 'bridge-tool/mockups/bridge-03-preview-panel.html'],
    htmlRelPath: 'bridge-tool/mockups/bridge-03-preview-panel.html',
    is3d: true,
    run: runBridge03PreviewPanelScenario,
  },
  {
    id: 'cmd-01-search',
    aliases: ['command-search/mockups/cmd-01-search.html'],
    htmlRelPath: 'command-search/mockups/cmd-01-search.html',
    is3d: true,
    run: runCmd01SearchScenario,
  },
  {
    id: 'cmd-02-search-results-disabled',
    aliases: ['cmd-02', 'command-search/mockups/cmd-02-search-results-disabled.html'],
    htmlRelPath: 'command-search/mockups/cmd-02-search-results-disabled.html',
    is3d: true,
    run: runCmd02SearchDisabledScenario,
  },
  {
    id: 'err-01-rebuild-failed',
    aliases: ['err-01', 'errors/mockups/err-01-rebuild-failed.html'],
    htmlRelPath: 'errors/mockups/err-01-rebuild-failed.html',
    is3d: true,
    run: runErr01RebuildFailedScenario,
  },
  {
    id: 'err-02-kernel-crash',
    aliases: ['err-02', 'errors/mockups/err-02-kernel-crash.html'],
    htmlRelPath: 'errors/mockups/err-02-kernel-crash.html',
    is3d: true,
    run: runErr02KernelCrashScenario,
  },
  {
    id: 'err-03-storage-full',
    aliases: ['err-03', 'errors/mockups/err-03-storage-full.html'],
    htmlRelPath: 'errors/mockups/err-03-storage-full.html',
    is3d: true,
    run: runErr03StorageFullScenario,
  },
  {
    id: 'err-04-file-corrupt-and-import-rejected',
    aliases: ['err-04', 'errors/mockups/err-04-file-corrupt-and-import-rejected.html'],
    htmlRelPath: 'errors/mockups/err-04-file-corrupt-and-import-rejected.html',
    is3d: true,
    run: runErr04CorruptFileScenario,
  },
  {
    id: 'err-05-diagnostics-share',
    aliases: ['err-05', 'errors/mockups/err-05-diagnostics-share.html'],
    htmlRelPath: 'errors/mockups/err-05-diagnostics-share.html',
    is3d: true,
    run: runErr05DiagnosticsShareScenario,
  },
  {
    id: 'set-01-menu',
    aliases: ['set-01', 'settings/mockups/set-01-menu.html'],
    htmlRelPath: 'settings/mockups/set-01-menu.html',
    is3d: true,
    run: runSet01MenuScenario,
  },
  {
    id: 'set-02-storage-and-diagnostics',
    aliases: ['set-02', 'settings/mockups/set-02-storage-and-diagnostics.html'],
    htmlRelPath: 'settings/mockups/set-02-storage-and-diagnostics.html',
    is3d: true,
    run: runSet02StorageDiagnosticsScenario,
  },
  {
    id: 'set-03-about-and-update',
    aliases: ['set-03', 'settings/mockups/set-03-about-and-update.html'],
    htmlRelPath: 'settings/mockups/set-03-about-and-update.html',
    is3d: true,
    run: runSet03AboutAndUpdateScenario,
  },
  {
    id: 'svg-mode-01-overview',
    aliases: ['svg-mode-01', 'svg-mode/mockups/svg-mode-01-overview.html'],
    htmlRelPath: 'svg-mode/mockups/svg-mode-01-overview.html',
    is3d: false,
    run: runSvgMode01Scenario,
  },
  {
    id: 'svg-mode-04-trace',
    aliases: ['svg-mode-04', 'svg-mode/mockups/svg-mode-04-trace.html'],
    htmlRelPath: 'svg-mode/mockups/svg-mode-04-trace.html',
    is3d: false,
    run: runSvgMode04TraceScenario,
  },
  {
    id: 'scan-01-overview-import',
    aliases: ['scan-01', 'scan-mode/mockups/scan-01-overview-import.html'],
    htmlRelPath: 'scan-mode/mockups/scan-01-overview-import.html',
    is3d: true,
    smoke: true,
    run: runScan01OverviewScenario,
  },
  {
    id: 'scan-02-crop-clean',
    aliases: ['scan-02', 'scan-mode/mockups/scan-02-crop-clean.html'],
    htmlRelPath: 'scan-mode/mockups/scan-02-crop-clean.html',
    is3d: true,
    run: runScan02CropCleanScenario,
  },
  {
    id: 'scan-03-decimate-reconstruct',
    aliases: ['scan-03', 'scan-mode/mockups/scan-03-decimate-reconstruct.html'],
    htmlRelPath: 'scan-mode/mockups/scan-03-decimate-reconstruct.html',
    is3d: true,
    run: runScan03DecimateReconstructScenario,
  },
  {
    id: 'scan-04-section-slice',
    aliases: ['scan-04', 'scan-mode/mockups/scan-04-section-slice.html'],
    htmlRelPath: 'scan-mode/mockups/scan-04-section-slice.html',
    is3d: true,
    run: runScan04SliceToSketchScenario,
  },
  {
    id: 'motion-05-mode-desktop',
    aliases: ['motion-05', 'motion/mockups/motion-05-mode-desktop.html'],
    htmlRelPath: 'motion/mockups/motion-05-mode-desktop.html',
    is3d: true,
    smoke: true,
    run: runMotion05ModeDesktopScenario,
  },
  {
    id: 'cam-v1-01-tool-library-v2',
    aliases: ['cam-v1-01', 'cam-mode/mockups/cam-v1-01-tool-library-v2.html'],
    htmlRelPath: 'cam-mode/mockups/cam-v1-01-tool-library-v2.html',
    is3d: true,
    run: runCamV1ToolLibraryScenario,
  },
  {
    id: 'cam-v1-02-25d-contour-pocket',
    aliases: ['cam-v1-02', 'cam-mode/mockups/cam-v1-02-25d-contour-pocket.html'],
    htmlRelPath: 'cam-mode/mockups/cam-v1-02-25d-contour-pocket.html',
    is3d: true,
    run: runCamV125dScenario,
  },
  {
    id: 'cam-v1-03-post-export-viewer',
    aliases: ['cam-v1-03', 'cam-mode/mockups/cam-v1-03-post-export-viewer.html'],
    htmlRelPath: 'cam-mode/mockups/cam-v1-03-post-export-viewer.html',
    is3d: true,
    run: runCamV1PostExportScenario,
  },
  {
    id: 'mesh-mode-01-mode-switch',
    aliases: ['mesh-mode-01', 'mesh-mode/mockups/mesh-mode-01-mode-switch.html'],
    htmlRelPath: 'mesh-mode/mockups/mesh-mode-01-mode-switch.html',
    is3d: true,
    run: runMeshMode01Scenario,
  },
  {
    id: 'mesh-mode-05-tools-add-primitive',
    aliases: ['mesh-mode-05', 'mesh-mode/mockups/mesh-mode-05-tools-add-primitive.html'],
    htmlRelPath: 'mesh-mode/mockups/mesh-mode-05-tools-add-primitive.html',
    is3d: true,
    run: runMeshMode05Scenario,
  },
  {
    id: 'mesh-mode-06-extrude-face-in-progress',
    aliases: ['mesh-mode-06', 'mesh-mode/mockups/mesh-mode-06-extrude-face-in-progress.html'],
    htmlRelPath: 'mesh-mode/mockups/mesh-mode-06-extrude-face-in-progress.html',
    is3d: true,
    run: runMeshMode06Scenario,
  },
  {
    id: 'mesh-mode-08-boolean-panel',
    aliases: ['mesh-mode-08', 'mesh-mode/mockups/mesh-mode-08-boolean-panel.html'],
    htmlRelPath: 'mesh-mode/mockups/mesh-mode-08-boolean-panel.html',
    is3d: true,
    run: runMeshMode08Scenario,
  },
  {
    id: 'cam-v2-01-heightmap-sim-gouge',
    aliases: ['cam-v2-01', 'cam-mode/mockups/cam-v2-01-heightmap-sim-gouge.html'],
    htmlRelPath: 'cam-mode/mockups/cam-v2-01-heightmap-sim-gouge.html',
    is3d: true,
    run: runCamV201HeightmapSimScenario,
  },
  {
    id: 'cam-v2-02-3d-rough-relief',
    aliases: ['cam-v2-02', 'cam-mode/mockups/cam-v2-02-3d-rough-relief.html'],
    htmlRelPath: 'cam-mode/mockups/cam-v2-02-3d-rough-relief.html',
    is3d: true,
    run: runCamV202RoughReliefScenario,
  },
  {
    id: 'cam-v2-03-adaptive-rest-chamfer',
    aliases: ['cam-v2-03', 'cam-mode/mockups/cam-v2-03-adaptive-rest-chamfer.html'],
    htmlRelPath: 'cam-mode/mockups/cam-v2-03-adaptive-rest-chamfer.html',
    is3d: true,
    run: runCamV203AdaptiveRestChamferScenario,
  },
  {
    id: 'cam-v3-01-waterline-pencil',
    aliases: ['cam-v3-01', 'cam-mode/mockups/cam-v3-01-waterline-pencil.html'],
    htmlRelPath: 'cam-mode/mockups/cam-v3-01-waterline-pencil.html',
    is3d: true,
    run: runCamV301WaterlinePencilScenario,
  },
  {
    id: 'cam-v3-02-4axis-rotary',
    aliases: ['cam-v3-02', 'cam-mode/mockups/cam-v3-02-4axis-rotary.html'],
    htmlRelPath: 'cam-mode/mockups/cam-v3-02-4axis-rotary.html',
    is3d: true,
    run: runCamV3024AxisRotaryScenario,
  },
  {
    id: 'cam-v3-03-probe-send',
    aliases: ['cam-v3-03', 'cam-mode/mockups/cam-v3-03-probe-send.html'],
    htmlRelPath: 'cam-mode/mockups/cam-v3-03-probe-send.html',
    is3d: true,
    run: runCamV303ProbeSendScenario,
  },
  {
    id: 'cam-laser-d1-01-generate',
    aliases: ['cam-laser-d1-01', 'cam-mode/mockups/cam-laser-d1-01-generate.html'],
    htmlRelPath: 'cam-mode/mockups/cam-laser-d1-01-generate.html',
    is3d: true,
    run: runCamLaserD101GenerateScenario,
  },
  {
    id: 'cam-laser-d1-02-simulate',
    aliases: ['cam-laser-d1-02', 'cam-mode/mockups/cam-laser-d1-02-simulate.html'],
    htmlRelPath: 'cam-mode/mockups/cam-laser-d1-02-simulate.html',
    is3d: true,
    run: runCamLaserD102SimulateScenario,
  },
  {
    id: 'cam-laser-d1-03-connect',
    aliases: ['cam-laser-d1-03', 'cam-mode/mockups/cam-laser-d1-03-connect.html'],
    htmlRelPath: 'cam-mode/mockups/cam-laser-d1-03-connect.html',
    is3d: true,
    run: runCamLaserD103ConnectScenario,
  },
  {
    id: 'cam-v4-01-connect-files',
    aliases: ['cam-v4-01', 'cam-mode/mockups/cam-v4-01-connect-files.html'],
    htmlRelPath: 'cam-mode/mockups/cam-v4-01-connect-files.html',
    is3d: true,
    run: runCamV401ConnectFilesScenario,
  },
  {
    id: 'cam-v4-02-jog-spindle',
    aliases: ['cam-v4-02', 'cam-mode/mockups/cam-v4-02-jog-spindle.html'],
    htmlRelPath: 'cam-mode/mockups/cam-v4-02-jog-spindle.html',
    is3d: true,
    run: runCamV402JogSpindleScenario,
  },
  {
    id: 'cam-v4-03-probe-settings',
    aliases: ['cam-v4-03', 'cam-mode/mockups/cam-v4-03-probe-settings.html'],
    htmlRelPath: 'cam-mode/mockups/cam-v4-03-probe-settings.html',
    is3d: true,
    run: runCamV403ProbeSettingsScenario,
  },
];

/** Resolves a frame name, alias, or relative mockup HTML path to a registered scenario. */
export function resolveFrameScenario(query: string): FrameScenarioEntry | null {
  const normalized = query
    .trim()
    .replaceAll('\\', '/')
    .replace(/\.png$/i, '');
  for (const entry of FRAME_SCENARIOS) {
    if (entry.id === normalized || entry.aliases.includes(normalized)) {
      return entry;
    }
    if (`${entry.id}.html` === normalized) {
      return entry;
    }
  }
  return null;
}
