// The room in 3D: seen from above for arranging, from the side, or from where a photo was taken. Furniture is dragged
// on the floor.
// three.js works in metres; layouts and rectangles stay in centimetres at the edges of this module.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { keyOf } from '../pieces.js';
import { lookAt, lookFrom } from '../sun.js';
import { createAirView } from './airview.js';
import { matchPhoto } from './photoview.js';
import { buildShell } from './shell.js';
import { createSunView } from './sunview.js';

/** Which texture each furniture material uses. Everything else is a plain colour. */
const TEXTURE_OF = {
  bed: 'bed', oak: 'oak', linen: 'linen', duvet: 'linen', rust: 'linen', curtain: 'linen', foam: 'linen',
}; // prettier-ignore
const TOP_FOV = 24;
const BUTTON_BAR = 56; // px kept clear above the room in the top view
// Furniture in daylight, compared with the lamps its light map was made for: dimmer, and warm from the walls.
const DIM = 0.42;
const TINT = new THREE.Color(1.14, 1, 0.84);
/** With the sun straight up, the ceiling stops it and only the sky lights the room. */
const OVERHEAD = [0, 1, 0];

// Baked light only covers diffuse light, so reflections are dimmed where the light map is dark.
const chunk = THREE.ShaderChunk;
if (!chunk.lights_fragment_maps.includes('dimmed by the light map')) {
  chunk.lights_fragment_maps =
    chunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '') +
    `
#if defined( USE_LIGHTMAP ) && defined( RE_IndirectSpecular )
  radiance *= smoothstep( 0.0, 1.6, dot( lightMapIrradiance, vec3( .333 ) ) ); // dimmed by the light map
#endif`;
}

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const smallScreen = matchMedia('(max-width: 700px)').matches;

/**
 * @param {object} o
 * @param {HTMLCanvasElement} o.canvas
 * @param {HTMLElement} o.tags        overlay for name labels and suggested-spot buttons
 * @param {object} o.room             from prepareRoom()
 * @param {object} o.furniture        from createFurniture()
 * @param {object} o.grid             from createGrid()
 * @param {string} o.base             URL prefix for public files
 * @param {object} o.on               { select(i), grab(i), drag(i, x, z), drop(i), spot(n) }
 */
export async function createPlanner({
  canvas,
  tags,
  room,
  furniture,
  grid,
  base,
  on,
  onProgress = () => {},
}) {
  const W = room.w / 100;
  const D = room.d / 100;
  const { item, sizeOf } = furniture;
  const footprint = p => furniture.footprint(p).map(v => v / 100);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.52;
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#2a1812');
  const camera = new THREE.PerspectiveCamera(TOP_FOV, 1, 0.2, 60);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, {
    enableDamping: true,
    dampingFactor: 0.1,
    maxPolarAngle: 1.45,
    minDistance: 1.2,
    maxDistance: 16,
    enablePan: false,
    rotateSpeed: 0.7,
  });

  // ---------------------------------------------------------------- files
  const names = ['tile', 'bed', 'oak', 'linen'];
  const count = names.length + (room.models ? 4 : 3);
  let loaded = 0;
  const track = promise => promise.then(v => (onProgress(++loaded / count), v));
  const loadTexture = async (url, { light = false, repeat = false } = {}) => {
    const t = await track(new THREE.TextureLoader().loadAsync(base + url));
    t.flipY = false;
    t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (light) {
      t.channel = 1;
      t.generateMipmaps = false;
      t.minFilter = THREE.LinearFilter;
    } else t.anisotropy = 8;
    return t;
  };
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  /** Models that come with the room file. Without them, its own furniture is drawn as boxes. */
  const loadOwn = path =>
    loader.loadAsync(base + path).catch(error => {
      console.warn(`${path} could not be opened, so its furniture is drawn as boxes.`, error);
      return null;
    });
  const [gltf, ownModels, furnitureLight, shadowSheet, ...images] = await Promise.all([
    track(loader.loadAsync(`${base}models/furniture.glb`)),
    room.models && track(loadOwn(room.models)),
    loadTexture('models/furniture-light.webp', { light: true }),
    loadTexture('models/furniture-shadows.webp'),
    ...names.map(n => loadTexture(`textures/${n}.jpg`, { repeat: true })),
  ]);
  const textures = Object.fromEntries(names.map((n, i) => [n, images[i]]));

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.3;
  pmrem.dispose();

  // ---------------------------------------------------------------- room and furniture
  const shell = buildShell(room, textures);
  scene.add(shell.group);

  const coats = []; // furniture materials: [material, its own colour, what lights it, how much under the lamps]
  const coat = (m, lit, full) => {
    m[lit] = full;
    coats.push([m, m.color.clone(), lit, full]);
    return m;
  };
  /** For furniture that the baked light doesn't cover. Without a glow of its own it would be black. */
  const glow = m =>
    coat(Object.assign(m, { emissive: m.color, emissiveMap: m.map }), 'emissiveIntensity', 0.6);
  const models = {};
  const ready = new Set(); // several meshes can share a material
  for (const node of [gltf, ownModels].flatMap(file => [...(file?.scene.children ?? [])])) {
    models[node.name] = node;
    node.traverse(mesh => {
      const m = mesh.material;
      if (!mesh.isMesh) return;
      mesh.castShadow = m.name !== 'clear';
      mesh.receiveShadow = true;
      if (ready.has(m)) return;
      ready.add(m);
      m.map ??= textures[TEXTURE_OF[m.name]] ?? null;
      if (m.map) m.map.anisotropy = 8;
      m.side = m.name === 'clear' || m.name === 'leaf' ? THREE.DoubleSide : THREE.FrontSide;
      if (m.name === 'clear') Object.assign(m, { transparent: true, depthWrite: false });
      if (!mesh.geometry.hasAttribute('uv1')) glow(m);
      else if (m.metalness <= 0.9)
        coat(Object.assign(m, { lightMap: furnitureLight }), 'lightMapIntensity', Math.PI);
    });
  }

  // each piece brings its own soft floor shadow, cut off at the walls
  const insideRoom = [
    new THREE.Plane(new THREE.Vector3(1, 0, 0), 0),
    new THREE.Plane(new THREE.Vector3(-1, 0, 0), W),
    new THREE.Plane(new THREE.Vector3(0, 0, 1), 0),
    new THREE.Plane(new THREE.Vector3(0, 0, -1), D),
  ];
  function shadowOf(cell, opacity) {
    const geometry = new THREE.PlaneGeometry(2.8, 2.8).rotateX(-Math.PI / 2);
    const uv = geometry.attributes.uv;
    for (let i = 0; i < 4; i++)
      uv.setXY(i, ((cell % 4) + uv.getX(i)) / 4, 1 - ((cell >> 2) + uv.getY(i)) / 4);
    const material = new THREE.ShaderMaterial({
      uniforms: { sheet: { value: shadowSheet }, opacity },
      clipping: true,
      clippingPlanes: insideRoom,
      transparent: true,
      depthWrite: false,
      blending: THREE.MultiplyBlending,
      premultipliedAlpha: true,
      toneMapped: false,
      vertexShader: `#include <clipping_planes_pars_vertex>
        varying vec2 vUv2;
        void main() {
          vUv2 = uv;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.);
          gl_Position = projectionMatrix * mvPosition;
          #include <clipping_planes_vertex>
        }`,
      fragmentShader: `#include <clipping_planes_pars_fragment>
        uniform sampler2D sheet; uniform float opacity; varying vec2 vUv2;
        void main() {
          #include <clipping_planes_fragment>
          gl_FragColor = vec4(mix(vec3(1.), pow(texture2D(sheet, vUv2).rgb, vec3(.8)), opacity), 1.);
        }`,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = 0.004;
    mesh.renderOrder = 1;
    return mesh;
  }
  // Every piece of a layout gets its own copy of the model. It is hidden, not thrown away, when it leaves.
  const pieces = new Map(); // `kind/key` -> { group, label, slide }
  const pieceOf = p => pieces.get(`${p.id}/${keyOf(p)}`) ?? addPiece(p);
  function addPiece(p) {
    const { model = p.id, shadow, slide } = item(p.id);
    const group = new THREE.Group();
    group.add(models[model] ? models[model].clone() : placeholder(item(p.id)));
    if (shadow !== undefined) group.add(shadowOf(shadow, { value: 1 }));
    group.visible = false;
    scene.add(group);
    const label = document.createElement('span');
    tags.append(label);
    const piece = { group, label, slide: slide ? slidingPart(slide) : null };
    if (slide) group.add(piece.slide.holder);
    pieces.set(`${p.id}/${keyOf(p)}`, piece);
    return piece;
  }
  /** The pull-out part of a bed. It gets brighter as it comes out, so it needs materials of its own. */
  function slidingPart({ node, shadow, distance }) {
    const part = models[node].clone();
    const lit = [];
    part.traverse(mesh => {
      if (!mesh.isMesh) return;
      const { color } = mesh.material; // the same object, so that it changes with the daylight
      lit.push((mesh.material = Object.assign(mesh.material.clone(), { color })));
    });
    const opacity = { value: 0 };
    const holder = new THREE.Group();
    holder.add(part);
    if (shadow !== undefined) holder.add(shadowOf(shadow, opacity));
    return { holder, lit, opacity, distance: distance / 100, at: 0, target: 0, side: -1 };
  }
  /** Furniture without a model is drawn from its simulation boxes, in wood with dark edges. */
  function placeholder({ solid = [], porous = [] }) {
    const g = new THREE.Group();
    const material = glow(
      new THREE.MeshStandardMaterial({ map: textures.oak, color: '#f0bd84', roughness: 0.8 }),
    );
    const edges = new THREE.LineBasicMaterial({ color: '#4a2b18' });
    for (const [x0, x1, y0, y1, z0, z1] of [...solid, ...porous]) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry((x1 - x0) / 100, (y1 - y0) / 100, (z1 - z0) / 100),
        material,
      );
      mesh.position.set((x0 + x1) / 200, (y0 + y1) / 200, (z0 + z1) / 200);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), edges));
      g.add(mesh);
    }
    return g;
  }

  // ---------------------------------------------------------------- flat markers
  const flat = (color, opacity, onTop) =>
    new THREE.MeshBasicMaterial({
      color, opacity, transparent: true, depthTest: !onTop, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    }); // prettier-ignore
  const markers = new THREE.Group();
  scene.add(markers);
  const unit = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const fill = (material, order) => {
    const mesh = new THREE.Mesh(unit, material);
    mesh.renderOrder = order;
    mesh.visible = false;
    markers.add(mesh);
    return mesh;
  };
  const setFill = (mesh, [x0, x1, z0, z1], y) => {
    mesh.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    mesh.scale.set(Math.max(0.01, x1 - x0), 1, Math.max(0.01, z1 - z0));
  };
  const outline = (material, thick) => {
    const bars = Array.from({ length: 4 }, () => fill(material, 8));
    return {
      show(rect, y) {
        bars.forEach(b => (b.visible = !!rect));
        if (!rect) return;
        const [x0, x1, z0, z1] = rect;
        setFill(bars[0], [x0, x1, z0, z0 + thick], y);
        setFill(bars[1], [x0, x1, z1 - thick, z1], y);
        setFill(bars[2], [x0, x0 + thick, z0, z1], y);
        setFill(bars[3], [x1 - thick, x1, z0, z1], y);
      },
    };
  };
  const selected = outline(flat('#ffffff', 1, true), 0.025);
  const clashes = []; // outlines and zones are made when first needed
  const zones = [];
  const spotOutlines = Array.from({ length: 3 }, () => outline(flat('#8ff5e4', 1, true), 0.03));
  const spotFills = spotOutlines.map(() => fill(flat('#8ff5e4', 0.2, true), 7));
  const radius = room.fan.sweep / 200;
  const fanRing = new THREE.Mesh(
    new THREE.RingGeometry(radius - 0.012, radius + 0.004, 72).rotateX(-Math.PI / 2),
    flat('#ffffff', 0.75, true),
  );
  fanRing.position.set(room.fan.x / 100, 1.2, room.fan.z / 100);
  fanRing.renderOrder = 6;
  scene.add(fanRing);

  const airView = createAirView(room, grid, { streaks: smallScreen ? 480 : 900 });
  const sunView = createSunView(room);
  scene.add(airView.group, sunView.group);

  // ---------------------------------------------------------------- state
  let layout = [];
  let current = -1;
  let fromAbove = true;
  let shot = null; // a photo to look through: its size and its camera
  let overlay = 'air'; // or 'sun', or null for the plain room
  let running = false;
  let inSight = true;
  let disposed = false;
  let lastTime = 0;
  let framesLeft = 3; // the scene is only drawn while something changes
  let flight = null; // camera move in progress
  let spots = [];
  let drag = null;
  let daylight = null; // { direction, level, sky } once it is known where the sun is
  const cloudy = sunView.set(OVERHEAD);
  let brightness = 1; // of the furniture, where 1 is under the lamps
  const redraw = () => (framesLeft = 3);
  /** For when furniture or the sun has moved: the shadows are worked out again too. */
  const recast = () => {
    renderer.shadowMap.needsUpdate = true;
    redraw();
  };
  /** Turn on daylight with the sun view, and the lamps without it. Most photos are taken by day, so they get it too. */
  function light() {
    const sunny = overlay === 'sun' && !!daylight;
    const day = sunny ? daylight : shot && room.windows.length ? cloudy : null;
    brightness = day ? DIM * day.level : 1;
    sunView.group.visible = sunny;
    shell.setDaylight(day);
    scene.environmentIntensity = day ? 0.12 : 0.3;
    for (const [m, color, lit, full] of coats) {
      m[lit] = full * brightness;
      m.color.copy(color);
      if (day) m.color.multiply(TINT);
    }
    recast();
  }
  controls.addEventListener('change', redraw);
  controls.addEventListener('start', () => (flight = null));

  tags.textContent = '';
  const spotButtons = spotOutlines.map((_, n) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.onclick = () => on.spot(n);
    tags.append(b);
    return b;
  });

  // ---------------------------------------------------------------- camera
  function topPose() {
    const height = canvas.clientHeight;
    const k = Math.tan((TOP_FOV * Math.PI) / 360);
    const forDepth = (((D + 0.16) / 2 / k) * height) / (height - BUTTON_BAR);
    const forWidth = (W + 0.16) / 2 / k / camera.aspect;
    const y = Math.max(forDepth, forWidth) + 1.25;
    const shift = (BUTTON_BAR / 2 / height) * 2 * k * (y - 1);
    return {
      position: new THREE.Vector3(W / 2, y, D / 2 - shift + 0.001),
      target: new THREE.Vector3(W / 2, 0, D / 2 - shift),
      fov: TOP_FOV,
    };
  }
  function sidePose() {
    const far = Math.max(W, D) / 3.45 / Math.min(1, camera.aspect / 1.34);
    return {
      position: new THREE.Vector3(W * 0.37, 1 + 4.1 * far, D / 2 + 4 * far),
      target: new THREE.Vector3(W / 2, 0.72, D / 2),
      fov: 40,
    };
  }
  /** From inside the room, just under the ceiling: there the light on the walls shows best. */
  function insidePose() {
    const tall = layout.filter(p => sizeOf(p).h > 150).map(p => furniture.footprint(p));
    const taken = ([x, z]) => tall.some(([x0, x1, z0, z1]) => x > x0 && x < x1 && z > z0 && z < z1);
    const [x, z] = lookFrom(room, daylight.direction, taken);
    const wider = Math.max(1, Math.min(1.5, 4 / 3 / camera.aspect)); // on a narrow screen
    return {
      position: new THREE.Vector3(x, Math.min(220, room.h - 30), z).divideScalar(100),
      target: new THREE.Vector3(...lookAt(room, daylight.direction)).divideScalar(100),
      fov: (Math.atan(wider * Math.tan((74 * Math.PI) / 360)) * 360) / Math.PI,
    };
  }
  /** The best place for what is shown. */
  const bestPose = () => (fromAbove ? topPose() : overlay === 'sun' && daylight ? insidePose() : sidePose());
  function moveCamera() {
    if (shot) return; // it says where to look from
    const to = bestPose();
    if (calm || !running) setPose(to);
    else
      flight = {
        from: { position: camera.position.clone(), target: controls.target.clone(), fov: camera.fov },
        to,
        k: 0,
      };
    redraw();
  }
  function setPose({ position, target, fov }) {
    camera.position.copy(position);
    controls.target.copy(target);
    camera.fov = fov;
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    redraw();
  }
  const projected = new THREE.Vector3();
  function toScreen(x, y, z) {
    projected.set(x, y, z).project(camera);
    return [((projected.x + 1) / 2) * canvas.clientWidth, ((1 - projected.y) / 2) * canvas.clientHeight];
  }

  // ---------------------------------------------------------------- drawing
  function draw() {
    for (const p of layout) {
      const { group, slide } = pieceOf(p);
      if (!running) group.position.set(p.x / 100, 0, p.z / 100);
      group.scale.set(...furniture.scaleOf(p));
      if (!slide) continue;
      slide.holder.position.x = slide.side * slide.distance * slide.at;
      slide.opacity.value = slide.at;
      for (const m of slide.lit) m.lightMapIntensity = Math.PI * (0.35 + 0.65 * slide.at) * brightness;
    }
    const flatView = fromAbove && !flight && !shot;
    // from above, the near plane cuts away everything from the fan blades up
    camera.near = flatView ? Math.max(0.2, camera.position.y - room.fan.bladeHeight / 100 + 0.045) : 0.2;
    if (shot) camera.near = 0.03; // a wall can be right beside it
    camera.updateProjectionMatrix();
    shell.fan.visible = !flatView;
    fanRing.visible = flatView && overlay !== 'sun';
    airView.group.visible = overlay === 'air' && airView.ready;
    selected.show(layout[current] ? footprint(layout[current]) : null, 0.02);
    renderer.render(scene, camera);
    placeLabels(flatView);
  }
  function placeLabels(flatView) {
    const width = canvas.clientWidth;
    for (const { label } of pieces.values()) label.style.visibility = 'hidden';
    if (flatView)
      for (const p of layout) {
        const el = pieceOf(p).label;
        const [x, y] = toScreen(p.x / 100, Math.min(1.3, sizeOf(p).h / 100), p.z / 100);
        const half = el.offsetWidth / 2;
        el.style.visibility = 'visible';
        el.style.transform = `translate(${Math.min(width - 2 * half - 3, Math.max(3, x - half))}px, ${y - el.offsetHeight / 2}px)`;
      }
    const taken = [];
    spotButtons.forEach((b, n) => {
      const spot = spots[n];
      b.style.visibility = spot ? 'visible' : 'hidden';
      if (!spot) return;
      const [sx, sy] = toScreen(spot.x / 100, 0.05, spot.z / 100);
      const own = b.offsetWidth;
      const x = Math.min(width - own - 3, Math.max(3, sx - own / 2));
      let y = sy - 22;
      for (let tries = 0; tries < 3; tries++) {
        const other = taken.find(t => x < t[0] + t[2] + 4 && x + own + 4 > t[0] && Math.abs(y - t[1]) < 48);
        if (!other) break;
        y = other[1] + (y < other[1] ? -48 : 48);
      }
      taken.push([x, y, own]);
      b.style.transform = `translate(${x}px, ${y}px)`;
    });
  }

  const approach = (dt, rate) => (calm ? 1 : 1 - Math.exp(-dt * rate));
  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    if (!inSight) return;
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    if (flight) {
      flight.k = Math.min(1, flight.k + dt / 0.9);
      const e = flight.k < 0.5 ? 4 * flight.k ** 3 : 1 - (-2 * flight.k + 2) ** 3 / 2;
      const { from, to } = flight;
      const position = from.position.clone().lerp(to.position, e);
      setPose({
        position,
        target: from.target.clone().lerp(to.target, e),
        fov: from.fov + (to.fov - from.fov) * e,
      });
      if (flight.k === 1) flight = null;
    }
    for (const p of layout) {
      const { group: g, slide } = pieceOf(p);
      if (slide && Math.abs(slide.target - slide.at) > 0.001) {
        slide.at += (slide.target - slide.at) * approach(dt, 5);
        recast();
      }
      const dx = p.x / 100 - g.position.x;
      const dz = p.z / 100 - g.position.z;
      if (Math.abs(dx) + Math.abs(dz) > 0.001) {
        const f = drag?.moved && layout[drag.index] === p ? 1 : approach(dt, 11);
        g.position.x += dx * f;
        g.position.z += dz * f;
        recast();
      }
      const angle = (p.rot * Math.PI) / 2;
      const turn = Math.atan2(Math.sin(angle - g.rotation.y), Math.cos(angle - g.rotation.y));
      if (Math.abs(turn) > 0.002) {
        g.rotation.y += turn * approach(dt, 14);
        recast();
      } else g.rotation.y = angle;
    }
    if (overlay === 'air' && airView.ready && !calm) {
      airView.step(dt);
      shell.fan.rotation.y -= dt * 9;
      redraw();
    }
    if (controls.enabled && !flight) controls.update();
    if (framesLeft > 0) {
      framesLeft--;
      draw();
    }
  }
  const resizer = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    if (shot) matchPhoto(camera, shot);
    else if (fromAbove) setPose(topPose());
    camera.updateProjectionMatrix();
    redraw();
    if (running) draw(); // right now, because a new size leaves the canvas empty
  });
  resizer.observe(canvas);
  // Moving air is drawn all the time. Scrolled out of sight, that only drains the battery and slows the page down.
  const watcher = new IntersectionObserver(entries => (inSight = entries.at(-1).isIntersecting));
  watcher.observe(canvas);

  // ---------------------------------------------------------------- pointer
  // From above, a finger on empty floor scrolls the page, and a finger on furniture drags it.
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const hitBox = new THREE.Box3();
  const hitPoint = new THREE.Vector3();
  const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function aim(e) {
    const r = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    raycaster.setFromCamera(pointer, camera);
  }
  function pick(e) {
    aim(e);
    const slack = fromAbove ? 0.03 : 0;
    let index = -1;
    let distance = Infinity;
    layout.forEach((p, i) => {
      const [x0, x1, z0, z1] = footprint(p);
      hitBox.min.set(x0 - slack, 0, z0 - slack);
      hitBox.max.set(x1 + slack, Math.min(2.2, sizeOf(p).h / 100), z1 + slack);
      if (!raycaster.ray.intersectBox(hitBox, hitPoint)) return;
      const d = hitPoint.distanceTo(camera.position);
      if (d < distance) [index, distance] = [i, d];
    });
    return { index, distance };
  }
  const listen = (type, fn, options) => canvas.addEventListener(type, fn, options);
  listen('touchstart', e => e.touches.length === 1 && pick(e.touches[0]).index >= 0 && e.preventDefault(), {
    passive: false,
  });
  listen(
    'pointerdown',
    e => {
      if (!e.isPrimary) return;
      const { index, distance } = pick(e);
      drag = { index, x: e.clientX, y: e.clientY, moved: false };
      if (index < 0) return;
      e.stopImmediatePropagation(); // keep OrbitControls out of it
      e.preventDefault();
      raycaster.ray.at(distance, hitPoint);
      dragPlane.constant = -hitPoint.y;
      drag.dx = layout[index].x / 100 - hitPoint.x;
      drag.dz = layout[index].z / 100 - hitPoint.z;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // the pointer is already gone
      }
      on.select(index);
    },
    true,
  );
  listen('pointermove', e => {
    if (!drag) {
      if (e.pointerType === 'mouse') canvas.style.cursor = pick(e).index >= 0 ? 'grab' : 'default';
      return;
    }
    if (drag.index < 0) return;
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
      drag.moved = true;
      canvas.style.cursor = 'grabbing';
      on.grab(drag.index);
    }
    aim(e);
    if (raycaster.ray.intersectPlane(dragPlane, hitPoint))
      on.drag(drag.index, (hitPoint.x + drag.dx) * 100, (hitPoint.z + drag.dz) * 100);
  });
  const release = e => {
    const d = drag;
    drag = null;
    if (!d) return;
    if (d.index >= 0) {
      if (d.moved) on.drop(d.index);
    } else if (e.type === 'pointerup' && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) on.select(-1);
  };
  listen('pointerup', release);
  listen('pointercancel', release);
  const setTouch = () => {
    controls.enabled = !fromAbove && !shot;
    canvas.style.touchAction = fromAbove ? 'pan-y' : 'none';
  };
  setTouch();
  setPose(topPose());

  /** What is in the layout, except for what hides the room from a photo. */
  function showPieces() {
    const hiding = shot ? furniture.hiding(layout, shot.position) : [];
    const shown = new Set(layout.filter(p => !hiding.includes(p)).map(pieceOf));
    for (const piece of pieces.values()) piece.group.visible = shown.has(piece);
    recast();
  }

  return {
    /** Show a layout. `jump` places everything at once instead of gliding there. */
    setLayout(next, jump = false) {
      layout = next;
      for (const p of next) {
        const { group, label } = pieceOf(p);
        label.textContent = furniture.nameOf(p);
        if (!jump && group.visible) continue;
        group.position.set(p.x / 100, 0, p.z / 100);
        group.rotation.y = (p.rot * Math.PI) / 2;
      }
      showPieces();
    },
    select(i) {
      current = i;
      redraw();
    },
    /** Red outlines, in cm. */
    showClashes(rects) {
      while (clashes.length < rects.length) clashes.push(outline(flat('#ff4d3a', 1, true), 0.035));
      clashes.forEach((c, i) => c.show(rects[i] ? rects[i].map(v => v / 100) : null, 0.03));
      redraw();
    },
    /** Clearance zones: [{ rect, free }], in cm. */
    showZones(list) {
      while (zones.length < list.length) zones.push(fill(flat('#ffffff', 0.2), 3));
      zones.forEach((mesh, i) => {
        mesh.visible = i < list.length;
        if (!mesh.visible) return;
        const [x0, x1, z0, z1] = list[i].rect.map(v => v / 100);
        setFill(
          mesh,
          [Math.max(0, x0), Math.min(W, x1), Math.max(0, z0), Math.min(D, z1)],
          0.012 + i * 0.001,
        );
        mesh.material.color.set(list[i].free ? '#ffffff' : '#ff4d3a');
        mesh.material.opacity = list[i].free ? 0.26 : 0.4;
      });
      redraw();
    },
    /** Suggested places: pieces with a `label`. */
    showSpots(list) {
      spots = list;
      spotOutlines.forEach((o, i) => {
        const spot = list[i];
        o.show(spot ? footprint(spot) : null, 0.04);
        spotFills[i].visible = !!spot;
        if (!spot) return;
        setFill(spotFills[i], footprint(spot), 0.038);
        spotFills[i].material.opacity = i ? 0.1 : 0.24;
        spotButtons[i].textContent = spot.label;
        spotButtons[i].setAttribute('aria-label', `Move it here: ${spot.label}`);
      });
      redraw();
    },
    setAir(field, scale) {
      airView.setField(field, scale);
      redraw();
    },
    /** Where the sun is, as a direction from src/sun.js. */
    setSun(direction) {
      daylight = { direction, ...sunView.set(direction) };
      light();
    },
    /** What is shown in the room: 'air', 'sun' or null. */
    showOverlay(name) {
      const moves = !fromAbove && (name === 'sun') !== (overlay === 'sun'); // each has its own place to look from
      overlay = name;
      light();
      if (moves) moveCamera();
    },
    /** Slide out the part of a bed that slides, to its left (-1) or right (1). */
    slideOut(p, out, side) {
      Object.assign(pieceOf(p).slide, { target: out ? 1 : 0, side });
      redraw();
    },
    lookFromAbove(above) {
      fromAbove = above;
      setTouch();
      moveCamera();
    },
    setColors: colors => (shell.setColors(colors), redraw()),
    /**
     * Look at the room from where a photo was taken, or as before with null. The canvas should have the shape of the
     * photo. Then they line up when one lies on the other.
     * @param {{ width: number, height: number } | null} photo
     * @param {object} [found] its camera, from findCameras()
     */
    lookThrough(photo, found) {
      shot = photo && { ...found, width: photo.width, height: photo.height };
      flight = null;
      markers.visible = !shot;
      shell.setEye(shot?.position ?? null);
      setTouch();
      light();
      showPieces();
      if (shot) return matchPhoto(camera, shot);
      camera.aspect = canvas.clientWidth / canvas.clientHeight;
      setPose(bestPose());
    },
    toScreen: (x, y, z) => toScreen(x / 100, y / 100, z / 100),
    start() {
      if (running || disposed) return;
      running = true;
      lastTime = performance.now();
      requestAnimationFrame(frame);
    },
    stop: () => (running = false),
    dispose() {
      disposed = true;
      running = false;
      resizer.disconnect();
      watcher.disconnect();
      controls.dispose();
      tags.textContent = '';
      renderer.dispose();
    },
  };
}
