// Makes a photo ready to keep: small enough for a phone, the right way up, and without its hidden data.

/** Longest side of a photo, in px. Sharp enough to tap a corner to within 2 px. */
const LONGEST = 2016;

/** The size a photo is kept at: never larger than it was. */
export function fitInto(width, height) {
  const scale = Math.min(1, LONGEST / Math.max(width, height));
  return [Math.round(width * scale), Math.round(height * scale)];
}

/**
 * Keeps only what can be seen. A photo file also says when and where it was taken, and drawing the photo again leaves
 * that behind. So it is drawn again even if it is small enough already.
 * @param {Blob} file
 * @returns {Promise<{ blob: Blob, width: number, height: number }>} It rejects if this browser can't read the file.
 */
export async function readPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const [width, height] = fitInto(image.naturalWidth, image.naturalHeight);
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const pen = canvas.getContext('2d');
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(image, 0, 0, width, height);
    const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', 0.9));
    if (!blob) throw new Error('The photo could not be drawn');
    return { blob, width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}
