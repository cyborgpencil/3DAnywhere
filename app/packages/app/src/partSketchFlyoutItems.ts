import type { RailFlyoutItem } from '@3da/ui';

/** Builds Part mode's left-rail Sketch flyout entries (New sketch, draw tools, 3D Sketch, Send sketch). */
export function buildPartSketchItems(
  activeToolId: string | null,
  onStartSketchAnywhereTool: ((toolId: string) => void) | undefined,
  onCreate3DSketch: (() => void) | undefined,
  onOpenNewSketch: (() => void) | undefined,
  onOpenSendSketch: (() => void) | undefined,
): readonly RailFlyoutItem[] | undefined {
  if (!onStartSketchAnywhereTool) return undefined;
  const item = (
    id: string,
    label: string,
    icon: RailFlyoutItem['icon'],
    testId: string,
    shortcut?: string,
  ): RailFlyoutItem => ({
    id,
    label,
    icon,
    shortcut,
    testId,
    active: activeToolId === id,
    tooltip: shortcut
      ? `${label} (${shortcut}) — sketch on any surface`
      : `${label} — sketch on any surface`,
    onChoose: () => {
      onStartSketchAnywhereTool(id);
    },
  });
  return [
    ...(onOpenNewSketch
      ? [
          {
            id: 'sketch.new',
            label: 'New sketch',
            icon: 'plus' as const,
            testId: 'part-sketch-new',
            active: false,
            tooltip: 'New sketch — pick a plane or face',
            onChoose: onOpenNewSketch,
          },
        ]
      : []),
    item('sketch.line', 'Line', 'line', 'part-sketch-line', 'L'),
    item('sketch.rect', 'Rectangle', 'rect', 'part-sketch-rect', 'R'),
    item('sketch.circle', 'Circle', 'circle', 'part-sketch-circle', 'C'),
    item('sketch.arc', 'Arc', 'arc', 'part-sketch-arc', 'A'),
    item('sketch.node', 'Node', 'node', 'part-sketch-node', 'N'),
    item('sketch.polygon', 'Polygon', 'polygon', 'part-sketch-polygon'),
    item('sketch.ellipse', 'Ellipse', 'ellipse', 'part-sketch-ellipse'),
    item('sketch.spline', 'Spline', 'spline', 'part-sketch-spline', 'S'),
    ...(onCreate3DSketch
      ? [
          {
            id: 'sketch.new3d',
            label: '3D Sketch',
            icon: 'spline' as const,
            testId: 'part-sketch-3d',
            active: false,
            tooltip: '3D Sketch — draw lines, arcs, and splines freely in 3D space',
            onChoose: onCreate3DSketch,
          },
        ]
      : []),
    ...(onOpenSendSketch
      ? [
          {
            id: 'sketch.send',
            label: 'Send sketch…',
            icon: 'move' as const,
            testId: 'part-sketch-send',
            active: false,
            tooltip: 'Move selected sketch geometry to a new sketch or Outliner item',
            onChoose: onOpenSendSketch,
          },
        ]
      : []),
  ];
}
