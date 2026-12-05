// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  createDefaultMachineExportSettings,
  createDefaultSketchLayer,
  type SketchLayer,
} from '@3da/core';
import { ExportMachineDialog } from './ExportMachineDialog';
import type { MachineExportPlan } from './types';

function makePlan(collapsedHoleCount = 0): MachineExportPlan {
  return {
    paths: [],
    travels: [],
    totalPaths: 1,
    activeLayerCount: 1,
    collapsedHoleCount,
  };
}

describe('ExportMachineDialog', () => {
  const layers: readonly SketchLayer[] = [
    createDefaultSketchLayer(),
    { id: 'layer-eng', name: 'Engrave', color: '#ff8a3d', intent: 'engrave' },
  ];

  it('lists Laser, Pen plotter, and Drag knife (without CNC router) and shows laser kerf + collapsed hole warning', () => {
    const settings = createDefaultMachineExportSettings(layers, 'laser', 'Bracket');
    const html = renderToStaticMarkup(
      <ExportMachineDialog
        sketchName="Sketch 1"
        layers={layers}
        settings={settings}
        plan={makePlan(1)}
        onChange={vi.fn()}
        onCancel={vi.fn()}
        onExport={vi.fn()}
      />,
    );
    expect(html).toContain('machine-kind-laser');
    expect(html).toContain('machine-kind-pen-plotter');
    expect(html).toContain('machine-kind-drag-knife');
    expect(html).not.toContain('CNC router');
    expect(html).toContain('data-testid="machine-kerf"');
    expect(html).toContain('1 hole too small for the kerf');
  });

  it('renders Drag knife rows for G-code and hides Controller + Knife Z rows for HPGL', () => {
    const gcodeSettings = createDefaultMachineExportSettings(layers, 'drag-knife', 'Bracket');
    const gcodeHtml = renderToStaticMarkup(
      <ExportMachineDialog
        sketchName="Sketch 1"
        layers={layers}
        settings={gcodeSettings}
        plan={makePlan(0)}
        onChange={vi.fn()}
        onCancel={vi.fn()}
        onExport={vi.fn()}
      />,
    );
    expect(gcodeHtml).toContain('machine-knife-format-row');
    expect(gcodeHtml).toContain('machine-controller-row');
    expect(gcodeHtml).toContain('machine-knife-offset');
    expect(gcodeHtml).toContain('value="0.25"');
    expect(gcodeHtml).toContain('machine-knife-swivel');
    expect(gcodeHtml).toContain('value="30"');
    expect(gcodeHtml).toContain('machine-knife-down');
    expect(gcodeHtml).toContain('value="-0.6"');
    expect(gcodeHtml).toContain('machine-knife-up');
    expect(gcodeHtml).toContain('value="2"');
    expect(gcodeHtml).not.toContain('Power %');
    expect(gcodeHtml).not.toContain('>Speed<');

    const hpglHtml = renderToStaticMarkup(
      <ExportMachineDialog
        sketchName="Sketch 1"
        layers={layers}
        settings={{ ...gcodeSettings, knifeFormat: 'hpgl', fileName: 'bracket.plt' }}
        plan={makePlan(0)}
        onChange={vi.fn()}
        onCancel={vi.fn()}
        onExport={vi.fn()}
      />,
    );
    expect(hpglHtml).not.toContain('machine-controller-row');
    expect(hpglHtml).not.toContain('machine-knife-z-row');
    expect(hpglHtml).toContain('value="bracket.plt"');
  });
});
