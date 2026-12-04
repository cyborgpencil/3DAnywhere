import { describe, expect, it, vi } from 'vitest';
import { runDesktopAction, type DesktopEditContext } from './desktopActions';

function ctx(overrides: Partial<DesktopEditContext> = {}): DesktopEditContext {
  return {
    runtime: {} as DesktopEditContext['runtime'],
    sketchOpen: false,
    toolBusy: false,
    solids: [],
    selectedSolids: [],
    setSelectedSolids: vi.fn(),
    showToast: vi.fn(),
    setOpenMenu: vi.fn(),
    onConstruct: vi.fn(),
    ...overrides,
  };
}

describe('select.* desktop actions (keys 1/2/3)', () => {
  it('maps 1/2/3 to vertex, edge and face, and Tab to the Body toggle', () => {
    const onSelectMode = vi.fn((mode: string) => mode.length > 0);
    const c = ctx({ onSelectMode });
    expect(runDesktopAction(c, 'select.vertex')).toBe(true);
    expect(runDesktopAction(c, 'select.edge')).toBe(true);
    expect(runDesktopAction(c, 'select.face')).toBe(true);
    expect(runDesktopAction(c, 'select.toggleBody')).toBe(true);
    expect(onSelectMode.mock.calls.map((call) => call[0])).toEqual([
      'vertex',
      'edge',
      'face',
      'toggle',
    ]);
  });

  it('leaves the key alone when the bar is hidden or a tool is busy', () => {
    expect(runDesktopAction(ctx({ onSelectMode: () => false }), 'select.edge')).toBe(false);
    expect(runDesktopAction(ctx(), 'select.edge')).toBe(false);
    const onSelectMode = vi.fn((mode: string) => mode.length > 0);
    expect(runDesktopAction(ctx({ toolBusy: true, onSelectMode }), 'select.face')).toBe(false);
    expect(onSelectMode).not.toHaveBeenCalled();
  });
});
