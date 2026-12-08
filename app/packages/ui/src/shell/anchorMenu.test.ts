import { describe, expect, it } from 'vitest';
import { CARD_SIZE, getViewCubeLayout } from '../view-cube/viewCubeLayout';
import { anchorMenuBesideControl } from './anchorMenu';
import type { LayoutRect, ViewportSize } from './layout';

function overlapsCube(
  pos: { readonly x: number; readonly y: number },
  menu: { readonly width: number; readonly height: number },
  viewport: ViewportSize,
): boolean {
  const cube = getViewCubeLayout(viewport);
  const card: LayoutRect = {
    x: cube.cubeX,
    y: cube.cubeY,
    width: CARD_SIZE.width,
    height: CARD_SIZE.height,
  };
  const placed: LayoutRect = { x: pos.x, y: pos.y, width: menu.width, height: menu.height };
  const gap = 8;
  return (
    placed.x < card.x + card.width + gap &&
    placed.x + placed.width + gap > card.x &&
    placed.y < card.y + card.height + gap &&
    placed.y + placed.height + gap > card.y
  );
}

describe('anchorMenuBesideControl', () => {
  const menu = { width: 262, height: 364 };
  const desktop = { width: 1280, height: 720 };

  it('anchors a right-rail menu to the button and keeps it on screen', () => {
    const pos = anchorMenuBesideControl({ x: 1203, y: 360, width: 64, height: 46 }, menu, desktop);
    expect(pos.x + menu.width).toBe(1203 - 8);
    expect(overlapsCube(pos, menu, desktop)).toBe(false);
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
    expect(bottom.y + menu.height).toBeLessThanOrEqual(desktop.height - 8);
    expect(overlapsCube(bottom, menu, desktop)).toBe(false);
  });

  it('keeps an inner-screen menu on the button side of the fold', () => {
    const inner = { width: 752, height: 835 };
    const innerMenu = { width: 262, height: 390 };
    const pos = anchorMenuBesideControl(
      { x: 678, y: 420, width: 58, height: 44 },
      innerMenu,
      inner,
    );
    expect(pos.x).toBeGreaterThanOrEqual(384);
    expect(pos.x + 262).toBeLessThanOrEqual(752 - 8);
    expect(pos.y).toBeGreaterThanOrEqual(8);
    expect(pos.y + 390).toBeLessThanOrEqual(835 - 8);
    expect(overlapsCube(pos, innerMenu, inner)).toBe(false);
  });
});
