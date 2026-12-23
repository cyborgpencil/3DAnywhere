import { bindComputeWorkerHost, type ComputeWorkerHostScope } from '@3da/compute';
import { runSpiceSimJob, SPICE_SIM_JOB_KIND } from './spiceSimJob';

const workerSelf = self as unknown as ComputeWorkerHostScope;

bindComputeWorkerHost(workerSelf, {
  [SPICE_SIM_JOB_KIND]: runSpiceSimJob,
});
