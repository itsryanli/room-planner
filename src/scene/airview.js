// Shows the simulated air: a coloured slice at bed and chair height, and streaks that drift with the flow.
import * as THREE from 'three';

const SLICE_HEIGHT = 1.02; // m
const FULL = 1.6; // m/s that gets the strongest colour
const STOPS = [
  [40, 110, 150, 0],
  [50, 150, 180, 40],
  [110, 205, 200, 105],
  [214, 240, 180, 150],
  [255, 246, 190, 185],
];
const TRAIL = 9;

export function createAirView(room, grid, { streaks = 900 } = {}) {
  const W = room.w / 100;
  const D = room.d / 100;
  const H = room.h / 100;
  const { nx, ny, nz } = grid;
  const fan = {
    x: room.fan.x / 100,
    z: room.fan.z / 100,
    r: room.fan.sweep / 200,
    y: room.fan.bladeHeight / 100,
  };
  const group = new THREE.Group();
  let field = null;
  let scale = 1;

  const canvas = document.createElement('canvas');
  canvas.width = nx;
  canvas.height = nz;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const slice = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }),
  );
  slice.position.set(W / 2, SLICE_HEIGHT, D / 2);
  slice.renderOrder = 4;
  group.add(slice);

  function paintSlice() {
    const context = canvas.getContext('2d');
    const image = context.createImageData(nx, nz);
    const y = Math.floor((SLICE_HEIGHT / H) * ny);
    for (let z = 0; z < nz; z++)
      for (let x = 0; x < nx; x++) {
        const speed = field[grid.index(x, y, z) * 4 + 3] * scale;
        const t = Math.min(STOPS.length - 1.001, (speed / FULL) * (STOPS.length - 1));
        const k = Math.floor(t);
        const o = (z * nx + x) * 4;
        for (let c = 0; c < 4; c++)
          image.data[o + c] = STOPS[k][c] * (1 - (t - k)) + STOPS[k + 1][c] * (t - k);
      }
    context.putImageData(image, 0, 0);
    texture.needsUpdate = true;
  }

  const trail = new Float32Array(streaks * TRAIL * 3);
  const age = new Float32Array(streaks);
  const life = new Float32Array(streaks);
  const segments = new Float32Array(streaks * (TRAIL - 1) * 6);
  const colors = new Float32Array(streaks * (TRAIL - 1) * 8);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(segments, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4).setUsage(THREE.DynamicDrawUsage));
  const lines = new THREE.LineSegments(
    geometry,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  lines.frustumCulled = false;
  lines.renderOrder = 5;
  group.add(lines);

  function spawn(i) {
    let x, y, z;
    if (Math.random() < 0.55) {
      // most start under the blades, where the air moves
      const a = Math.random() * Math.PI * 2;
      const r = fan.r * (0.2 + 0.8 * Math.sqrt(Math.random()));
      x = fan.x + r * Math.cos(a);
      z = fan.z + r * Math.sin(a);
      y = fan.y * (0.48 + 0.45 * Math.random());
    } else {
      x = Math.random() * W;
      y = Math.random() * 2;
      z = Math.random() * D;
    }
    for (let t = 0; t < TRAIL; t++) trail.set([x, y, z], (i * TRAIL + t) * 3);
    age[i] = 0;
    life[i] = 1.2 + Math.random() * 2.5;
  }
  for (let i = 0; i < streaks; i++) {
    spawn(i);
    age[i] = Math.random() * life[i];
  }

  const velocity = [0, 0, 0];
  function sample(x, y, z) {
    const clampCell = (v, size, n) => Math.min(n - 1.001, Math.max(0, (v / size) * n - 0.5));
    const a = clampCell(x, W, nx);
    const b = clampCell(y, H, ny);
    const c = clampCell(z, D, nz);
    const i = Math.floor(a);
    const j = Math.floor(b);
    const k = Math.floor(c);
    velocity.fill(0);
    for (let q = 0; q < 8; q++) {
      const p = q & 1;
      const r = (q >> 1) & 1;
      const s = q >> 2;
      const weight = (p ? a - i : 1 - a + i) * (r ? b - j : 1 - b + j) * (s ? c - k : 1 - c + k) * scale;
      const n = grid.index(i + p, j + r, k + s) * 4;
      for (let axis = 0; axis < 3; axis++) velocity[axis] += weight * field[n + axis];
    }
  }

  function step(dt) {
    if (!field) return;
    for (let i = 0; i < streaks; i++) {
      age[i] += dt;
      if (age[i] > life[i]) spawn(i);
      const o = i * TRAIL * 3;
      sample(trail[o], trail[o + 1], trail[o + 2]);
      const speed = Math.hypot(...velocity);
      const jitter = 0.1 * speed + 0.02;
      const p = [0, 1, 2].map(
        axis => trail[o + axis] + (velocity[axis] + (Math.random() - 0.5) * jitter) * dt,
      );
      const outsideRoom =
        p[0] < 0.02 || p[0] > W - 0.02 || p[1] < 0.02 || p[1] > fan.y || p[2] < 0.02 || p[2] > D - 0.02;
      if (outsideRoom || speed < 0.02) age[i] = life[i];
      trail.copyWithin(o + 3, o, o + (TRAIL - 1) * 3);
      trail.set(p, o);
      const t = Math.min(1, speed / FULL);
      const fade = Math.max(0, Math.min(1, age[i] * 4, (life[i] - age[i]) * 3));
      for (let s = 0; s < TRAIL - 1; s++) {
        const at = (i * (TRAIL - 1) + s) * 6;
        for (let q = 0; q < 6; q++) segments[at + q] = trail[o + s * 3 + q];
        for (let e = 0; e < 2; e++) {
          const alpha = fade * (0.15 + 0.6 * t) * (1 - (s + e) / (TRAIL - 1));
          colors.set([0.55 + 0.45 * t, 0.9 + 0.1 * t, 1 - 0.2 * t, alpha], (i * (TRAIL - 1) + s) * 8 + e * 4);
        }
      }
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.color.needsUpdate = true;
  }

  return {
    group,
    step,
    get ready() {
      return !!field;
    },
    setField(next, nextScale) {
      field = next;
      scale = nextScale;
      paintSlice();
    },
  };
}
