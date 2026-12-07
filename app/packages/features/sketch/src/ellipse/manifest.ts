import type { SketchToolDescriptor } from '../manifest';
import { ELLIPSE_PARAMS } from './params';

export const ELLIPSE_TOOL_ID = 'sketch.ellipse';

export const ELLIPSE_TOOL_DESCRIPTOR: SketchToolDescriptor = {
  id: ELLIPSE_TOOL_ID,
  label: 'Ellipse',
  modes: ['sketch'],
  rail: { group: 'left-lower', icon: 'ellipse', order: 52 },
  params: ELLIPSE_PARAMS,
};
