// A small form that edits a room file. Kept simple on purpose: see docs/ROADMAP.md for what comes next.
import { validateRoom } from './room.js';

const $ = id => document.getElementById(id);
const WALLS = ['top', 'right', 'bottom', 'left'];

const read = (object, path) => path.split('.').reduce((o, k) => o?.[k], object);
function write(object, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const parent = keys.reduce((o, k) => (o[k] ??= {}), object);
  if (value === undefined) delete parent[last];
  else parent[last] = value;
}

const GROUPS = [
  ['Room, cm', [['size.width', 'Width'], ['size.length', 'Length'], ['size.height', 'Ceiling height']]],
  ['Door, cm along its wall from the left or top', [['door.wall', 'Wall', WALLS], ['door.from', 'From'], ['door.to', 'To'], ['door.hinge', 'Hinge at', ['from', 'to']]]],
  ['Window, cm along its wall from the left or top', [['window.wall', 'Wall', ['none', ...WALLS]], ['window.from', 'From'], ['window.to', 'To'], ['window.sill', 'Bottom'], ['window.head', 'Top']]],
  ['Wall socket for the desk', [['socket.wall', 'Wall', ['none', ...WALLS]], ['socket.at', 'At']]],
  ['Ceiling fan', [['fan.model', 'Model', 'fans'], ['fan.x', 'From left wall'], ['fan.z', 'From top wall'], ['fan.bladeHeight', 'Blades above floor']]],
  ['Fan numbers, only if your model is not listed', [['fan.sweep', 'Blade span, cm'], ['fan.airDelivery', 'Air delivery, m³/min'], ['fan.airVelocity', 'Air velocity, m/min']]],
]; // prettier-ignore

export function setupDialog({ fans, raw, onSave }) {
  const dialog = $('setup');
  const fields = $('setup-fields');

  function fill(room) {
    const source = {
      ...room,
      window: room.windows?.[0] || { wall: 'none' },
      socket: room.socket || { wall: 'none' },
    };
    fields.textContent = '';
    for (const [title, inputs] of GROUPS) {
      const group = document.createElement('fieldset');
      const legend = document.createElement('legend');
      legend.textContent = title;
      group.append(legend);
      for (const [path, name, choices] of inputs) {
        const label = document.createElement('label');
        label.textContent = name;
        const input = document.createElement(choices ? 'select' : 'input');
        input.dataset.path = path;
        if (choices === 'fans') {
          input.append(new Option('Not listed', ''));
          for (const [id, fan] of Object.entries(fans)) input.append(new Option(fan.name, id));
        } else if (choices) for (const c of choices) input.append(new Option(c, c));
        else Object.assign(input, { type: 'number', step: 'any', inputMode: 'decimal' });
        input.value = read(source, path) ?? '';
        label.append(input);
        group.append(label);
      }
      fields.append(group);
    }
    $('setup-problems').textContent = '';
  }

  /** The form as a room file. Anything the form does not cover is kept from the room it started from. */
  function collect() {
    const room = structuredClone(raw);
    for (const input of fields.querySelectorAll('[data-path]')) {
      const { path } = input.dataset;
      const value =
        input.type === 'number'
          ? input.value === ''
            ? undefined
            : Number(input.value)
          : input.value || undefined;
      write(room, path, value);
    }
    const { window: win } = room;
    delete room.window;
    const others = (raw.windows || []).slice(1);
    room.windows =
      win.wall === 'none' ? others : [{ curtains: true, ...raw.windows?.[0], ...win }, ...others];
    if (room.socket?.wall === 'none' || room.socket?.at === undefined) delete room.socket;
    // ready-made layouts and lamp positions only make sense for the size they were made for
    if (JSON.stringify(room.size) !== JSON.stringify(raw.size)) {
      delete room.layouts;
      delete room.lamps;
      if (room.name === 'Example bedroom') room.name = 'My room';
    }
    return room;
  }

  function problemsOf(room) {
    const problems = validateRoom(room);
    if (!fans[room.fan?.model] && !(room.fan?.sweep > 0 && room.fan?.airDelivery > 0))
      problems.push('Pick a fan model, or type in its blade span and air delivery');
    return problems;
  }

  $('open-setup').onclick = () => {
    fill(raw);
    dialog.showModal();
  };
  $('setup-save').onclick = event => {
    const room = collect();
    const problems = problemsOf(room);
    if (problems.length) {
      event.preventDefault();
      $('setup-problems').textContent = `${problems.join('. ')}.`;
    } else onSave(room);
  };
  $('setup-example').onclick = () => onSave(null);
  $('setup-export').onclick = () => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(collect(), null, 2)], { type: 'application/json' }),
    );
    Object.assign(document.createElement('a'), { href: url, download: 'room.json' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  $('setup-import').onchange = async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      const room = JSON.parse(await file.text());
      const problems = problemsOf(room);
      if (problems.length) $('setup-problems').textContent = `${problems.join('. ')}.`;
      else onSave(room);
    } catch {
      $('setup-problems').textContent = 'That file is not a room file.';
    }
  };
}
