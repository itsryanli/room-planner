# Furniture

Each entry in `public/data/furniture.json` describes one piece at `rot: 0`, with its own middle at (0, 0). Lengths are in cm. A box is `[x0, x1, y0, y1, z0, z1]`, where y is the height above the floor.

That file is for furniture many people have. Put a piece that only you have under `furniture` in your [room file](ROOM_FORMAT.md), with the same fields. There, `name` and `size` are enough. Without boxes, it counts as one solid box.

| Field | Meaning |
| --- | --- |
| `name` | Shown on screen. Used in sentences as "The wardrobe". |
| `group` | The heading it is listed under when adding furniture. |
| `size` | `w` along x, `d` along z, `h` high. The footprint is `w` × `d`. |
| `solid` | Boxes that stop air. |
| `porous` | Boxes that slow air, such as slats or open shelves. A seventh number sets how strongly, from 0 to 1. |
| `probes` | Where a person sits or lies, by key. Each has a `label`, a `box` to measure the air in, and an optional `estimate` `[a, b]` for the instant guess. It only counts towards the best layout if a goal gives its key a weight: in `src/priorities.js`, or under `goals` in a room file. |
| `checks` | Rules, see below. |
| `back` | The side that has to stand against a wall: `x-`, `x+`, `z-` or `z+`. `backName` is what to call it, such as `headboard`. |
| `occupies` | Extra floor that belongs to the piece, such as the desk's chair. |
| `anchored` | The search leaves it where it is. |
| `movable` | Easy to move aside, such as a stool, so doors and drawers may be blocked by it. |
| `tall` | Shouldn't stand in front of a window whose bottom edge is lower than the piece. |
| `drill` | Has to be fixed to the wall. |
| `fixedHeight` | `true` hides the height box, for pieces that people sit or lie on. |
| `model` | The 3D model to use, if it isn't the one named after the id. |
| `shadow` | Its cell in the picture with the floor shadows, see below. |
| `slide` | A part that slides out, such as the guest trundle. |
| `hint`, `note` | Text shown when the piece is selected, or whenever it is in the room. |

A room can hold several pieces of one kind, each with its own width, depth and height. Boxes stretch with all three. Probes and zones stretch with the width and depth only.

`bed` has a pull-out guest bed under it. `plain-bed` is the same bed without one.

## Checks

Each check has a `key`, a `weight` (how much the search dislikes breaking it), and the sentences `ok` and `bad`. It needs at least one of these:

| Field | Passes when |
| --- | --- |
| `zones` | The floor beside the piece is usable. Each zone has a `side`, a `depth`, and optionally `from` and `to` along that side. `need` is `any` or `all`. `clear: true` means no furniture in it. `reach: true` means you can walk to it from the door. `pastMovable: true` ignores movable pieces. |
| `reachAround` | You can walk to within this many cm of the piece. |
| `fanClearance` | The piece is at least this many cm from the fan's blades, seen from above. |
| `nearSocket` | The piece is within this many cm of the wall socket. |
| `nearProbe` | A probe of this kind, on any piece, is `within` this many cm. Skipped if there is none in the room. |

## 3D models

`public/models/furniture.glb` has one node per furniture id, in metres, standing on the floor with its middle at the origin. `furniture-light.webp` is its baked light on the second UV set. `furniture-shadows.webp` holds the floor shadows in 4 × 4 cells, counted from 0 along the bottom row and then upwards. A piece without a node is drawn from its boxes, so you can add furniture without any 3D work.

Models for a piece of your own go in a `.glb` file next to your room file, named under `models`. They don't need baked light.
