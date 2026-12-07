import type { SketchToolDescriptor } from '../manifest';
import { SPLINE_PARAMS } from './params';

export const SPLINE_TOOL_ID = 'sketch.spline';

export const SPLINE_TOOL_DESCRIPTOR: SketchToolDescriptor = {
  id: SPLINE_TOOL_ID,
  label: 'Spline',
  modes: ['sketch'],
  rail: { group: 'left-lower', icon: 'spline', order: 53 },
  params: SPLINE_PARAMS,
};
