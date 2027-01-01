import { describe, expect, it } from 'vitest';
import { prepareRoom, stripAt, validateRoom } from '../src/room.js';
import { fromTape, newWindow, toTape } from '../src/setup/windows.js';
import { example, fans, wideRoom } from './helpers.js';

const change = edit => {
  const room = structuredClone(example);
  edit(room);
  return room;
};

const sun = { wall: 'right', bearing: 270, lat: 51.5, lon: -0.1 };

describe('room files', () => {
  it('accepts rooms with the door on another wall', () => expect(validateRoom(wideRoom)).toEqual([]));

  it.each([
    ['no size', r => delete r.size, /size/],
    ['no door', r => delete r.door, /door is missing/],
    ['a door wider than its wall', r => (r.door.to = 900), /has to fit/],
    ['a window on no wall', r => (r.windows[0].wall = 'north'), /needs a wall/],
    ['a fan outside the room', r => (r.fan.x = 900), /left wall/],
    ['a fan above the ceiling', r => (r.fan.bladeHeight = 400), /blade height/],
    ['a sun without a place', r => (r.sun = { wall: 'right', bearing: 270 }), /latitude/],
    ['a sun with empty values', r => (r.sun = { ...sun, bearing: null, lat: null }), /compass.*latitude/],
    ['a sun on no wall', r => (r.sun = { ...sun, wall: 'west' }), /needs a wall/],
    ['a compass direction past north', r => (r.sun = { ...sun, bearing: 400 }), /between 0 and 360/],
    ['a place off the map', r => (r.sun = { ...sun, lon: 200 }), /longitude/],
  ])('explains %s', (_, edit, message) => {
    expect(validateRoom(change(edit)).join(' ')).toMatch(message);
  });

  it('takes a direction and a place for the sun', () => {
    expect(validateRoom({ ...example, sun })).toEqual([]);
    expect(prepareRoom({ ...example, sun }, fans).sun.topBearing).toBe(180); // west on the right, so south on top
    expect(prepareRoom(example, fans).sun).toBeNull();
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
    ['a roof outside without a size', [{ ...window, roof: NaN }], /roof outside window 1 has to stick out/],
    ['a roof outside below the window', [{ ...window, roof: 50, roofHeight: 80 }], /edge above the bottom/],
  ])('explains %s', (_, windows, message) => {
    expect(validateRoom({ ...example, windows }).join('. ')).toMatch(message);
  });

  it('takes a roof or room outside a window', () => {
    const fits = other => validateRoom({ ...example, windows: [{ ...window, ...other }] });
    expect(fits({ roof: 120, roofHeight: 285 })).toEqual([]);
    expect(fits({ roof: 300 })).toEqual([]); // its edge is then as high as the window
  });

  it('reads a window the way people measure it, and back', () => {
    const tape = toTape(example.windows[0]);
    expect(tape).toEqual({ wall: 'right', start: 20, width: 150, sill: 90, height: 120, curtains: true });
    expect(fromTape(tape)).toEqual(example.windows[0]);
    expect(toTape(fromTape({ ...tape, start: 20.1, width: 120.2 }))).toMatchObject({
      start: 20.1,
      width: 120.2,
    });
    const covered = { ...example.windows[0], roof: 300, roofHeight: 200 };
    expect(fromTape(toTape(covered))).toEqual(covered);
  });
  it('puts a new window on a wall that is still empty', () => {
    expect(newWindow(example)).toMatchObject({ wall: 'top', from: 120, to: 220 });
    const full = [window, { ...window, wall: 'left' }, ...example.windows];
    expect(newWindow({ ...example, windows: full }).wall).toBe('top');
    expect(newWindow({ size: {} })).toMatchObject({ wall: 'top', from: 0, to: 100 }); // the size is still empty
  });

  it('needs only the blade size of a fan that is not listed', () => {
    const room = change(r => (r.fan.model = 'mystery'));
    expect(() => prepareRoom(room, fans)).toThrow(/sweep/);
    room.fan.sweep = 120;
    expect(prepareRoom(room, fans).fan).toMatchObject({ sweep: 120, airDelivery: 147, estimate: true });
    room.fan.airDelivery = 200;
    expect(prepareRoom(room, fans).fan).toMatchObject({ sweep: 120, airDelivery: 200 });
    expect(prepareRoom(room, fans).fan.estimate).toBeUndefined();
  });

  it('lets typed fan numbers win over the list, without its name or its guess', () => {
    const room = typed => change(r => Object.assign(r.fan, { model: 'generic-48' }, typed));
    const fan = typed => prepareRoom(room(typed), fans).fan;
    expect(fan({})).toMatchObject({ name: fans['generic-48'].name, estimate: true });
    expect(fan({ airDelivery: 200 }).estimate).toBeUndefined();
    expect(fan({ sweep: 130 })).toMatchObject({ sweep: 130, estimate: true });
    expect(fan({ sweep: 130 }).name).toBeUndefined();
  });

  it('measures strips along each wall from the left or the top', () => {
    const size = { width: 300, length: 400 };
    expect(stripAt(size, 'top', 10, 50, 5)).toEqual([10, 50, 0, 5]);
    expect(stripAt(size, 'bottom', 10, 50, 5)).toEqual([10, 50, 395, 400]);
    expect(stripAt(size, 'left', 10, 50, 5)).toEqual([0, 5, 10, 50]);
    expect(stripAt(size, 'right', 10, 50, 5)).toEqual([295, 300, 10, 50]);
  });
});
