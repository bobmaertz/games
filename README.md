# games

Small, calm browser games for a preschooler. Each game is **one self-contained HTML file** with no runtime dependencies, no build step, and nothing loaded from other sites. Open the file, or serve the folder, and it works.

| Game | What it does |
| --- | --- |
| [`jelly-puzzles/`](jelly-puzzles/) | Squishy jello-block picture puzzles. Pieces wobble while dragged, snap firm into the right slot, and jiggle and stay loose in the wrong one. 6, 12 or 20 pieces; four original pictures drawn in code. |
| [`letter-trace/`](letter-trace/) | A–Z tracing, uppercase and lowercase, built for an iPad and Apple Pencil. Numbered start dots, direction arrows and a slow demo dot guide each stroke; only tracing inside the lane counts. Each letter has a picture word ("A is for Apple") and simple sight words, spoken aloud. |
| [`worksheets/`](worksheets/) | Practice worksheets for every letter (A–Z) and number (0–20), colored in with a marker on the iPad. Each page has a big bubble letter or number to trace (numbered start dots and arrows), find-and-circle, color-the-bubbles, trace-and-write rows, the word in bubble letters, and a draw box (letters) or ten-frames to count (numbers). Ten marker colors plus rainbow, eraser, undo. Gold stars fill in as each part is done; **Picture** saves the finished sheet as a PNG (Share → Save Image on iPad). Ink is kept per page. |

## Play

```sh
npm run serve        # http://127.0.0.1:4173/
```

Or open any `*/index.html` directly. On the home network, play at **https://games.bou1der.net/** (each game at `/<game>/`) and add it to the iPad's Home Screen.

## Deploy

Push to `main` and it ships. `.gitea/workflows/deploy.yml` builds one image (`Dockerfile`: pinned `nginx-unprivileged` plus every game folder, config in `deploy/nginx.conf`), pushes `gitea.bou1der.net/bob/games:<short sha>`, and commits that tag to home-ops (`kubernetes/orion/manifests/default/games/kustomization.yaml`). ArgoCD rolls it out within about 3 minutes. LAN only.

- **Rollback:** set `newTag` in that home-ops file back to an earlier short SHA.
- **New game:** a new `<game>/index.html` folder is picked up automatically; `.dockerignore` lists what is *not* served.
- **Check the image locally:** `docker build -t games . && docker run --rm -p 127.0.0.1:4173:8080 games`, then `npm test` runs the suite against it (Playwright reuses a server already on :4173).
- The site sends a strict CSP, so anything loaded from another site is blocked, and `npm test` fails on it.

## Test

The regression suite drives each game in a real browser with [Playwright](https://playwright.dev), the repo's only dependency (dev-only, pinned to an exact version with a lockfile).

```sh
npm ci
npx playwright install --with-deps chromium webkit
npm test                 # desktop Chromium + iPad Safari (WebKit)
npm run test:ipad        # just the iPad project
```

Every test also fails if the page logs a script error.

**Jelly Puzzles** covers: each level's piece count, snapping on the right slot (and near it), staying loose on a wrong slot or off the board, locked pieces staying put, solving 6- and 20-piece puzzles end to end, the win screen and next picture, restart, saved settings, rotation, and phone layout.

**Worksheets** covers: letter and number layouts, marker color, undo / eraser / clear, find-and-circle (and that decoys don't count, and I / l never decoy each other), color-the-bubbles, ten-frame counting, a whole page earning all six stars and the 2800×2000 picture, ink kept per page across reloads, navigation and the page picker, stylus palm rejection, and portrait layout.

**Letter Tracing** covers: tracing all 52 letters end to end (and that every stroke stays on the ruled lines), off-center tolerance, scribbles outside the lane not counting, stroke order, backwards strokes, resuming a half-traced stroke, tap-dots on i and j, A → a → B navigation, the word card (including X / Fox), sight words, "Again", stylus palm rejection, saved progress, and iPad portrait layout.

## Repo layout

```
<game>/index.html          one file per game
Dockerfile, deploy/        the site image and its nginx config
.gitea/workflows/          build, push and deploy on push to main
tests/<game>.spec.js       its regression tests
tests/fixtures.js          shared setup (fail on page errors)
scripts/serve.js           static server, Node standard library only
playwright.config.js
```

## Adding a game

1. Put it in `<name>/index.html`: plain HTML, CSS and JavaScript, no libraries, no outside URLs (system fonts, inline SVG/canvas art, Web Audio for sound).
2. Add `data-*` attributes or `aria-label`s on anything a test needs to find.
3. Wrap `setPointerCapture` and any `localStorage` / `speechSynthesis` calls in `try/catch` so the game never breaks where they're unavailable.
4. Add `tests/<name>.spec.js` and a link in the root `index.html`.

## Dependency policy

Runtime: none. Dev: `@playwright/test` only, pinned exactly, updated deliberately (pick a release at least two weeks old, then `npm ci && npm test`). CI actions are pinned to commit SHAs.
