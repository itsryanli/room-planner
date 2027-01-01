// Makes public/data/places.json: a rough latitude and longitude for every time zone name a browser may report.
// The source is the tz database, which is in the public domain. Usage: node scripts/build-places.mjs
import { writeFile } from 'node:fs/promises';

const BASE = 'https://data.iana.org/time-zones/tzdb/';
async function lines(name) {
  const response = await fetch(BASE + name);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  return (await response.text()).split('\n').filter(l => l && !l.startsWith('#'));
}

/** "+5130" or "-0000731" to degrees with one decimal, which is about 10 km. */
function degrees(text, digits) {
  const size = Number(text.slice(1, 1 + digits)) + Number(text.slice(1 + digits, 3 + digits)) / 60;
  return Number((text[0] === '-' ? -size : size).toFixed(1));
}

const places = {};
for (const line of await lines('zone.tab')) {
  const [, at, zone] = line.split('\t');
  const [, lat, lon] = /^([+-]\d+)([+-]\d+)$/.exec(at);
  places[zone] = [degrees(lat, 2), degrees(lon, 3)];
}
// some browsers still report old names, such as Asia/Calcutta
const links = (await lines('backward'))
  .filter(l => l.startsWith('Link'))
  .map(l => l.split(/\s+/).slice(1, 3));
for (let round = 0; round < 3; round++) for (const [zone, old] of links) places[old] ??= places[zone];

await writeFile(new URL('../public/data/places.json', import.meta.url), `${JSON.stringify(places)}\n`);
console.log(`${Object.keys(places).length} time zones`);
