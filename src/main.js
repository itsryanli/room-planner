// Loads the data files and the room, then starts the app.
import { startApp } from './app.js';
import { createCompare } from './compare.js';
import { catalogFor, createFurniture } from './furniture.js';
import { createPhotoPanel } from './photopanel.js';
import { prepareRoom } from './room.js';
import { setupDialog } from './setup.js';

const BASE = import.meta.env.BASE_URL;
const ROOM_KEY = 'room-planner:room';

const getJson = async path => {
  const response = await fetch(BASE + path);
  // the dev server answers unknown paths with index.html, so check the type too
  if (!response.ok || !(response.headers.get('content-type') || '').includes('json'))
    throw new Error(`${path} was not found`);
  return response.json();
};

/** ?room=name opens public/rooms/name.json or public/rooms/local/name.json. Otherwise the saved room, or the example. */
async function findRoom() {
  const name = new URLSearchParams(location.search).get('room');
  if (name && /^[\w-]+$/.test(name))
    return getJson(`rooms/${name}.json`).catch(() => getJson(`rooms/local/${name}.json`));
  try {
    const saved = JSON.parse(localStorage.getItem(ROOM_KEY));
    if (saved) return saved;
  } catch {
    // no storage here
  }
  return getJson('rooms/example.json');
}

async function boot() {
  const [general, fans, options, places, example, raw] = await Promise.all([
    getJson('data/furniture.json'),
    getJson('data/fans.json'),
    getJson('data/layout-options.json'),
    getJson('data/places.json'),
    getJson('rooms/example.json'),
    findRoom(),
  ]);
  setupDialog({
    fans,
    places,
    raw,
    onSave(next) {
      if (next) localStorage.setItem(ROOM_KEY, JSON.stringify(next));
      else localStorage.removeItem(ROOM_KEY);
      location.href = location.pathname;
    },
  });
  const compare = createCompare();
  let room, catalog;
  const open = file => {
    room = prepareRoom(file, fans);
    catalog = catalogFor(room, general);
  };
  try {
    open(raw);
    createPhotoPanel(raw.name === example.name ? null : raw, compare);
  } catch (error) {
    console.warn('This room file has problems, so the example is shown.', error);
    document.getElementById('message').textContent = `${error.message}. Showing the example room instead.`;
    open(example);
    createPhotoPanel(null, compare);
  }
  await startApp({ room, options, furniture: createFurniture(catalog), base: BASE, compare });
}

boot().catch(error => {
  console.error(error);
  document.querySelector('#loading span').textContent = `The planner could not start: ${error.message}`;
});
