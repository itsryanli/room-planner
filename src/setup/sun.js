// Which way the room faces, in the setup form. The place is guessed from the device's time zone and never sent anywhere.
import { WALLS } from '../room.js';
import { zoneOffset } from '../sun.js';
import { button, choice, group, labelled, number, typed } from './fields.js';

const DIRECTIONS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const RAD = Math.PI / 180;
const round = v => Math.round(v * 10) / 10; // one decimal is about 10 km

const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Degrees between two places on the globe. One is about 110 km. */
function apart([lat1, lon1], [lat2, lon2]) {
  const [a, b, turn] = [lat1, lat2, lon2 - lon1].map(v => v * RAD);
  const cos = Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(turn);
  return Math.acos(Math.max(-1, Math.min(1, cos))) / RAD;
}

/** The time zone of a typed place: the one of a listed city right there, or one in use that isn't far, or the nearest. */
function zoneAt(place, used, places) {
  const near = Object.entries(places)
    .map(([zone, at]) => ({ zone, far: apart(place, at) }))
    .filter(({ far }) => far >= 0) // none without a place
    .sort((a, b) => a.far - b.far);
  const inUse = used.flatMap(zone => near.filter(z => z.zone === zone && z.far < 20));
  const known = ({ zone }) => zoneOffset(new Date(), zone) !== undefined;
  return [...near.filter(z => z.far < 1), ...inUse, ...near].find(known)?.zone;
}

/**
 * The sun part of the room file: the place is rounded, and the time zone goes with it.
 * @param {object} next { wall, bearing, lat, lon } as typed
 * @param {object} saved what the room file had, or {}
 * @param {{ zone?: string, located?: boolean }} device its time zone, and whether it found the place itself
 */
export function sunOf(next, saved, { zone, located }, places) {
  const [lat, lon] = [round(next.lat), round(next.lon)];
  const sun = { ...saved, ...next, lat, lon };
  if (located) sun.timeZone = zone;
  else if (!saved.timeZone || lat !== round(saved.lat) || lon !== round(saved.lon))
    sun.timeZone = zoneAt([lat, lon], [saved.timeZone, zone], places);
  return sun;
}

/** A number field: undefined when it is empty, NaN when it can't be read, such as "270°". */
const typedNumber = input => (input.validity.badInput ? NaN : typed(input));

/** @param {() => void} changed called when the place is looked up */
export function sunEditor(places, changed) {
  let saved = {};
  let located = false; // the device found the place itself
  const wall = choice(WALLS);
  const faces = choice([['', 'not sure'], ...DIRECTIONS.map((name, i) => [i * 45, name])]);
  const bearing = number();
  const lat = number();
  const lon = number();
  const hint = Object.assign(document.createElement('p'), { role: 'status' });
  faces.addEventListener('input', () => (bearing.value = faces.value));
  bearing.addEventListener('input', showDirection);
  for (const input of [lat, lon]) input.addEventListener('input', () => (located = false));
  /** Show the nearest name for an exact number of degrees. */
  function showDirection() {
    faces.value = bearing.value === '' ? '' : (Math.round(bearing.value / 45) % 8) * 45;
  }
  const locate = button('Use my location', () => {
    hint.textContent = 'Asking your device…';
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        lat.value = round(coords.latitude);
        lon.value = round(coords.longitude);
        located = true;
        hint.textContent = 'Rounded to about 10 km.';
        changed();
      },
      () => (hint.textContent = 'Your device did not share it. Type it in, or keep the guess.'),
      { timeout: 15000 },
    );
  });
  locate.hidden = !navigator.geolocation;
  const intro = document.createElement('p');
  intro.textContent =
    'For the sunlight view. Stand inside, face a wall and open the compass on your phone. Which way are you looking?';
  const privacy = document.createElement('p');
  privacy.textContent =
    'The place starts as a guess from your device’s time zone. It stays on this device, and in the room file if you download it.';

  return {
    element: group(
      'Sunlight',
      intro,
      labelled('The wall', wall),
      labelled('faces', faces),
      labelled('or exactly, in degrees', bearing),
      labelled('Latitude, south is minus', lat),
      labelled('Longitude, west is minus', lon),
      locate,
      hint,
      privacy,
    ),
    fill(room) {
      saved = room.sun || {};
      const [guessLat, guessLon] = places[deviceZone()] || [];
      wall.value = saved.wall ?? room.windows?.[0]?.wall ?? 'top';
      bearing.value = saved.bearing ?? '';
      lat.value = saved.lat ?? guessLat ?? '';
      lon.value = saved.lon ?? guessLon ?? '';
      hint.textContent = '';
      located = false;
      showDirection();
    },
    read(room) {
      delete room.sun;
      const facing = typedNumber(bearing);
      if (facing === undefined) return;
      const next = { wall: wall.value, bearing: facing, lat: typedNumber(lat), lon: typedNumber(lon) };
      room.sun = sunOf(next, saved, { zone: deviceZone(), located }, places);
    },
  };
}
