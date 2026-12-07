import type { SketchToolDescriptor } from '../manifest';
import { TRIM_PARAMS } from './params';

export const TRIM_TOOL_ID = 'sketch.trim';

export const TRIM_TOOL_DESCRIPTOR: SketchToolDescriptor = {
  id: TRIM_TOOL_ID,
  label: 'Trim',
  modes: ['sketch'],
  rail: { group: 'left-lower', icon: 'trim', order: 54 },
  params: TRIM_PARAMS,
};
