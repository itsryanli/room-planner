import { describe, expect, it } from 'vitest';
import { prepareRoom, stripAt, validateRoom } from '../src/room.js';
import { example, fans, wideRoom } from './helpers.js';

const change = edit => {
  const room = structuredClone(example);
  edit(room);
  return room;
};

describe('room files', () => {
  it('accepts rooms with the door on another wall', () => expect(validateRoom(wideRoom)).toEqual([]));

  it.each([
    ['no size', r => delete r.size, /size/],
    ['no door', r => delete r.door, /door is missing/],
    ['a door wider than its wall', r => (r.door.to = 900), /has to fit/],
    ['a window on no wall', r => (r.windows[0].wall = 'north'), /needs a wall/],
    ['a fan outside the room', r => (r.fan.x = 900), /left wall/],
    ['a fan above the ceiling', r => (r.fan.bladeHeight = 400), /blade height/],
  ])('explains %s', (_, edit, message) => {
    expect(validateRoom(change(edit)).join(' ')).toMatch(message);
  });

  it('needs fan numbers when the model is unknown', () => {
    const room = change(r => (r.fan.model = 'mystery'));
    expect(() => prepareRoom(room, fans)).toThrow(/sweep/);
    Object.assign(room.fan, { sweep: 120, airDelivery: 180 });
    expect(prepareRoom(room, fans).fan.sweep).toBe(120);
  });

  it('measures strips along each wall from the left or the top', () => {
    const size = { width: 300, length: 400 };
    expect(stripAt(size, 'top', 10, 50, 5)).toEqual([10, 50, 0, 5]);
    expect(stripAt(size, 'bottom', 10, 50, 5)).toEqual([10, 50, 395, 400]);
    expect(stripAt(size, 'left', 10, 50, 5)).toEqual([0, 5, 10, 50]);
    expect(stripAt(size, 'right', 10, 50, 5)).toEqual([295, 300, 10, 50]);
  });
});
