import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fitInto, readPhoto } from '../src/photo/load.js';

afterEach(() => vi.unstubAllGlobals());

/** A browser that reads any file as a picture of this size. What it draws is the word "drawn". */
function pretendBrowser(naturalWidth, naturalHeight) {
  const drawn = [];
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = naturalWidth;
      naturalHeight = naturalHeight;
      async decode() {
        if (!naturalWidth) throw new Error('not a picture');
      }
    },
  );
  const pen = { drawImage: (_, ...place) => drawn.push(place) };
  const toBlob = (done, type) => done(new Blob(['drawn'], { type }));
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen, toBlob }) });
  return drawn;
}

describe('a photo that is added', () => {
  it('is made smaller, but never larger', () => {
    expect(fitInto(4032, 3024)).toEqual([2016, 1512]);
    expect(fitInto(3024, 4032)).toEqual([1512, 2016]);
    expect(fitInto(8064, 6048)).toEqual([2016, 1512]);
    expect(fitInto(1280, 960)).toEqual([1280, 960]);
  });

  it.each([
    [4032, 3024, 2016, 1512],
    [800, 600, 800, 600], // small enough already, and that must not be a reason to keep the file
  ])(
    'is kept as it was drawn, never as the file, which says where it was taken: %i px wide',
    async (...sizes) => {
      const [fromWidth, fromHeight, width, height] = sizes;
      const drawn = pretendBrowser(fromWidth, fromHeight);
      const photo = await readPhoto(new Blob(['taken at home'], { type: 'image/jpeg' }));
      expect(await photo.blob.text()).toBe('drawn');
      expect(photo).toMatchObject({ width, height });
      expect(drawn).toEqual([[0, 0, width, height]]);
    },
  );

  it('is never sent anywhere: the code for photos has nothing to do that with', () => {
    const src = new URL('../src/', import.meta.url);
    const files = ['photopanel.js', ...readdirSync(new URL('photo/', src)).map(name => `photo/${name}`)];
    expect(files).toContain('photo/store.js');
    for (const file of files)
      expect(readFileSync(new URL(file, src), 'utf8'), file).not.toMatch(
        /fetch|XMLHttp|sendBeacon|WebSocket|EventSource|RTCPeer/,
      );
  });

  it('is refused if the browser cannot read it', async () => {
    pretendBrowser(0, 0);
    await expect(readPhoto(new Blob(['something else']))).rejects.toThrow('not a picture');
  });
});
