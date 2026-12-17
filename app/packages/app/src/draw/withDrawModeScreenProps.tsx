import type { ReactNode } from 'react';
import { isFeatureEnabled } from '@3da/core';
import type { RailFlyoutItem } from '@3da/ui';
import { resetRegisteredMode } from '../errors/crashLogService';
import { PanelErrorBoundary } from '../errors/PanelErrorBoundary';
import { openExportSvg } from '../files/svgSession';
import type { SvgModeSession } from '../svgMode/useSvgModeSession';
import { triggerConvertActiveSketchToMesh } from './drawConvertLoader';
import { openDocumentSettingsPanel, openDrawLayersPanel } from './drawLayersState';
import { DrawPhotoTraceHost } from './LazyPhotoTraceChrome';
import { getPhotoTraceUiSnapshot, openPhotoTrace } from './photoTraceState';

function buildPhotoTraceConvertItem(svgMode: SvgModeSession): readonly RailFlyoutItem[] {
  if (!isFeatureEnabled('photoTrace')) return [];
  return [
    {
      id: 'draw-convert-photo-trace',
      testId: 'draw-convert-photo-trace',
      label: 'Photo trace',
      tooltip: 'Calibrate and trace a real-world photo at 1:1 mm scale',
      icon: 'trace',
      active: getPhotoTraceUiSnapshot().open,
      onChoose: () => {
        svgMode.ensureSketchReady();
        openPhotoTrace();
      },
    },
  ];
}

function buildExtrudeConvertItem(svgMode: SvgModeSession, canExtrude: boolean): RailFlyoutItem {
  return {
    id: 'draw-convert-extrude',
    testId: 'draw-convert-extrude',
    label: 'Extrude Solid',
    tooltip: canExtrude
      ? 'Extrude closed profiles into a 3D solid in Part mode'
      : 'Draw or trace a closed profile before extruding',
    icon: 'extrude',
    active: false,
    disabled: !canExtrude,
    onChoose: svgMode.openSvgExtrude,
  };
}

function buildDrawConvertItems(
  svgMode: SvgModeSession,
  canExtrude: boolean,
): readonly RailFlyoutItem[] {
  return [
    {
      id: 'draw-convert-document',
      testId: 'draw-convert-document',
      label: 'Document',
      tooltip: 'SVG Document artboard settings (Alt+4)',
      icon: 'rect',
      active: false,
      onChoose: () => {
        openDocumentSettingsPanel();
      },
    },
    {
      id: 'draw-convert-layers',
      testId: 'draw-convert-layers',
      label: 'Layers',
      tooltip: '2D Layers panel',
      icon: 'layers',
      active: false,
      onChoose: () => {
        openDrawLayersPanel();
      },
    },
    {
      id: 'draw-convert-trace',
      testId: 'draw-convert-trace',
      label: 'Trace image',
      tooltip: 'Trace a PNG/JPG image into sketch paths',
      icon: 'trace',
      active: svgMode.trace.open,
      onChoose: () => {
        svgMode.ensureSketchReady();
        svgMode.trace.openTrace();
      },
    },
    ...buildPhotoTraceConvertItem(svgMode),
    buildExtrudeConvertItem(svgMode, canExtrude),
    {
      id: 'draw-convert-to-mesh',
      testId: 'draw-convert-to-mesh',
      label: 'To Mesh',
      tooltip: 'Convert sketch into a watertight Mesh body',
      icon: 'cube',
      active: false,
      onChoose: () => {
        void triggerConvertActiveSketchToMesh(svgMode.runtime, svgMode.showToast);
      },
    },
    {
      id: 'draw-convert-export-svg',
      testId: 'draw-convert-export-svg',
      label: 'Export SVG…',
      tooltip: 'Export sketch or document as SVG',
      icon: 'project',
      active: false,
      onChoose: () => {
        openExportSvg();
      },
    },
    {
      id: 'draw-convert-machine',
      testId: 'draw-convert-machine',
      label: 'Machine…',
      tooltip: 'Export for laser or CNC machine',
      icon: 'machine',
      active: false,
      onChoose: svgMode.openMachineExport,
    },
  ];
}

/**
 * Adapts Sketch screen props for unified Draw Mode (`drawMode: true`), exposing the
 * `Convert` flyout (`Document`, `Layers`, `Trace image`, `Extrude Solid`, `To Mesh`,
 * `Export SVG…`, `Machine…`) and mounting Trace workspace overlays.
 */
export function withDrawModeScreenProps<
  T extends {
    readonly uiMode: unknown;
    readonly canExtrude?: boolean | undefined;
    readonly drawConvertItems?: readonly RailFlyoutItem[] | undefined;
    readonly traceOpen?: boolean | undefined;
    readonly toolPanelOpen?: boolean | undefined;
    readonly viewChrome: ReactNode;
  },
>(screenProps: T, svgMode: SvgModeSession): T & { readonly traceOpen?: boolean | undefined } {
  if (!isFeatureEnabled('drawMode') || svgMode.active || screenProps.uiMode !== 'sketch') {
    return screenProps;
  }
  const traceChrome = svgMode.trace.renderChrome();
  const canExtrude = Boolean(screenProps.canExtrude);
  const photoTraceEnabled = isFeatureEnabled('photoTrace');
  const hasExtraChrome = Boolean(traceChrome) || photoTraceEnabled;
  return {
    ...screenProps,
    uiMode: 'draw',
    drawConvertItems: buildDrawConvertItems(svgMode, canExtrude),
    traceOpen: svgMode.trace.open,
    toolPanelOpen: Boolean(screenProps.toolPanelOpen) || svgMode.trace.open,
    viewChrome: hasExtraChrome ? (
      <>
        {screenProps.viewChrome}
        {traceChrome ? (
          <PanelErrorBoundary
            boundaryId="draw-trace-workspace"
            panelLabel="Trace workspace"
            placement="workspace"
            modeLabel="draw"
            onResetPanel={() => {
              resetRegisteredMode('svg');
            }}
          >
            {traceChrome}
          </PanelErrorBoundary>
        ) : null}
        {photoTraceEnabled ? (
          <DrawPhotoTraceHost
            runtime={svgMode.runtime}
            ensureSketchReady={svgMode.ensureSketchReady}
            showToast={svgMode.showToast}
          />
        ) : null}
      </>
    ) : (
      screenProps.viewChrome
    ),
  };
}
