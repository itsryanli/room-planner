// What can be marked in a photo of a room: the spots and edges whose place the room file gives.
import { WALLS, stripAt } from '../room.js';

/**
 * Landmarks by id, in cm: { name, at: [x, y, z] } for a spot, and { name, line: [from, to] } for a straight edge.
 * Left and right are as seen from inside the room, facing the wall. `slack` is how many cm the place may be off.
 * @param {object} raw the room file itself, because prepareRoom() fills in lamps and heights that nobody measured
 */
export function landmarksOf({ size, door, windows = [], lamps = [], fan }) {
  const { width, length, height } = size;
  const found = {};
  const spot = (id, name, at, slack = 1) => (found[id] = { name, at, slack });
  const edge = (id, name, ...line) => (found[id] = { name, line, slack: 1 });
  const onWall = (wall, along, y) => {
    const [x, , z] = stripAt(size, wall, along, along, 0);
    return [x, y, z];
  };

  for (const [a, b] of [['top', 'left'], ['top', 'right'], ['bottom', 'right'], ['bottom', 'left']]) {
    const [x, z] = [b === 'left' ? 0 : width, a === 'top' ? 0 : length];
    spot(`ceiling-${a}-${b}`, `Ceiling corner of the ${a} and ${b} walls`, [x, height, z]);
    spot(`floor-${a}-${b}`, `Floor corner of the ${a} and ${b} walls`, [x, 0, z]);
    edge(`edge-${a}-${b}`, `Edge between the ${a} and ${b} walls`, [x, 0, z], [x, height, z]);
  } // prettier-ignore
  for (const wall of WALLS) {
    const end = wall === 'top' || wall === 'bottom' ? width : length;
    for (const [at, y] of [['ceiling', height], ['floor', 0]])
      edge(`${at}-${wall}`, `Edge between the ${wall} wall and the ${at}`, onWall(wall, 0, y), onWall(wall, end, y));
  } // prettier-ignore

  /**
   * Corners and sides of a hole in a wall. Without a measured height there are only its two upright sides. They end
   * where they usually do then, which only matters for finding them in a photo.
   */
  function opening(id, name, { wall, from, to, sill, head }, [low, high]) {
    const turned = wall === 'bottom' || wall === 'left'; // facing these, positions run from right to left
    const sides = [['left', turned ? to : from], ['right', turned ? from : to]]; // prettier-ignore
    for (const [side, along] of sides) {
      const ends = [sill ?? low, head ?? high].map(y => onWall(wall, along, y));
      edge(`${id}-${side}`, `${name}, ${side} side`, ...ends);
      if (sill >= 0) spot(`${id}-lower-${side}`, `${name}, lower ${side} corner`, onWall(wall, along, sill));
      if (head > 0) spot(`${id}-upper-${side}`, `${name}, upper ${side} corner`, onWall(wall, along, head));
    }
    if (sill > 0)
      edge(`${id}-lower`, `${name}, lower edge`, onWall(wall, from, sill), onWall(wall, to, sill));
    if (head > 0)
      edge(`${id}-upper`, `${name}, upper edge`, onWall(wall, from, head), onWall(wall, to, head));
  }
  if (door) opening('door', 'Door', { ...door, sill: 0 }, [0, Math.min(205, height - 10)]);
  windows.forEach((w, i) => opening(`window-${i + 1}`, `Window ${i + 1}`, w, [90, 210]));
  lamps.forEach(([x, z], i) => spot(`lamp-${i + 1}`, `Lamp ${i + 1}`, [x, height, z]));
  if (fan) spot('fan', 'Middle of the fan', [fan.x, fan.bladeHeight, fan.z], 3); // it has no sharp corner to measure
  return found;
}
