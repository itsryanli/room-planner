# Room planner

A browser app for arranging bedroom furniture with a live airflow simulation of the ceiling fan. Plain ES modules, Vite, three.js and a small C solver compiled to WebAssembly. No framework, no backend.

It grew out of a one-off page made for one real room. The goal is a skeleton anyone can fill in with their own room, fan and photos. What comes next is in `docs/ROADMAP.md`, and the first item (matching photos of the room) is the big one.

## Commands

```sh
npm install
npm run dev       # http://localhost:5173, add ?room=my-room for public/rooms/local/my-room.json
npm test          # about 20 s, runs the real solver
npx vitest run tests/layout.test.js   # quick, no solver
npm run build
npm run format
npm run solver    # only after editing solver/lbm.c, needs clang with wasm32. The .wasm is committed.
```

Before calling something done: `npm test`, `npm run build`, and look at the page at phone width (390 px) and desktop width. Most use is on a phone.

In the dev server `window.planner` exposes `state`, `rules`, `search`, `view`, `setLayout` and `select` for poking around and for browser tests.

## Map

| Path | Job |
| --- | --- |
| `src/main.js` | Loads data and the room, opens the app |
| `src/app.js` | State, undo, saving, panel, worker messages |
| `src/setup.js`, `src/setup/` | The "Set up your room" form. Each part of it is an editor with `fill(room)` and `read(room)`. |
| `src/room.js` | Validates a room file and derives shapes from it (`prepareRoom`) |
| `src/pieces.js` | Which piece is which: keys for several of one kind, and the starting layouts |
| `src/furniture.js` | Which furniture a room knows (`catalogFor`), footprints, zones, boxes and probes. All geometry is here. |
| `src/rules.js` | What fits: overlaps, doors, drawers, walkways, fan clearance |
| `src/search.js` | Simulated annealing, best spots for one piece, starting layouts |
| `src/priorities.js` | What "best" means |
| `src/sun.js` | Where the sun is, and which parts of the room it reaches |
| `src/fans.js` | Finding a fan by brand or model number, units on the box, and what to assume for a missing number |
| `src/air/grid.js` | The simulation grid of a room |
| `src/air/solver.js` | Wrapper around the WebAssembly solver |
| `src/air/baseline.js` | Empty-room airflow: seed, speed scale and instant estimate |
| `src/air/worker.js` | Runs the solver off the main thread. Messages are documented at the top. |
| `src/sunpanel.js` | The "Direct sun" part under the plan |
| `src/photopanel.js` | The "Photos of your room" part of the panel. Works out the cameras again whenever a mark changes, and tells `compare.js` which photos fit. |
| `src/compare.js` | The before and after slider: a photo over the 3D view, cut off at a line. `app.js` gives it the function that turns the view. |
| `src/photo/` | Photos of the real room. `load.js` makes one ready to keep, `store.js` keeps them in this browser (IndexedDB), `landmarks.js` lists what can be marked in one, `camera.js` works out where it was taken from and `worker.js` runs that off the main thread. |
| `src/photo/marking.js` | The screen for marking a photo. `guide.js` decides what to ask for and what to say, `aim.js` turns a finger into an exact spot, `sketch.js` draws the room the way a photo shows it. |
| `src/scene/` | three.js: `shell.js` builds the room, `airview.js` draws the air, `sunview.js` lets the sun in, `photoview.js` gives the camera the place and the lens of a photo, `planner3d.js` handles furniture and dragging |
| `solver/lbm.c` | D3Q19 lattice Boltzmann solver, no libc |
| `public/data/` | Furniture, fans, layout options. See `docs/FURNITURE.md`. `places.json` has a rough place for each time zone and is made by `scripts/build-places.mjs`. |
| `public/rooms/` | Room files. See `docs/ROOM_FORMAT.md`. |

`src/pieces.js`, `furniture.js`, `room.js`, `rules.js`, `search.js`, `fans.js`, `sun.js`, most of `src/air/` and in `src/photo/` `landmarks.js`, `camera.js`, `guide.js` and `aim.js` don't touch the DOM. Keep it that way: tests and the worker import them.

## Conventions

- **Centimetres** in data, layouts and rules. **Metres** inside three.js and the solver. Convert at the edge of the module.
- x runs left to right, z from the top wall to the bottom wall, y up.
- A piece is `{ id, key, x, z, rot, name?, w?, d?, h? }`: the middle of its footprint and quarter turns counter-clockwise from above. `id` is the kind, such as `wardrobe`. `key` tells two wardrobes apart, so look pieces up by `keyOf(p)`, never by `id`.
- Rectangles are `[x0, x1, z0, z1]`. Boxes are `[x0, x1, y0, y1, z0, z1, drag?]`.
- Nothing about a particular room, fan or piece belongs in code. It goes in the JSON files.
- This is a bare skeleton for anyone to clone. What only one person needs goes in that person's room file, under `furniture`, `goals` and `models`, not in `public/data/`.
- Text on screen is short and plain, and says what to do. No brand names for furniture.
- Prettier decides formatting. Comments explain why, not what.

## Things that are easy to get wrong

- **Air needs time.** From still air a layout takes about 24 simulated seconds to settle. An early version stopped after 6 and ranked layouts wrongly. That is why every run is seeded with the empty-room flow, and why 6 s is enough then.
- **Raw solver speeds are not real speeds.** The coarse grid runs fast, so multiply by `baseline.scale` (0.67 in the original room). `measureScale` sets it from the fan's rated air velocity, measured 1.5 m below the blades as makers do.
- **The baseline is cached** in localStorage per room and fan. After changing the solver, the grid or the seeding, raise `SOLVER_VERSION` in `baseline.js` or you will test old results.
- **The instant estimate is rough.** It is a straight-line fit per probe (`estimate` in `furniture.json`), good to about 0.3 m/s. It is close to useless for the desk chair, because the desk itself decides the flow there. Use it to shortlist, and the simulation to decide.
- **Walkways are checked on a 6 cm grid**, so results near the limit flicker. The search asks for 50 cm and the check for 46 cm, so a found layout still passes after small moves. Don't make them equal.
- **three.js is pinned to 0.170.0.** `planner3d.js` patches a shader chunk so reflections fade where the baked light is dark. Check the furniture's look before upgrading.
- **`furniture.glb`, its light map and its shadow sheet belong together.** They come from the same Blender run. Replacing one alone breaks the lighting. When optimising the model, keep the second UV set (`prune({ keepAttributes: true })` in gltf-transform).
- **The walls on screen stop no sunlight.** They can only be seen from inside. `sunview.js` adds unseen ones 2 cm behind them that cast the shadows. So an opening has to be in both, and `tests/sunview.test.js` checks that the light falls where `sun.js` says.
- **A photo is drawn again before it is kept**, even if it is small enough already. That is what leaves its EXIF behind. Nothing for photos may use the network. `tests/photoload.test.js` checks both.
- **Everything waits for the 3D view.** With the air on it draws all the time, and on a slow machine one frame can take longer than reading a whole photo. So it rests while it is scrolled out of sight, and `app.js` stops it while a photo is open. Another screen on top of it should do the same.
- **A wrong tap pulls the camera along**, so the marks around it look just as bad. That is why `photo/camera.js` leaves out each one in turn to see what gets better. Blaming whatever is more than some px off hits right marks most of the time.
- **Four walls look the same from the opposite corner.** Without a door or window among the marks, a photo fits just as well the other way round, and only the drawing that was picked tells. Then `adviceOn()` asks for a look at the lines. Don't call such a photo right only because it fits.
- **The stage takes the shape of the photo**, from `--ratio`. With a fixed shape, as from a media query, the photo and the 3D view are both stretched. Then they still line up, so a check of that doesn't notice.
- **Furniture can stand where a photo was taken.** With the wardrobe there, nothing else could be seen. So the 3D view leaves out what `furniture.hiding()` names, and the page says so. Photos can also come from the doorway, a bit outside the room. Then `shell.js` takes the door away.
- **Defaults are not measurements.** `prepareRoom()` fills in lamps and a door is drawn 205 cm high. `landmarksOf()` takes the room file itself, so nobody is asked to mark a lamp that isn't there.
- **Git ignores any folder called `photos`**, also inside `src/`, and says nothing. Hence `src/photo/`.
- Solver limits: 131,072 cells and 120 cells along x (`MAXN`, `MAXNX` in `lbm.c`). `createGrid` uses bigger cells in big rooms to stay under them.

## Privacy

This repository is meant to be public. Never commit photos, addresses, GPS data or anything from `public/rooms/local/`, `photos/` or `reference/`. All three are in `.gitignore`, and the build removes `rooms/local` from `dist`. Photos have to stay on the user's device, with EXIF dropped.

## `reference/`

If this folder exists, it holds the scripts of the original one-off project: Python photo matching, Blender scene, the detailed solver and the old page. It is ignored by git. Read it for the method, but don't copy its style: the code is dense, full of one room's numbers, and has paths that no longer exist.
