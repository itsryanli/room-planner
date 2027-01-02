// The screen for marking a photo. It shows the photo as large as it can, asks for one corner or edge at a time and says
// what doesn't fit. A finger on the photo always sets what is asked for right now, and brings up a magnifier.
import { shape } from '../setup/plan.js';
import { CLOSER, nextToFinger, startAim } from './aim.js';
import { CORNERS, cameraInCorner } from './camera.js';
import { CLOSE, GOAL, adviceOn, nextToMark, placesIn, roughCamera, stateOf, turnMarks } from './guide.js';
import { landmarksOf } from './landmarks.js';
import { drawRoom } from './sketch.js';

const $ = id => document.getElementById(id);
const LOUPE = 75; // px, radius of the magnifier
const STEPS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const HEADINGS = {
  fits: 'That’s enough',
  rough: 'Almost there',
  few: 'Nothing left to ask for',
  wrong: 'Something is off',
  misfit: 'Something is off',
};

/**
 * @param {object} room the room file
 * @param {() => object[]} photos all photos of the room. Each has its camera in `found`: null if the marks don't tell,
 *   undefined if nobody looked yet
 * @param {{ changed(photo): void, remove(photo): void, show(photo): void }} on show() is for the photo next to the plan
 * @returns {{ open(photo): void, update(): void, wait(): void }} wait() says that the cameras are being worked out, and
 *   update() shows them
 */
export function createMarking(room, photos, on) {
  const landmarks = landmarksOf(room);
  const [dialog, stage, loupe] = [$('photo'), $('photo-stage'), $('loupe')];
  let photo = null;
  let picking = false; // the drawing that looks like the photo
  let asked = null; // id of what to mark now, or null when there is enough
  let goal = GOAL;
  let aim = null; // while a finger is on the photo
  let pause = 0;

  const markOf = id => photo.marks.find(m => m.id === id);
  const isWrong = id => !!photo.found?.marks.some(m => m.id === id && m.wrong);
  const camera = () => roughCamera(room, photo, photo.found);
  const hasLines = () => photo.found?.within < CLOSE;
  const nameOf = other => `Photo ${photos().indexOf(other) + 1}`;
  const isDone = other => other.marks.length > 0 && stateOf(room, other, other.found) !== 'few';

  // ---------------------------------------------------------------- what to do next
  function ask(id) {
    asked = id;
    picking = false;
    const from = camera();
    const inPhoto = other => placesIn(photo, from, landmarks[other]).length > 0;
    const others = Object.keys(landmarks).filter(other => other !== id && !markOf(other));
    const sorted = [...others.filter(inPhoto), ...others.filter(other => !inPhoto(other))];
    $('photo-other').replaceChildren(
      new Option('Something else…', ''),
      ...sorted.map(other => new Option(landmarks[other].name, other)),
    );
    draw();
    dialog.scrollTo(0, 0);
    stage.focus({ preventScroll: true }); // for the arrow keys
  }
  const askNext = () => {
    const more = photo.marks.length < goal && !photo.found?.better;
    ask(more ? nextToMark(room, photo, camera()) : null);
  };
  function skip() {
    photo.unseen.push(asked);
    on.changed(photo);
    askNext();
  }
  function unmark() {
    photo.marks = photo.marks.filter(m => m.id !== asked);
    on.changed(photo);
    draw();
  }
  function markMore() {
    goal = Math.max(GOAL, photo.marks.length + 1);
    if (!nextToMark(room, photo, camera())) photo.unseen = []; // go through the rest once more
    askNext();
  }
  function pickView() {
    asked = null;
    picking = true;
    $('photo-views').replaceChildren(
      ...Object.keys(CORNERS).map(corner => {
        const button = Object.assign(document.createElement('button'), { onclick: () => picked(corner) });
        button.setAttribute('aria-label', `From the ${corner.replace('-', ' ')} corner`);
        button.setAttribute('aria-pressed', photo.corner === corner);
        button.append(shape('svg', {}));
        drawRoom(button.firstChild, room, photo, cameraInCorner(room.size, corner, 12)); // shows a bit more
        return button;
      }),
    );
    draw();
    dialog.scrollTo(0, 0);
  }
  function picked(corner) {
    if (photo.corner && photo.corner !== corner) {
      photo.marks = turnMarks(photo.marks, photo.corner, corner);
      photo.unseen = [];
      photo.found = undefined;
    }
    photo.corner = corner;
    on.changed(photo);
    askNext();
  }

  // ---------------------------------------------------------------- drawing
  function draw() {
    $('photo-title').textContent = nameOf(photo);
    for (const id of ['photo-sketch', 'photo-do', 'photo-advice', 'photo-turn'])
      $(id).toggleAttribute('hidden', picking);
    $('photo-views').hidden = !picking;
    dialog.classList.toggle('picking', picking);
    dialog.classList.toggle('asking', !!asked);
    if (picking) tell('Which drawing looks like this photo?', 'They show the empty room from each corner.');
    else if (asked) drawQuestion();
    else drawEnd();
    drawMarks();
    drawList();
    drawLines();
  }
  function tell(what, how) {
    $('photo-name').textContent = what;
    $('photo-how').textContent = how;
  }
  /** A button, or none without a text. */
  function offer(id, text, onclick, main) {
    Object.assign($(id), { textContent: text, hidden: !text, onclick, className: main ? 'main' : '' });
  }

  function drawQuestion() {
    const { name, line } = landmarks[asked];
    const marked = !!markOf(asked);
    const keys = matchMedia('(pointer: fine)').matches ? ' or press the arrow keys' : '';
    tell(
      name,
      marked
        ? `Drag slowly${keys} to move the cross.`
        : `Press on ${line ? 'any part of it' : 'it'} in the photo, then drag slowly until the cross is right on it.`,
    );
    drawRoom($('photo-sketch'), room, photo, camera(), landmarks[asked]);
    offer('photo-next', marked ? 'Next' : 'Can’t see it', marked ? askNext : skip, marked);
    offer('photo-show', '');
    offer('photo-undo', marked ? 'Remove mark' : '', unmark);
    $('photo-other').hidden = marked;
    advise();
  }
  function drawEnd() {
    const state = stateOf(room, photo, photo.found);
    const better = photo.found?.better;
    const waiting = photo.marks.length > 0 && photo.found === undefined;
    const check = (state === 'fits' || state === 'rough') && hasLines();
    tell(
      waiting ? 'Just a moment…' : better ? 'Did you mean this drawing?' : HEADINGS[state],
      check ? 'The lines should follow the walls, the door and the windows.' : '',
    );
    drawRoom($('photo-sketch'), room, photo, better ? cameraInCorner(room.size, better) : camera());
    const other = photos().find(p => p !== photo && !isDone(p));
    const leave = other
      ? [`Go to ${nameOf(other).toLowerCase()}`, () => open(other)]
      : ['Done', () => dialog.close()];
    const more = ['Mark more', markMore];
    const show = ['See before and after', showIt];
    const best = {
      fits: other ? leave : show,
      wrong: ['Fix it', () => ask(photo.marks.find(m => isWrong(m.id))?.id ?? null)],
      misfit: ['Pick another drawing', pickView],
    };
    const use = ['Yes, use it', () => picked(better)];
    const first = waiting ? leave : better ? use : (best[state] ?? more);
    offer('photo-next', ...first, true);
    offer('photo-show', ...(first === leave && state === 'fits' ? show : ['']));
    offer('photo-undo', ...(first === leave || first === show ? more : leave));
    $('photo-other').hidden = true;
    advise();
  }
  function showIt() {
    dialog.close();
    on.show(photo);
  }
  function advise() {
    const all = photos();
    const cameras = all.map(p => p.found);
    $('photo-advice').textContent = adviceOn(room, all, cameras, all.indexOf(photo));
  }

  function drawMarks() {
    $('photo-marks').replaceChildren(
      ...photo.marks.map(({ id, x, y }, i) => {
        const mark = Object.assign(document.createElement('b'), { textContent: i + 1 });
        mark.style.left = `${(100 * x) / photo.width}%`;
        mark.style.top = `${(100 * y) / photo.height}%`;
        mark.className = `${id === asked ? 'now' : ''} ${isWrong(id) ? 'wrong' : ''}`;
        return mark;
      }),
    );
  }
  function drawList() {
    $('photo-list').replaceChildren(
      ...photo.marks.map(({ id }, i) => {
        const button = Object.assign(document.createElement('button'), { onclick: () => ask(id) });
        button.append(`${i + 1}. ${landmarks[id].name}`);
        if (isWrong(id))
          button.append(Object.assign(document.createElement('em'), { textContent: 'Looks wrong' }));
        button.setAttribute('aria-pressed', id === asked);
        const line = document.createElement('li');
        line.append(button);
        return line;
      }),
    );
  }
  /** The room over the photo, to see whether it fits, and about where the next thing is. */
  function drawLines() {
    const lit = asked && !markOf(asked) ? landmarks[asked] : null;
    if (hasLines()) drawRoom($('photo-lines'), room, photo, photo.found, lit);
    else $('photo-lines').replaceChildren();
  }

  // ---------------------------------------------------------------- placing a mark
  /** How many px on the screen one px of the photo takes. */
  const scale = () => stage.clientWidth / photo.width;

  function place([x, y]) {
    let mark = markOf(asked);
    if (!mark) photo.marks.push((mark = { id: asked }));
    const tenth = (v, size) => Math.round(Math.min(size, Math.max(0, v)) * 10) / 10;
    Object.assign(mark, { x: tenth(x, photo.width), y: tenth(y, photo.height) });
    drawMarks();
  }

  /** Shows what is around the mark, with a cross on it. */
  function magnify(finger) {
    const { x, y } = markOf(asked);
    const ratio = devicePixelRatio || 1;
    const size = Math.round(2 * LOUPE * ratio);
    loupe.width = loupe.height = size;
    const zoom = CLOSER * scale() * ratio;
    const pen = loupe.getContext('2d');
    pen.setTransform(zoom, 0, 0, zoom, size / 2 - x * zoom, size / 2 - y * zoom);
    pen.drawImage($('photo-large'), 0, 0, photo.width, photo.height);
    pen.setTransform(ratio, 0, 0, ratio, size / 2, size / 2);
    for (const [width, color] of [[3, '#000a'], [1, '#fff']]) {
      Object.assign(pen, { lineWidth: width, strokeStyle: color });
      pen.beginPath();
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        pen.moveTo(5 * a, 5 * b);
        pen.lineTo(LOUPE * a, LOUPE * b);
      }
      pen.stroke();
    } // prettier-ignore
    const [left, top] = nextToFinger(finger, LOUPE, [innerWidth, innerHeight]);
    Object.assign(loupe.style, { left: `${left - LOUPE}px`, top: `${top - LOUPE}px` });
    loupe.hidden = false;
  }

  function placed() {
    loupe.hidden = true;
    on.changed(photo);
    draw();
  }

  const fingerOf = ({ clientX, clientY }) => {
    const box = stage.getBoundingClientRect();
    return [clientX - box.left, clientY - box.top];
  };
  stage.onpointerdown = event => {
    if (!asked || aim || event.button) return;
    stage.setPointerCapture(event.pointerId);
    const mark = markOf(asked);
    aim = startAim(fingerOf(event), event.timeStamp, {
      size: [stage.clientWidth, stage.clientHeight],
      mark: mark && [mark.x * scale(), mark.y * scale()],
      exact: event.pointerType !== 'touch',
    });
    aim.pointer = event.pointerId;
    aim.before = mark && { ...mark };
    place(aim.spot.map(v => v / scale()));
    magnify([event.clientX, event.clientY]);
  };
  stage.onpointermove = event => {
    if (event.pointerId !== aim?.pointer) return;
    aim.move(fingerOf(event), event.timeStamp);
    place(aim.spot.map(v => v / scale()));
    magnify([event.clientX, event.clientY]);
  };
  stage.onpointerup = event => {
    if (event.pointerId !== aim?.pointer) return;
    place(aim.end(event.timeStamp).map(v => v / scale()));
    aim = null;
    placed();
  };
  stage.onpointercancel = event => {
    if (event.pointerId !== aim?.pointer) return;
    photo.marks = photo.marks.filter(m => m.id !== asked || aim.before);
    if (aim.before) Object.assign(markOf(asked), aim.before);
    aim = null;
    loupe.hidden = true;
    draw();
  };
  stage.onkeydown = event => {
    if (event.key === 'Enter') return $('photo-next').click();
    const step = STEPS[event.key];
    if (!step || !asked || aim) return;
    event.preventDefault();
    const { x, y } = markOf(asked) ?? { x: photo.width / 2, y: photo.height / 2 };
    const far = event.shiftKey ? 10 : 1;
    place([x + far * step[0], y + far * step[1]]);
    const [mark, box] = [markOf(asked), stage.getBoundingClientRect()];
    magnify([box.left + mark.x * scale(), box.top + mark.y * scale()]);
    clearTimeout(pause);
    pause = setTimeout(placed, 800);
  };

  // ---------------------------------------------------------------- the rest
  function open(next) {
    photo = next;
    goal = GOAL;
    $('photo-large').src = photo.url;
    dialog.style.setProperty('--ratio', photo.width / photo.height);
    if (!dialog.open) dialog.showModal();
    if (photo.corner) askNext();
    else pickView();
  }
  $('photo-close').onclick = () => dialog.close();
  $('photo-turn').onclick = pickView;
  $('photo-other').onchange = event => ask(event.target.value);
  $('photo-remove').onclick = () => {
    clearTimeout(pause); // it would be saved again
    dialog.close();
    on.remove(photo);
  };
  return {
    open,
    update() {
      if (dialog.open && !aim) draw();
    },
    wait: () => ($('photo-advice').textContent = 'Checking…'),
  };
}
