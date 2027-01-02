// The "Photos of your room" part of the panel: add photos and open one to mark it. They stay in this browser. Whenever
// a mark changes, it works out again where all of them were taken from.
import { judge, progressOf, stateOf } from './photo/guide.js';
import { landmarksOf } from './photo/landmarks.js';
import { readPhoto } from './photo/load.js';
import { createMarking } from './photo/marking.js';
import { dropPhoto, keepPhoto, photosOf } from './photo/store.js';
import CameraWorker from './photo/worker.js?worker';

const $ = id => document.getElementById(id);
const MAX_PHOTOS = 8;
const CAPTIONS = { misfit: 'Look again', wrong: 'Look again', rough: 'Mark more', fits: 'Fits' };
const say = text => ($('photo-status').textContent = text);

/**
 * @param {object | null} room the room file, or null for the example: nobody has photos of that
 * @param {object} compare from createCompare(), to show the photos that fit next to the plan
 */
export async function createPhotoPanel(room, compare) {
  if (!room) {
    $('photo-tip').textContent = 'Set up your own room first. Then you can add photos of it here.';
    $('add-photos').textContent = 'Set it up';
    $('add-photos').onclick = () => $('open-setup').click();
    return;
  }

  const name = room.name ?? '';
  const landmarks = landmarksOf(room);
  /** A stored photo, with what is only needed while the page is open. */
  const opened = ({ marks = [], unseen = [], ...photo }) => ({
    ...photo,
    marks: marks.filter(m => landmarks[m.id]), // a window may have been taken out of the room
    unseen,
    url: URL.createObjectURL(photo.blob),
    found: undefined,
  });
  const keep = ({ url, found, ...photo }) => keepPhoto(photo);
  let photos = (await photosOf(name).catch(() => [])).map(opened);
  const marking = createMarking(room, () => photos, { changed, remove, show: compare.show });

  // ---------------------------------------------------------------- where they were taken from
  let worker;
  let solving = false;
  let again = false; // something has changed since the worker was asked
  function solve() {
    if (solving) return (again = true);
    if (!photos.some(photo => photo.marks.length)) return;
    solving = true;
    const plain = photos.map(({ width, height, corner, marks }) => ({ width, height, corner, marks }));
    worker ??= new CameraWorker();
    worker.onmessage = ({ data }) => solved(data);
    worker.onerror = () => solved(judge(room, plain)); // an old browser, so the page has to wait for it
    worker.postMessage({ room, photos: plain });
    setTimeout(() => solving && marking.wait(), 400);
  }
  function solved(cameras) {
    solving = false;
    if (again) {
      again = false;
      return solve();
    }
    photos.forEach((photo, j) => (photo.found = cameras[j]));
    draw();
    marking.update();
  }
  function changed(photo) {
    keep(photo).catch(() => {}); // it said so when the photo was added
    draw();
    solve();
  }

  // ---------------------------------------------------------------- adding and removing
  function draw() {
    const states = photos.map(photo => (photo.marks.length ? stateOf(room, photo, photo.found) : ''));
    $('photos').replaceChildren(
      ...photos.map((photo, i) => {
        const button = document.createElement('button');
        const state = states[i];
        const caption = state ? (CAPTIONS[state] ?? progressOf(photo)) : 'Mark it';
        button.append(
          Object.assign(new Image(), { src: photo.url, alt: `Photo ${i + 1}` }),
          Object.assign(document.createElement('span'), { textContent: caption, className: state }),
        );
        button.onclick = () => marking.open(photo);
        return button;
      }),
    );
    compare.offer(photos.filter((_, i) => states[i] === 'fits'));
    $('photo-marking').hidden = !photos.length;
    $('add-photos').disabled = photos.length >= MAX_PHOTOS;
  }

  async function add(files) {
    const chosen = files.slice(0, MAX_PHOTOS - photos.length);
    const unread = [];
    let kept = true;
    for (const [i, file] of chosen.entries()) {
      $('add-photos').disabled = true;
      say(`Reading photo ${i + 1} of ${chosen.length}…`);
      try {
        const photo = { room: name, ...(await readPhoto(file)) };
        try {
          photo.id = await keepPhoto(photo);
        } catch (error) {
          console.warn('This photo is only here until the page is closed.', error);
          kept = false;
        }
        photos = [...photos, opened(photo)];
      } catch (error) {
        console.warn(error);
        unread.push(file.name);
      }
      draw();
    }
    const them = unread.length > 1 ? 'them' : 'it';
    say(
      [
        unread.length && `${unread.join(', ')} can’t be opened here. Save ${them} as JPEG and try again.`,
        files.length > chosen.length && `A room can hold up to ${MAX_PHOTOS} photos. Remove one first.`,
        !kept && 'This browser can’t keep photos, so they are gone when you close the page.',
      ]
        .filter(Boolean)
        .join(' '),
    );
  }

  async function remove(photo) {
    try {
      if (photo.id !== undefined) await dropPhoto(photo.id);
    } catch {
      return say('That photo could not be removed. Reload the page and try again.');
    }
    photos = photos.filter(p => p !== photo);
    URL.revokeObjectURL(photo.url);
    say('');
    draw();
    solve(); // the others were worked out together with it
    $('add-photos').focus(); // what had the focus is gone
  }

  $('add-photos').onclick = () => $('photo-files').click();
  $('photo-files').onchange = async event => {
    await add([...event.target.files]);
    event.target.value = ''; // so that the same photo can be chosen again
  };
  draw();
  solve();
}
