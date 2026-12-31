// Builds the empty room from its measurements: floor, walls with openings, door, windows, curtains and fan.
// Surfaces get a small computed light map (four ceiling lamps plus corner shading), so nothing has to be baked.
import * as THREE from 'three';
import { curtainBoxes, stripAt } from '../room.js';

const M = 0.01; // cm to m
const WARM = [1.09, 0.98, 0.83];

/** Light reaching a point (metres) on a surface with the given normal. */
function lightAt(p, normal, lamps, room) {
  let light = 0;
  for (const [lx, lz] of lamps) {
    const v = [lx * M - p[0], room.h * M - 0.03 - p[1], lz * M - p[2]];
    const r2 = v[0] ** 2 + v[1] ** 2 + v[2] ** 2;
    const r = Math.sqrt(r2);
    const facing = Math.max(0, (v[0] * normal[0] + v[1] * normal[1] + v[2] * normal[2]) / r);
    light += (facing * Math.max(0, v[1] / r)) / Math.max(0.25, r2);
  }
  // bounced light fades into corners
  const corner = d => 0.62 + 0.38 * (1 - Math.exp(-Math.max(0, d) / 0.3));
  let bounce = 1;
  if (!normal[0]) bounce *= corner(p[0]) * corner(room.w * M - p[0]);
  if (!normal[2]) bounce *= corner(p[2]) * corner(room.d * M - p[2]);
  if (!normal[1]) bounce *= corner(p[1]);
  return 0.52 * light * (4 / lamps.length) + 0.3 * bounce;
}

/** A light map for a flat surface: at(u, v) gives the point in metres. */
function lightMap(at, normal, room, n = 40) {
  const data = new Uint16Array(n * n * 4);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const light = lightAt(at((i + 0.5) / n, (j + 0.5) / n), normal, room.lamps, room);
      const o = (j * n + i) * 4;
      for (let c = 0; c < 3; c++) data[o + c] = THREE.DataUtils.toHalfFloat(light * WARM[c]);
      data[o + 3] = THREE.DataUtils.toHalfFloat(1);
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

export function buildShell(room, textures) {
  const group = new THREE.Group();
  const paint = {};
  const { w, d, h, door, windows, fan } = room;
  const lit = (color, light, extra = {}) =>
    new THREE.MeshStandardMaterial({
      color,
      roughness: 0.85,
      lightMap: light,
      lightMapIntensity: Math.PI,
      ...extra,
    });
  const ambient = lightMap(() => [(w / 2) * M, 1, (d / 2) * M], [0, 1, 0], { ...room }, 1);

  // floor
  const floorTexture = textures.tile.clone();
  floorTexture.wrapS = floorTexture.wrapT = THREE.RepeatWrapping;
  floorTexture.repeat.set(w / 132, d / 132);
  floorTexture.needsUpdate = true;
  const floorGeometry = new THREE.PlaneGeometry(w * M, d * M).rotateX(-Math.PI / 2);
  floorGeometry.setAttribute('uv1', floorGeometry.attributes.uv.clone());
  const floorLight = lightMap((u, v) => [u * w * M, 0, (1 - v) * d * M], [0, 1, 0], room, 64);
  const floor = new THREE.Mesh(
    floorGeometry,
    lit('#ffffff', floorLight, { map: floorTexture, roughness: 0.4 }),
  );
  floor.position.set((w / 2) * M, 0, (d / 2) * M);
  group.add(floor);

  // walls, each a flat shape with holes for the door and windows
  const doorHead = door.head ?? Math.min(205, h - 10);
  for (const wall of ['top', 'right', 'bottom', 'left']) {
    const { length, at, normal } = wallFrame(room, wall);
    const shape = new THREE.Shape(
      [
        [0, 0],
        [length, 0],
        [length, h],
        [0, h],
      ].map(p => new THREE.Vector2(...p)),
    );
    const hole = (a, b, y0, y1) =>
      shape.holes.push(
        new THREE.Path(
          [
            [a, y0],
            [a, y1],
            [b, y1],
            [b, y0],
          ].map(p => new THREE.Vector2(...p)),
        ),
      );
    if (door.wall === wall) hole(door.from, door.to, 0.01, doorHead);
    for (const o of windows) if (o.wall === wall) hole(o.from, o.to, o.sill ?? 90, o.head ?? 210);
    const geometry = new THREE.ShapeGeometry(shape);
    const flat = geometry.attributes.position;
    const uv = new Float32Array(flat.count * 2);
    const normals = new Float32Array(flat.count * 3);
    for (let i = 0; i < flat.count; i++) {
      const a = flat.getX(i);
      const y = flat.getY(i);
      uv.set([a / length, y / h], 2 * i);
      normals.set(normal, 3 * i);
      flat.setXYZ(i, ...at(a, y));
    }
    geometry.setAttribute('uv1', new THREE.BufferAttribute(uv, 2));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    // the shape is drawn anticlockwise in (along, up), which faces into the room only for the top and right walls
    if (wall === 'bottom' || wall === 'left') geometry.index.array.reverse();
    const accent = room.colors.accentWall === wall;
    const material = lit(
      '#ffffff',
      lightMap((u, v) => at(u * length, v * h), normal, room),
    );
    (paint[accent ? 'accent' : 'walls'] ??= []).push(material);
    group.add(new THREE.Mesh(geometry, material));
  }

  const box = ([x0, x1, y0, y1, z0, z1], material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry((x1 - x0) * M, (y1 - y0) * M, (z1 - z0) * M), material);
    mesh.geometry.setAttribute('uv1', mesh.geometry.attributes.uv.clone());
    mesh.position.set(((x0 + x1) / 2) * M, ((y0 + y1) / 2) * M, ((z0 + z1) / 2) * M);
    group.add(mesh);
    return mesh;
  };
  /** A box against a wall, `depth` cm into the room (negative goes into the wall). */
  const onWall = (wall, a, b, y0, y1, depth, material) => {
    const [x0, x1, z0, z1] =
      depth > 0 ? stripAt(room.size, wall, a, b, depth) : outside(room.size, wall, a, b, -depth);
    return box([x0, x1, y0, y1, z0, z1], material);
  };

  // the door stands open against its hinge side
  const wood = lit('#5a2c1b', ambient, { roughness: 0.45 });
  const leaf = door.to - door.from;
  const hinge = door.hinge === 'to' ? door.to : door.from;
  const swing = stripAt(room.size, door.wall, hinge - 2, hinge + 2, leaf);
  box([swing[0], swing[1], 1, doorHead - 1, swing[2], swing[3]], wood);
  onWall(door.wall, door.from, door.to, 0, doorHead, -6, lit('#17100d', ambient));
  for (const a of [door.from - 5, door.to]) onWall(door.wall, a, a + 5, 0, doorHead + 5, 1.5, wood);
  onWall(door.wall, door.from - 5, door.to + 5, doorHead, doorHead + 5, 1.5, wood);

  // windows: dark glass set into the wall, a frame and drawn-back curtains
  const glass = new THREE.MeshStandardMaterial({ color: '#20272b', roughness: 0.08, metalness: 0.2 });
  const frame = lit('#2c2420', ambient, { roughness: 0.5 });
  const cloth = lit('#E4D8C2', ambient, { map: textures.linen, roughness: 0.8 });
  for (const o of windows) {
    const sill = o.sill ?? 90;
    const head = o.head ?? 210;
    const middle = (o.from + o.to) / 2;
    onWall(o.wall, o.from, o.to, sill, head, -8, glass);
    for (const [a, b, y0, y1] of [
      [o.from, o.to, sill, sill + 4],
      [o.from, o.to, head - 4, head],
      [o.from, o.from + 4, sill, head],
      [o.to - 4, o.to, sill, head],
      [middle - 2, middle + 2, sill, head],
    ])
      onWall(o.wall, a, b, y0, y1, 1.5, frame);
    if (o.curtains) for (const b of curtainBoxes(room.size, o)) box(b, cloth);
  }

  // ceiling fan, turned by the caller
  const spinner = new THREE.Group();
  spinner.position.set(fan.x * M, fan.bladeHeight * M, fan.z * M);
  const dark = lit('#2a1d17', ambient, { roughness: 0.5 });
  const part = (geometry, x = 0, y = 0) => {
    geometry.setAttribute('uv1', geometry.attributes.uv.clone());
    const mesh = new THREE.Mesh(geometry, dark);
    mesh.position.set(x, y, 0);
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
  return { group, fan: spinner, setColors };
}

function outside({ width: w, length: l }, wall, a, b, depth) {
  if (wall === 'top') return [a, b, -depth - 2, -2];
  if (wall === 'bottom') return [a, b, l + 2, l + 2 + depth];
  if (wall === 'left') return [-depth - 2, -2, a, b];
  return [w + 2, w + 2 + depth, a, b];
}
