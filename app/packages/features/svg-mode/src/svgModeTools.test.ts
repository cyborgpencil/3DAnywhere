import { describe, expect, it, vi } from 'vitest';
import { SVG_MODE_COMMAND_ENTRIES } from './manifest';
import { buildSvgModeRailActions } from './svgModeTools';

describe('svgModeTools', () => {
  it('exposes the 8 SVG Mode rail buttons in order and disables Extrude when no closed regions exist', () => {
    const onToggleLayers = vi.fn();
    const actions = buildSvgModeRailActions({
      layersOpen: false,
      offsetOpen: false,
      hatchOpen: true,
      strokeOutlineOpen: false,
      combineRegionsOpen: false,
      traceOpen: false,
      machineOpen: false,
      hasSketch: true,
      hasExtrudeRegions: false,
      onToggleLayers,
      onOpenOffset: vi.fn(),
      onOpenHatch: vi.fn(),
      onOpenStrokeOutline: vi.fn(),
      onOpenCombineRegions: vi.fn(),
      onOpenTrace: vi.fn(),
      onOpenSvgExtrude: vi.fn(),
      onOpenMachine: vi.fn(),
    });
    expect(actions.map((a) => a.label)).toEqual([
      'Layers',
      'Offset',
      'Hatch',
      'Outline',
      'Combine',
      'Trace',
      'Extrude',
      'Machine',
    ]);
    expect(actions.find((a) => a.id === 'svg.hatch')?.active).toBe(true);
    expect(actions.find((a) => a.id === 'svg.extrude')?.enabled).toBe(false);
    actions[0]?.onTap?.();
    expect(onToggleLayers).toHaveBeenCalledTimes(1);
    expect(SVG_MODE_COMMAND_ENTRIES.some((c) => c.id === 'tool.traceImage')).toBe(true);
    expect(SVG_MODE_COMMAND_ENTRIES.some((c) => c.id === 'tool.svgExtrude')).toBe(true);
  });
});
