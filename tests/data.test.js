import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateRoom } from '../src/room.js';
import { catalog, example, fans, options } from './helpers.js';

describe('data files', () => {
  it.each(Object.entries(catalog))('furniture: %s is complete', (id, f) => {
    expect(f.name).toBeTruthy();
    for (const key of ['w', 'd', 'h']) expect(f.size[key]).toBeGreaterThan(0);
    for (const box of [...(f.solid || []), ...(f.porous || [])]) {
      expect(box.length).toBe((f.solid || []).includes(box) ? 6 : 7);
      for (const i of [0, 2, 4]) expect(box[i]).toBeLessThan(box[i + 1]);
    }
    for (const check of f.checks || []) {
      expect(check.key && check.ok && check.bad).toBeTruthy();
      expect(check.weight).toBeGreaterThan(0);
      expect(check.zones || check.reachAround || check.fanClearance || check.nearSocket).toBeTruthy();
    }
  });

  it.each(Object.entries(fans))('fans: %s has real numbers and a source', (id, fan) => {
    expect(fan.sweep).toBeGreaterThan(60);
    expect(fan.airDelivery).toBeGreaterThan(50);
    expect(fan.source).toBeTruthy();
    if (!fan.estimate) expect(fan.source).toMatch(/^https:/);
  });

  it('layout options only use known furniture and always hold the required pieces', () => {
    const required = Object.keys(catalog).filter(id => catalog[id].required);
    for (const { items } of Object.values(options)) {
      for (const id of items) expect(catalog).toHaveProperty(id);
      expect(items).toEqual(expect.arrayContaining(required));
    }
  });

  it('the example room is valid', () => expect(validateRoom(example)).toEqual([]));
  it('the solver has been built', () => {
    expect(existsSync(new URL('../src/air/lbm.wasm', import.meta.url))).toBe(true);
  });
});
