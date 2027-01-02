// The before and after slider. A photo of the room lies over the 3D view, which then looks from where the photo was
// taken, and is cut off at a line that can be dragged.
const $ = id => document.getElementById(id);

/**
 * @returns {{ offer(photos): void, show(photo): void, hide(): void, connect(look): void }}
 *   offer() takes the photos that can be shown, each with its `url` and its camera in `found`. connect() takes what
 *   turns the 3D view, as soon as there is one: a function for a photo to look through, or null to look as before.
 */
export function createCompare() {
  const main = document.querySelector('main');
  const layer = $('compare');
  const line = $('compare-line');
  let offered = [];
  let photo = null; // the one that is shown
  let last = null; // the one to come back to
  let look = null;

  function draw() {
    $('see-photos').hidden = !offered.length;
    $('show-photos').hidden = !offered.length || !look;
    $('show-photos').setAttribute('aria-pressed', !!photo);
    if (!look) return; // the 3D view is still loading
    main.classList.toggle('comparing', !!photo);
    layer.hidden = $('compare-box').hidden = !photo;
    if (photo) {
      $('before').src = photo.url;
      main.style.setProperty('--ratio', photo.width / photo.height);
    } else main.style.removeProperty('--ratio');
    [...$('compare-photos').children].forEach((button, i) =>
      button.setAttribute('aria-pressed', offered[i] === photo),
    );
  }
  function turnTo(next) {
    photo = next;
    last = next ?? last;
    draw();
    look?.(photo);
  }
  const hide = () => photo && turnTo(null);

  function offer(photos) {
    offered = photos;
    $('compare-photos').replaceChildren(
      ...(photos.length > 1 ? photos : []).map(other => {
        const button = document.createElement('button');
        const alt = `Photo from the ${other.corner.replace('-', ' ')} corner`;
        button.append(Object.assign(new Image(), { src: other.url, alt }));
        button.onclick = () => turnTo(other);
        return button;
      }),
    );
    if (photo && !photos.includes(photo)) return hide();
    if (photo) turnTo(photo); // its camera may be a bit different now
    draw();
  }

  // ---------------------------------------------------------------- the line
  function cutAt(percent) {
    line.value = percent;
    layer.style.setProperty('--at', `${percent}%`);
  }
  function cutUnder({ clientX }) {
    const { left, width } = layer.getBoundingClientRect();
    cutAt(Math.min(100, Math.max(0, (100 * (clientX - left)) / width)));
  }
  let start = null; // where a finger came down, as long as it may be about to scroll the page
  layer.onpointerdown = event => {
    if (event.button || !event.isPrimary) return;
    layer.setPointerCapture(event.pointerId);
    start = event.pointerType === 'touch' ? [event.clientX, event.clientY] : null;
    if (!start) cutUnder(event);
  };
  layer.onpointermove = event => {
    if (!layer.hasPointerCapture(event.pointerId)) return;
    if (start) {
      const [across, down] = [event.clientX - start[0], event.clientY - start[1]].map(Math.abs);
      if (across < Math.max(4, down)) return;
      start = null;
    }
    cutUnder(event);
  };
  layer.onclick = cutUnder; // a tap
  line.oninput = () => cutAt(line.value); // the arrow keys
  cutAt(50);

  const choice = () => (offered.includes(last) ? last : offered[0]);
  function show(next) {
    turnTo(next);
    $('stage').scrollIntoView({ block: 'nearest' });
    line.focus({ preventScroll: true });
  }
  $('see-photos').onclick = () => show(choice());
  $('show-photos').onclick = () => turnTo(photo ? null : choice());

  return {
    offer,
    show,
    hide,
    connect(turn) {
      look = turn;
      draw();
      if (photo) look(photo);
    },
  };
}
