// The "Set up your room" form: it edits a room file (docs/ROOM_FORMAT.md). Its parts are in src/setup/.
import { WALLS, validateRoom } from './room.js';
import { plainEditor } from './setup/fields.js';
import { drawPlan } from './setup/plan.js';
import { windowEditor } from './setup/windows.js';

const $ = id => document.getElementById(id);

export function setupDialog({ fans, raw, onSave }) {
  const dialog = $('setup');
  const fields = $('setup-fields');
  const models = [['', 'Not listed'], ...Object.entries(fans).map(([id, fan]) => [id, fan.name])];
  const editors = [
    plainEditor('Room, cm', [['size.width', 'Width'], ['size.length', 'Length'], ['size.height', 'Ceiling height']]),
    plainEditor('Door, cm along its wall from the left or top', [['door.wall', 'Wall', WALLS], ['door.from', 'From'], ['door.to', 'To'], ['door.hinge', 'Hinge at', ['from', 'to']]]),
    windowEditor(redraw, collect),
    plainEditor('Wall socket for the desk', [['socket.wall', 'Wall', ['none', ...WALLS]], ['socket.at', 'At']]),
    plainEditor('Ceiling fan', [['fan.model', 'Model', models], ['fan.x', 'From left wall'], ['fan.z', 'From top wall'], ['fan.bladeHeight', 'Blades above floor']]),
    plainEditor('Fan numbers, only if your model is not listed', [['fan.sweep', 'Blade span, cm'], ['fan.airDelivery', 'Air delivery, m³/min'], ['fan.airVelocity', 'Air velocity, m/min']]),
  ]; // prettier-ignore
  fields.append(...editors.map(e => e.element));
  fields.addEventListener('input', redraw);

  function redraw() {
    const room = collect();
    drawPlan($('setup-plan'), { ...room, fan: { ...fans[room.fan.model], ...room.fan } });
    $('setup-problems').textContent = '';
  }
  function fill(room) {
    for (const editor of editors) editor.fill(room);
    redraw();
  }

  /** The form as a room file. Anything the form does not cover is kept from the room it started from. */
  function collect() {
    const room = structuredClone(raw);
    for (const editor of editors) editor.read(room);
    if (room.socket.wall === 'none' || room.socket.at === undefined) delete room.socket;
    // ready-made layouts and lamp positions only make sense for the room they were made for
    const changed = key => JSON.stringify(room[key]) !== JSON.stringify(raw[key]);
    const example = room.name === 'Example bedroom';
    if (changed('size') || (example && (changed('door') || changed('windows')))) {
      delete room.layouts;
      delete room.lamps;
      if (example) room.name = 'My room';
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
