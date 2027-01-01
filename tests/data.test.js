import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateRoom } from '../src/room.js';
import { catalog, example, fans, options, places } from './helpers.js';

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
      expect(
        check.zones || check.reachAround || check.fanClearance || check.nearSocket || check.nearProbe,
      ).toBeTruthy();
    }
  });

  it.each(Object.entries(fans))('fans: %s has real numbers and a source', (id, fan) => {
    expect(fan.sweep).toBeGreaterThan(60);
    expect(fan.airDelivery).toBeGreaterThan(50);
    expect(fan.source).toBeTruthy();
    if (fan.estimate) return;
    expect(fan.source).toMatch(/^https:/);
    expect(fan.brand && fan.models.length).toBeTruthy();
  });

  it('every piece has a group, and the starting layouts only use pieces from the list', () => {
    for (const f of Object.values(catalog)) expect(f.group).toBeTruthy();
    for (const { items } of Object.values(options))
      for (const id of items) expect(catalog).toHaveProperty(id);
  });

  it('the 3D file holds nothing that the furniture list doesn’t use', () => {
    const file = readFileSync(new URL('../public/models/furniture.glb', import.meta.url));
    const { nodes, meshes, accessors } = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)));
    const models = Object.entries(catalog).flatMap(([id, f]) => [f.model ?? id, f.slide?.node]);
    for (const { name } of nodes) expect(models).toContain(name);
    const parts = meshes.flatMap(m => m.primitives);
    const used = new Set(parts.flatMap(p => [p.indices, ...Object.values(p.attributes)]));
    expect(used.size).toBe(accessors.length);
  });

  it('knows a rough place for a time zone, old names included', () => {
    expect(places['Europe/London']).toEqual([51.5, -0.1]);
    expect(places['Asia/Calcutta']).toEqual(places['Asia/Kolkata']);
  });

  it('the example room is valid', () => expect(validateRoom(example)).toEqual([]));
  it('the solver has been built', () => {
    expect(existsSync(new URL('../src/air/lbm.wasm', import.meta.url))).toBe(true);
  });
});
