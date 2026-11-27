# Station Kestrel: 3D space station walkthrough

A first-person walkthrough of a huge, maze-like space station that runs in the browser. It's built with Three.js (vendored in `vendor/`). There are no image or sound downloads: every texture is drawn on a canvas and every sound is synthesized with the Web Audio API.

**Controls:** ↑/W forward · ↓/S back · ←/→ turn · A/D strafe · Shift run · click for mouse look (Esc releases) · Tab/N map of explored areas (off by default) · E/Q ride a lift up/down · M mute · H hide hints.

* 3 decks, each a deterministic 49×49-tile maze (147 m square) with about 30 rooms, loops, dead ends and sliding doors.
* Lifts: cyan LIFT signs over lift doorways, a glowing light beam over each lift pad, cyan wayfinding signs at about 1 in 4 junctions, and cyan L markers on the map.
* Rooms: computer labs and data centres, crew quarters, supply rooms, engineering bay, mess hall, medical bay, lifts, and the Captain's Bridge on Deck 3.
* Viewing windows on the outer hull and around interior light wells look out on stars, nebulae, a ringed gas giant, a blue planet with a moon, a red planet, and drifting ships.
* Flickering and broken fluorescent tubes, amber lamps, rotating red warning beacons, and damaged panels that throw sparks.
* Sound: ship hum, footsteps, door whooshes, positional spark crackle, console beeps and alarm chirps.

Run locally: `python3 -m http.server` then open http://localhost:8000/.
