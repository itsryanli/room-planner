// From a finger on a photo to an exact spot. On a phone a finger hides 40 px of the photo, and a mark should be right
// to 2 px. So there is a magnifier, and the spot moves slower than the finger while that moves slowly. No DOM in here,
// so it can be tested. Everything is in px on the screen, and times are in ms.

/** How many times larger the magnifier shows the photo. A slow finger moves the spot by this much less. */
export const CLOSER = 5;
/** A finger that lands this close to the mark pushes it along. Further away, the mark jumps to the finger. */
const NEAR = 40;
/** Slower than this, a finger is aiming. Faster, it is going somewhere, and the spot keeps up with it. In px per ms. */
const [AIMING, GOING] = [0.1, 0.6];
/** A short touch without moving is a tap. */
const TAP = { time: 250, move: 6 };
/** A finger rolls a little as it is lifted. What happens in the last moment doesn't count. */
const LIFT = 80;

const between = (v, low, high) => Math.min(high, Math.max(low, v));
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/**
 * @param {[number, number]} finger where it landed
 * @param {{ size: [number, number], mark?: [number, number], exact?: boolean }} on the size of the photo, where the
 *   mark is now, and whether this is a mouse, which hides nothing
 */
export function startAim(finger, time, { size, mark, exact }) {
  const inside = spot => spot.map((v, i) => between(v, 0, size[i]));
  const first = {
    time,
    finger,
    spot: inside(mark && !exact && distance(mark, finger) < NEAR ? mark : finger),
  };
  const trail = [first];
  return {
    get spot() {
      return trail.at(-1).spot;
    },
    move(to, now) {
      const last = trail.at(-1);
      const past = trail.findLast(p => now - p.time > 40) ?? first; // a single step says little about the speed
      const speed = distance(to, past.finger) / Math.max(1, now - past.time);
      const pace = 1 / CLOSER + (1 - 1 / CLOSER) * between((speed - AIMING) / (GOING - AIMING), 0, 1);
      trail.push({ time: now, finger: to, spot: inside(last.spot.map((v, i) => v + pace * (to[i] - last.finger[i]))) }); // prettier-ignore
    },
    /** Where the mark goes when the finger is lifted. */
    end(now) {
      const last = trail.at(-1);
      if (now - time < TAP.time && distance(last.finger, finger) < TAP.move) return inside(finger);
      const before = trail.findLast(p => now - p.time >= LIFT) ?? first;
      return distance(before.finger, last.finger) < TAP.move ? before.spot : last.spot;
    },
  };
}

/** Where to show a magnifier of this radius: above the finger, or beside it if there is no room, all on the screen. */
export function nextToFinger([x, y], radius, [width, height]) {
  const EDGE = 4;
  const away = radius + 45;
  const onScreen = (v, size) => between(v, radius + EDGE, size - radius - EDGE);
  const above = Math.max(radius + EDGE, y - away);
  if (y - above > radius + 15) return [onScreen(x, width), above];
  return [onScreen(x > width / 2 ? x - away : x + away, width), onScreen(y, height)];
}
