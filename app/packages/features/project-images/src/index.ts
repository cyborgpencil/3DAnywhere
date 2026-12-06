export { PROJECT_IMAGES_MANIFEST } from './manifest';
export {
  SYNTHETIC_IMAGES_FOLDER_ID,
  buildProjectImageOutlinerRows,
  createImageNode,
  isImagePickable,
  type CreateImageNodeInput,
  type ImageOutlinerCallbacks,
  type OutlinerImageVisualState,
} from './imageOutliner';
export {
  collectOffsetPlanes,
  computeLookAtImageCamera,
  formatImagePlacementSummary,
  formatPlaneSourceLabel,
  imageWorldPlaneFrame,
  pickFaceSourceForImage,
  resolvePlacementFromSource,
  syncDocumentFaceImages,
  type BasePlaneKey,
  type FacePlaneInfo,
  type FaceStatusResult,
  type ImageHostAdapters,
  type ImagePlaneFrame,
  type OffsetPlaneOption,
  type SelectedFacePickResult,
} from './imagePlacement';
export {
  computeScaleSpanPx,
  computeTwoPointScale,
  formatScaleRatioReadout,
  formatScaledImageSize,
  imagePixelToPlanePoint,
  planePointToImagePixel,
  screenPointToImagePlane,
  type ScaleComputation,
  type ScaleImagePoint,
} from './imageScale';
export {
  PLACE_IMAGE_OFFSET_KEY,
  PlaceImagePanel,
  type PlaceImagePanelProps,
} from './PlaceImagePanel';
export { PlaceImageOverlay, type PlaceImageOverlayProps } from './PlaceImageOverlay';
export {
  SCALE_IMAGE_DISTANCE_KEY,
  ScaleImagePanel,
  type ScaleImagePanelProps,
} from './ScaleImagePanel';
export { ScaleImageOverlay, type ScaleImageOverlayProps } from './ScaleImageOverlay';
export { RemoveImageDialog, type RemoveImageDialogProps } from './RemoveImageDialog';
