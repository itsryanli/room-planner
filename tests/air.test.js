// Physics checks. Slow (about 20 s): they run the real solver on a small room.
import { beforeAll, describe, expect, it } from 'vitest';
import { createEstimate, packBaseline, velocityOf } from '../src/air/baseline.js';
import { Air } from '../src/air/solver.js';
import { setup, wasm } from './helpers.js';

const small = {
  name: 'Small test room',
  size: { width: 260, length: 260, height: 250 },
  door: { wall: 'bottom', from: 5, to: 85 },
  fan: { x: 130, z: 130, bladeHeight: 220, sweep: 120, airDelivery: 180, airVelocity: 150 },
};
const { furniture, room } = setup(small);
const module = wasm();
const settle = (air, seconds) => {
  air.run(seconds * 0.6, false);
  air.restartMean();
  air.run(seconds * 0.4);
};

describe('airflow', () => {
  let air, baseline;
  beforeAll(() => {
    air = new Air(module, room, furniture);
    settle(air, 25);
    baseline = packBaseline(air);
  }, 120_000);

  it('stays finite', () => expect(air.mean.every(Number.isFinite)).toBe(true));

  it('moves the rated amount of air through the blades', () => {
    expect(air.wasm.getflow() * 60).toBeGreaterThan(180 * 0.93);
    expect(air.wasm.getflow() * 60).toBeLessThan(180 * 1.07);
  });

  it('is much faster under the fan than in a corner', () => {
    const under = air.speedIn([90, 170, 80, 120, 90, 170]);
    const corner = air.speedIn([0, 40, 80, 120, 0, 40]);
    expect(under).toBeGreaterThan(1.5 * corner);
  });

  it('blows down under the blades', () => {
    const k = air.grid.index(
      ...[130, 170, 90].map((v, i) => Math.floor(v / [air.grid.cx, air.grid.cy, air.grid.cz][i])),
    );
    expect(air.mean[4 * k + 1]).toBeLessThan(0);
  });

  it('gets a believable scale from the rated air velocity', () => {
    expect(baseline.scale).toBeGreaterThan(0.45);
    expect(baseline.scale).toBeLessThan(1);
  });

  it('starting from the empty room agrees with starting from still air', () => {
    const layout = [{ id: 'bed', x: 130, z: 103, rot: 0 }];
    const slow = new Air(module, room, furniture);
    slow.setLayout(layout);
    settle(slow, 40);
    const quick = new Air(module, room, furniture);
    quick.setLayout(layout);
    quick.seed(velocityOf(baseline), baseline.force);
    quick.run(6, false);
    quick.restartMean();
    quick.run(14);
    const [a, b] = [slow, quick].map(s => s.probe(layout).bed * baseline.scale);
    expect(Math.abs(a - b)).toBeLessThan(0.3);
    expect(Math.abs(createEstimate(baseline, air.grid, furniture)(layout).bed - a)).toBeLessThan(0.9);
  }, 180_000);
});
