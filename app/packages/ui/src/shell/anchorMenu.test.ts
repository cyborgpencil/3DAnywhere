import { describe, expect, it } from 'vitest';
import { anchorMenuBesideControl } from './anchorMenu';

describe('anchorMenuBesideControl', () => {
  const menu = { width: 262, height: 364 };
  const desktop = { width: 1280, height: 720 };

  it('anchors a right-rail menu to the button and keeps it on screen', () => {
    const pos = anchorMenuBesideControl({ x: 1203, y: 360, width: 64, height: 46 }, menu, desktop);
    expect(pos.x + menu.width).toBe(1203 - 8);
    expect(pos.y).toBe(201);
    expect(pos.x).toBeGreaterThanOrEqual(8);
    expect(pos.y).toBeGreaterThanOrEqual(8);
    expect(pos.x + menu.width).toBeLessThanOrEqual(desktop.width - 8);
    expect(pos.y + menu.height).toBeLessThanOrEqual(desktop.height - 8);
  });

  it('clamps a menu that would hang off the top or the bottom', () => {
    const top = anchorMenuBesideControl({ x: 1203, y: 0, width: 64, height: 46 }, menu, desktop);
    expect(top.y).toBe(8);
    const bottom = anchorMenuBesideControl(
      { x: 1203, y: 700, width: 64, height: 46 },
      menu,
      desktop,
    );
    expect(bottom.y + menu.height).toBe(desktop.height - 8);
  });

  it('keeps an inner-screen menu on the button side of the fold', () => {
    const pos = anchorMenuBesideControl(
      { x: 678, y: 420, width: 58, height: 44 },
      { width: 262, height: 390 },
      { width: 752, height: 835 },
    );
    expect(pos.x).toBeGreaterThanOrEqual(384);
    expect(pos.x + 262).toBeLessThanOrEqual(752 - 8);
    expect(pos.y).toBeGreaterThanOrEqual(8);
    expect(pos.y + 390).toBeLessThanOrEqual(835 - 8);
  });
});
