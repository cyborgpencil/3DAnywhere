import { bindComputeWorkerHost, type ComputeWorkerHostScope } from '@3da/compute';
import { TRACE_IMAGE_JOB_KIND, runTraceImageComputeJob } from './traceImageJob';

const workerSelf = self as unknown as ComputeWorkerHostScope;

bindComputeWorkerHost(workerSelf, {
  [TRACE_IMAGE_JOB_KIND]: runTraceImageComputeJob,
});
