// The simulation grid for a room: cubes of about 10 cm, or bigger in a large room so it stays fast.
const CELL = 9.75;
const MAX_CELLS = 90000;

export function createGrid(room) {
  const cell = Math.max(CELL, Math.cbrt((room.w * room.h * room.d) / MAX_CELLS));
  const nx = Math.round(room.w / cell);
  const ny = Math.round(room.h / cell);
  const nz = Math.round(room.d / cell);
  const stride = (nx + 3) & ~3; // the solver pads rows to a multiple of 4
  const cx = room.w / nx;
  const cy = room.h / ny;
  const cz = room.d / nz;
  const index = (x, y, z) => (y * nz + z) * stride + x;
  /** Cells whose centre lies between a and b, or the nearest one for something thinner than a cell. */
  const span = (a, b, size, n) => {
    let i = Math.ceil(a / size - 0.5);
    let j = Math.ceil(b / size - 0.5) - 1;
    if (j < i) i = j = Math.floor((a + b) / 2 / size);
    return [Math.max(0, i), Math.min(n - 1, j)];
  };
  /** Call fn(cell index) for every cell inside a box given in cm. */
  const eachCell = (box, fn) => {
    const [x0, x1] = span(box[0], box[1], cx, nx);
    const [y0, y1] = span(box[2], box[3], cy, ny);
    const [z0, z1] = span(box[4], box[5], cz, nz);
    for (let y = y0; y <= y1; y++)
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) fn(index(x, y, z));
  };
  return { nx, ny, nz, stride, cells: stride * ny * nz, cx, cy, cz, index, span, eachCell };
}
