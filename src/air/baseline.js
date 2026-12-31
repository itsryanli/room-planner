// The baseline is the average airflow in the empty room. It does three jobs:
//   1. every simulation starts from it, so a layout settles in about 6 simulated seconds instead of 24
//   2. it gives the instant estimate shown while you drag
//   3. it sets the scale: the coarse grid runs a little fast, so speeds are scaled until the fastest air
//      1.5 m below the blades matches the fan's rated air velocity
// It takes 10 to 20 seconds to work out, so it is cached in the browser for each room and fan.
export const SOLVER_VERSION = 1;
export const SETTLE_SECONDS = 24;
export const AVERAGE_SECONDS = 12;
/** Used when a fan has no rated air velocity. From the room this project started in. */
export const DEFAULT_SCALE = 0.69;
/** Fallback straight-line estimate, m/s: a + b * (speed in the empty room). */
const DEFAULT_ESTIMATE = [0.38, 0.54];

export function measureScale(air) {
  const { room, grid } = air;
  const { fan } = room;
  if (!(fan.airVelocity > 0)) return DEFAULT_SCALE;
  const y = Math.max(0, Math.floor((fan.bladeHeight - 150) / grid.cy));
  let peak = 0;
  for (let z = 0; z < grid.nz; z++)
    for (let x = 0; x < grid.nx; x++) {
      const r = Math.hypot((x + 0.5) * grid.cx - fan.x, (z + 0.5) * grid.cz - fan.z);
      if (r < fan.sweep * 0.8) peak = Math.max(peak, air.mean[4 * grid.index(x, y, z) + 3]);
    }
  return peak > 0 ? fan.airVelocity / 60 / peak : DEFAULT_SCALE;
}

/** Pack an Air's running mean into signed bytes. */
export function packBaseline(air) {
  let max = 0;
  for (const v of air.mean) max = Math.max(max, Math.abs(v));
  const unit = max / 127;
  return {
    bytes: Int8Array.from(air.mean, v => Math.round(v / unit)),
    unit,
    force: air.wasm.force(),
    scale: measureScale(air),
  };
}

/** Starting velocities for Air.seed(). */
export function velocityOf(baseline) {
  const { bytes, unit } = baseline;
  const v = new Float32Array((bytes.length / 4) * 3);
  for (let k = 0; k < bytes.length / 4; k++)
    for (let c = 0; c < 3; c++) v[3 * k + c] = bytes[4 * k + c] * unit;
  return v;
}

/** Returns estimate(layout) -> { pillow: 1.7, ... } in m/s. Rough (about 0.3 m/s), but instant. */
export function createEstimate(baseline, grid, furniture) {
  const { bytes, unit, scale } = baseline;
  const memo = new Map();
  /** Summed-area table of speed over a band of heights, so each lookup is four reads. */
  const tableFor = (y0, y1) => {
    const key = `${y0}/${y1}`;
    if (memo.has(key)) return memo.get(key);
    const [a, b] = grid.span(y0, y1, grid.cy, grid.ny);
    const row = grid.nx + 1;
    const table = new Float32Array(row * (grid.nz + 1));
    for (let z = 0; z < grid.nz; z++)
      for (let x = 0; x < grid.nx; x++) {
        let sum = 0;
        for (let y = a; y <= b; y++) sum += bytes[4 * grid.index(x, y, z) + 3];
        table[(z + 1) * row + x + 1] =
          (sum / (b - a + 1)) * unit + table[z * row + x + 1] + table[(z + 1) * row + x] - table[z * row + x];
      }
    memo.set(key, table);
    return table;
  };
  const emptySpeed = box => {
    const table = tableFor(box[2], box[3]);
    const row = grid.nx + 1;
    const [x0, x1] = grid.span(box[0], box[1], grid.cx, grid.nx);
    const [z0, z1] = grid.span(box[4], box[5], grid.cz, grid.nz);
    const at = (x, z) => table[z * row + x];
    return (
      (at(x1 + 1, z1 + 1) - at(x0, z1 + 1) - at(x1 + 1, z0) + at(x0, z0)) / ((x1 - x0 + 1) * (z1 - z0 + 1))
    );
  };
  return layout => {
    const out = {};
    for (const p of layout)
      for (const { key, box } of furniture.probes([p])) {
        const [a, b] = furniture.item(p.id).probes[key].estimate || DEFAULT_ESTIMATE;
        out[key] = Math.max(0.1, a + b * emptySpeed(box) * scale);
      }
    return out;
  };
}

const toBase64 = bytes => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192)
    s += String.fromCharCode(
      ...new Uint8Array(bytes.buffer, bytes.byteOffset + i, Math.min(8192, bytes.length - i)),
    );
  return btoa(s);
};

const cacheKey = room => {
  const { x, z, bladeHeight, sweep, airDelivery, airVelocity } = room.fan;
  return `room-planner:air:${JSON.stringify([SOLVER_VERSION, room.w, room.d, room.h, x, z, bladeHeight, sweep, airDelivery, airVelocity, room.fixtures])}`;
};

export function loadBaseline(room) {
  try {
    const saved = JSON.parse(localStorage.getItem(cacheKey(room)));
    return saved && { ...saved, bytes: Int8Array.from(atob(saved.bytes), c => c.charCodeAt(0)) };
  } catch {
    return null;
  }
}

export function saveBaseline(room, baseline) {
  try {
    for (const key of Object.keys(localStorage))
      if (key.startsWith('room-planner:air:')) localStorage.removeItem(key);
    localStorage.setItem(cacheKey(room), JSON.stringify({ ...baseline, bytes: toBase64(baseline.bytes) }));
  } catch {
    // private browsing or a full store: it is worked out again next time
  }
}
