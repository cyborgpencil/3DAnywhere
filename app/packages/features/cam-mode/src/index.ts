export { CAM_MODE_RAIL_DESCRIPTORS } from './manifest';
export {
  DEFAULT_CAM_SETUP,
  DEFAULT_CAM_TOOLS,
  DEFAULT_FINISHING_OP,
  computeBodiesBoundsMm,
  computeStockBox,
  resolveCamProject,
  type Bounds3D,
  type IndexedMeshData,
} from './camDefaults';
export {
  buildDropTriangles,
  dropCutterZAt,
  generateParallelFinishing,
  generateWaterlineFinishing,
  type CamToolpathResult,
  type DropTriangle,
  type FinishingToolpathInput,
} from './dropCutter';
export { CAM_FINISHING_JOB_KIND, runCamFinishingComputeJob } from './camEngineJob';
export { generateCamGcode, type GenerateGcodeInput } from './gcodePost';
export { CamSetupPanel } from './CamSetupPanel';
export { CamToolLibraryPanel } from './CamToolLibraryPanel';
export { CamFinishingPanel, type FinishingDraft } from './CamFinishingPanel';
