import type { SketchToolDescriptor } from '../manifest';
import { POLYGON_PARAMS } from './params';

export const POLYGON_TOOL_ID = 'sketch.polygon';

export const POLYGON_TOOL_DESCRIPTOR: SketchToolDescriptor = {
  id: POLYGON_TOOL_ID,
  label: 'Polygon',
  modes: ['sketch'],
  rail: { group: 'left-upper', icon: 'polygon', order: 45 },
  params: POLYGON_PARAMS,
};
