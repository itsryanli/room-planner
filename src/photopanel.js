// The "Photos of your room" part of the panel: add photos, look at one and remove it. They stay in this browser.
import { readPhoto } from './photo/load.js';
import { dropPhoto, keepPhoto, photosOf } from './photo/store.js';

const $ = id => document.getElementById(id);
const MAX_PHOTOS = 8;
const say = text => ($('photo-status').textContent = text);

/** @param {string | null} room the name its photos are kept under, or null for the example: nobody has photos of that */
export async function createPhotoPanel(room) {
  if (room === null) {
    $('photo-tip').textContent = 'Set up your own room first. Then you can add photos of it here.';
    $('add-photos').textContent = 'Set it up';
    $('add-photos').onclick = () => $('open-setup').click();
    return;
  }

  const withUrl = photo => ({ ...photo, url: URL.createObjectURL(photo.blob) });
  let photos = (await photosOf(room).catch(() => [])).map(withUrl);

  function draw() {
    $('photos').replaceChildren(
      ...photos.map((photo, i) => {
        const button = document.createElement('button');
        button.append(Object.assign(new Image(), { src: photo.url, alt: `Photo ${i + 1}` }));
        button.onclick = () => look(photo, `Photo ${i + 1}`);
        return button;
      }),
    );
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
        const photo = { room, ...(await readPhoto(file)) };
        try {
          photo.id = await keepPhoto(photo);
        } catch (error) {
          console.warn('This photo is only here until the page is closed.', error);
          kept = false;
        }
        photos.push(withUrl(photo));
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

  function look(photo, name) {
    $('photo-title').textContent = name;
    Object.assign($('photo-large'), { src: photo.url, alt: name });
    $('photo-remove').onclick = () => remove(photo);
    $('photo').showModal();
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
    $('add-photos').focus(); // what had the focus is gone
  }

  $('add-photos').onclick = () => $('photo-files').click();
  $('photo-files').onchange = async event => {
    await add([...event.target.files]);
    event.target.value = ''; // so that the same photo can be chosen again
  };
  draw();
}
