# Station Kestrel: 3D space station walkthrough

A first-person walkthrough of a huge, maze-like space station that runs in the browser. It's built with Three.js (vendored in `vendor/`). Textures are drawn on a canvas. Most sound is synthesized with the Web Audio API; the ship-computer announcements are short pre-recorded lines (a female voice, lightly processed to sound like a PA).

**Controls:** ↑/W forward · ↓/S back · ←/→ turn · A/D strafe · Shift run · click for mouse look (Esc releases) · Tab/N map of explored areas (off by default) · F reveal full map · E/Q ride a lift up/down · M mute · H hide hints.

* 3 decks, each a deterministic 49×49-tile maze (147 m square) with about 32 rooms, loops, dead ends and sliding doors.
* Lifts: cyan LIFT signs over lift doorways, a glowing light beam over each lift pad, cyan wayfinding signs at about 1 in 4 junctions, and cyan L markers on the map.
* A few Adboard Racer posters are stuck to corridor wall panels (2–3 per deck). Look at one and click (or tap) to open https://adboardracer.com/ in a new tab.
* Set-piece rooms: a Captain's Bridge on Deck 3 (panoramic window, command chair, holographic star map), a Docking Bay on Deck 1 with a parked fighter and a force-field bay door, a Main Reactor on Deck 2 (plus smaller chambers on the other decks), and a Cryo Bay on each deck.
* Other rooms: computer labs and data centres, crew quarters, supply rooms, engineering bays, mess hall, medical bay, and lifts.
* Map markers once a room is explored (or with the full map): L lift, D dock, B bridge, R reactor, C cryo.
* Viewing windows on the outer hull and around interior light wells look out on stars, nebulae, a ringed gas giant, a blue planet with a moon, a red planet, and drifting ships. The docking bay looks out through a force field.
* Flickering and broken fluorescent tubes, amber lamps, rotating red warning beacons, reactor arcs, and damaged panels that throw sparks.
* Sound: ship hum, footsteps, door whooshes, positional spark crackle, console beeps, alarm chirps, a reactor proximity hum, a quiet cryo heartbeat, and occasional PA announcements (chime, then voice). Mute (M) silences everything, including the PA. *Announcements* can also be turned off on the start screen.

**Mobile:** On a phone the start screen offers *Switch to mobile version* (and auto-selects it on touch devices). A left-thumb joystick walks, dragging the right side looks around, and on-screen buttons cover Map, Lift up/down, Mute and Help. The map still starts hidden. *Reveal full map* (F on a PC, or the checkbox on the start/menu screen) shows the whole current deck; that setting is remembered. A mid-range phone gets a slightly shorter draw distance, fewer lights, and lighter room effects so it stays smooth. You can always switch back to the PC controls.

Run locally: `python3 -m http.server` then open http://localhost:8000/.
