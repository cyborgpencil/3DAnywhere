import type { Tool } from '@3da/core';
import { ARC_PARAMS } from './arc/params';
import { CIRCLE_PARAMS } from './circle/params';
import { LINE_PARAMS } from './line/params';
import { NODE_PARAMS } from './node/params';
import { RECT_PARAMS } from './rect/params';

/** Everything about a sketch tool except its session code, so rails and shortcuts need no tool code. */
export type SketchToolDescriptor = Omit<Tool, 'start'>;

export const NODE_TOOL_ID = 'sketch.node';
export const LINE_TOOL_ID = 'sketch.line';
export const RECT_TOOL_ID = 'sketch.rect';
export const CIRCLE_TOOL_ID = 'sketch.circle';
export const ARC_TOOL_ID = 'sketch.arc';

export const NODE_TOOL_DESCRIPTOR: SketchToolDescriptor = {
  id: NODE_TOOL_ID,
  label: 'Node',
  modes: ['sketch'],
  rail: { group: 'right-lower', icon: 'node', order: 10 },
  params: NODE_PARAMS,
};

export const LINE_TOOL_DESCRIPTOR: SketchToolDescriptor = {
  id: LINE_TOOL_ID,
  label: 'Line',
  modes: ['sketch'],
  rail: { group: 'right-upper', icon: 'line', order: 10 },
  params: LINE_PARAMS,
};

export const RECT_TOOL_DESCRIPTOR: SketchToolDescriptor = {
  id: RECT_TOOL_ID,
  label: 'Rectangle',
  modes: ['sketch'],
  rail: { group: 'right-upper', icon: 'rect', order: 20 },
  params: RECT_PARAMS,
};

export const CIRCLE_TOOL_DESCRIPTOR: SketchToolDescriptor = {
  id: CIRCLE_TOOL_ID,
  label: 'Circle',
  modes: ['sketch'],
  rail: { group: 'right-upper', icon: 'circle', order: 30 },
  params: CIRCLE_PARAMS,
};

export const ARC_TOOL_DESCRIPTOR: SketchToolDescriptor = {
  id: ARC_TOOL_ID,
  label: 'Arc',
  modes: ['sketch'],
  rail: { group: 'right-lower', icon: 'arc', order: 20 },
  params: ARC_PARAMS,
};

/** The five Step 1 sketch tools in registration order (Node, Line, Rect, Circle, Arc). */
export const STEP1_SKETCH_TOOL_DESCRIPTORS: readonly SketchToolDescriptor[] = [
  NODE_TOOL_DESCRIPTOR,
  LINE_TOOL_DESCRIPTOR,
  RECT_TOOL_DESCRIPTOR,
  CIRCLE_TOOL_DESCRIPTOR,
  ARC_TOOL_DESCRIPTOR,
];

export const STEP1_SKETCH_TOOL_IDS = [
  NODE_TOOL_ID,
  LINE_TOOL_ID,
  RECT_TOOL_ID,
  CIRCLE_TOOL_ID,
  ARC_TOOL_ID,
] as const;
