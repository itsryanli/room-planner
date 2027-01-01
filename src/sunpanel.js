// The "Direct sun" part under the plan: pick a month, and one time or the whole day, and see what the sun reaches.
import { STEP, hoursOn, openParts, sunGrid, sunMap, sunMoments, windowTimes, zoneOffset } from './sun.js';

const $ = id => document.getElementById(id);
const FULL = 4; // hours of sun in a day that get the strongest colour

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
 * @param {(map: Float32Array, full: number) => void} o.paint draws hours of sun on the plan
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
  const grid = sunGrid(room);
  let layout = [];
  let moments = [];
  let wholeDay = true;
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
    const hour = moments[$('sun-time').value]?.hour ?? 12;
    moments = sunMoments(room.sun, Number($('sun-month').value));
    $('sun-time').max = Math.max(0, moments.length - 1);
    $('sun-time').value = closest(moments, hour);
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
    $('sun-day').setAttribute('aria-pressed', wholeDay);
    $('sun-clock').textContent = wholeDay || !now ? '' : clock(now.hour);
    $('sun-time').setAttribute('aria-valuetext', now ? clock(now.hour) : '');
    if (wholeDay || !now) paint(sunMap(room, moments, grid), FULL);
    else paint(sunMap(room, [now], grid, 4), STEP / 60);
  }
  function drawPlaces() {
    const places = furniture
      .probes(layout)
      .map(({ label, box }) => `${label}: ${duration(hoursOn(box, moments, openings, room.size))}`);
    $('sun-lead').hidden = !places.length;
    lines($('sun-places'), places);
  }

  $('sun-month').onchange = setMonth;
  $('sun-time').oninput = () => {
    wholeDay = false;
    draw();
  };
  $('sun-day').onclick = () => {
    wholeDay = true;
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
