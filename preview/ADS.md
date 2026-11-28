# Station Kestrel — Adboard Racer ads (PREVIEW build)

Preview-only copy of the walkthrough. The live site at the repo root is unchanged.

URL: `preview/?ref=NNNNN[&feed=<url>]`

* `ref` — board code (digits). Default feed: `https://adboardracer.com/api/ship-ads?ref=NNNNN`.
* With no `ref` and no `feed`, the ship still fetches `https://adboardracer.com/api/ship-ads`. When that endpoint is live, a no-ref (or unknown-ref) response has `ref: null`, flashing corridor ads, and all five slots set to the admin banner. Until Darryl says go live that URL is 404; the ship loads with no ads and keeps working.
* `feed` — optional http/https override, honoured with or without `ref` (for testing the preview worker).
* Fetched once on load, then every ~60–75 s (skipped while the tab is hidden). Failures keep whatever was already showing.
* Slot images come only from `slots[].img` (and a `mode:'frame'` slot is used only when it also has a proxied `img` + `link`). `ref.banners[].img` is ignored — those are upstream URLs without CORS.
* Images are loaded with CORS (`fetch` + `crossOrigin='anonymous'`). There is no third-party image proxy. If an image fails or redirects, the feed is refetched once (the new `v=` hash cache-busts the image URL); if it still fails the slot is skipped.
* Animated GIFs are detected from the response type (the proxy URLs have no file extension), decoded with WebCodecs `ImageDecoder`, and animate on the wall when you are within ~16 m.

## Where things are
* 5 banner slots (468x60), same slots on every deck, 10 sites per deck: lifts A–D, plus bridge (deck 3) / docking bay (deck 1) / main reactor (deck 2), reactor chamber, three computer rooms, cryo bay (or mess hall on deck 2).
  Slot 1: hero room + Lift D · slot 2: reactor/mess + Navigation Computers · slot 3: Lift A + Cryo · slot 4: Lift B + Computer Lab · slot 5: Lift C + Data Center.
  Each banner is centred on a clear stretch of wall at eye level (~1.7 m), not above or behind cabinets or counters; if pods or wall screens cover every wall, the banner is raised above them. Sized to read from the doorway, keeping the 468:60 aspect. Cryo bays (preview redesign: 7x3 tiles, low reclined pods in two rows, grated aisle, holographic console at the entrance end) put the banner at eye level on the far end wall of the aisle, never behind the console.
* `flashing[]` text ads: up to 7 glowing corridor panels per deck, spread over the deck and clear of the posters; ads are dealt round-robin (offset per deck).
* Clicks (centre-ray when mouse-locked, tap on mobile) open the banner `link` / panel `url` in a new tab (`noopener`). Corridor posters open the board (`ref.share_url`, else `https://adboardracer.com/NNNNN`, else the home page).
* A "Back to Adboard Racer board NNNNN" link is shown on the start card only when `?ref=` is present.

## Test URLs
* With ref: `preview/?ref=26017&feed=https://adboard-preview.vortex453.workers.dev/api/ship-ads?ref=26017`
* No ref: `preview/?feed=https://adboard-preview.vortex453.workers.dev/api/ship-ads`
