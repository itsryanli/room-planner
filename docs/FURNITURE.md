# Furniture

Each entry in `public/data/furniture.json` describes one piece at `rot: 0`, with its own middle at (0, 0). Lengths are in cm. A box is `[x0, x1, y0, y1, z0, z1]`, where y is the height above the floor.

| Field | Meaning |
| --- | --- |
| `name` | Shown on screen. Used in sentences as "The wardrobe". |
| `size` | `w` along x, `d` along z, `h` high. The footprint is `w` × `d`. |
| `solid` | Boxes that stop air. |
| `porous` | Boxes that slow air, such as slats or open shelves. A seventh number sets how strongly, from 0 to 1. |
| `probes` | Where a person sits or lies, by key. Each has a `label`, a `box` to measure the air in, and an optional `estimate` `[a, b]` for the instant guess. Add the key to `src/priorities.js` too. |
| `checks` | Rules, see below. |
| `back` | The side that has to stand against a wall: `x-`, `x+`, `z-` or `z+`. |
| `occupies` | Extra floor that belongs to the piece, such as the desk's chair. |
| `required` | Can't be taken out. |
| `anchored` | The search leaves it where it is. |
| `movable` | Easy to move aside, so doors and drawers may be blocked by it (the bench). |
| `tall` | Shouldn't stand in front of a window. |
| `drill` | Has to be fixed to the wall. |
| `resizable` | `false` hides the size boxes. Leave it off otherwise. |
| `slide` | A part that slides out, such as the guest trundle. |
| `hint`, `note` | Text shown when the piece is selected, or whenever it is in the room. |

## Checks

Each check has a `key`, a `weight` (how much the search dislikes breaking it), and the sentences `ok` and `bad`. It needs at least one of these:

| Field | Passes when |
| --- | --- |
| `zones` | The floor beside the piece is usable. Each zone has a `side`, a `depth`, and optionally `from` and `to` along that side. `need` is `any` or `all`. `clear: true` means no furniture in it. `reach: true` means you can walk to it from the door. `pastMovable: true` ignores movable pieces. |
| `reachAround` | You can walk to within this many cm of the piece. |
| `fanClearance` | The piece is at least this many cm from the fan's blades, seen from above. |
| `nearSocket` | The piece is within this many cm of the wall socket. |

## 3D models

`public/models/furniture.glb` has one node per furniture id, in metres, standing on the floor with its middle at the origin. `furniture-light.webp` is its baked light on the second UV set, and `furniture-shadows.webp` holds the floor shadows. A piece without a node is drawn from its boxes, so you can add furniture without any 3D work.
