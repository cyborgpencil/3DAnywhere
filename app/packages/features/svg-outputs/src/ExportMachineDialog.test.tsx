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
    expect(html).toContain('machine-laser-format-row');
    expect(html).toContain('machine-laser-format-gcode');
    expect(html).toContain('machine-laser-format-dxf');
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
    expect(gcodeHtml).toContain('machine-knife-format-dxf');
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

  it('hides controller, power, order, and knife rows for DXF while keeping Export column and Laser Kerf', () => {
    const knifeDxfSettings = createDefaultMachineExportSettings(
      layers,
      'drag-knife',
      'Untitled.3da',
    );
    const knifeDxfHtml = renderToStaticMarkup(
      <ExportMachineDialog
        sketchName="Sketch 1"
        layers={layers}
        settings={{ ...knifeDxfSettings, knifeFormat: 'dxf', fileName: 'untitled.dxf' }}
        plan={makePlan(0)}
        onChange={vi.fn()}
        onCancel={vi.fn()}
        onExport={vi.fn()}
      />,
    );
    expect(knifeDxfHtml).not.toContain('machine-controller-row');
    expect(knifeDxfHtml).not.toContain('machine-knife-offset-row');
    expect(knifeDxfHtml).not.toContain('machine-knife-swivel-row');
    expect(knifeDxfHtml).not.toContain('machine-knife-z-row');
    expect(knifeDxfHtml).not.toContain('machine-order-row');
    expect(knifeDxfHtml).toContain('machine-layers-export-col');
    expect(knifeDxfHtml).toContain('machine-layer-export-layer-cut');
    expect(knifeDxfHtml).toContain('value="untitled.dxf"');

    const laserDxfSettings = createDefaultMachineExportSettings(layers, 'laser', 'Untitled.3da');
    const laserDxfHtml = renderToStaticMarkup(
      <ExportMachineDialog
        sketchName="Sketch 1"
        layers={layers}
        settings={{ ...laserDxfSettings, laserFormat: 'dxf', fileName: 'untitled.dxf' }}
        plan={makePlan(1)}
        onChange={vi.fn()}
        onCancel={vi.fn()}
        onExport={vi.fn()}
      />,
    );
    expect(laserDxfHtml).not.toContain('machine-controller-row');
    expect(laserDxfHtml).not.toContain('machine-power-mode-row');
    expect(laserDxfHtml).not.toContain('machine-order-row');
    expect(laserDxfHtml).toContain('machine-layers-export-col');
    expect(laserDxfHtml).toContain('data-testid="machine-kerf"');
    expect(laserDxfHtml).toContain('1 hole too small for the kerf');
    expect(laserDxfHtml).toContain('value="untitled.dxf"');
  });
});
