// A thin wrapper around the WebAssembly solver (solver/lbm.c). One Air is one simulated room.
import { createGrid } from './grid.js';

export const LATTICE_SPEED = 0.15;

export class Air {
  /**
   * @param {WebAssembly.Module} module compiled lbm.wasm
   * @param {object} room from prepareRoom()
   * @param {object} furniture from createFurniture()
   */
  constructor(module, room, furniture) {
    this.room = room;
    this.furniture = furniture;
    this.grid = createGrid(room);
    this.wasm = new WebAssembly.Instance(module, {}).exports;
    const { nx, ny, nz, cells } = this.grid;
    const { fan } = room;
    const n = this.wasm.init(
      nx,
      ny,
      nz,
      room.w / 100,
      room.h / 100,
      room.d / 100,
      LATTICE_SPEED,
      fan.x / 100,
      fan.bladeHeight / 100,
      fan.z / 100,
      fan.sweep / 200,
      fan.airDelivery / 60,
    );
    if (n !== cells) throw new Error(`The solver cannot hold this room (${cells} cells)`);
    const memory = this.wasm.memory.buffer;
    this.solid = new Uint8Array(memory, this.wasm.ptr(0), cells);
    this.drag = new Float32Array(memory, this.wasm.ptr(1), cells);
    /** Running mean per cell: vx, vy, vz, speed in raw m/s. Multiply by the baseline's scale for real speeds. */
    this.mean = new Float32Array(memory, this.wasm.ptr(2), 4 * cells);
    this.velocity = new Float32Array(memory, this.wasm.ptr(3), 3 * cells);
    /** Seconds per time step. */
    this.dt = (LATTICE_SPEED * (room.w / 100 / nx)) / 3;
    this.setLayout([]);
  }

  setLayout(layout) {
    this.solid.fill(0);
    this.drag.fill(0);
    for (const box of [...this.room.fixtures, ...this.furniture.boxes(layout)]) {
      if (box[6] === undefined) this.grid.eachCell(box, k => (this.solid[k] = 1));
      else this.grid.eachCell(box, k => (this.drag[k] = box[6]));
    }
    this.wasm.geom();
  }

  /** Start from a known average flow instead of still air, which settles about four times faster. */
  seed(velocity, force) {
    this.velocity.set(velocity);
    this.wasm.seed(force);
  }

  run(seconds, average = true) {
    this.wasm.step(Math.max(1, Math.round(seconds / this.dt)), average ? 1 : 0);
  }

  restartMean() {
    this.wasm.setns(0);
  }

  capMean(samples) {
    this.wasm.setns(samples);
  }

  /** Mean speed in a box, raw m/s. */
  speedIn(box) {
    let sum = 0;
    let n = 0;
    this.grid.eachCell(box, k => {
      if (this.solid[k]) return;
      sum += this.mean[4 * k + 3];
      n++;
    });
    return n ? sum / n : 0;
  }

  /** Raw speed at every probe of a layout: { pillow: 2.1, chair: 1.9, ... }. */
  probe(layout) {
    return Object.fromEntries(this.furniture.probes(layout).map(p => [p.key, this.speedIn(p.box)]));
  }
}
