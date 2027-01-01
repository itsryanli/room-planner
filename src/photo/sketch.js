// Draws the empty room the way a camera sees it. Next to a photo that shows what to look for, and on top of the photo
// it shows whether the marks fit.
import { WALLS, stripAt } from '../room.js';
import { shape } from '../setup/plan.js';
import { shapeIn } from './camera.js';

/** The flat parts of a room, as [name, corners in cm]. Each one comes after what it lies on. */
function facesOf({ size, door, windows = [] }) {
  const { width, length, height } = size;
  const level = y => [[0, y, 0], [width, y, 0], [width, y, length], [0, y, length]]; // prettier-ignore
  const upright = ({ wall, from, to, sill, head }) => {
    const [x0, x1, z0, z1] = stripAt(size, wall, from, to, 0);
    return [[x0, sill, z0], [x1, sill, z1], [x1, head, z1], [x0, head, z0]]; // prettier-ignore
  };
  const whole = wall => {
    const to = wall === 'top' || wall === 'bottom' ? width : length;
    return upright({ wall, from: 0, to, sill: 0, head: height });
  };
  return [
    ['floor', level(0)],
    ['ceiling', level(height)],
    ...WALLS.map(wall => ['wall', whole(wall)]),
    ['door', upright({ sill: 0, head: Math.min(205, height - 10), ...door })],
    ...windows.map(w => ['window', upright({ sill: 90, head: 210, ...w })]),
  ];
}

/**
 * @param {SVGElement} svg takes on the shape of the photo
 * @param {object} [lit] a landmark to point out
 */
export function drawRoom(svg, room, photo, camera, lit) {
  const { width, height } = photo;
  const at = points => shapeIn(photo, camera, points).map(place => place.map(Math.round));
  const parts = facesOf(room).map(([name, corners]) =>
    shape('polygon', { class: name, points: at(corners).join(' ') }),
  );
  const [place] = lit?.at ? at([lit.at]) : [];
  if (place) parts.push(shape('circle', { class: 'lit', cx: place[0], cy: place[1], r: width / 28 }));
  if (lit?.line) parts.push(shape('polyline', { class: 'lit', points: at(lit.line).join(' ') }));
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.replaceChildren(...parts);
}
