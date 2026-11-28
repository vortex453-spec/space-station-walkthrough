# Station Kestrel — Adboard Racer ads (PREVIEW build)

Preview-only copy of the walkthrough. The live site at the repo root is unchanged.

URL: `preview/?ref=NNNNN[&feed=<url>][&proxy=0]`

* `ref` — board code (digits). Default feed: `https://adboardracer.com/api/ship-ads?ref=NNNNN`. With no `ref` and no `feed`, nothing is fetched and no ads are shown.
* `feed` — optional override (http/https only), for testing.
* `proxy=0` — don't use the wsrv.nl CORS image fallback (see below).
* Fetched once on load, then every ~60–75 s (skipped while the tab is hidden). Failures keep whatever was already showing; no feed / bad JSON / nulls just means no ads.

## Where things are
* 5 banner slots (468x60), same slots on every deck, 10 sites per deck: lifts A–D, plus bridge (deck 3) / docking bay (deck 1) / main reactor (deck 2), reactor chamber, three computer rooms, cryo bay (or mess hall on deck 2).
  Slot 1: hero room + Lift D · slot 2: reactor/mess + Navigation Computers · slot 3: Lift A + Cryo · slot 4: Lift B + Computer Lab · slot 5: Lift C + Data Center.
* `flashing[]` text ads: up to 7 glowing corridor panels per deck, spread over the deck and clear of the posters; ads are dealt round-robin (offset per deck).
* Clicks (centre-ray when mouse-locked, tap on mobile) open the banner `link` / panel `url` in a new tab (`noopener`). Corridor posters open the board (`ref.share_url`, else `https://adboardracer.com/NNNNN`, else the home page).
* `mode:'frame'` slots are not rendered (a slot is used only if it also has a plain `img`).
* Images are loaded with CORS (`crossOrigin=anonymous`). If the host sends no CORS header the image is retried through `https://wsrv.nl` (a public image proxy); if that fails the slot is skipped. Animated GIFs are decoded with WebCodecs `ImageDecoder` and animate on the wall when you are within ~16 m.
