# Roadmap

Rough order. Each item is meant to be small enough for one branch.

## 1. Photos of the real room

The idea: take four photos, one from each corner, at chest height with the phone's 0.5x lens. Tap a few known points in each, and the planner works out where the camera stood. Then it can show the new layout from exactly the same place, as a before and after slider.

This worked in the version this project grew out of, but as a Python script with points typed in by hand. It has to become a screen.

1. **Load photos.** Keep them on the device: downscale to about 2000 px wide and store them in IndexedDB. Never upload them. Read the lens's 35 mm focal length from EXIF as a starting guess, then drop the EXIF, because it can hold the location.
2. **Mark points.** Offer the points that `room.json` already gives: ceiling corners, door frame corners, window corners, lamps and the fan's hub. Also allow edges, by tapping two spots along a line where walls meet, because corners are often hidden behind furniture. A magnifier under the finger matters on a phone.
3. **Solve.** Six numbers per photo (position and three angles), plus one focal length for all four. Use Levenberg-Marquardt with a soft loss, so one bad tap doesn't ruin the rest. Start each camera in its corner, 140 cm up, looking at the opposite corner. The camera looks along -z, and the angles are applied in the order yaw, pitch, roll.
4. **Show it.** Add the four views to the planner's camera and put a before and after slider on top.

Done when:

- made-up cameras with 1 px of noise come back within 2 cm and 0.5° (a unit test)
- real photos fit within about 3 px on a 2016 px wide image (the old script averaged 1.3 px)
- a wrong tap is pointed out by name, not just by a bad fit

Wide lenses bend straight lines near the edges. The old photos had this corrected by the phone. If others don't, add one distortion number (k1) to the solve.

## 2. A better setup form

- Draw the plan next to the form while typing, so a door on the wrong wall is obvious.
- More than one window, and doors that open outwards or slide.
- Move the fan to the middle when the room size changes, unless it was set by hand.
- Add your own furniture with just a name and a size.

## 3. More fans

Only a few are listed, and `generic-48` is a placeholder. Air delivery and air velocity are usually in the maker's data sheet. Low and Medium speeds would help too: scale the airflow by the speed.

## 4. Tight layouts

"Gym + sim rig" in a small room usually starts with one thing that doesn't fit. In a test, 3 of 15 starting layouts were clean in the example room and none in a wider, shorter one. The other options were clean 12 to 15 times out of 15. More tries help, but they block the page, so move the search into the worker first.

## 5. Views from the original

- **Light levels** at the desk, pillow and bench from the ceiling lamps.
- **Sunlight** through the window by month and hour, given a compass direction for one wall.
- **Colour schemes.** `SCHEMES` in `src/room.js` and `setColors()` in the 3D view exist, but nothing in the page uses them yet.
- **Walk through** at eye height.
- **Open windows and doors** in the airflow.

## 6. Housekeeping

- Browser tests with Playwright: drag a piece, tap a spot, save a room.
- TypeScript, starting with the layout, room and catalogue shapes.
- Load the 3D view after the panel, because three.js is most of the download.
