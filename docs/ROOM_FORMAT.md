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
| `windows` | no | A list. `sill` and `head` are the heights of the bottom and top edges. Drawn-back curtains block some air. |
| `socket` | no | The desk is asked to stand within 60 cm of it. |
| `fan.x`, `fan.z` | yes | Middle of the fan. |
| `fan.bladeHeight` | yes | Floor to blades. |
| `fan.model` | see below | A key from `public/data/fans.json`. |
| `fan.sweep`, `fan.airDelivery`, `fan.airVelocity` | see below | Blade span in cm, m³/min and m/min. These override the model. Without a model, the first two are required. |
| `lamps` | no | `[x, z]` of each ceiling lamp. Four evenly spaced ones by default. |
| `colors` | no | `{ "accentWall": "top", "accent": "#B8664A", "walls": "#D9C4A5" }` |
| `furniture` | no | Furniture that only you have. See below. |
| `goals` | no | Your own choices for **Find the best layout for**, written like the ones in `src/priorities.js`. One with the same id replaces the general one. |
| `models` | no | A `.glb` file with 3D models for your own furniture, such as `rooms/local/my-room.glb`. |
| `layouts` | no | Ready-made layouts by option id (see `public/data/layout-options.json`). Missing ones are worked out when opened. |

A layout is a list of pieces. `x` and `z` are the middle of the piece. `rot` is the number of quarter turns counter-clockwise, seen from above. `w` and `d` override the size in the catalogue.

```json
{ "gym": [{ "id": "bed", "x": 173, "z": 102.5, "rot": 0 }, { "id": "bookcase", "x": 14, "z": 148, "rot": 0, "w": 28, "d": 40 }] }
```

## Furniture that only you have

A name and a size are enough. The piece then stops the air like a solid box of that size.

```json
{ "furniture": { "cat-tree": { "name": "Cat tree", "size": { "w": 60, "d": 50, "h": 170 } } } }
```

Give it an id that isn't in `public/data/furniture.json`, and use that id in your layouts. For rules, boxes that only slow the air, or a spot where someone sits, use the fields in [FURNITURE.md](FURNITURE.md).

## Checks

The checks live in `validateRoom()` in `src/room.js`. Not supported yet: rooms that aren't rectangles, sloped ceilings, sliding doors, doors that open outwards, and more than one fan.
