import { bindComputeWorkerHost, type ComputeWorkerHostScope } from '@3da/compute';
import {
  CAM_25D_JOB_KIND,
  CAM_3D_RELIEF_JOB_KIND,
  CAM_4AXIS_JOB_KIND,
  CAM_CONTOUR_JOB_KIND,
  CAM_CYLINDER_SIM_JOB_KIND,
  CAM_DRILLING_JOB_KIND,
  CAM_FINISHING_JOB_KIND,
  CAM_LASER_GEN_JOB_KIND,
  CAM_LASER_SIM_JOB_KIND,
  CAM_ROUGHING_JOB_KIND,
  CAM_SIMULATE_JOB_KIND,
  runCam25dComputeJob,
  runCam3dReliefComputeJob,
  runCam4AxisComputeJob,
  runCamContourComputeJob,
  runCamCylinderSimComputeJob,
  runCamDrillingComputeJob,
  runCamFinishingComputeJob,
  runCamLaserGenComputeJob,
  runCamLaserSimComputeJob,
  runCamRoughingComputeJob,
  runCamSimulateComputeJob,
} from './camEngineJob';

const workerSelf = self as unknown as ComputeWorkerHostScope;

bindComputeWorkerHost(workerSelf, {
  [CAM_FINISHING_JOB_KIND]: runCamFinishingComputeJob,
  [CAM_ROUGHING_JOB_KIND]: runCamRoughingComputeJob,
  [CAM_CONTOUR_JOB_KIND]: runCamContourComputeJob,
  [CAM_DRILLING_JOB_KIND]: runCamDrillingComputeJob,
  [CAM_SIMULATE_JOB_KIND]: runCamSimulateComputeJob,
  [CAM_25D_JOB_KIND]: runCam25dComputeJob,
  [CAM_3D_RELIEF_JOB_KIND]: runCam3dReliefComputeJob,
  [CAM_4AXIS_JOB_KIND]: runCam4AxisComputeJob,
  [CAM_CYLINDER_SIM_JOB_KIND]: runCamCylinderSimComputeJob,
  [CAM_LASER_GEN_JOB_KIND]: runCamLaserGenComputeJob,
  [CAM_LASER_SIM_JOB_KIND]: runCamLaserSimComputeJob,
});
