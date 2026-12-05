import {
  createCncSimJobRunner,
  type CncSimWorkerRequest,
  type CncSimWorkerResponse,
} from './cncSimulationJob';

type SimWorkerScope = {
  onmessage: ((event: MessageEvent<CncSimWorkerRequest>) => void) | null;
  postMessage: (message: CncSimWorkerResponse) => void;
};

const workerSelf = self as unknown as SimWorkerScope;
const runner = createCncSimJobRunner((message) => {
  workerSelf.postMessage(message);
});

workerSelf.onmessage = (event: MessageEvent<CncSimWorkerRequest>): void => {
  void runner.handleMessage(event.data);
};
