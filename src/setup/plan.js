// A small plan of the room, redrawn while the setup form is filled in. Numbers that make no sense yet are left out.
import { stripAt, topBearing } from '../room.js';
import { sunDirection } from '../sun.js';

export function shape(name, attributes, text = '') {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  node.textContent = text;
  return node;
}

export function drawPlan(svg, { size, door, windows = [], fan, sun }) {
  const { width, length } = size;
  if (!(width > 0 && length > 0)) return;
  const edge = sun ? 44 : 8; // leaves space for the N outside the walls
  svg.setAttribute('viewBox', `${-edge} ${-edge} ${width + 2 * edge} ${length + 2 * edge}`);
  /** A box against the wall, `depth` cm deep. */
  const against = (o, depth, className) => {
    const [x0, x1, z0, z1] = stripAt(size, o.wall, o.from, o.to, depth);
    return shape('rect', { class: className, x: x0, y: z0, width: x1 - x0, height: z1 - z0 });
  };
  const middle = (o, depth, text) => {
    const [x0, x1, z0, z1] = stripAt(size, o.wall, o.from, o.to, depth);
    return shape('text', { x: (x0 + x1) / 2, y: (z0 + z1) / 2 }, text);
  };
  const usable = o => o && o.to > o.from;
  const parts = [shape('rect', { class: 'walls', x: 0, y: 0, width, height: length })];
  if (usable(door)) parts.push(against(door, door.to - door.from, 'door'), middle(door, 80, 'Door'));
  if (fan?.sweep > 0 && fan.x > 0 && fan.z > 0)
    parts.push(shape('circle', { class: 'fan', cx: fan.x, cy: fan.z, r: fan.sweep / 2 }));
  if (fan?.x > 0 && fan.z > 0) parts.push(shape('text', { x: fan.x, y: fan.z }, 'Fan'));
  windows.forEach((o, i) => {
    if (usable(o)) parts.push(against(o, 9, 'window'), middle(o, 50, i + 1));
  });
  if (sun?.bearing >= 0) {
    const [dx, , dz] = sunDirection({ altitude: 0, bearing: 0 }, topBearing(sun.wall, sun.bearing));
    const reach = Math.min(width / 2 / Math.abs(dx), length / 2 / Math.abs(dz)) + 24;
    parts.push(shape('text', { x: width / 2 + reach * dx, y: length / 2 + reach * dz }, 'N'));
  }
  svg.replaceChildren(...parts);
}
