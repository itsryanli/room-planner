// The planner itself: holds the current layout, talks to the airflow worker and keeps the panel up to date.
import { createEstimate, loadBaseline, saveBaseline } from './air/baseline.js';
import { createGrid } from './air/grid.js';
import AirWorker from './air/worker.js?worker';
import { MAX_PIECES, copyName, keyOf, startingOptions, withKeys } from './pieces.js';
import { AIR_WEIGHT, PRIORITIES, airScore } from './priorities.js';
import { createRules } from './rules.js';
import { createPlanner } from './scene/planner3d.js';
import { createSearch } from './search.js';
import { createSunPanel } from './sunpanel.js';

const $ = id => document.getElementById(id);
const copy = layout => layout.map(p => ({ ...p }));
const samePlaces = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const nextPaint = () => new Promise(resolve => setTimeout(resolve, 20));
const FULL_BAR = 2.2; // m/s

export async function startApp({ room, options: presets, furniture, base, compare }) {
  const options = startingOptions(presets, room.layouts);
  const { catalog, item, sizeOf, footprint } = furniture;
  const rules = createRules(room, furniture);
  const { search, bestSpots, layoutFor } = createSearch(room, furniture, rules);
  const grid = createGrid(room);
  const goals = { ...PRIORITIES, ...room.goals };
  const airFor = (goal, speeds) => airScore(speeds, goals[goal].weights);
  const storeKey = `room-planner:layouts:${room.name}:${room.w}x${room.d}`;

  let layout = [];
  let current = -1; // index of the selected piece
  let option = Object.keys(options)[0];
  let priority = 'all';
  const saved = [];
  const hidden = []; // saved layouts with a piece this room doesn't know now: kept, but not offered
  let spots = [];
  let speeds = {}; // m/s, estimated or simulated
  let progress = 0; // of the simulation of this layout, 0 to 1
  let simulation = 0; // id of the layout being simulated
  let baseline = null;
  let estimate = () => ({});
  let slidOut = null; // key of the bed whose pull-out part is out
  let overlay = 'air';
  let above = true;
  let eye = null; // where the photo was taken that the room is seen through
  let beforeDrag = null;
  let finding = null;
  const undoStack = [];
  const generated = {}; // starting layouts made up for this room
  const startSpeeds = {}; // simulated speeds of each untouched starting layout

  // ---------------------------------------------------------------- starting layouts
  /** A layout for an option: the one in the room file, or a searched one. */
  function startingLayout(id) {
    if (options[id].layout) return copy(options[id].layout);
    if (!generated[id] || (baseline && !generated[id].withAir)) {
      const value = baseline ? l => AIR_WEIGHT * airFor('all', estimate(l)) : undefined;
      generated[id] = { layout: layoutFor(options[id].items, { value }), withAir: !!baseline };
      delete startSpeeds[id];
    }
    return copy(generated[id].layout);
  }

  // ---------------------------------------------------------------- saving
  const usable = l =>
    Array.isArray(l) &&
    l.length > 0 &&
    l.every(p => catalog[p.id] && [p.x, p.z, p.rot].every(Number.isFinite));
  const store = () => {
    try {
      localStorage.setItem(
        storeKey,
        JSON.stringify({ option, priority, layout, saved: [...saved, ...hidden] }),
      );
    } catch {
      // private browsing: nothing is remembered
    }
  };
  const restore = () => {
    try {
      const data = JSON.parse(localStorage.getItem(storeKey));
      for (const s of data?.saved || []) (usable(s.layout) ? saved : hidden).push(s);
      if (!usable(data?.layout)) return false;
      layout = withKeys(data.layout);
      if (options[data.option]) option = data.option;
      if (goals[data.priority]) priority = data.priority;
      return true;
    } catch {
      return false;
    }
  };

  // ---------------------------------------------------------------- airflow
  let worker = null;
  const untouched = () => samePlaces(layout, options[option].layout ?? generated[option]?.layout);
  function simulate() {
    progress = 0;
    speeds = estimate(layout);
    worker?.postMessage({ type: 'layout', layout: copy(layout), id: ++simulation });
  }
  function onWorker({ data }) {
    if (data.type === 'baseline-progress') {
      $('air-status').textContent =
        `Working out how air moves in this room, ${Math.round(data.done * 100)}%.`;
      view.setAir(data.field, 0.69);
    } else if (data.type === 'baseline') {
      baseline = data.baseline;
      if (data.fresh) saveBaseline(room, baseline);
      const wasGenerated = generated[option] && !generated[option].withAir && untouched();
      estimate = createEstimate(baseline, grid, furniture);
      if (wasGenerated) layout = startingLayout(option);
      changed();
    } else if (data.type === 'air' && data.id === simulation) {
      progress = data.done;
      view.setAir(data.field, baseline.scale);
      if (progress > 0.4) speeds = data.probes;
      if (progress >= 1 && untouched()) startSpeeds[option] = { ...speeds };
      drawSpeeds();
    } else if (data.type === 'compare-progress' && data.id === finding?.id) {
      showFinding(`Testing layout ${data.index + 1} of ${data.count}…`, data.done);
    } else if (data.type === 'compared' && data.id === finding?.id) {
      finding.resolve(data.probes);
    } else if (data.type === 'error') {
      console.error('Airflow:', data.message);
      $('air-status').textContent = `The airflow simulation stopped: ${data.message}`;
    }
  }

  // ---------------------------------------------------------------- changes
  function pushUndo(previous = copy(layout)) {
    stopFinding();
    undoStack.push({ layout: previous, option });
    if (undoStack.length > 60) undoStack.shift();
    $('undo').disabled = false;
  }
  function changed() {
    view.setLayout(layout);
    view.select(current);
    simulate();
    store();
    drawAll();
  }
  function setLayout(next, message = '') {
    layout = next;
    current = -1;
    clearSpots();
    $('message').textContent = message;
    changed();
  }

  // ---------------------------------------------------------------- suggested spots
  function clearSpots() {
    spots = [];
    view.showSpots(spots);
  }
  function suggestSpots() {
    const p = layout[current];
    if (!p) return clearSpots();
    const own = furniture.probes(layout).filter(q => q.piece === keyOf(p)).map(q => q.id); // prettier-ignore
    const ownSpeed = l => {
      const s = estimate(l);
      return own.reduce((sum, key) => sum + (s[key] || 0), 0) / own.length;
    };
    const score = l =>
      own.length ? ownSpeed(l) + 0.15 * airFor('all', estimate(l)) : airFor('all', estimate(l));
    const elsewhere = list => list.filter(s => Math.hypot(s.x - p.x, s.z - p.z) > 25 || s.rot !== p.rot);
    const clean = bestSpots(layout, current, { score });
    spots = elsewhere(clean);
    const rough = !clean.length;
    if (rough) spots = elsewhere(bestSpots(layout, current, { score, allow: 1 }));
    spots.forEach((s, n) => {
      s.label =
        own.length && baseline
          ? `${n ? '' : 'Best · '}${ownSpeed(s.layout).toFixed(1)} m/s`
          : ['Best', '2nd', '3rd'][n];
    });
    view.showSpots(spots);
    $('piece-spots').textContent = !spots.length
      ? clean.length
        ? 'It is already in the best spot that fits.'
        : 'With everything else where it is, nothing else fits. Move something first, or press Find the best layout.'
      : rough
        ? 'Nothing else fits cleanly. These spots fit, but each breaks one thing, such as a walkway. Tap an outline to try it.'
        : 'Tap an outline to move it there.';
  }

  // ---------------------------------------------------------------- find the best layout
  function showFinding(text, done) {
    $('find-best').firstElementChild.textContent = text;
    $('find-best').lastElementChild.style.width = `${done * 100}%`;
  }
  /** A running search would put the old furniture back, so every change to the room stops it. */
  function stopFinding() {
    if (!finding) return;
    worker?.postMessage({ type: 'cancel' });
    finding = null;
    showFinding('Find the best layout', 0);
  }
  async function findBest() {
    if (finding) return stopFinding();
    const job = (finding = { id: Date.now() });
    clearSpots();
    const value = l => AIR_WEIGHT * airFor(priority, estimate(l));
    const found = [];
    for (let k = 0; k < 7; k++) {
      showFinding(`Trying arrangements… ${k + 1} of 7`, k / 7);
      await nextPaint();
      if (finding !== job) return;
      found.push(search(layout, { value }));
    }
    found.sort((a, b) => a.cost - b.cost);
    const different = (a, b) =>
      a.some((p, i) => Math.hypot(p.x - b[i].x, p.z - b[i].z) > 20 || p.rot !== b[i].rot);
    const finalists = [];
    for (const f of found)
      if (finalists.length < 4 && finalists.every(o => different(o.layout, f.layout))) finalists.push(f);
    if (worker && baseline) {
      const probes = await new Promise(resolve => {
        job.resolve = resolve;
        worker.postMessage({ type: 'compare', id: job.id, layouts: finalists.map(f => f.layout) });
      });
      if (finding !== job) return;
      finalists.forEach((f, i) => (f.score = AIR_WEIGHT * airFor(priority, probes[i]) - f.penalty));
      finalists.sort((a, b) => b.score - a.score);
    }
    finding = null;
    showFinding('Find the best layout', 0);
    pushUndo();
    const fits = rules.check(finalists[0].layout).ok;
    const goal = priority === 'all' ? 'overall' : `for: ${goals[priority].name.toLowerCase()}`;
    setLayout(
      finalists[0].layout,
      `The best layout I found ${goal}.${fits ? '' : ' Not everything fits, so see the list below.'} Undo takes you back.`,
    );
  }

  // ---------------------------------------------------------------- panel
  function button(text, pressed, onclick) {
    const b = document.createElement('button');
    b.textContent = text;
    if (pressed !== undefined) b.setAttribute('aria-pressed', pressed);
    b.onclick = onclick;
    return b;
  }
  function drawSpeeds() {
    const labels = Object.fromEntries(furniture.probes(layout).map(p => [p.id, p.label]));
    const marks = startSpeeds[option] || {};
    $('speeds').replaceChildren(
      ...Object.entries(speeds).map(([key, v]) => {
        const row = document.createElement('div');
        row.className = 'speed';
        row.innerHTML = '<span></span><i><b></b></i><em></em>';
        row.children[0].textContent = labels[key] || key;
        row.querySelector('b').style.width = `${Math.min(100, (v / FULL_BAR) * 100)}%`;
        if (marks[key]) {
          const mark = document.createElement('u');
          mark.style.left = `${Math.min(100, (marks[key] / FULL_BAR) * 100)}%`;
          row.children[1].append(mark);
        }
        row.children[2].textContent = `${v.toFixed(1)} m/s`;
        return row;
      }),
    );
    $('air-marks').hidden = !Object.keys(marks).length;
    if (!baseline) return;
    $('air-status').textContent =
      progress >= 1
        ? 'Simulated for this layout.'
        : progress > 0.4
          ? `Simulating the air, ${Math.round(progress * 100)}%.`
          : 'Quick estimate while the simulation starts.';
  }
  /** "the wardrobe", or its own name as it was typed. */
  const inSentence = p => rules.the(p).replace(/^The /, 'the ');
  function drawFit() {
    const result = rules.check(layout);
    const clash = ([a, b]) => {
      const { occupies } = item(layout[b].id);
      return `${rules.the(layout[a])} and ${inSentence(layout[b])}${occupies ? ` or its ${occupies.name}` : ''} overlap`;
    };
    const problems = [
      ...new Set(result.overlaps.map(clash)),
      ...result.checks.filter(c => !c.ok).map(c => c.text),
    ];
    $('fit').textContent = !problems.length
      ? 'Everything fits'
      : problems.length === 1
        ? '1 thing to fix'
        : `${problems.length} things to fix`;
    $('problems').replaceChildren(
      ...problems.map(text => Object.assign(document.createElement('li'), { textContent: text })),
    );
    $('fine').textContent = result.checks.filter(c => c.ok).map(c => c.text).join(' · '); // prettier-ignore
    $('notes').textContent = [
      'A walkway counts as clear from about 46 cm.',
      ...new Set(layout.map(p => item(p.id).note).filter(Boolean)),
    ].join(' ');

    const feet = layout.map(footprint);
    view.showClashes([...new Set(result.overlaps.flat())].map(i => feet[i]));
    const zones = [];
    const p = layout[current];
    if (p)
      for (const rule of item(p.id).checks || []) {
        const list = rules.zonesOf(layout, p, rule);
        if (!list.length || (!rule.clear && !item(p.id).occupies)) continue;
        if (rule.need === 'all') zones.push(...list);
        else zones.push(list.find(z => z.free) || list[0]);
      }
    if (!result.checks.find(c => c.key === 'door').ok) zones.push({ rect: room.doorSwing, free: false });
    view.showZones(zones);

    // a pull-out bed slides toward whichever side is free
    for (const bed of layout.filter(q => item(q.id).slide)) {
      const { slide, checks } = item(bed.id);
      const sides = rules.zonesOf(layout, bed, checks.find(c => c.key === slide.check)); // prettier-ignore
      view.slideOut(bed, slidOut === keyOf(bed), sides.findIndex(z => z.free) === 1 ? 1 : -1);
    }
  }
  function drawSelection() {
    const p = layout[current];
    $('selection').hidden = !p;
    $('tip').hidden = !!p;
    if (!p) return;
    const { slide, fixedHeight, hint } = item(p.id);
    const [x0, , z0] = footprint(p).map(Math.round);
    $('piece-name').textContent = furniture.nameOf(p);
    $('piece-place').textContent =
      `${Math.max(0, x0)} cm from the left wall and ${Math.max(0, z0)} cm from the top wall`;
    for (const [key, value] of Object.entries(sizeOf(p))) $(`piece-${key}`).value = value;
    $('piece-height').hidden = !!fixedHeight;
    $('piece-label').value = p.name ?? '';
    $('piece-label').placeholder = furniture.nameOf({ ...p, name: '' });
    $('piece-hint').textContent = hint ?? '';
    $('slide').hidden = !slide;
    $('slide').textContent = slide?.label || '';
    $('slide').setAttribute('aria-pressed', slidOut === keyOf(p));
  }
  /** "Desk" only makes sense with a desk in the room. */
  const offered = ({ needs }) => !needs || furniture.probes(layout).some(q => q.kind === needs);
  function drawChoices() {
    $('options').replaceChildren(
      ...Object.entries(options).map(([id, o]) =>
        button(o.name, id === option, () => {
          pushUndo();
          option = id;
          setLayout(startingLayout(id));
        }),
      ),
    );
    $('priorities').replaceChildren(
      ...Object.entries(goals)
        .filter(([, goal]) => offered(goal))
        .map(([id, goal]) =>
          button(goal.name, id === priority, () => {
            priority = id;
            store();
            drawChoices();
          }),
        ),
    );
    drawPieces();
    $('saved').replaceChildren(
      ...saved.map((s, i) => {
        const pair = document.createElement('span');
        pair.className = 'saved';
        const remove = button('×', undefined, () => {
          saved.splice(i, 1);
          store();
          drawChoices();
        });
        remove.setAttribute('aria-label', `Delete ${s.name}`);
        pair.append(
          button(s.name, undefined, () => {
            pushUndo();
            if (options[s.option]) option = s.option;
            setLayout(withKeys(s.layout));
          }),
          remove,
        );
        return pair;
      }),
    );
  }
  function drawPieces() {
    $('pieces').replaceChildren(
      ...layout.map((p, i) =>
        button(furniture.nameOf(p), i === current, () => {
          on.select(i);
          $('selection').scrollIntoView({ block: 'nearest' });
        }),
      ),
    );
  }
  /** A piece that stands where a photo was taken would hide everything, so the 3D view leaves it out. */
  function drawLeftOut() {
    const pieces = eye ? furniture.hiding(layout, eye) : [];
    const names = pieces.map((p, i) => (i ? inSentence(p) : rules.the(p))).join(' and ');
    const [stand, they] = pieces.length > 1 ? ['stand', 'they are'] : ['stands', 'it is'];
    $('compare-note').textContent =
      names && `${names} ${stand} where you took this photo, so ${they} left out.`;
  }
  function drawAll() {
    if (!offered(goals[priority])) priority = 'all';
    drawSpeeds();
    drawFit();
    drawSelection();
    drawChoices();
    drawLeftOut();
    sun.setLayout(layout);
  }

  /** Put one more piece in its best free spot and select it. The spec is { id, name?, w?, d?, h? }. */
  function addPiece(spec) {
    if (layout.length >= MAX_PIECES) {
      $('message').textContent = `A room can hold up to ${MAX_PIECES} pieces. Take something out first.`;
      return;
    }
    pushUndo();
    compare.hide();
    layout = withKeys([...layout, rules.clampInside({ ...spec, x: room.w / 2, z: room.d / 2, rot: 0 })]);
    current = layout.length - 1;
    const score = l => airFor('all', estimate(l));
    const spot =
      bestSpots(layout, current, { score })[0] || bestSpots(layout, current, { score, allow: 1 })[0];
    if (spot) Object.assign(layout[current], { x: spot.x, z: spot.z, rot: spot.rot });
    $('message').textContent = spot
      ? ''
      : `There is no free spot for ${inSentence(layout[current])} yet. Move something, or press Find the best layout.`;
    changed();
    suggestSpots();
    $('selection').scrollIntoView({ block: 'nearest' });
  }

  // ---------------------------------------------------------------- dragging and buttons
  const on = {
    select(i) {
      if (i === current && i >= 0) return;
      if (i >= 0) compare.hide(); // it can't be moved there
      current = i;
      view.select(i);
      drawSelection();
      drawPieces();
      drawFit();
      suggestSpots();
    },
    grab() {
      beforeDrag = copy(layout);
      clearSpots();
      $('piece-spots').textContent = '';
    },
    drag(i, x, z) {
      const p = Object.assign(layout[i], { x, z });
      snap(p);
      drawSelection();
      drawFit();
      speeds = estimate(layout);
      progress = 0;
      drawSpeeds();
      sun.setLayout(layout);
    },
    drop() {
      pushUndo(beforeDrag);
      changed();
      suggestSpots();
    },
    spot(n) {
      if (!spots[n]) return;
      pushUndo();
      const { x, z, rot } = spots[n];
      Object.assign(layout[current], { x, z, rot });
      changed();
      suggestSpots();
    },
  };
  /** Stick to walls within 9 cm and to neighbours within 5 cm. */
  function snap(p) {
    const [a, b] = furniture.halfOf(p);
    if (p.x - a < 9) p.x = a;
    if (p.x + a > room.w - 9) p.x = room.w - a;
    if (p.z - b < 9) p.z = b;
    if (p.z + b > room.d - 9) p.z = room.d - b;
    const f = footprint(p);
    for (const q of layout) {
      if (q === p) continue;
      const g = footprint(q);
      if (f[2] < g[3] && f[3] > g[2]) {
        if (Math.abs(f[0] - g[1]) < 5) p.x += g[1] - f[0];
        else if (Math.abs(f[1] - g[0]) < 5) p.x += g[0] - f[1];
      }
      if (f[0] < g[1] && f[1] > g[0]) {
        if (Math.abs(f[2] - g[3]) < 5) p.z += g[3] - f[2];
        else if (Math.abs(f[3] - g[2]) < 5) p.z += g[2] - f[3];
      }
    }
    rules.clampInside(p);
    p.x = Math.round(p.x * 2) / 2;
    p.z = Math.round(p.z * 2) / 2;
  }

  $('turn').onclick = () => {
    if (!layout[current]) return;
    pushUndo();
    layout[current].rot = (layout[current].rot + 1) % 4;
    rules.clampInside(layout[current]);
    changed();
    suggestSpots();
  };
  $('take-out').onclick = () => {
    if (!layout[current]) return;
    pushUndo();
    setLayout(layout.filter((_, i) => i !== current));
  };
  $('another').onclick = () => {
    const { id, name, w, d, h } = layout[current];
    addPiece({ id, name: name && copyName(name, layout), w, d, h });
  };
  $('add-piece').onclick = () => $('add').showModal();
  for (const group of new Set(Object.values(catalog).map(f => f.group))) {
    const row = document.createElement('div');
    row.className = 'row';
    for (const [id, f] of Object.entries(catalog))
      if (f.group === group)
        row.append(
          button(f.name, undefined, () => {
            $('add').close();
            addPiece({ id });
          }),
        );
    $('add-kinds').append(Object.assign(document.createElement('h3'), { textContent: group }), row);
  }
  $('slide').onclick = () => {
    const key = keyOf(layout[current]);
    slidOut = slidOut === key ? null : key;
    drawSelection();
    drawFit();
  };
  const longest = Math.max(room.w, room.d);
  for (const [key, limit] of Object.entries({ w: longest, d: longest, h: room.h }))
    $(`piece-${key}`).onchange = event => {
      const p = layout[current];
      if (!p) return;
      pushUndo();
      const value = Math.max(10, Math.min(limit, Number(event.target.value) || item(p.id).size[key]));
      if (value === item(p.id).size[key]) delete p[key];
      else p[key] = value;
      rules.clampInside(p);
      changed();
      suggestSpots();
    };
  $('piece-label').onchange = event => {
    const p = layout[current];
    if (!p) return;
    pushUndo();
    p.name = event.target.value.trim() || undefined;
    view.setLayout(layout);
    store();
    drawAll();
  };
  $('undo').onclick = () => {
    const last = undoStack.pop();
    if (!last) return;
    stopFinding();
    option = last.option;
    $('undo').disabled = !undoStack.length;
    setLayout(last.layout);
  };
  $('save').onclick = () => {
    const highest = [...saved, ...hidden].reduce((m, s) => Math.max(m, Number(s.name.split(' ')[1]) || 0), 0);
    saved.push({ name: `Layout ${highest + 1}`, layout: copy(layout), option });
    store();
    drawChoices();
  };
  $('copy').onclick = async () => {
    const lines = layout.map(p => {
      const { w, d } = sizeOf(p);
      const [x0, , z0] = footprint(p).map(Math.round);
      return `${furniture.nameOf(p)} (${w} × ${d} cm): ${x0} cm from the left wall, ${z0} cm from the top wall${p.rot ? `, turned ${p.rot * 90}°` : ''}`;
    });
    let done = 'Copied';
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
    } catch {
      done = 'Copying is blocked here';
    }
    $('copy').textContent = done;
    setTimeout(() => ($('copy').textContent = 'Copy measurements'), 1800);
  };
  $('find-best').onclick = findBest;
  const nameToggle = () => ($('toggle-3d').textContent = above && !eye ? 'See it in 3D' : 'From above');
  $('toggle-3d').onclick = () => {
    const next = !above || !!eye;
    compare.hide();
    if (next !== above) view.lookFromAbove(next);
    above = next;
    nameToggle();
  };
  /** Draw the air, the sun or neither (null) over the room. */
  function show(name) {
    overlay = name;
    view.showOverlay(name);
    $('sun').hidden = name !== 'sun';
    for (const key of ['air', 'sun']) $(`show-${key}`).setAttribute('aria-pressed', key === name);
  }
  for (const key of ['air', 'sun']) $(`show-${key}`).onclick = () => show(overlay === key ? null : key);
  let covered = null; // what was drawn over the room before a photo was
  /** See the room through a photo, with nothing drawn over it at first. Null goes back to how it was. */
  function lookThrough(photo) {
    if (photo) on.select(-1);
    if (photo && !eye) {
      covered = overlay;
      show(null);
    } else if (!photo && !overlay) show(covered);
    eye = photo && photo.found.position;
    view.lookThrough(photo, photo?.found);
    nameToggle();
    drawLeftOut();
  }

  // ---------------------------------------------------------------- start
  $('room-name').textContent = room.name || 'Room planner';
  $('room-size').textContent = `${room.w} × ${room.d} cm, ceiling ${room.h} cm`;
  $('fan-name').textContent =
    (room.fan.name ?? `Your own fan, ${Math.round(room.fan.sweep)} cm across`) +
    (room.fan.estimate ? '. Its airflow is a guess, so use these speeds only to compare layouts.' : '');
  const view = await createPlanner({
    canvas: $('view'),
    tags: $('tags'),
    room,
    furniture,
    grid,
    base,
    on,
    onProgress: f => ($('loading').querySelector('b').style.width = `${f * 100}%`),
  });
  $('loading').remove();
  const sun = createSunPanel({ room, furniture, paint: view.setSun });
  const cached = loadBaseline(room);
  if (cached) {
    baseline = cached;
    estimate = createEstimate(baseline, grid, furniture);
  }
  if (!restore()) layout = startingLayout(option);
  view.setLayout(layout, true);
  // a photo covers the whole page, and marking it needs the processor
  const rest = () => ($('photo').open ? view.stop() : view.start());
  new MutationObserver(rest).observe($('photo'), { attributeFilter: ['open'] });
  rest();
  try {
    worker = new AirWorker();
    worker.onmessage = onWorker;
    worker.onerror = event => {
      console.warn('The airflow worker could not run', event.message);
      $('air-status').textContent = 'The airflow simulation can’t run in this browser.';
      worker = null;
    };
    worker.postMessage({ type: 'init', room, catalog, baseline: cached || undefined });
  } catch (error) {
    console.warn(error);
  }
  changed();
  compare.connect(lookThrough);

  if (import.meta.env.DEV)
    window.planner = {
      view, rules, search, room, furniture,
      get state() {
        return { layout, option, speeds, progress, baseline, spots, current };
      },
      setLayout, select: on.select,
    }; // prettier-ignore
}
