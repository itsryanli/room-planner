// The "Direct sun" part under the plan: pick a month and a time of day to see the light in the room, and read how long
// it stays.
import { keyOf } from './pieces.js';
import { brightest, hoursOn, litUpTo, openParts, sunMoments, windowTimes, zoneOffset } from './sun.js';

const $ = id => document.getElementById(id);
const DUSK = [0, -0.04, -1]; // for a day on which the sun doesn't rise

/** 15.5 as 15:30. */
export function clock(hour) {
  const minutes = (Math.round(hour * 60) + 1440) % 1440;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}
/** 1.5 as "1 h 30 min". */
export function duration(hours) {
  const minutes = Math.round(hours * 60);
  if (!minutes) return 'none';
  const [h, m] = [Math.floor(minutes / 60), minutes % 60];
  return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ');
}
/** Which of the moments is closest to an hour of the day. */
export const closest = (moments, hour) =>
  moments.reduce(
    (best, m, i) => (Math.abs(m.hour - hour) < Math.abs(moments[best].hour - hour) ? i : best),
    0,
  );

const lines = (list, texts) =>
  list.replaceChildren(...texts.map(t => Object.assign(document.createElement('li'), { textContent: t })));

/**
 * @param {(direction: number[]) => void} o.paint lights the room from there
 * @returns {{ setLayout(layout): void }} call it when furniture moves
 */
export function createSunPanel({ room, furniture, paint }) {
  const needs = [!room.windows.length && 'add a window', !room.sun && 'say which way one wall faces'];
  const todo = needs.filter(Boolean).join(' and ');
  $('show-sun').hidden = !!todo;
  $('sun-missing').hidden = !todo;
  if (todo) {
    $('sun-needs').textContent = `${todo[0].toUpperCase()}${todo.slice(1)}, to see where the sun comes in.`;
    return { setLayout() {} };
  }

  const openings = openParts(room);
  let layout = [];
  let moments = [];
  let chosen = null; // the hour someone picked, which then stays the same in every month
  for (let month = 0; month < 12; month++)
    $('sun-month').append(
      new Option(new Date(2000, month).toLocaleString('en', { month: 'long' }), month + 1),
    );
  $('sun-month').value = new Date().getMonth() + 1;
  const { timeZone } = room.sun;
  $('sun-zone').textContent =
    zoneOffset(new Date(), timeZone) === undefined
      ? 'Times go by the sun here, so a clock can be an hour or more off.'
      : `Times are by the clock in ${timeZone.replaceAll('_', ' ')}.`;

  function setMonth() {
    moments = sunMoments(room.sun, Number($('sun-month').value));
    $('sun-time').max = Math.max(0, moments.length - 1);
    $('sun-time').value = chosen === null ? brightest(moments, openings) : closest(moments, chosen);
    const times = windowTimes(room, moments).map((spans, i) => {
      const when = spans.map(s => `${clock(s.from)} to ${clock(s.to)}`).join(' and ');
      return `Window ${i + 1}, ${room.windows[i].wall} wall: ${when || 'no direct sun'}`;
    });
    lines($('sun-windows'), moments.length ? times : ['The sun does not rise here on this day.']);
    drawPlaces();
    draw();
  }
  function draw() {
    const now = moments[$('sun-time').value];
    const time = now ? clock(now.hour) : '';
    $('sun-clock').textContent = time;
    $('sun-time').setAttribute('aria-valuetext', time);
    $('sun-now').textContent = now ? whereIs(now.direction) : '';
    paint(now?.direction ?? DUSK);
  }
  function whereIs(direction) {
    if (!openings.some(o => litUpTo(o, direction) > o.sill)) return 'The sun does not reach a window now.';
    const degrees = Math.max(0, Math.round((Math.asin(direction[1]) * 180) / Math.PI));
    return `The sun comes in, ${degrees}° above the horizon.`;
  }
  function drawPlaces() {
    const places = furniture.probes(layout).map(({ label, box, piece }) => {
      const others = furniture.boxes(layout.filter(p => keyOf(p) !== piece)).filter(b => !b[6]); // solid ones
      return `${label}: ${duration(hoursOn(box, moments, openings, room.size, others))}`;
    });
    $('sun-lead').hidden = !places.length;
    lines($('sun-places'), places);
  }

  $('sun-month').onchange = setMonth;
  $('sun-time').oninput = () => {
    chosen = moments[$('sun-time').value]?.hour ?? chosen;
    draw();
  };
  setMonth();
  return {
    setLayout(next) {
      layout = next;
      drawPlaces();
    },
  };
}
