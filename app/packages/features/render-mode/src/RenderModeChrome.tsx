import type { ReactElement } from 'react';
import { RenderCleanPill } from './RenderCleanPill';
import { RenderLightingPanel } from './RenderLightingPanel';
import { RenderMaterialPanel } from './RenderMaterialPanel';
import { RenderStagePanel } from './RenderStagePanel';
import type { RenderModeChromeProps } from './useRenderModeSession';
import './renderMode.css';

function formatPrevLabel(mode: RenderModeChromeProps['previousMode']): string {
  switch (mode) {
    case 'cam':
      return 'CAM';
    case 'part':
      return 'Part';
    case 'mesh':
      return 'Mesh';
    case 'draw':
      return 'Draw';
    case 'sketch':
      return 'Sketch';
    case 'svg':
      return 'SVG';
    case 'scan':
      return 'Scan';
    case 'motion':
      return 'Motion';
    case 'materials':
      return 'Materials';
    case 'measure':
      return 'Measure';
    default:
      return 'Part';
  }
}

export function RenderModeChrome(p: RenderModeChromeProps): ReactElement | null {
  if (p.cleanView) {
    return (
      <RenderCleanPill
        turntablePlaying={p.turntablePlaying}
        onExitCleanView={p.onToggleCleanView}
        onToggleTurntable={p.onToggleTurntable}
        onCaptureSnapshot={p.onCaptureSnapshot}
      />
    );
  }
  if (p.panel === 'lighting') {
    return (
      <RenderLightingPanel
        prefs={p.prefs}
        previousModeLabel={formatPrevLabel(p.previousMode)}
        onReturn={p.onReturn}
        onSelectPreset={p.onSelectPreset}
        onResetPreset={p.onResetPreset}
        onUpdatePrefs={p.onUpdatePrefs}
      />
    );
  }
  if (p.panel === 'material') {
    return (
      <RenderMaterialPanel
        prefs={p.prefs}
        hasCarvedStock={p.hasCarvedStock}
        showCarvedStock={p.showCarvedStock}
        cleanView={p.cleanView}
        turntablePlaying={p.turntablePlaying}
        onSelectFinish={p.onSelectFinish}
        onUpdatePrefs={p.onUpdatePrefs}
        onToggleCarvedStock={p.onToggleCarvedStock}
        onToggleCleanView={p.onToggleCleanView}
        onToggleTurntable={p.onToggleTurntable}
        onSelectTurntableSpeed={p.onSelectTurntableSpeed}
        onSelectSnapshotScale={p.onSelectSnapshotScale}
        onCaptureSnapshot={p.onCaptureSnapshot}
      />
    );
  }
  if (p.panel === 'stage') {
    return (
      <RenderStagePanel
        prefs={p.prefs}
        hasCarvedStock={p.hasCarvedStock}
        showCarvedStock={p.showCarvedStock}
        cleanView={p.cleanView}
        turntablePlaying={p.turntablePlaying}
        onUpdatePrefs={p.onUpdatePrefs}
        onToggleCarvedStock={p.onToggleCarvedStock}
        onToggleCleanView={p.onToggleCleanView}
        onToggleTurntable={p.onToggleTurntable}
        onSelectTurntableSpeed={p.onSelectTurntableSpeed}
        onSelectSnapshotScale={p.onSelectSnapshotScale}
        onCaptureSnapshot={p.onCaptureSnapshot}
      />
    );
  }
  return null;
}
