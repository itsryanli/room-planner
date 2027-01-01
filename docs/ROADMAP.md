# Roadmap

Rough order. Each item is meant to be small enough for one branch.

## 1. Photos of the real room

The idea: take four photos, one from each corner, at chest height with the phone's 0.5x lens. Mark a few corners in each, and the planner works out where the camera stood. Then it can show the new layout from exactly the same place, as a before and after slider.

This worked in the version this project grew out of, but as a Python script with points typed in by hand. Now photos can be added and marked on the page, and each one then has its camera in `photo.found` (`src/photopanel.js`). What is missing is the last step, so they don't do anything yet.

1. **Show it.** Add the views of the photos to the planner's camera and put a before and after slider on top. Only offer photos that fit.
2. **Try real photos.** So far only made-up ones were tried, and no iPhone. They should fit within about 3 px on a 2016 px wide image (the old script averaged 1.3 px). Wide lenses bend straight lines near the edges. The old photos had this corrected by the phone. If others don't, add one distortion number (k1) to the solve.

## 2. A better setup form

- Doors that open outwards or slide.
- The height of the door (`door.head`) and where the lamps are. Only what was measured can be marked in a photo, and these are good spots.
- Move the fan to the middle when the room size changes, unless it was set by hand.

## 3. More fans

Two brands are listed, and `generic-48` is a placeholder. Any other fan works by its blade size, with an airflow guessed by `typicalAir()`. Most fans sold in the US in sizes up to 52 inch move less than that, so a brand from there would help most. Air delivery and air velocity are usually in the maker's data sheet. Low and Medium speeds would help too: scale the airflow by the speed.

## 4. Tight layouts

A small room with nine pieces often starts with one thing that doesn't fit. In a test, 10 of 15 starting layouts were clean in the example room and 6 of 15 in a wider, shorter one. With eight pieces it was 14 or 15 out of 15. More tries help, but they block the page, so move the search into the worker first.

## 5. Views from the original

- **Light levels** at the desk and the pillow from the ceiling lamps.
- **Shadows** from buildings and trees in the sunlight view, and a say for the sun in "Find the best layout".
- **Colour schemes.** `SCHEMES` in `src/room.js` and `setColors()` in the 3D view exist, but nothing in the page uses them yet.
- **Walk through** at eye height.
- **Open windows and doors** in the airflow.

## 6. Housekeeping

- Browser tests with Playwright: drag a piece, tap a spot, save a room.
- TypeScript, starting with the layout, room and catalogue shapes.
- Load the 3D view after the panel, because three.js is most of the download.
