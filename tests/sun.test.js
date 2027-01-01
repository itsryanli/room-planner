import { describe, expect, it } from 'vitest';
import { prepareRoom, topBearing } from '../src/room.js';
import {
  brightest,
  hoursOn,
  litUpTo,
  lookAt,
  lookFrom,
  openParts,
  sunAt,
  sunDirection,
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
    const window = { wall, from: 40, to: 140, sill: 90, head: 210 };
    const sun = from(Math.atan(Math.SQRT1_2) / (Math.PI / 180), bearing);
    const sign = (x, z) => (sunlitBy([50 * x + 25, 90, 50 * z + 25], sun, [window], size) < 0 ? '.' : '#');
    const rows = Array.from({ length: 8 }, (_, z) => [0, 1, 2, 3, 4, 5].map(x => sign(x, z)).join(''));
    const empty = Array(8 - drawing.length).fill('......');
    expect(rows).toEqual([...drawing, ...empty]);
  });

  it('says none only for a place that gets no sun on any part of it', () => {
    const chair = [155, 220, 75, 130, 217, 292];
    const middle = [187.5, 187.5, 102.5, 102.5, 254.5, 254.5];
    const room = prepareRoom({ ...example, sun: { wall: 'right', bearing: 180, ...london } }, fans);
    const moments = sunMoments(room.sun, 3, { year: 2027 });
    expect(hoursOn(middle, moments, openParts(room), room.size)).toBe(0);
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
  it('lasts longest near the window, and curtains take some of it', () => {
    const room = roomFacing(270);
    const moments = sunMoments(room.sun, 3, { year: 2027 });
    const hours = (x, windows) => hoursOn([x, x, 60, 60, 95, 95], moments, openParts({ windows }), room.size);
    const bare = room.windows.map(w => ({ ...w, curtains: false }));
    expect(hours(320, room.windows)).toBeGreaterThan(hours(60, room.windows));
    expect(hours(60, room.windows)).toBeGreaterThan(0);
    expect(openParts({ windows: bare })[0]).toMatchObject({ from: 20, to: 170 });
    expect(openParts(room)[0]).toMatchObject({ from: 59, to: 131 });
  });
  it('is kept off a chair by a wardrobe in between, but not by a low chest', () => {
    const chair = [100, 140, 45, 45, 130, 170];
    const sun = [{ direction: from(20, 90) }];
    const between = height => [[200, 250, 0, height, 80, 220]];
    expect(hoursOn(chair, sun, openings, size)).toBeCloseTo(1 / 6);
    expect(hoursOn(chair, sun, openings, size, between(50))).toBeCloseTo(1 / 6);
    expect(hoursOn(chair, sun, openings, size, between(240))).toBe(0);
    const behind = [[10, 60, 0, 240, 80, 220]];
    expect(hoursOn(chair, sun, openings, size, behind)).toBeCloseTo(1 / 6);
  });
  it('adds up where the sun sets after midnight', () => {
    const oulu = { lat: 65, lon: 25.5, timeZone: 'Europe/Helsinki' };
    const room = prepareRoom({ ...example, sun: { wall: 'right', bearing: 0, ...oulu } }, fans);
    const moments = sunMoments(room.sun, 6, { year: 2027 });
    const minutes = moments.map(m => Math.round(m.hour * 60));
    expect([minutes[0], minutes.at(-1)]).toEqual([140, 20]); // an almanac says 2:19 to 0:21 the next night
    expect(windowTimes(room, moments)[0]).toHaveLength(2); // early and late, not through the night
  });
  it('never comes through a window that faces away from it all day', () => {
    const room = prepareRoom({ ...example, sun: { wall: 'right', bearing: 0, ...london } }, fans);
    const moments = sunMoments(room.sun, 12, { year: 2027 });
    expect(moments.length).toBeGreaterThan(30);
    expect(windowTimes(room, moments)).toEqual([[]]);
    expect(hoursOn([0, room.w, 0, room.h, 0, room.d], moments, openParts(room), room.size)).toBe(0);
  });

  it('is shown first when most of it falls in', () => {
    const shown = (bearing, month, place = quito, window = {}) => {
      const windows = [{ ...example.windows[0], ...window }];
      const room = prepareRoom({ ...example, windows, sun: { wall: 'right', bearing, ...place } }, fans);
      const moments = sunMoments(room.sun, month, { year: 2027 });
      return moments[brightest(moments, openParts(room))].hour;
    };
    expect(Math.abs(shown(270, 3) - 16.4)).toBeLessThan(0.4); // a west window, with the sun 30 degrees high
    expect(Math.abs(shown(90, 3) - 8.4)).toBeLessThan(0.4);
    expect(shown(270, 3, quito, { roof: 300 })).toBeGreaterThan(17); // the sun sets at 18:25
    expect(shown(0, 12, london)).toBeCloseTo(12, 0); // never comes in, so midday
    expect(brightest([], [])).toBe(0);
  });
});

describe('a roof or room outside a window', () => {
  const from = (altitude, bearing) => sunDirection({ altitude, bearing }, 0);
  const window = { wall: 'right', from: 100, to: 200, sill: 90, head: 210, roof: 100, roofHeight: 210 };
  it('keeps a high sun off the top of the window', () => {
    const top = (altitude, other) => Math.round(litUpTo({ ...window, ...other }, from(altitude, 90)));
    expect([10, 45, 60].map(altitude => top(altitude))).toEqual([192, 110, 37]);
    expect(top(45, { roof: 0 })).toBe(210);
    expect(top(30, { roofHeight: 285 })).toBe(210); // its edge is higher up, like the floor of a balcony above
    expect(litUpTo(window, from(10, 270))).toBe(0); // the sun is on the other side
  });
  it('leaves the rest of the window sunny', () => {
    const size = { width: 300, length: 400, height: 260 };
    const behind = height => sunlitBy([299, height, 150], from(45, 90), [window], size);
    expect([100, 120, 200].map(behind)).toEqual([0, -1, -1]);
  });
  it('lets in the low evening sun only', () => {
    const times = other => {
      const windows = [{ ...example.windows[0], ...other }];
      const room = prepareRoom({ ...example, windows, sun: { wall: 'right', bearing: 270, ...quito } }, fans);
      return windowTimes(room, sunMoments(room.sun, 3, { year: 2027 }))[0][0];
    };
    expect(times({ roof: 300 }).to).toBe(times({}).to);
    expect(times({ roof: 300 }).from).toBeCloseTo(16.9, 0); // when the sun is 21.8 degrees high
    expect(times({}).from).toBeLessThan(12.7);
  });
});

describe('the camera in the room', () => {
  const room = (...walls) => ({
    w: 300,
    d: 420,
    h: 260,
    windows: walls.map(wall => ({ wall, from: 100, to: 200, sill: 90, head: 210 })),
  });
  const sunny = bearing => sunDirection({ altitude: 30, bearing }, 0);
  it('stands away from the window, by the wall that the light moves away from', () => {
    expect(lookFrom(room('right'), sunny(60))).toEqual([100, 30]); // the light falls towards the bottom wall
    expect(lookFrom(room('right'), sunny(120))).toEqual([100, 390]);
    expect(lookFrom(room('bottom'), sunny(150))).toEqual([270, 140]);
    expect(lookFrom(room('bottom'), sunny(210))).toEqual([30, 140]);
    expect(lookFrom(room('right'), sunny(240))).toEqual([100, 390]); // no sun in the window, same rule
  });
  it('goes by the window that gets most of the sun', () => {
    expect(lookFrom(room('right', 'bottom'), sunny(210))).toEqual([30, 140]);
    expect(lookFrom(room('right', 'bottom'), sunny(60))).toEqual([100, 30]);
    expect(lookFrom(room('right', 'bottom'), sunny(150))).toEqual([270, 140]);
  });
  it('stands somewhere else if there is a wardrobe', () => {
    const wardrobe = ([x, z]) => x === 100 && z === 30;
    expect(lookFrom(room('right'), sunny(60), wardrobe)).toEqual([100, 390]);
    expect(lookFrom(room('right'), sunny(60), ([x]) => x === 100)).toEqual([200, 30]);
  });
  it('looks at the window and where its light falls, without losing the rest of the room', () => {
    const at = (wall, bearing, altitude = 30) =>
      lookAt(room(wall), sunDirection({ altitude, bearing }, 0)).map(Math.round);
    // the light goes from 150 cm up in the middle of the window to a spot on the floor 260 cm into the room
    expect(at('right', 90)).toEqual([160, 95, 180]); // halfway is 170, 75, 150, and the middle 150, 115, 210
    expect(at('left', 270)).toEqual([140, 95, 180]);
    expect(at('top', 0)).toEqual([150, 95, 170]);
    expect(at('bottom', 180)).toEqual([150, 95, 250]);
    expect(at('right', 90, 10)[0]).toBe(150); // a low sun reaches the other wall
    expect(at('right', 270)).toEqual([150, 115, 210]); // no sun in the window: just the middle of the room
  });
});
const sumOf = list => list.reduce((a, b) => a + b, 0);
