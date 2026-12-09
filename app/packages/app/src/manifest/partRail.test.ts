import { describe, expect, it, vi } from 'vitest';
import { COMMAND_CATALOG } from '../commandCatalog';
import { PART_FEATURE_MANIFESTS, PART_PLANNED_RAIL_ENTRIES, buildPartRailActions } from './index';

describe('PART_FEATURE_MANIFESTS and buildPartRailActions (R1, R4, R6)', () => {
  it('orders built Part tools first and coming-later tools at the bottom (solid-01)', () => {
    const actions = buildPartRailActions({});
    expect(actions.map((a) => a.id)).toEqual([
      'extrude',
      'revolve',
      'fillet',
      'chamfer',
      'hole',
      'boolean',
      'bridge',
      'split',
      'shell',
      'pattern',
    ]);
    expect(actions.map((a) => a.icon)).toEqual([
      'extrude',
      'revolve',
      'fillet',
      'chamfer',
      'hole',
      'boolean',
      'bridge',
      'split',
      'shell',
      'pattern',
    ]);
  });

  it('uses each manifest disabledReason when disabled and consistent labels/shortcuts when enabled', () => {
    const disabledActions = buildPartRailActions({});
    expect(disabledActions.map((a) => a.disabledReason)).toEqual([
      'Extrude: draw a sketch first',
      'Revolve: draw a closed sketch first',
      'Fillet: create a solid first',
      'Chamfer: create a solid first',
      'Hole: create a body first',
      'Boolean: needs two bodies',
      'Bridge: add two sketch points first',
      'Split body: needs a body',
      'Create a solid body first',
      'Linear pattern: needs a body',
    ]);

    const onSplit = vi.fn();
    const enabledActions = buildPartRailActions({
      extrude: { enabled: true, active: false, onTap: () => undefined },
      revolve: { enabled: true, active: false, onTap: () => undefined },
      fillet: { enabled: true, active: false, onTap: () => undefined },
      chamfer: { enabled: true, active: false, onTap: () => undefined },
      hole: { enabled: true, active: false, onTap: () => undefined },
      boolean: { enabled: true, active: false, onTap: () => undefined },
      bridge: { enabled: true, active: false, onTap: () => undefined },
      split: { enabled: true, active: true, onTap: onSplit },
      pattern: { enabled: true, active: false, onTap: () => undefined },
    });
    expect(
      enabledActions.map((a) => ({
        id: a.id,
        label: a.label,
        tooltipLabel: a.tooltipLabel,
        shortcut: a.shortcut,
        active: a.active,
      })),
    ).toEqual([
      { id: 'extrude', label: 'Extrude', tooltipLabel: undefined, shortcut: 'E', active: false },
      {
        id: 'revolve',
        label: 'Revolve',
        tooltipLabel: undefined,
        shortcut: undefined,
        active: false,
      },
      {
        id: 'fillet',
        label: 'Fillet',
        tooltipLabel: undefined,
        shortcut: 'Shift+F',
        active: false,
      },
      {
        id: 'chamfer',
        label: 'Chamfer',
        tooltipLabel: undefined,
        shortcut: 'Shift+C',
        active: false,
      },
      { id: 'hole', label: 'Hole', tooltipLabel: undefined, shortcut: undefined, active: false },
      { id: 'boolean', label: 'Boolean', tooltipLabel: undefined, shortcut: 'B', active: false },
      {
        id: 'bridge',
        label: 'Bridge',
        tooltipLabel: undefined,
        shortcut: undefined,
        active: false,
      },
      { id: 'split', label: 'Split', tooltipLabel: 'Split body', shortcut: 'X', active: true },
      { id: 'shell', label: 'Shell', tooltipLabel: 'Shell', shortcut: undefined, active: false },
      {
        id: 'pattern',
        label: 'Pattern',
        tooltipLabel: 'Linear pattern',
        shortcut: undefined,
        active: false,
      },
    ]);
  });

  it('allows overriding Part rail descriptors via custom manifests list (R6)', () => {
    const onShell = vi.fn();
    const manifests = [
      ...PART_FEATURE_MANIFESTS.filter((m) => m.railId !== 'shell'),
      {
        id: 'part.shell',
        actionId: 'tool.shell' as const,
        railId: 'shell',
        label: 'Shell',
        modes: ['model' as const],
        rail: { group: 'left-part' as const, icon: 'shell' as const, order: 80 },
        disabledReason: 'Shell: needs a body',
      },
    ];
    const actions = buildPartRailActions(
      { shell: { enabled: true, active: false, onTap: onShell } },
      manifests,
      PART_PLANNED_RAIL_ENTRIES,
    );
    const shell = actions.find((a) => a.id === 'shell');
    expect(shell?.enabled).toBe(true);
    expect(shell?.disabledReason).toBe('Shell: needs a body');
    shell?.onTap?.();
    expect(onShell).toHaveBeenCalledTimes(1);
  });

  it('keeps COMMAND_CATALOG Part tool labels and shortcuts aligned with PART_FEATURE_MANIFESTS', () => {
    for (const manifest of PART_FEATURE_MANIFESTS) {
      const cmd = COMMAND_CATALOG.find((c) => c.id === manifest.actionId);
      expect(cmd?.label).toBe(manifest.tooltipLabel ?? manifest.label);
      expect(cmd?.shortcut).toBe(manifest.shortcut ?? manifest.key?.label);
    }
  });
});
