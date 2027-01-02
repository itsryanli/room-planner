// Builds the empty room from its measurements: floor, walls with openings, door, windows, curtains and fan.
// Surfaces get two small computed light maps, one for the lamps and one for daylight, so nothing has to be baked.
import * as THREE from 'three';
import { curtainBoxes, stripAt } from '../room.js';
import { openParts } from '../sun.js';

const M = 0.01; // cm to m
const WARM = [1.09, 0.98, 0.83];

/** Light that has bounced around the room. It fades into corners. */
function bounceAt(p, normal, room) {
  const corner = d => 0.62 + 0.38 * (1 - Math.exp(-Math.max(0, d) / 0.3));
  let bounce = 1;
  if (!normal[0]) bounce *= corner(p[0]) * corner(room.w * M - p[0]);
  if (!normal[2]) bounce *= corner(p[2]) * corner(room.d * M - p[2]);
  if (!normal[1]) bounce *= corner(p[1]);
  return bounce;
}

/** Lamplight at a point (metres) on a surface with the given normal, as red, green and blue. */
function lampsAt(p, normal, room) {
  let light = 0;
  for (const [lx, lz] of room.lamps) {
    const v = [lx * M - p[0], room.h * M - 0.03 - p[1], lz * M - p[2]];
    const r2 = v[0] ** 2 + v[1] ** 2 + v[2] ** 2;
    const r = Math.sqrt(r2);
    const facing = Math.max(0, (v[0] * normal[0] + v[1] * normal[1] + v[2] * normal[2]) / r);
    light += (facing * Math.max(0, v[1] / r)) / Math.max(0.25, r2);
  }
  const all = 0.52 * light * (4 / room.lamps.length) + 0.3 * bounceAt(p, normal, room);
  return WARM.map(c => all * c);
}

/** The same for daylight: the sky seen through the windows, and light that went from wall to wall. */
function daylightIn(room) {
  const part = (a, b, i, n) => a + ((i + 0.5) / n) * (b - a);
  const panes = openParts(room).flatMap(({ wall, from, to, sill, head }) => {
    const { at, normal } = wallFrame(room, wall);
    return Array.from({ length: 12 }, (_, i) => ({
      middle: at(part(from, to, i % 4, 4), part(sill, head, i >> 2, 3)),
      inward: normal,
      area: ((to - from) * (head - sill) * M * M) / 12,
    }));
  });
  // each bounce takes on a bit more of the colour of the walls
  const walls = new THREE.Color(room.colors.walls).toArray().map(c => (0.7 * c) / (1 - 0.7 * c));
  const tint = walls.map(c => c / walls[1]);
  return (p, normal) => {
    let sky = 0;
    for (const { middle, inward, area } of panes) {
      const v = [middle[0] - p[0], middle[1] - p[1], middle[2] - p[2]];
      const r2 = v[0] ** 2 + v[1] ** 2 + v[2] ** 2;
      const here = v[0] * normal[0] + v[1] * normal[1] + v[2] * normal[2];
      const there = -(v[0] * inward[0] + v[1] * inward[1] + v[2] * inward[2]);
      if (here > 0 && there > 0) sky += (area * here * there) / r2 / Math.max(0.2, r2);
    }
    const open = 0.4 + 0.6 * Math.min(1, p[1] / 1.8); // furniture takes light away from the floor
    const bounce = 0.25 * bounceAt(p, normal, room);
    return tint.map(c => open * (1.6 * sky + bounce * c));
  };
}

/** A light map for a flat surface: at(u, v) gives the point in metres, and lightAt the light there. */
function lightMap({ at, normal, n = 40 }, lightAt) {
  const data = new Uint16Array(n * n * 4);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const light = lightAt(at((i + 0.5) / n, (j + 0.5) / n), normal);
      data.set([...light, 1].map(THREE.DataUtils.toHalfFloat), (j * n + i) * 4);
    }
  const map = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.channel = 1;
  map.needsUpdate = true;
  return map;
}

/** How each wall sits in the room: a point along it (cm) and up it (cm) to metres, and the way it faces. */
export function wallFrame(room, wall) {
  const { w, d } = room;
  return {
    top: { length: w, at: (a, y) => [a * M, y * M, 0], normal: [0, 0, 1] },
    bottom: { length: w, at: (a, y) => [a * M, y * M, d * M], normal: [0, 0, -1] },
    left: { length: d, at: (a, y) => [0, y * M, a * M], normal: [1, 0, 0] },
    right: { length: d, at: (a, y) => [w * M, y * M, a * M], normal: [-1, 0, 0] },
  }[wall];
}

/** A flat wall with holes, in metres. It can reach past its edges and stand back from the room, both in cm. */
export function wallGeometry(room, wall, holes, { past = 0, back = 0 } = {}) {
  const { length, at, normal } = wallFrame(room, wall);
  const outline = (a, b, y0, y1) => [[a, y0], [b, y0], [b, y1], [a, y1]].map(p => new THREE.Vector2(...p)); // prettier-ignore
  const shape = new THREE.Shape(outline(-past, length + past, -past, room.h + past));
  for (const o of holes) shape.holes.push(new THREE.Path(outline(o.from, o.to, o.sill, o.head).reverse()));
  const geometry = new THREE.ShapeGeometry(shape);
  const flat = geometry.attributes.position;
  const uv = new Float32Array(flat.count * 2);
  const normals = new Float32Array(flat.count * 3);
  for (let i = 0; i < flat.count; i++) {
    const a = flat.getX(i);
    const y = flat.getY(i);
    uv.set([a / length, y / room.h], 2 * i);
    normals.set(normal, 3 * i);
    flat.setXYZ(i, ...at(a, y).map((v, k) => v - normal[k] * back * M));
  }
  geometry.setAttribute('uv1', new THREE.BufferAttribute(uv, 2));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  // the shape is drawn anticlockwise in (along, up), which faces into the room only for the top and right walls
  if (wall === 'bottom' || wall === 'left') geometry.index.array.reverse();
  return geometry;
}

export function buildShell(room, textures) {
  const group = new THREE.Group();
  const paint = {};
  const { w, d, h, door, windows, fan } = room;
  const surfaces = []; // everything with a light map: { material, surface }
  const lamplight = (p, normal) => lampsAt(p, normal, room);
  const daylight = daylightIn(room);
  const lit = (color, surface, extra = {}) => {
    surface.lamps ??= lightMap(surface, lamplight);
    const material = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.85,
      lightMap: surface.lamps,
      lightMapIntensity: Math.PI,
      ...extra,
    });
    surfaces.push({ material, surface });
    return material;
  };
  const ambient = { at: () => [(w / 2) * M, 1, (d / 2) * M], normal: [0, 1, 0], n: 1 };

  // floor
  const floorTexture = textures.tile.clone();
  floorTexture.wrapS = floorTexture.wrapT = THREE.RepeatWrapping;
  floorTexture.repeat.set(w / 132, d / 132);
  floorTexture.needsUpdate = true;
  const floorGeometry = new THREE.PlaneGeometry(w * M, d * M).rotateX(-Math.PI / 2);
  floorGeometry.setAttribute('uv1', floorGeometry.attributes.uv.clone());
  const floorLight = { at: (u, v) => [u * w * M, 0, (1 - v) * d * M], normal: [0, 1, 0], n: 64 };
  const floor = new THREE.Mesh(
    floorGeometry,
    lit('#ffffff', floorLight, { map: floorTexture, roughness: 0.4 }),
  );
  floor.position.set((w / 2) * M, 0, (d / 2) * M);
  floor.receiveShadow = true;
  group.add(floor);

  // walls, each a flat shape with holes for the door and windows
  const doorHead = door.head ?? Math.min(205, h - 10);
  for (const wall of ['top', 'right', 'bottom', 'left']) {
    const { length, at, normal } = wallFrame(room, wall);
    const holes = windows.map(o => ({ sill: 90, head: 210, ...o })).filter(o => o.wall === wall);
    if (door.wall === wall) holes.push({ ...door, sill: 0.01, head: doorHead });
    const geometry = wallGeometry(room, wall, holes);
    const accent = room.colors.accentWall === wall;
    const material = lit('#ffffff', { at: (u, v) => at(u * length, v * h), normal });
    (paint[accent ? 'accent' : 'walls'] ??= []).push(material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // the ceiling is there in daylight and for photos. It faces down, so it can't be seen from above.
  const ceilingGeometry = new THREE.PlaneGeometry(w * M, d * M).rotateX(Math.PI / 2);
  ceilingGeometry.setAttribute('uv1', ceilingGeometry.attributes.uv.clone());
  const ceiling = new THREE.Mesh(
    ceilingGeometry,
    lit('#efe6d8', { at: (u, v) => [u * w * M, h * M, v * d * M], normal: [0, -1, 0] }),
  );
  ceiling.position.set((w / 2) * M, h * M, (d / 2) * M);
  ceiling.visible = false;
  group.add(ceiling);

  const glass = new THREE.MeshStandardMaterial({
    color: '#20272b', roughness: 0.08, metalness: 0.2, emissive: '#000000', emissiveIntensity: 2,
  }); // prettier-ignore
  const box = ([x0, x1, y0, y1, z0, z1], material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry((x1 - x0) * M, (y1 - y0) * M, (z1 - z0) * M), material);
    mesh.geometry.setAttribute('uv1', mesh.geometry.attributes.uv.clone());
    mesh.position.set(((x0 + x1) / 2) * M, ((y0 + y1) / 2) * M, ((z0 + z1) / 2) * M);
    mesh.receiveShadow = true;
    mesh.castShadow = material !== glass;
    group.add(mesh);
    return mesh;
  };
  /** A box against a wall, `depth` cm into the room (negative goes into the wall). */
  const onWall = (wall, a, b, y0, y1, depth, material) => {
    const [x0, x1, z0, z1] =
      depth > 0 ? stripAt(room.size, wall, a, b, depth) : outside(room.size, wall, a, b, -depth);
    return box([x0, x1, y0, y1, z0, z1], material);
  };

  // the door stands open against its hinge side, with a dark hallway behind it
  const wood = lit('#5a2c1b', ambient, { roughness: 0.45 });
  const leaf = door.to - door.from;
  const hinge = door.hinge === 'to' ? door.to : door.from;
  const openDoor = onWall(door.wall, hinge - 2, hinge + 2, 1, doorHead - 1, leaf, wood);
  const closedDoor = onWall(door.wall, door.from, door.to, 0, doorHead, 0.5, wood);
  const hallway = onWall(door.wall, door.from, door.to, 0, doorHead, -1, lit('#17100d', ambient));
  for (const a of [door.from - 5, door.to]) onWall(door.wall, a, a + 5, 0, doorHead + 5, 1.5, wood);
  onWall(door.wall, door.from - 5, door.to + 5, doorHead, doorHead + 5, 1.5, wood);

  // windows: glass set into the wall, dark until the sky is behind it, a frame and drawn-back curtains
  const frame = lit('#2c2420', ambient, { roughness: 0.5 });
  const cloth = lit('#E4D8C2', ambient, { map: textures.linen, roughness: 0.8 });
  for (const o of windows) {
    const sill = o.sill ?? 90;
    const head = o.head ?? 210;
    const middle = (o.from + o.to) / 2;
    onWall(o.wall, o.from, o.to, sill, head, -1, glass); // thin, or its bright top shows over the wall from above
    for (const [a, b, y0, y1] of [
      [o.from, o.to, sill, sill + 4],
      [o.from, o.to, head - 4, head],
      [o.from, o.from + 4, sill, head],
      [o.to - 4, o.to, sill, head],
      [middle - 2, middle + 2, sill, head],
    ])
      onWall(o.wall, a, b, y0, y1, 1.5, frame);
    // a hair bigger, or the sides of the frame flicker through theirs
    if (o.curtains) for (const b of curtainBoxes(room.size, o)) box(b, cloth).scale.setScalar(1.005);
  }

  // ceiling fan, turned by the caller
  const spinner = new THREE.Group();
  spinner.position.set(fan.x * M, fan.bladeHeight * M, fan.z * M);
  const dark = lit('#2a1d17', ambient, { roughness: 0.5 });
  const part = (geometry, x = 0, y = 0) => {
    geometry.setAttribute('uv1', geometry.attributes.uv.clone());
    const mesh = new THREE.Mesh(geometry, dark);
    mesh.position.set(x, y, 0);
    mesh.receiveShadow = true;
    return mesh;
  };
  spinner.add(part(new THREE.CylinderGeometry(0.11, 0.09, 0.12, 28)));
  spinner.add(
    part(
      new THREE.CylinderGeometry(0.02, 0.02, Math.max(0.05, h * M - fan.bladeHeight * M), 12),
      0,
      (h - fan.bladeHeight) * M * 0.5,
    ),
  );
  const reach = (fan.sweep / 2) * M;
  for (let i = 0; i < fan.blades; i++) {
    const arm = new THREE.Group();
    arm.rotation.y = (i / fan.blades) * Math.PI * 2;
    const blade = part(new THREE.BoxGeometry(reach - 0.1, 0.012, 0.12), (reach + 0.1) / 2);
    blade.rotation.x = 0.2;
    arm.add(blade);
    spinner.add(arm);
  }
  group.add(spinner);

  const setColors = ({ accent, walls }) => {
    for (const m of paint.accent || []) m.color.set(accent);
    for (const m of paint.walls || []) m.color.set(walls);
  };
  setColors(room.colors);
  let eye = null;
  let daytime = false;
  const update = () => {
    ceiling.visible = !!eye || daytime;
    openDoor.visible = hallway.visible = !eye;
    closedDoor.visible = !!eye && eye[0] > 0 && eye[0] < w && eye[2] > 0 && eye[2] < d;
  };
  update();
  /** Lit by the lamps (null), or by daylight: `level` is how bright it is and `sky` the colour outside. */
  const setDaylight = day => {
    daytime = !!day;
    update();
    for (const { material, surface } of surfaces) {
      if (day) surface.day ??= lightMap(surface, daylight);
      material.lightMap = day ? surface.day : surface.lamps;
      material.lightMapIntensity = Math.PI * (day?.level ?? 1);
    }
    glass.emissive.set(day?.sky ?? '#000000');
  };
  /**
   * For looking at the room from where a photo was taken, [x, y, z] in cm, or null for the usual views. A photo sees
   * the ceiling and a closed door. Taken from the doorway, it sees no door.
   */
  const setEye = position => {
    eye = position;
    update();
  };
  return { group, fan: spinner, setColors, setDaylight, setEye };
}

function outside({ width: w, length: l }, wall, a, b, depth) {
  if (wall === 'top') return [a, b, -depth - 2, -2];
  if (wall === 'bottom') return [a, b, l + 2, l + 2 + depth];
  if (wall === 'left') return [-depth - 2, -2, a, b];
  return [w + 2, w + 2 + depth, a, b];
}
