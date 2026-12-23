import { bindComputeWorkerHost, type ComputeWorkerHostScope } from '@3da/compute';
import { PCB_AUTOROUTER_JOB_KIND, runPcbAutorouterJob } from './pcbAutorouterJob';

const workerSelf = self as unknown as ComputeWorkerHostScope;

bindComputeWorkerHost(workerSelf, {
  [PCB_AUTOROUTER_JOB_KIND]: runPcbAutorouterJob,
});
