import type { Tool } from '@3da/core';
import { ARC_TOOL_ID, createArcTool } from './arc/tool';
import { CIRCLE_TOOL_ID, createCircleTool } from './circle/tool';
import { LINE_TOOL_ID, createLineTool } from './line/tool';
import { NODE_TOOL_ID, createNodeTool } from './node/tool';
import { RECT_TOOL_ID, createRectTool } from './rect/tool';

export { ARC_PARAMS } from './arc/params';
export { ARC_TOOL_ID, createArcTool } from './arc/tool';
export { CIRCLE_PARAMS } from './circle/params';
export { CIRCLE_TOOL_ID, createCircleTool } from './circle/tool';
export { LINE_PARAMS, type LineTypeOption } from './line/params';
export { LINE_TOOL_ID, createLineTool } from './line/tool';
export { NODE_PARAMS, type NodeTypeOption } from './node/params';
export { NODE_TOOL_ID, createNodeTool } from './node/tool';
export { RECT_PARAMS } from './rect/params';
export { RECT_TOOL_ID, createRectTool } from './rect/tool';

export const STEP1_SKETCH_TOOL_IDS = [
  NODE_TOOL_ID,
  LINE_TOOL_ID,
  RECT_TOOL_ID,
  CIRCLE_TOOL_ID,
  ARC_TOOL_ID,
] as const;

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
