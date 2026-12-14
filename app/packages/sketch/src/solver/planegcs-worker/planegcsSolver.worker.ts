import { initPlanegcsSolver } from '../planegcsSolver';
import {
  createPlanegcsWorkerMessageHandler,
  type SketchSolverWorkerRequest,
} from '../solverWorkerProtocol';

const workerSelf = self as unknown as {
  readonly postMessage: (message: unknown) => void;
  readonly addEventListener: (
    type: 'message',
    listener: (event: MessageEvent<SketchSolverWorkerRequest>) => void,
  ) => void;
};

const handleMessage = createPlanegcsWorkerMessageHandler(
  (response) => {
    workerSelf.postMessage(response);
  },
  (options) => initPlanegcsSolver(options),
);

workerSelf.addEventListener('message', (event) => {
  handleMessage(event.data);
});
