// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  createDefaultMachineExportSettings,
  createDefaultSketchLayer,
  type MachineExportSettings,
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

  it('lists all four machines (Laser, Pen plotter, Drag knife, CNC router) and shows laser kerf + collapsed hole warning', () => {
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
    expect(html).toContain('machine-kind-cnc-router');
    expect(html).toContain('machine-laser-format-row');
    expect(html).toContain('machine-laser-format-gcode');
    expect(html).toContain('machine-laser-format-dxf');
    expect(html).toContain('data-testid="machine-kerf"');
    expect(html).toContain('1 hole too small for the kerf');
    expect(html).not.toContain('machine-simulate');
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
    expect(hpglHtml).not.toContain('machine-simulate');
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
    expect(laserDxfHtml).not.toContain('machine-simulate');
  });

  it('renders CNC router rows (Carvera Air), hides laser/knife/controller/order rows, and shows Simulate', () => {
    const cncSettings = createDefaultMachineExportSettings(layers, 'cnc-router', 'Untitled.3da');
    const cncPlan: MachineExportPlan = {
      ...makePlan(0),
      cnc: {
        stock: {
          minX: -5,
          minY: -5,
          maxX: 65,
          maxY: 45,
          widthMm: 70,
          heightMm: 50,
          thicknessMm: 6,
        },
        toolGroups: [],
        allPaths: [],
        tabs: [],
        totalPaths: 1,
        droppedCount: 0,
        stockExceedsWorkArea: false,
        depthExceedsStockBottom: false,
        warnings: ['1 pocket or profile was dropped because the tool does not fit.'],
      },
    };
    const cncHtml = renderToStaticMarkup(
      <ExportMachineDialog
        sketchName="Sketch 1"
        layers={layers}
        settings={cncSettings}
        plan={cncPlan}
        onChange={vi.fn()}
        onCancel={vi.fn()}
        onExport={vi.fn()}
      />,
    );
    expect(cncHtml).toContain('machine-cnc-profile');
    expect(cncHtml).toContain('Carvera Air');
    expect(cncHtml).toContain('machine-cnc-stock-z');
    expect(cncHtml).toContain('machine-cnc-margin');
    expect(cncHtml).toContain('machine-cnc-op-layer-cut');
    expect(cncHtml).toContain('machine-cnc-depth-layer-cut');
    expect(cncHtml).toContain('machine-cnc-tool-layer-cut');
    expect(cncHtml).toContain('machine-cnc-stepdown');
    expect(cncHtml).toContain('machine-cnc-stepover');
    expect(cncHtml).toContain('machine-cnc-direction-climb');
    expect(cncHtml).toContain('machine-cnc-direction-conventional');
    expect(cncHtml).toContain('machine-cnc-tabs-off');
    expect(cncHtml).toContain('machine-cnc-tabs-on');
    expect(cncHtml).toContain('machine-cnc-feed');
    expect(cncHtml).toContain('machine-cnc-plunge');
    expect(cncHtml).toContain('machine-cnc-rpm');
    expect(cncHtml).toContain('machine-cnc-safez');
    expect(cncHtml).toContain('value="untitled.nc"');
    expect(cncHtml).toContain('machine-cnc-warning');
    expect(cncHtml).not.toContain('machine-controller-row');
    expect(cncHtml).not.toContain('machine-laser-format-row');
    expect(cncHtml).not.toContain('machine-power-mode-row');
    expect(cncHtml).not.toContain('machine-kerf-row');
    expect(cncHtml).not.toContain('machine-order-row');
    expect(cncHtml).not.toContain('machine-knife-offset-row');
    expect(cncHtml).toContain('data-testid="machine-simulate"');
    expect(cncHtml).toContain('▶ Simulate');

    const disabledHtml = renderToStaticMarkup(
      <ExportMachineDialog
        sketchName="Sketch 1"
        layers={layers}
        settings={cncSettings}
        plan={{ ...cncPlan, totalPaths: 0 }}
        onChange={vi.fn()}
        onCancel={vi.fn()}
        onExport={vi.fn()}
      />,
    );
    expect(disabledHtml).toContain(
      'disabled="" aria-disabled="true" data-testid="machine-simulate"',
    );
    expect(cncHtml).toContain('data-testid="machine-cnc-edit-tool-layer-cut"');
    expect(cncHtml).toContain('Standard CNC');
  });

  it('renders CAM Tool Library and Carvera Community optgroups in CNC tool picker', () => {
    const layers: SketchLayer[] = [
      { id: 'layer-cut', name: 'Cut', color: '#ff5555', intent: 'cut' },
    ];
    const settings: MachineExportSettings = {
      ...createDefaultMachineExportSettings(layers, 'cnc-router'),
      machine: 'cnc-router',
    };
    const cncHtml = renderToStaticMarkup(
      <ExportMachineDialog
        sketchName="Sketch 1"
        layers={layers}
        settings={settings}
        plan={makePlan()}
        camTools={[
          {
            id: 'tool-lib-1',
            name: 'Lib End Mill',
            kind: 'flat',
            toolNumber: 11,
            diameterMm: 3.175,
            fluteLengthMm: 12,
            flutes: 2,
            group: 'Roughing',
            spindleRpm: 12000,
            feedMmMin: 800,
            plungeMmMin: 300,
          },
          {
            id: 'cc-ball-1',
            name: 'Community Ball',
            kind: 'ball',
            toolNumber: 101,
            diameterMm: 2,
            fluteLengthMm: 8,
            flutes: 2,
            group: 'Carvera Community',
            spindleRpm: 12000,
            feedMmMin: 600,
            plungeMmMin: 200,
          },
        ]}
        onChange={vi.fn()}
        onCancel={vi.fn()}
        onExport={vi.fn()}
      />,
    );
    expect(cncHtml).toContain('label="CAM Tool Library"');
    expect(cncHtml).toContain('label="Carvera Community"');
    expect(cncHtml).toContain('T11 · Flat 3.175 mm');
    expect(cncHtml).toContain('T101 · Ball 2 mm');
  });

  it('keeps Share enabled and omits unsupported note even when fileShareSupported is false', () => {
    const laserSettings = createDefaultMachineExportSettings(layers, 'laser', 'Bracket');
    const laserHtml = renderToStaticMarkup(
      <ExportMachineDialog
        sketchName="Sketch 1"
        layers={layers}
        settings={laserSettings}
        plan={makePlan()}
        fileShareSupported={false}
        onShare={vi.fn()}
        onChange={vi.fn()}
        onCancel={vi.fn()}
        onExport={vi.fn()}
      />,
    );
    expect(laserHtml).toContain('data-testid="machine-export-share"');
    expect(laserHtml).not.toContain('machine-export-share-note');
    expect(laserHtml).not.toMatch(/data-testid="machine-export-share"[^>]*disabled/);

    const cncSettings = createDefaultMachineExportSettings(layers, 'cnc-router', 'Bracket');
    const cncHtml = renderToStaticMarkup(
      <ExportMachineDialog
        sketchName="Sketch 1"
        layers={layers}
        settings={cncSettings}
        plan={makePlan()}
        fileShareSupported={false}
        onShare={vi.fn()}
        onChange={vi.fn()}
        onCancel={vi.fn()}
        onExport={vi.fn()}
      />,
    );
    expect(cncHtml).toContain('data-testid="machine-export-share"');
    expect(cncHtml).not.toContain('machine-export-share-note');
    expect(cncHtml).not.toMatch(/data-testid="machine-export-share"[^>]*disabled/);
  });
});
