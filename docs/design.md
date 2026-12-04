# Personal website: design

Status: built, first version (2026-12-04). Run `npm run dev`; `npm run build` makes `dist/` (`BASE=/repo/ npm run build` for a GitHub Pages project URL).

## Idea

The whole site sits inside the ASCII solar system from the desktop live background (`~/.local/share/sway-livebg/solar.c`),
rewritten in JavaScript. The home page is the whole system. Each menu page flies the camera to its own body and slides in a
text panel. "Free roam" hides the panel and hands over the controls.

| Route | Body | Content |
|---|---|---|
| `/` | Whole system, slow orbit | Name, one-line tagline, menu, "planets shown where they really are today" |
| `/bio` | Earth | Bio (placeholder until written) |
| `/photography` | The Moon | 33 photos, grid + full-screen viewer |
| `/music` | Saturn | Track list (placeholders), braille spectrum player; rings spin while playing |
| `/projects` | Mars | GitHub repos of `balthazarschmitt` |
| `/experience` | Jupiter | Work history from the CV |
| `/contact` | Voyager 1, at its real direction past the heliopause | "Send a transmission" form, not wired up yet |

## Engine (JS rewrite of solar.c)

- `src/engine/`: plain ES modules, no framework.
  - `orbits.js`: JPL Keplerian elements, Kepler solve, real positions for today, planet poles and IAU rotation.
  - `bodies.js`: planets, Ceres, Pluto/Charon, the 17 moons, the belt/Trojans/Hildas, Halley + random comets, Saturn's rings.
  - `stars.js`: Yale Bright Star Catalogue (from `stars.dat`, ~100 KB), Milky Way haze.
  - `raster.js`: the per-cell sampler from solar.c (spheres with textures, night side at 40 %, city lights, rings, sun),
    writing into a glyph grid (char index, colour, depth) the same as `so_put`.
  - `render-gl.js`: draws the grid with WebGL. The glyphs (JetBrains Mono) are drawn once into an atlas texture, the grid
    is uploaded as a small texture each frame, and one shader draws every cell. This keeps ~25 k cells at 30 fps on a
    phone, where calling `fillText` per cell would not.
  - `camera.js`: zoom, azimuth/elevation, follow target, eased glides between targets, angle lock, orbit mode.
  - `flat-earth.js`: the F-key easter egg.
- Textures: the 32 MB of raw `.rgb` maps become WebP at 1024×512 (~2–3 MB total), loaded after first paint, nearest
  planets first. Until a map arrives the body uses its plain colour, like solar.c without a texture file.
- Voyager 1: new body, drawn as a small ASCII probe, placed from its real heading and distance (~170 AU). Camera
  distance is squeezed like the planet orbits so the trip out is a few seconds.
- Pauses when the tab is hidden; 30 fps cap; cell size grows on small screens so the cell count stays sane.
- `prefers-reduced-motion`: cuts instead of glides, no idle drift.
- Light mode follows the system setting and uses the solarmono/cream look.

## Page shell

- Each route is a real HTML file, built ahead of time with its content inside it. That works on GitHub Pages and any
  plain host with no rewrite rules, and gives screen readers, search engines and no-JS visitors the full text. The canvas
  is decoration (`aria-hidden`).
- With JS, links are intercepted: the URL changes, the camera glides, the panel swaps. Back/forward work.
- Panel: JetBrains Mono, lowercase, translucent blurred panel, tty-braille style like the Super+P panel. On a wide screen
  it sits on the right and the body is parked left of centre; on a phone it is a bottom sheet with the body in the top
  half.
- Content lives in `content/` (Markdown + small JSON files) so it can be edited without touching code.

## Controls

| Action | Mouse / keyboard | Touch |
|---|---|---|
| Turn / tilt | drag | one-finger drag |
| Zoom | pinch, wheel | pinch |
| Twist | – | two-finger twist |
| Focus a body | click | tap |
| Time speed | `-` / `+` | on-screen `−` / `+` |
| Orbit mode | `~` | on-screen button |
| Back to today | click the date | tap the date |
| Shadows | `S` | – |
| Flat earth | `F` | long-press Earth |
| Leave roam | `Esc` | on-screen button |

In free roam a small status line shows what's in focus and the date, like the desktop version. Touch buttons only
appear on touch devices.

## Pages

- **Photography:** a build script takes the photos you pick from `~/Pictures/Photos/Export`, makes WebP at 800 px and
  2000 px wide (WebP only), and **removes all EXIF/GPS data**. Grid in the panel; tap opens a full-screen
  viewer (swipe/arrow keys, Esc to close).
- **Music:** placeholder track list. The player draws a braille spectrum from the audio with Web Audio. Note for
  later: Spotify/SoundCloud/Bandcamp embeds don't let the page read their audio, so the live spectrum only works with
  audio files hosted on the site. With an embed the spectrum would be decorative. Decide when the music is ready.
- **Projects:** the build script fetches public repos from the GitHub API (at build time, so visitors never hit rate
  limits). `content/projects.json` picks which repos to show, their order, and optional extra notes.
- **Experience:** taken from the CV (Oct 2026) into `content/experience.json`. No phone, email or GPA, and no CV download (the PDF has the email).
- **Contact:** the form (name, email, message) styled as a transmission to the probe. The send button says the
  transmitter is offline. No email address anywhere on the site. Later: Formspree/Web3Forms, or a PHP script if your
  dad's host has PHP.

## Tooling

- Vite (dev server + build) on the installed Node 20.19; `sharp` for images. Both come from npm.
- Output: one static `dist/` folder that works on GitHub Pages or any web host.
- Checking: headless Helium (`helium --headless=new`) screenshots at desktop and phone sizes, plus scripted clicks/taps.

## Build order

1. Scaffold, WebGL glyph renderer, orbits + planets + sun + stars: the home view renders.
2. Textures, moons, rings, belt, comets, Voyager: parity with the desktop version.
3. Camera glides, routing, panel, touch and keyboard controls, free roam.
4. Pages: photos pipeline, projects, experience, music player, contact.
5. Phone performance, light mode, reduced motion, flat earth, accessibility pass, screenshots on both sizes.

## How it ended up (differences from the plan above)

- The engine is one module, `site/src/engine/solar.js` (plus `util.js`, `render-gl.js`, `stage.js`), kept close to solar.c's
  structure rather than split into files, so the two can be compared side by side.
- Page views use a flatter camera (`persp`) and hide any unrelated planet that would loom large over the page's body
  (`solo`); the Sun's corona haze fades out when zoomed into a planet. Free roam goes back to the desktop camera.
- Pages are generated by `scripts/build-pages.mjs` from `content/`; `--github` refreshes the repo cache.
- Dev checks: `scripts/dev/shot.mjs`, `flow.mjs` (puppeteer-core + Helium), `engine-bench.mjs`.

## Open

- Bio text (placeholder in `content/bio.md`).
- Tagline on the home page (draft in `content/site.json`).
- Music files or embeds; with files in `public/` and a `src` in `content/music.json`, the player and spectrum work.
- Hosting, domain, contact backend: later.
