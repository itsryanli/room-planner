# Room files

A room file is JSON. All lengths are in centimetres.

Draw the room as seen from above. `x` runs from the left wall to the right wall. `z` runs from the top wall to the bottom wall. The four walls are called `top`, `right`, `bottom` and `left`. Positions along a wall are measured from its left end, or from its top end for the left and right walls.

```json
{
  "name": "Example bedroom",
  "size": { "width": 340, "length": 350, "height": 285 },
  "door": { "wall": "bottom", "from": 8, "to": 90, "hinge": "from" },
  "windows": [{ "wall": "right", "from": 20, "to": 170, "sill": 90, "head": 210, "curtains": true }],
  "socket": { "wall": "bottom", "at": 120 },
  "fan": { "model": "panasonic-f-m14jhvbwh", "x": 170, "z": 180, "bladeHeight": 245 }
}
```

| Field | Required | Meaning |
| --- | --- | --- |
| `size` | yes | Inside width (x), length (z) and ceiling height. 180 to 700 for the floor, 210 to 400 for the height. |
| `door` | yes | The opening along its wall. `hinge` is the end it is hinged at: `from` or `to`. It opens into the room. |
| `windows` | no | A list of up to 8. `sill` and `head` are the heights of the bottom and top edges, 90 and 210 if left out. Drawn-back curtains block some air and sun. Something above the window outside, such as a roof, a balcony or an upper floor, keeps a high sun out: `roof` is how far it sticks out, and `roofHeight` how high its edge is above your floor, the same as `head` if left out. |
| `socket` | no | The desk is asked to stand within 60 cm of it. |
| `fan.x`, `fan.z` | yes | Middle of the fan. |
| `fan.bladeHeight` | yes | Floor to blades. |
| `fan.model` | this or `fan.sweep` | A key from `public/data/fans.json`. The fields below override its numbers. |
| `fan.sweep` | this or `fan.model` | Blade size from tip to tip, in cm. |
| `fan.airDelivery`, `fan.airVelocity` | no | On High, in m³/min and m/min. Without an air delivery, one that is usual for the blade size is assumed, and the page says that it is a guess. |
| `fan.blades` | no | How many blades to draw. 5 by default. |
| `sun` | no | Which way the room faces and where it is, for the sunlight view. See below. |
| `lamps` | no | `[x, z]` of each ceiling lamp. Four evenly spaced ones by default. |
| `colors` | no | `{ "accentWall": "top", "accent": "#B8664A", "walls": "#D9C4A5" }` |
| `furniture` | no | Furniture that only you have. See below. |
| `goals` | no | Your own choices for **Find the best layout for**, written like the ones in `src/priorities.js`. One with the same id replaces the general one. |
| `models` | no | A `.glb` file with 3D models for your own furniture, such as `rooms/local/my-room.glb`. |
| `layouts` | no | Your own ready-made layouts by id. They are listed first, before the general ones in `public/data/layout-options.json`. One with the same id replaces the general one. |

`sun` is `{ "wall": "right", "bearing": 270, "lat": 51.5, "lon": -0.1, "timeZone": "Europe/London" }`. `bearing` is the compass direction you look in when you stand inside and face that wall: 0 is north, 90 is east. `lat` and `lon` are degrees, south and west are negative, and one decimal is plenty. `timeZone` gives clock times, and without it they follow the sun. Leave `sun` out of a room file you share, because it says roughly where you live.

A layout is a list of pieces, or `{ "name": "Guests", "pieces": [...] }` to choose what its button says. For each piece:

- `id` is its kind, from `public/data/furniture.json` or from `furniture` in this file. Use the same one again for a second wardrobe.
- `x` and `z` are the middle of the piece. `rot` is the number of quarter turns counter-clockwise, seen from above.
- `w`, `d` and `h` override the size in the catalogue, and `name` what it is called.

```json
{
  "guests": {
    "name": "Guests",
    "pieces": [
      { "id": "plain-bed", "x": 102.5, "z": 166, "rot": 3 },
      { "id": "bookcase", "x": 14, "z": 40, "rot": 0, "h": 120, "name": "Low bookcase" }
    ]
  }
}
```

## Furniture that only you have

A name and a size are enough. The piece then stops the air like a solid box of that size.

```json
{ "furniture": { "cat-tree": { "name": "Cat tree", "size": { "w": 60, "d": 50, "h": 170 } } } }
```

Give it an id that isn't in `public/data/furniture.json`, and use that id in your layouts. For rules, boxes that only slow the air, or a spot where someone sits, use the fields in [FURNITURE.md](FURNITURE.md).

## Checks

The checks live in `validateRoom()` in `src/room.js`. Not supported yet: rooms that aren't rectangles, sloped ceilings, sliding doors, doors that open outwards, and more than one fan.
