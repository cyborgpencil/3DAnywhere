import { bindComputeWorkerHost, type ComputeWorkerHostScope } from '@3da/compute';
import { CNC_SIM_JOB_KIND, runCncSimComputeJob } from './cncSimulationJob';

const workerSelf = self as unknown as ComputeWorkerHostScope;

bindComputeWorkerHost(workerSelf, {
  [CNC_SIM_JOB_KIND]: runCncSimComputeJob,
});
