// Monte Carlo worker: keeps the 6,000-season simulations off the main
// thread so first paint and scrolling never wait on them. Built to
// assets/sim-worker.js (and staging/assets/) by build.mjs; the page
// falls back to chunked main-thread runs if this file cannot load
// (e.g. the single-file preview), so it must stay a plain script with
// no imports beyond lib.ts.
import { simulate, type SimRequest, type SimResponse, type Snapshot } from "./lib";

let snap: Snapshot | null = null;

self.onmessage = (event: MessageEvent<SimRequest>) => {
  const { id, jobs } = event.data;
  if (event.data.snap) snap = event.data.snap;
  if (!snap) return;
  for (const job of jobs) {
    const result = simulate(snap, job.scenario, job.cityDeducted);
    const response: SimResponse = { id, key: job.key, result };
    self.postMessage(response);
  }
};
