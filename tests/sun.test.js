import { describe, expect, it } from 'vitest';
import { prepareRoom, topBearing } from '../src/room.js';
import {
  hoursAt,
  hoursOn,
  openParts,
  sunAt,
  sunDirection,
  sunGrid,
  sunMap,
  sunMoments,
  sunlitBy,
  windowTimes,
  zoneOffset,
} from '../src/sun.js';
import { sunOf } from '../src/setup/sun.js';
import { clock, closest, duration } from '../src/sunpanel.js';
import { example, fans, places } from './helpers.js';

const london = { lat: 51.5, lon: -0.1, timeZone: 'Europe/London' };
const sydney = { lat: -33.9, lon: 151.2, timeZone: 'Australia/Sydney' };
const quito = { lat: 0, lon: -78.5, timeZone: 'America/Guayaquil' };
const highest = (place, month) => {
  const day = Date.UTC(2027, month - 1, 21);
  return Array.from({ length: 1440 }, (_, m) => sunAt(new Date(day + m * 60000), place)).reduce((a, b) =>
    b.altitude > a.altitude ? b : a,
  );
};

describe('where the sun is', () => {
  // at midday the sun stands at 90 - |latitude - tilt|, and the tilt is 23.4 degrees at a solstice
  it.each([
    ['London in June', london, 6, 61.9, 180],
    ['London in December', london, 12, 15.1, 180],
    ['Sydney in December', sydney, 12, 79.5, 0],
  ])('%s', (_, place, month, altitude, bearing) => {
    const sun = highest(place, month);
    expect(sun.altitude).toBeCloseTo(altitude, 0);
    expect(Math.abs(((sun.bearing - bearing + 540) % 360) - 180)).toBeLessThan(2);
  });

  it('rises in the east at the equinox', () => {
    const day = Date.UTC(2027, 2, 21);
    const sky = Array.from({ length: 1440 }, (_, m) => sunAt(new Date(day + m * 60000), quito));
    const rise = sky.find((s, i) => i && s.altitude > 0 && sky[i - 1].altitude <= 0);
    expect(Math.abs(rise.bearing - 90)).toBeLessThan(1.5);
  });

  it('rises and sets when an almanac says so', () => {
    const [first, ...rest] = sunMoments({ ...london, topBearing: 0 }, 6, { year: 2027 });
    expect(Math.abs(first.hour - (4 + 43 / 60))).toBeLessThan(1 / 6); // 4:43 to 21:21
    expect(Math.abs(rest.at(-1).hour - (21 + 21 / 60))).toBeLessThan(1 / 6);
    const december = lat => sunMoments({ lat, lon: 25.7, topBearing: 0 }, 12, { year: 2027 }).length;
    expect(december(66.5)).toBeGreaterThan(0); // the night lasts all day from about 67.4 degrees north
    expect(december(69)).toBe(0);
  });

  it('knows summer time', () => {
    expect(zoneOffset(new Date(Date.UTC(2027, 0, 21, 12)), 'Europe/London')).toBe(0);
    expect(zoneOffset(new Date(Date.UTC(2027, 6, 21, 12)), 'Europe/London')).toBe(60);
    expect(zoneOffset(new Date(Date.UTC(2027, 6, 21, 12)), 'Asia/Kolkata')).toBe(330);
  });
  it('goes by the longitude when it does not know the time zone', () => {
    const firstHour = place => sunMoments({ ...place, topBearing: 0 }, 6, { year: 2027 })[0].hour;
    const { timeZone, ...noZone } = sydney;
    expect(zoneOffset(new Date(), 'Mars/Crater')).toBeUndefined();
    expect(zoneOffset(new Date(), undefined)).toBeUndefined(); // not the zone of this computer
    expect(firstHour({ ...sydney, timeZone: 'Mars/Crater' })).toBe(firstHour(noZone));
    expect(firstHour(noZone)).toBe(firstHour({ ...noZone, timeZone })); // Sydney keeps standard time in June
  });
});

describe('times on screen', () => {
  it('are short', () => {
    expect([9, 15.5, 7 + 10 / 60].map(clock)).toEqual(['9:00', '15:30', '7:10']);
    expect([12.9999999, 24, -5 / 60].map(clock)).toEqual(['13:00', '0:00', '23:55']);
    expect([0, 0.5, 2, 1.5].map(duration)).toEqual(['none', '30 min', '2 h', '1 h 30 min']);
  });
  it('stay the same in another month', () => {
    const july = sunMoments({ ...london, topBearing: 0 }, 7, { year: 2027 });
    const december = sunMoments({ ...london, topBearing: 0 }, 12, { year: 2027 });
    expect(clock(july[closest(july, 17.5)].hour)).toBe('17:30');
    expect(clock(december[closest(december, 17.5)].hour)).toBe('15:50'); // the last light of the day
    expect(closest([], 17.5)).toBe(0);
  });
});

describe('which way the room faces', () => {
  const at = (lat, lon) => ({ wall: 'right', bearing: 270, lat, lon });
  const clockAt = (place, zone, saved = {}) => sunOf(place, saved, { zone }, places).timeZone;
  it('rounds the place to about 10 km', () => {
    const typed = at(51.50735, -0.12776);
    expect(sunOf(typed, {}, { zone: 'Europe/London' }, places)).toEqual({
      ...at(51.5, -0.1),
      timeZone: 'Europe/London',
    });
  });
  it('keeps the clock of a saved place, also on a trip', () => {
    const saved = { ...at(51.5, -0.1), timeZone: 'Europe/London' };
    expect(sunOf({ ...at(51.5, -0.1), bearing: 90 }, saved, { zone: 'Australia/Sydney' }, places)).toEqual({
      ...saved,
      bearing: 90,
    });
    expect(clockAt(at(51.6, -0.3), 'Australia/Sydney', saved)).toBe('Europe/London');
    const kashgar = { ...at(39.5, 76), timeZone: 'Asia/Shanghai' }; // a long way from Shanghai, and right
    expect(clockAt(at(39.5, 76), 'Europe/London', kashgar)).toBe('Asia/Shanghai');
  });
  it('trusts the clock of the device where the device is', () => {
    const found = (place, zone) => sunOf(place, {}, { zone, located: true }, places).timeZone;
    expect(found(at(39.5, 76), 'Asia/Shanghai')).toBe('Asia/Shanghai');
  });
  it('trusts the clock of the device for a typed place that is not too far off', () => {
    expect(clockAt(at(42.2, -8.7), 'Europe/Madrid')).toBe('Europe/Madrid'); // Vigo is nearer to Lisbon
    expect(clockAt(at(19.1, 72.9), 'Asia/Kolkata')).toBe('Asia/Kolkata'); // Mumbai is nearer to Karachi
  });
  it('takes the nearest time zone for a room somewhere else', () => {
    expect(clockAt(at(39.7, -105), 'America/New_York')).toBe('America/Denver');
    expect(clockAt(at(41.9, -87.6), 'America/New_York')).toBe('America/Chicago');
    expect(clockAt(at(48.9, 2.4), 'Europe/London')).toBe('Europe/Paris');
    expect(clockAt(at(36.2, -115.1), 'America/New_York')).toBe('America/Los_Angeles'); // Las Vegas isn't listed
    const saved = { ...at(51.5, -0.1), timeZone: 'Europe/London' };
    expect(clockAt(at(-33.9, 151.2), 'Europe/London', saved)).toBe('Australia/Sydney');
    expect(clockAt(at(-17, -179.9), 'UTC')).toBe('Pacific/Fiji'); // across the date line from the rest of it
    expect(clockAt(at(51.5, -0.1), undefined)).toBe('Europe/London');
  });
  it('works out the top wall from any wall', () => {
    expect(topBearing('top', 0)).toBe(0);
    expect(topBearing('right', 90)).toBe(0);
    expect(topBearing('bottom', 90)).toBe(270);
    expect(topBearing('left', 0)).toBe(90);
  });
  it('turns a bearing into a direction in the room', () => {
    const [x, y, z] = sunDirection({ altitude: 30, bearing: 90 }, 0); // top wall faces north, sun in the east
    expect([x, y, z].map(v => Number(v.toFixed(3)))).toEqual([0.866, 0.5, -0]);
    expect(sunDirection({ altitude: 0, bearing: 0 }, 0)[2]).toBeCloseTo(-1); // north is out of the top wall
  });
});

describe('sun through a window', () => {
  const size = { width: 300, length: 400, height: 260 };
  const openings = [{ wall: 'right', from: 100, to: 200, sill: 90, head: 210 }];
  const from = (altitude, bearing) => sunDirection({ altitude, bearing }, 0);
  it('reaches the middle of the room only when it is low enough and on that side', () => {
    expect(sunlitBy([150, 60, 150], from(30, 90), openings, size)).toBe(0);
    expect(sunlitBy([150, 60, 150], from(60, 90), openings, size)).toBe(-1);
    expect(sunlitBy([150, 60, 150], from(30, 270), openings, size)).toBe(-1);
    expect(sunlitBy([150, 60, 350], from(30, 90), openings, size)).toBe(-1);
  });

  // The top wall faces north and the sun stands 45 degrees to the side of each window, so the light moves as far along
  // the wall as it comes into the room. Every window goes from 40 to 140 cm, and each sign is 50 cm wide.
  it.each([
    ['top', 45, ['##....', '#.....']],
    ['right', 45, ['......', '.....#', '....##', '....#.']],
    ['bottom', 225, ['......', '......', '......', '......', '......', '......', '..##..', '.##...']],
    ['left', 225, ['##....', '#.....']],
  ])('draws the light from a window in the %s wall on the right side', (wall, bearing, drawing) => {
    const room = { size, windows: [{ wall, from: 40, to: 140, sill: 90, head: 210 }] };
    const sun = [{ direction: from(Math.atan(Math.SQRT1_2) / (Math.PI / 180), bearing) }];
    const map = sunMap(room, sun, { nx: 6, nz: 8, cx: 50, cz: 50 });
    const rows = Array.from({ length: 8 }, (_, z) => [...map.slice(z * 6, z * 6 + 6)]);
    const empty = Array(8 - drawing.length).fill('......');
    expect(rows.map(row => row.map(v => (v ? '#' : '.')).join(''))).toEqual([...drawing, ...empty]);
  });

  it('says none only for a place that gets no sun on any part of it', () => {
    const chair = [155, 220, 75, 130, 217, 292];
    const middle = [187.5, 102.5, 254.5];
    const room = prepareRoom({ ...example, sun: { wall: 'right', bearing: 180, ...london } }, fans);
    const moments = sunMoments(room.sun, 3, { year: 2027 });
    expect(hoursAt(middle, moments, openParts(room), room.size)).toBe(0);
    expect(hoursOn(chair, moments, openParts(room), room.size)).toBeGreaterThan(1.5);
    expect(hoursOn(chair, moments, [], room.size)).toBe(0);
  });

  const roomFacing = bearing => prepareRoom({ ...example, sun: { wall: 'right', bearing, ...quito } }, fans);
  it('comes through a west window in the afternoon and an east window in the morning', () => {
    const times = bearing => {
      const room = roomFacing(bearing);
      return windowTimes(room, sunMoments(room.sun, 3, { year: 2027 }))[0];
    };
    expect(times(270)).toHaveLength(1);
    expect(times(270)[0].from).toBeGreaterThan(11.5);
    expect(times(90)[0].to).toBeLessThan(12.7);
  });
  it('gives each moment the 5 minutes before and after it', () => {
    for (let bearing = 0; bearing < 360; bearing += 15) {
      const room = prepareRoom({ ...example, sun: { wall: 'right', bearing, ...london } }, fans);
      for (let month = 1; month <= 12; month++) {
        const moments = sunMoments(room.sun, month, { year: 2027 });
        const shown = windowTimes(room, moments)[0].map(s => s.to - s.from);
        const lit = moments.filter(m => m.direction[0] > 0.02).length; // the window is in the right wall
        expect(sumOf(shown)).toBeCloseTo(lit / 6, 5);
      }
    }
  });
  it('is strongest near the window, and curtains take some of it', () => {
    const room = roomFacing(270);
    const moments = sunMoments(room.sun, 3, { year: 2027 });
    const at = (x, openParts_) => hoursAt([x, 60, 95], moments, openParts_, room.size);
    const bare = openParts({ windows: room.windows.map(w => ({ ...w, curtains: false })) });
    expect(at(320, openParts(room))).toBeGreaterThan(at(60, openParts(room)));
    expect(sumOf(sunMap(room, moments, sunGrid(room)))).toBeGreaterThan(0);
    expect(bare[0].to - bare[0].from).toBeGreaterThan(openParts(room)[0].to - openParts(room)[0].from);
  });
  it('keeps the map small in a big room', () => {
    expect(sunGrid({ w: 340, d: 350 })).toEqual({ nx: 68, nz: 70, cx: 5, cz: 5 });
    const { nx, nz } = sunGrid({ w: 700, d: 700 });
    expect(nx * nz).toBeLessThan(5200);
  });
  it('has smooth edges at one moment, and still covers the same floor', () => {
    const room = roomFacing(270);
    const afternoon = sunMoments(room.sun, 3, { year: 2027 }).filter(m => m.hour === 16);
    const [rough, smooth] = [1, 4].map(fine => sunMap(room, afternoon, sunGrid(room), fine));
    expect(new Set(rough)).toEqual(new Set([0, Math.fround(1 / 6)])); // each moment stands for 10 minutes
    expect(smooth.some(v => v > 0.04 && v < 0.13)).toBe(true);
    expect(Math.abs(sumOf(smooth) / sumOf(rough) - 1)).toBeLessThan(0.1);
  });
  it('adds up where the sun sets after midnight', () => {
    const oulu = { lat: 65, lon: 25.5, timeZone: 'Europe/Helsinki' };
    const room = prepareRoom({ ...example, sun: { wall: 'right', bearing: 0, ...oulu } }, fans);
    const moments = sunMoments(room.sun, 6, { year: 2027 });
    const minutes = moments.map(m => Math.round(m.hour * 60));
    expect([minutes[0], minutes.at(-1)]).toEqual([140, 20]); // an almanac says 2:19 to 0:21 the next night
    expect(windowTimes(room, moments)[0]).toHaveLength(2); // early and late, not through the night
    expect(Math.max(...sunMap(room, moments, sunGrid(room)))).toBeLessThan(12);
  });
  it('never comes through a window that faces away from it all day', () => {
    const room = prepareRoom({ ...example, sun: { wall: 'right', bearing: 0, ...london } }, fans);
    const moments = sunMoments(room.sun, 12, { year: 2027 });
    expect(moments.length).toBeGreaterThan(30);
    expect(windowTimes(room, moments)).toEqual([[]]);
    expect(sumOf(sunMap(room, moments, sunGrid(room)))).toBe(0);
  });
});
const sumOf = map => map.reduce((a, b) => a + b, 0);
