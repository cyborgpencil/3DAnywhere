import { createLazyFeatureLoader } from '../featureHost/createLazyFeatureLoader';
import type * as MaterialsFeatureNs from '../../../features/materials/src/index';

export type MaterialsFeatureModule = typeof MaterialsFeatureNs;

const loader = createLazyFeatureLoader<MaterialsFeatureModule>(
  () => import('../../../features/materials/src/index'),
);

export const getLoadedMaterialsFeature = loader.getLoaded;
export const loadMaterialsFeature = loader.load;
