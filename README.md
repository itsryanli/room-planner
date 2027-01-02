# Room planner

Arrange furniture in your own bedroom and see where the ceiling fan's air goes. Everything runs in the browser, on a phone or a computer. Nothing is uploaded.

This is a bare skeleton. Clone it, put in your own room and run the simulation yourself.

- Type in your room: size, door, windows, wall socket and fan.
- Add as many beds, wardrobes, tables and other pieces as you have, each with its own name and measurements.
- Drag furniture around. It tells you what doesn't fit: a blocked door, drawers that can't open, a bed you can't get to.
- Tap a piece to see its best spots, or press **Find the best layout** to rearrange everything for sleep, the desk or the whole room.
- The airflow is a live 3D simulation. It updates within seconds of every move.
- Say which way one wall faces to see the sun come in, with real shadows, at any time of the day and year. It also counts how many hours the sun reaches the pillow or the desk.
- Add photos of your room and mark a few corners in them. It then shows your new layout from the same spot, with a slider for before and after. The photos never leave your device.

## Run it

You need [Node.js](https://nodejs.org) 22.12 or newer.

```sh
git clone https://github.com/itsryanli/room-planner.git
cd room-planner
npm install
npm run dev
```

Open the address it prints. You see an example room. To make it yours:

1. Press **Set up your room** and type in the size, the door, the windows and the fan.
2. Press **Add furniture** for each piece you have, type in its measurements and drag it to its place. Take out what you don't have.
3. Watch the air. It is simulated again after every change.
4. Press **Add photos** to compare it with your real room. One photo from each corner is best.

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm test` | Tests, about 20 seconds because they run the airflow solver |
| `npm run build` | Production build in `dist/` |
| `npm run format` | Tidy the code with Prettier |
| `npm run solver` | Rebuild the airflow solver after editing `solver/lbm.c` (needs clang) |

## Your room as a file

The setup form covers one door, up to eight windows and one fan. For anything else, such as ready-made layouts, write a [room file](docs/ROOM_FORMAT.md), save it as `public/rooms/local/my-room.json` and open `http://localhost:5173/?room=my-room`. The `local` folder is ignored by git and left out of builds.

A room file can also bring furniture that only you have, such as a piano or a cat tree. A name and a size are enough.

## Add a fan or furniture

The setup form takes any fan by its blade size. Listing one in `public/data/fans.json` saves people the typing and makes the speeds more exact. A listed fan needs its `brand`, its `models` (every number it is sold under, so people can search for it), its blade span and its air delivery, which are on the box or data sheet. Rated air velocity makes the speeds more accurate. Please link the source.

Furniture is in `public/data/furniture.json`, described in [docs/FURNITURE.md](docs/FURNITURE.md). A piece without a 3D model is drawn as plain boxes.

## How accurate is it?

Good for comparing layouts, not for exact speeds. In the room it was first built for, it was usually within 0.2 m/s of a simulation with much finer cells. It has not been checked against an anemometer. For a fan typed in by its blade size alone the airflow is a guess. Comparing layouts still works, but the speeds can be a third too low or twice too high. The fan is assumed to be on High with the door and windows shut.

## Licence

[MIT](LICENSE)
