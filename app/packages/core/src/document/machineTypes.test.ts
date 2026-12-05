import { describe, expect, it } from 'vitest';
import { createDefaultSketchLayer, type SketchLayer } from './layers';
import { createDefaultCncSettings, reconcileCncSettings } from './cncTypes';
import {
  createDefaultMachineExportSettings,
  defaultExportFileName,
  defaultGcodeFileName,
  isMachineDxfFormat,
  machineFileExtension,
  reconcileMachineExportSettings,
  swapMachineFileExtension,
} from './machineTypes';

describe('machineTypes default file names and format helpers', () => {
  it('strips trailing .3da and export extensions in defaultExportFileName', () => {
    expect(defaultExportFileName('Untitled.3da', '.gcode')).toBe('untitled.gcode');
    expect(defaultExportFileName('Untitled.3da', '.plt')).toBe('untitled.plt');
    expect(defaultExportFileName('Untitled.3da', '.dxf')).toBe('untitled.dxf');
    expect(defaultExportFileName('Untitled.3da', '.nc')).toBe('untitled.nc');
    expect(defaultExportFileName('Untitled.3da', '.svg')).toBe('untitled.svg');
    expect(defaultExportFileName('Untitled.3DA', '.gcode')).toBe('untitled.gcode');

    expect(defaultExportFileName('My Bracket.3da', '.gcode')).toBe('my-bracket.gcode');
    expect(defaultExportFileName('My Bracket.3da', '.plt')).toBe('my-bracket.plt');
    expect(defaultExportFileName('My Bracket.3da', '.dxf')).toBe('my-bracket.dxf');
    expect(defaultExportFileName('My Bracket.3da', '.svg')).toBe('my-bracket.svg');

    expect(defaultExportFileName('', '.gcode')).toBe('bracket.gcode');
    expect(defaultExportFileName('   ', '.plt')).toBe('bracket.plt');
    expect(defaultExportFileName(undefined, '.dxf')).toBe('bracket.dxf');
    expect(defaultExportFileName('', '.svg')).toBe('bracket.svg');

    expect(defaultExportFileName('part.gcode', '.gcode')).toBe('part.gcode');
    expect(defaultExportFileName('part.3da.gcode', '.gcode')).toBe('part.gcode');
    expect(defaultExportFileName('part.DXF', '.dxf')).toBe('part.dxf');
    expect(defaultGcodeFileName('Untitled.3da')).toBe('untitled.gcode');
    expect(defaultGcodeFileName('plate.gcode')).toBe('plate.gcode');
  });

  it('swaps machine extensions cleanly without doubling and preserves user-typed stems', () => {
    expect(swapMachineFileExtension('untitled.gcode', '.plt')).toBe('untitled.plt');
    expect(swapMachineFileExtension('untitled.plt', '.dxf')).toBe('untitled.dxf');
    expect(swapMachineFileExtension('untitled.dxf', '.gcode')).toBe('untitled.gcode');
    expect(swapMachineFileExtension('untitled.gcode', '.nc')).toBe('untitled.nc');
    expect(swapMachineFileExtension('untitled.nc', '.dxf')).toBe('untitled.dxf');
    expect(swapMachineFileExtension('part.nc.nc', '.nc')).toBe('part.nc');
    expect(swapMachineFileExtension('CustomPlate.gcode', '.dxf')).toBe('CustomPlate.dxf');
    expect(swapMachineFileExtension('', '.dxf', 'Untitled.3da')).toBe('untitled.dxf');
    expect(swapMachineFileExtension(undefined, '.plt', 'My Bracket.3da')).toBe('my-bracket.plt');
  });

  it('resolves machine extensions and reconciles saved settings while keeping typed fileName', () => {
    expect(machineFileExtension('laser', 'gcode', 'gcode')).toBe('.gcode');
    expect(machineFileExtension('laser', 'gcode', 'dxf')).toBe('.dxf');
    expect(machineFileExtension('pen-plotter', 'dxf', 'dxf')).toBe('.gcode');
    expect(machineFileExtension('drag-knife', 'gcode', 'gcode')).toBe('.gcode');
    expect(machineFileExtension('drag-knife', 'hpgl', 'gcode')).toBe('.plt');
    expect(machineFileExtension('drag-knife', 'dxf', 'gcode')).toBe('.dxf');
    expect(machineFileExtension('cnc-router', 'dxf', 'dxf')).toBe('.nc');

    expect(isMachineDxfFormat({ machine: 'laser', laserFormat: 'dxf', knifeFormat: 'gcode' })).toBe(
      true,
    );
    expect(isMachineDxfFormat({ machine: 'laser', laserFormat: 'gcode', knifeFormat: 'dxf' })).toBe(
      false,
    );
    expect(
      isMachineDxfFormat({ machine: 'drag-knife', laserFormat: 'gcode', knifeFormat: 'dxf' }),
    ).toBe(true);
    expect(
      isMachineDxfFormat({ machine: 'pen-plotter', laserFormat: 'dxf', knifeFormat: 'dxf' }),
    ).toBe(false);

    const layers = [createDefaultSketchLayer()];
    const defaults = createDefaultMachineExportSettings(layers, 'laser', 'Untitled.3da');
    expect(defaults.fileName).toBe('untitled.gcode');
    expect(defaults.laserFormat).toBe('gcode');

    const reconciled = reconcileMachineExportSettings(
      { ...defaults, fileName: 'My-Typed-File.gcode' },
      layers,
      'laser',
      'Untitled.3da',
    );
    expect(reconciled.fileName).toBe('My-Typed-File.gcode');

    const normalized = reconcileMachineExportSettings(
      {
        ...defaults,
        laserFormat: 'unknown' as unknown as 'gcode',
        knifeFormat: 'unknown' as unknown as 'gcode',
        fileName: '',
      },
      layers,
      'laser',
      'Untitled.3da',
    );
    expect(normalized.laserFormat).toBe('gcode');
    expect(normalized.knifeFormat).toBe('gcode');
    expect(normalized.fileName).toBe('untitled.gcode');
    expect(normalized.cnc).toEqual(createDefaultCncSettings(layers));
  });

  it('creates CNC defaults by layer intent, clamps values, and reconciles old documents', () => {
    const layers: readonly SketchLayer[] = [
      createDefaultSketchLayer(),
      { id: 'layer-eng', name: 'Engrave', color: '#ff8a3d', intent: 'engrave' },
      { id: 'layer-scr', name: 'Score', color: '#e3b341', intent: 'score' },
      { id: 'layer-drw', name: 'Draw', color: '#a371f7', intent: 'draw' },
    ];
    const cncDefaults = createDefaultCncSettings(layers);
    expect(cncDefaults.profile).toBe('carvera-air');
    expect(cncDefaults.stockZMm).toBe(6);
    expect(cncDefaults.stockMarginMm).toBe(5);
    expect(cncDefaults.stepDownMm).toBe(1);
    expect(cncDefaults.stepoverPercent).toBe(40);
    expect(cncDefaults.climb).toBe(true);
    expect(cncDefaults.tabsEnabled).toBe(true);
    expect(cncDefaults.tabCount).toBe(4);
    expect(cncDefaults.tabWidthMm).toBe(3);
    expect(cncDefaults.tabHeightMm).toBe(1);
    expect(cncDefaults.feedMmPerMin).toBe(800);
    expect(cncDefaults.plungeMmPerMin).toBe(300);
    expect(cncDefaults.spindleRpm).toBe(12000);
    expect(cncDefaults.safeZMm).toBe(5);
    expect(cncDefaults.layers['layer-cut']).toEqual({
      operation: 'profile-outside',
      depthMm: 6.2,
      tool: 't1',
    });
    expect(cncDefaults.layers['layer-eng']).toEqual({
      operation: 'engrave',
      depthMm: 0.3,
      tool: 't3',
    });
    expect(cncDefaults.layers['layer-scr']?.operation).toBe('off');
    expect(cncDefaults.layers['layer-drw']?.operation).toBe('off');

    const clamped = reconcileCncSettings(
      {
        stockZMm: 999,
        stockMarginMm: -5,
        stepDownMm: 0.001,
        stepoverPercent: 200,
        feedMmPerMin: 0,
        plungeMmPerMin: 9000,
        spindleRpm: 18000,
        safeZMm: 99,
        layers: {
          'layer-cut': { operation: 'pocket', depthMm: 0.001, tool: 't2' },
        },
      },
      layers,
    );
    expect(clamped.stockZMm).toBe(130);
    expect(clamped.stockMarginMm).toBe(0);
    expect(clamped.stepDownMm).toBe(0.05);
    expect(clamped.stepoverPercent).toBe(90);
    expect(clamped.feedMmPerMin).toBe(1);
    expect(clamped.plungeMmPerMin).toBe(6000);
    expect(clamped.spindleRpm).toBe(13000);
    expect(clamped.safeZMm).toBe(50);
    expect(clamped.layers['layer-cut']).toEqual({ operation: 'pocket', depthMm: 0.05, tool: 't2' });
    expect(clamped.layers['layer-eng']).toEqual({ operation: 'engrave', depthMm: 0.3, tool: 't3' });

    const cncMachine = createDefaultMachineExportSettings(layers, 'cnc-router', 'Untitled.3da');
    expect(cncMachine.fileName).toBe('untitled.nc');
  });
});
