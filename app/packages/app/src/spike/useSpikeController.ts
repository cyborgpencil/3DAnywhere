import { useCallback, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_MAX_POINTER_TRACE_EVENTS,
  collectDeviceInfo,
  formatDeviceInfoEntries,
  trimPointerTraceEvents,
  type PointerTraceEvent,
} from '@3da/input';
import { copySpikeJson, downloadSpikeJson, postSpikeResults, type SendStatus } from './actions';
import { buildSpikeResultPayload, type SpikeBenchmarkRun } from './gates';
import { runAllSpikeBenchmarks } from './runner';
import { collectWasmFeatures } from './wasmProbe';

export type SpikeRunState = 'idle' | 'running' | 'done' | 'error';

function usePointerTraceState(onTouch: (ts: string) => void) {
  const [pointerEvents, setPointerEvents] = useState<readonly PointerTraceEvent[]>([]);
  const [totalPointerEvents, setTotalPointerEvents] = useState<number>(0);

  const recordPointer = useCallback(
    (event: PointerTraceEvent) => {
      setTotalPointerEvents((prev) => prev + 1);
      setPointerEvents((prev) =>
        trimPointerTraceEvents([...prev, event], DEFAULT_MAX_POINTER_TRACE_EVENTS),
      );
      onTouch(new Date().toISOString());
    },
    [onTouch],
  );

  const clearPointer = useCallback(() => {
    setPointerEvents([]);
    setTotalPointerEvents(0);
    onTouch(new Date().toISOString());
  }, [onTouch]);

  return { pointerEvents, totalPointerEvents, recordPointer, clearPointer };
}

function useSpikeResultActions(
  jsonText: string,
  payloadTimestamp: string,
  setBenchmark: (benchmark: SpikeBenchmarkRun | null) => void,
  setRunState: (state: SpikeRunState) => void,
  setStageText: (text: string) => void,
  setSendStatus: (status: SendStatus | null) => void,
  setPayloadTimestamp: (stamp: string) => void,
) {
  const isRunningRef = useRef(false);

  const runAll = useCallback(() => {
    if (isRunningRef.current) {
      return;
    }
    isRunningRef.current = true;
    setRunState('running');
    setSendStatus(null);
    setStageText('Starting Phase 0 spike...');
    void runAllSpikeBenchmarks(setStageText)
      .then((result) => {
        setBenchmark(result);
        setPayloadTimestamp(new Date().toISOString());
        setRunState('done');
        setStageText('Completed all Phase 0 measurements.');
      })
      .catch((error: unknown) => {
        setRunState('error');
        setStageText(`Error: ${error instanceof Error ? error.message : String(error)}`);
      })
      .finally(() => {
        isRunningRef.current = false;
      });
  }, [setBenchmark, setPayloadTimestamp, setRunState, setSendStatus, setStageText]);

  const sendResults = useCallback(() => {
    setSendStatus({ tone: 'info', message: 'Sending results to /api/spike-results...' });
    void postSpikeResults(jsonText).then(setSendStatus);
  }, [jsonText, setSendStatus]);

  const downloadJson = useCallback(() => {
    setSendStatus(downloadSpikeJson(jsonText, payloadTimestamp));
  }, [jsonText, payloadTimestamp, setSendStatus]);

  const copyJson = useCallback(() => {
    void copySpikeJson(jsonText).then(setSendStatus);
  }, [jsonText, setSendStatus]);

  return { runAll, sendResults, downloadJson, copyJson };
}

export function useSpikeController() {
  const deviceInfo = useMemo(() => collectDeviceInfo(), []);
  const deviceRows = useMemo(() => formatDeviceInfoEntries(deviceInfo), [deviceInfo]);
  const wasmFeatures = useMemo(() => collectWasmFeatures(), []);
  const [runState, setRunState] = useState<SpikeRunState>('idle');
  const [stageText, setStageText] = useState<string>('Ready');
  const [benchmark, setBenchmark] = useState<SpikeBenchmarkRun | null>(null);
  const [sendStatus, setSendStatus] = useState<SendStatus | null>(null);
  const [payloadTimestamp, setPayloadTimestamp] = useState<string>(() => new Date().toISOString());
  const trace = usePointerTraceState(setPayloadTimestamp);

  const payload = useMemo(
    () =>
      buildSpikeResultPayload({
        deviceInfo,
        wasmFeatures,
        benchmark,
        pointerEvents: trace.pointerEvents,
        totalPointerEventsRecorded: trace.totalPointerEvents,
        generatedAt: payloadTimestamp,
      }),
    [
      benchmark,
      deviceInfo,
      payloadTimestamp,
      trace.pointerEvents,
      trace.totalPointerEvents,
      wasmFeatures,
    ],
  );
  const jsonText = useMemo(() => JSON.stringify(payload, null, 2), [payload]);
  const actions = useSpikeResultActions(
    jsonText,
    payloadTimestamp,
    setBenchmark,
    setRunState,
    setStageText,
    setSendStatus,
    setPayloadTimestamp,
  );

  return {
    deviceRows,
    wasmFeatures,
    runState,
    stageText,
    benchmark,
    pointerEvents: trace.pointerEvents,
    totalPointerEvents: trace.totalPointerEvents,
    sendStatus,
    payload,
    jsonText,
    recordPointer: trace.recordPointer,
    clearPointer: trace.clearPointer,
    runAll: actions.runAll,
    sendResults: actions.sendResults,
    downloadJson: actions.downloadJson,
    copyJson: actions.copyJson,
  };
}
