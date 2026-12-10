import { bindComputeWorkerHost, type ComputeWorkerHostScope } from '@3da/compute';
import { MESH_BOOLEAN_JOB_KIND, runMeshBooleanJob } from './meshBooleanJob';

const workerSelf = self as unknown as ComputeWorkerHostScope;

bindComputeWorkerHost(workerSelf, {
  [MESH_BOOLEAN_JOB_KIND]: runMeshBooleanJob,
});
