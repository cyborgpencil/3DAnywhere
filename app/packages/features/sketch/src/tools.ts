import type { Tool } from '@3da/core';
import { createArcTool } from './arc/tool';
import { createCircleTool } from './circle/tool';
import { createLineTool } from './line/tool';
import { createNodeTool } from './node/tool';
import { createRectTool } from './rect/tool';

/** Creates all five Step 1 sketch tools (Node, Line, Rect, Circle, Arc). */
export function createStep1SketchTools(): readonly Tool[] {
  return [
    createNodeTool(),
    createLineTool(),
    createRectTool(),
    createCircleTool(),
    createArcTool(),
  ];
}
