// Keeps photos in this browser (IndexedDB), by the name of their room. Nothing here sends them anywhere.

const open = () =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open('room-planner', 1);
    request.onupgradeneeded = () =>
      request.result
        .createObjectStore('photos', { keyPath: 'id', autoIncrement: true })
        .createIndex('room', 'room');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** Runs one request. It is only done when it is on disk, so wait for the transaction and not for the request. */
async function ask(mode, what) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('photos', mode);
      const request = what(transaction.objectStore('photos'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error); // also when the disk is full
    });
  } finally {
    db.close();
  }
}

/** The photos of a room, in the order they were added: [{ id, room, blob, width, height }] */
export const photosOf = room => ask('readonly', photos => photos.index('room').getAll(room));
/** Adds a photo, or replaces the one with its id. Resolves to the id. */
export const keepPhoto = photo => ask('readwrite', photos => photos.put(photo));
export const dropPhoto = id => ask('readwrite', photos => photos.delete(id));
