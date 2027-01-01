import { describe, expect, it } from 'vitest';
import { prepareRoom, stripAt, validateRoom } from '../src/room.js';
import { fromTape, newWindow, toTape } from '../src/setup/windows.js';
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

  const window = { wall: 'top', from: 50, to: 150, sill: 90, head: 210 };
  it('takes several windows, side by side or one above the other', () => {
    const windows = [window, { ...window, from: 160, to: 260 }, { ...window, sill: 215, head: 270 }];
    expect(validateRoom({ ...example, windows })).toEqual([]);
    expect(prepareRoom({ ...example, windows }, fans).windowStrips).toHaveLength(3);
  });
  it.each([
    [
      'two windows in the same place',
      [window, { ...window, from: 140, to: 240 }],
      /Window 1 and window 2 overlap/,
    ],
    [
      'a window over the door',
      [{ ...window, wall: 'bottom', from: 60, to: 200 }],
      /The door and window 1 overlap/,
    ],
    ['a window through the ceiling', [{ ...window, head: 400 }], /between the floor and the ceiling/],
    ['nine windows', Array(9).fill(window), /up to 8 windows/],
  ])('explains %s', (_, windows, message) => {
    expect(validateRoom({ ...example, windows }).join('. ')).toMatch(message);
  });

  it('reads a window the way people measure it, and back', () => {
    const tape = toTape(example.windows[0]);
    expect(tape).toEqual({ wall: 'right', start: 20, width: 150, sill: 90, height: 120, curtains: true });
    expect(fromTape(tape)).toEqual(example.windows[0]);
    expect(toTape(fromTape({ ...tape, start: 20.1, width: 120.2 }))).toMatchObject({
      start: 20.1,
      width: 120.2,
    });
  });
  it('puts a new window on a wall that is still empty', () => {
    expect(newWindow(example)).toMatchObject({ wall: 'top', from: 120, to: 220 });
    const full = [window, { ...window, wall: 'left' }, ...example.windows];
    expect(newWindow({ ...example, windows: full }).wall).toBe('top');
    expect(newWindow({ size: {} })).toMatchObject({ wall: 'top', from: 0, to: 100 }); // the size is still empty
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
