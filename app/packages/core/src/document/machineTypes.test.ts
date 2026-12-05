import { describe, expect, it } from 'vitest';
import { createDefaultSketchLayer } from './layers';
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
  });
});
