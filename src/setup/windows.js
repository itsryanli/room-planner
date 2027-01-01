// The list of windows in the setup form. People measure a window with a tape: where it starts, how wide it is, how
// far it is off the floor and how high it is. The room file wants the position of all four edges.
import { MAX_WINDOWS, WALLS } from '../room.js';
import { button, choice, group, labelled, number, tick, typed } from './fields.js';

const round = v => Math.round(v * 10) / 10;

export const toTape = ({ wall, from, to, sill = 90, head = 210, curtains = false, roof, roofHeight }) => ({
  wall,
  start: from,
  width: round(to - from),
  sill,
  height: round(head - sill),
  curtains,
  roof,
  roofHeight,
});
export const fromTape = ({ wall, start, width, sill, height, curtains, roof, roofHeight }) => ({
  wall,
  from: start,
  to: round(start + width),
  sill,
  head: round(sill + height),
  curtains,
  roof,
  roofHeight,
});

/** A new window goes in the middle of a wall that has no door or window yet. */
export function newWindow({ size, door, windows = [] }) {
  const taken = [door, ...windows].map(o => o?.wall);
  const wall = WALLS.find(w => !taken.includes(w)) ?? 'top';
  const length = wall === 'top' || wall === 'bottom' ? size.width : size.length;
  const from = Math.max(0, Math.round((length - 100) / 2)) || 0;
  return { wall, from, to: from + 100, sill: 90, head: 210, curtains: true };
}

/**
 * @param {() => void} changed called after a window is added or removed
 * @param {() => object} current the room as the form has it now
 */
export function windowEditor(changed, current) {
  const list = document.createElement('div');
  list.className = 'windows';
  const add = button('Add a window', () => {
    addRow(newWindow(current()));
    changed();
  });
  let rows = [];

  function addRow(win) {
    const tape = toTape(win);
    const inputs = {
      wall: choice(WALLS, tape.wall),
      start: number(tape.start),
      width: number(tape.width),
      sill: number(tape.sill),
      height: number(tape.height),
      curtains: tick(tape.curtains),
      shaded: tick(!!tape.roof),
      roof: number(tape.roof || 100),
      roofHeight: number(tape.roofHeight),
    };
    const start = labelled('', inputs.start);
    const nameCorner = () => {
      const side = ['top', 'bottom'].includes(inputs.wall.value) ? 'left' : 'top';
      start.firstChild.textContent = `From the ${side} corner`;
    };
    inputs.wall.addEventListener('input', nameCorner);
    nameCorner();
    const roof = [labelled('It sticks out', inputs.roof), labelled('Floor to its edge', inputs.roofHeight)];
    const showRoof = () => {
      const on = inputs.shaded.checked;
      roof.forEach(field => (field.hidden = !on));
      // a first guess: the top of the window, as it is typed in now
      if (on && !inputs.roofHeight.value)
        inputs.roofHeight.value = round(Number(inputs.sill.value) + Number(inputs.height.value));
    };
    inputs.shaded.addEventListener('input', showRoof);
    showRoof();
    const row = { win, inputs };
    row.element = group(
      '',
      labelled('Wall', inputs.wall),
      start,
      labelled('Width', inputs.width),
      labelled('Height', inputs.height),
      labelled('Floor to window', inputs.sill),
      labelled('Curtains', inputs.curtains),
      labelled('Shaded by a roof or room outside', inputs.shaded),
      ...roof,
      button('Remove', () => {
        rows = rows.filter(r => r !== row);
        show();
        changed();
      }),
    );
    rows.push(row);
    show();
  }
  function show() {
    rows.forEach((r, i) => (r.element.firstChild.textContent = `Window ${i + 1}, cm`));
    list.replaceChildren(...rows.map(r => r.element));
    add.hidden = rows.length >= MAX_WINDOWS;
  }
  function readRow({ win, inputs }) {
    const { wall, curtains, shaded, roof, roofHeight, ...lengths } = inputs;
    if (shaded.checked) Object.assign(lengths, { roof, roofHeight });
    const typedIn = Object.fromEntries(Object.entries(lengths).map(([k, input]) => [k, typed(input) ?? NaN]));
    return { ...win, ...fromTape({ wall: wall.value, curtains: curtains.checked, ...typedIn }) };
  }

  const element = document.createElement('div');
  element.className = 'windows';
  element.append(list, add);
  return {
    element,
    fill(room) {
      rows = [];
      for (const win of room.windows || []) addRow(win);
      show();
    },
    read(target) {
      target.windows = rows.map(readRow);
    },
  };
}
