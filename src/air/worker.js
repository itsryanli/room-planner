// Runs the airflow solver in a Web Worker, so dragging stays smooth.
//
// In:  { type: 'init', room, catalog, baseline? }     room is the output of prepareRoom()
//      { type: 'layout', layout, id }                 simulate this layout from now on
//      { type: 'compare', layouts, id }               simulate each layout once and report its probes
//      { type: 'cancel' }                             drop any comparison
// Out: { type: 'baseline-progress', done, field }     only while the empty room is being worked out
//      { type: 'baseline', baseline, fresh }
//      { type: 'air', id, field, probes, done }       probes in m/s, field in raw m/s (multiply by baseline.scale)
//      { type: 'compare-progress', id, index, count, done }  then  { type: 'compared', id, probes: [] }
//      { type: 'error', message }
import { createFurniture } from '../furniture.js';
import { Air } from './solver.js';
import { AVERAGE_SECONDS, SETTLE_SECONDS, packBaseline, velocityOf } from './baseline.js';
import wasmUrl from './lbm.wasm?url';

const SETTLE = 5; // simulated seconds before the running mean counts fully
const AVERAGE = 13;
const COMPARE_SETTLE = 6;
const COMPARE_AVERAGE = 10;

let module, room, furniture, baseline, start, live;
let layout = [];
let layoutId = 0;
let clock = Infinity;
let compare = null;
let lastPost = 0;
let running = false;

const breathe = () =>
  new Promise(resolve => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = resolve;
    port2.postMessage(0);
  });
const due = ms => performance.now() - lastPost > ms;
const post = (message, transfer) => {
  lastPost = performance.now();
  postMessage(message, transfer);
};
const fieldOf = air => new Float32Array(air.mean);
const scaled = probes => Object.fromEntries(Object.entries(probes).map(([k, v]) => [k, v * baseline.scale]));

async function findBaseline() {
  const air = new Air(module, room, furniture);
  const total = SETTLE_SECONDS + AVERAGE_SECONDS;
  for (let t = 0; t < total; t += 0.2) {
    air.run(0.2);
    if (t < SETTLE_SECONDS) air.capMean(40);
    else if (t - 0.2 < SETTLE_SECONDS) air.restartMean();
    if (due(250)) {
      const field = fieldOf(air);
      post({ type: 'baseline-progress', done: t / total, field }, [field.buffer]);
    }
    await breathe();
  }
  return packBaseline(air);
}

function stepLive() {
  const before = clock;
  live.run(0.12);
  clock += 0.12;
  if (clock < SETTLE) live.capMean(60);
  else if (before < SETTLE) live.capMean(20);
  const done = Math.min(1, clock / (SETTLE + AVERAGE));
  if (!due(250) && done < 1) return;
  const field = fieldOf(live);
  post({ type: 'air', id: layoutId, field, probes: scaled(live.probe(layout)), done }, [field.buffer]);
}

function stepCompare() {
  const job = compare;
  const next = job.layouts[job.index];
  if (!next) {
    post({ type: 'compared', id: job.id, probes: job.results });
    compare = null;
    return;
  }
  if (!job.air) {
    job.air = new Air(module, room, furniture);
    job.air.setLayout(next);
    job.air.seed(start, baseline.force);
    job.time = 0;
  }
  job.air.run(0.2, job.time >= COMPARE_SETTLE);
  job.time += 0.2;
  const total = COMPARE_SETTLE + COMPARE_AVERAGE;
  if (job.time >= total) {
    job.results.push(scaled(job.air.probe(next)));
    job.air = null;
    job.index++;
  }
  if (due(200)) {
    const done = (job.index + (job.air ? job.time / total : 0)) / job.layouts.length;
    post({
      type: 'compare-progress',
      id: job.id,
      index: Math.min(job.index, job.layouts.length - 1),
      count: job.layouts.length,
      done,
    });
  }
}

async function loop() {
  if (running || !baseline) return;
  running = true;
  while (compare || clock < SETTLE + AVERAGE) {
    if (compare) stepCompare();
    else stepLive();
    await breathe();
  }
  running = false;
}

async function init(message) {
  room = message.room;
  furniture = createFurniture(message.catalog);
  module ??= await WebAssembly.compile(await (await fetch(wasmUrl)).arrayBuffer());
  live = new Air(module, room, furniture);
  baseline = message.baseline || (await findBaseline());
  start = velocityOf(baseline);
  post({ type: 'baseline', baseline, fresh: !message.baseline });
  live.setLayout(layout);
  live.seed(start, baseline.force);
  loop();
}

onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') await init(data);
    if (data.type === 'layout') {
      layout = data.layout;
      layoutId = data.id;
      clock = 0;
      if (baseline) live.setLayout(layout);
      loop();
    }
    if (data.type === 'compare') {
      compare = { id: data.id, layouts: data.layouts, index: 0, results: [], air: null };
      loop();
    }
    if (data.type === 'cancel') compare = null;
  } catch (error) {
    running = false;
    postMessage({ type: 'error', message: error.message });
  }
};
