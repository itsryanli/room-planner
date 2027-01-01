# Room planner

Arrange furniture in your own bedroom and see where the ceiling fan's air goes. Everything runs in the browser, on a phone or a computer. Nothing is uploaded.

- Type in your room: size, door, window, wall socket and fan.
- Drag furniture around. It tells you what doesn't fit: a blocked door, drawers that can't open, a pull-up bar too close to the fan.
- Tap a piece to see its best spots, or press **Find the best layout** to rearrange everything for sleep, the desk or the whole room.
- The airflow is a live 3D simulation. It updates within seconds of every move.

## Run it

You need [Node.js](https://nodejs.org) 22.12 or newer.

```sh
npm install
npm run dev
```

Open the address it prints and press **Set up your room**.

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm test` | Tests, about 20 seconds because they run the airflow solver |
| `npm run build` | Production build in `dist/` |
| `npm run format` | Tidy the code with Prettier |
| `npm run solver` | Rebuild the airflow solver after editing `solver/lbm.c` (needs clang) |

## Your room as a file

The setup form covers one door, one window and one fan. For anything else, write a [room file](docs/ROOM_FORMAT.md), save it as `public/rooms/local/my-room.json` and open `http://localhost:5173/?room=my-room`. The `local` folder is ignored by git and left out of builds.

A room file can also bring furniture that only you have, such as a piano or a cat tree. A name and a size are enough.

## Add a fan or furniture

Fans are in `public/data/fans.json`. A fan needs its blade span and air delivery, both on the box or data sheet. Rated air velocity makes the speeds more accurate. Please link the source.

Furniture is in `public/data/furniture.json`, described in [docs/FURNITURE.md](docs/FURNITURE.md). A piece without a 3D model is drawn as plain boxes.

## How accurate is it?

Good for comparing layouts, not for exact speeds. In the room it was first built for, it was usually within 0.2 m/s of a simulation with much finer cells. It has not been checked against an anemometer. The fan is assumed to be on High with the door and windows shut.

## Licence

[MIT](LICENSE)
