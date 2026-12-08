import { bindComputeWorkerHost, type ComputeWorkerHostScope } from '@3da/compute';
import { CAM_FINISHING_JOB_KIND, runCamFinishingComputeJob } from './camEngineJob';

const workerSelf = self as unknown as ComputeWorkerHostScope;

bindComputeWorkerHost(workerSelf, {
  [CAM_FINISHING_JOB_KIND]: runCamFinishingComputeJob,
});
