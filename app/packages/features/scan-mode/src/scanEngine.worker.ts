import { bindComputeWorkerHost, type ComputeWorkerHostScope } from '@3da/compute';
import { SCAN_COMPUTE_JOB_KIND, runScanComputeJob } from './scanEngineJob';

const workerSelf = self as unknown as ComputeWorkerHostScope;

bindComputeWorkerHost(workerSelf, {
  [SCAN_COMPUTE_JOB_KIND]: runScanComputeJob,
});
