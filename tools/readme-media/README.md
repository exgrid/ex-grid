# README media

Everything the README shows is taken from the running product by a script, and none of it is ever edited by
hand
([ADR-0110](../../docs/adr/0110-the-docs-site-is-a-webassembly-app-on-github-pages-and-its-examples-show-the-code-they-run.md)).
When the UI changes, take it again.

| Script | What it takes | From | Written to |
|---|---|---|---|
| `record.mjs` | The README's animations, one per scene in `scenes/` | The Docs Site's Showcases, and the replay of `samples/ExBoard.Chat` | `docs/readme/` |
| `stills.mjs` | The README's pictures, one per still in `stills/` | The Docs Site's Examples, and a page made for the kinds of chart | `docs/readme/` |
| `figures.mjs` | The figures that number a product's parts, one per file in `figures/` | Pages of the Docs Site made for them | The Docs Site |
| `logo.mjs` | The family's mark as PNGs | `logo.svg` | The Docs Site and `docs/readme/` |

A page that logs an error gives no picture: the script stops and says what the page said.

## Animations

Each scene opens one Showcase, waits until it is ready, and plays its gestures: the
same rows every time, because the Showcases' data comes from a fixed seed. The recording draws a
cursor and a badge for each key pressed. Neither touches what the page does.

The frames are the browser's own screencast, taken at two device pixels to the CSS pixel, and the animation is a WebP
1,920 pixels wide at 12 frames a second: text stays sharp on a dense screen and every colour is the page's own. A GIF
holds 256 colours and no more, and the eight animations weighed 11.6 MB as GIFs of half that width, against 5.5 MB as they are.

The page is 1280×720. A scene may say otherwise: `chromes` records it under one Chrome only, the one the README shows;
`viewport` gives it another window, for a screen that lays out side by side only when wide (the FX volatility surface
and its slice), or one that would leave half of the picture empty; `film` asks for a narrower animation, fewer frames
or less detail; and `pointer` says where the cursor stands as it begins, when the bar at the page's top will not do. A
scene that begins on an empty page calls `cover()` at the moment that is to stand before it, because the first frame
is all a reader sees where an animation does not play.

The scene `chat` records the replay of a conversation with a model
([its README](../../samples/ExBoard.Chat/README.md)). No model is asked and no key is needed: the replies and the
Boards are the recorded ones, and the page says so in the picture.

## Stills

Each still opens an Example of the site alone in its page (`example.mjs`), waits until it is ready, may make the state
it shows with a user's gestures, and is cut to its own `size`. One with `panels` takes several pages and lays them out
under their labels. `chart-kinds` is taken of the page `/figure/chart-kinds`
(`dotnet/samples/ExGrid.Docs/Figures/ChartKinds.razor`), which draws one chart of each kind from the data of the site's
Examples. **A kind of chart added to ExChart is added to that page**, or takes another's place on it.

## Figures

Each figure in `figures/` opens a page made for it under `dotnet/samples/ExGrid.Docs/Figures`, waits until
it is ready, and numbers the parts it lists: a ring around each part, and its number beside it with
a line to the ring. A figure may first make the state it numbers with a user's gestures, as a scene
does: a Selection, a row marked, a Formula opened with F2. Only the frame's margin moves, to make
room for the numbers. A figure is refused when its page logs an error, when a part is not on the
page exactly once, when an element it shows whole would scroll, and when two numbers would stand
on each other's lines. The PNG is taken at twice the pixels.

The names the numbers stand for, each part's term in `CONTEXT.md` and a note on it, are never drawn
into the picture: they are written beside it as text, so they read at any width a page
shows the picture at, and can be copied. `--write` writes them from the figures' definitions with
the PNGs, into the Docs Site's `Figures/DrawnFigures.g.cs`, which its `DocsFigure` component shows
under the picture. `--names` writes the names alone: a note reworded needs no new picture, a part
added or moved does.

| Figure | Page | Shown on |
|---|---|---|
| `grid-anatomy` | `/figure/grid-anatomy` | ExGrid's Overview |
| `sheet-anatomy` | `/figure/sheet-anatomy` | ExSheet's Overview |
| `pivot-anatomy` | `/figure/pivot-anatomy` | ExPivot's Overview |
| `chart-anatomy` | `/figure/chart-anatomy` | ExChart's Overview |
| `chart-dock-anatomy` | `/figure/chart-dock-anatomy` | ExChart's Overview |

## Run it

You need Node.js, ffmpeg (with libwebp), and the .NET SDK (or Nix).

**Record the Release build, never `dotnet run`.** `dotnet run` serves a Debug build, whose
WebAssembly runs several times slower than the build GitHub Pages serves: the blotter scene took 65
seconds under it, against 12 in Release, and an animation recorded that way shows a slower product than a
reader gets. Publish the site as `docs.yml` does and serve the files with `serve.mjs`, which serves
them as Pages does. Leave out `docs.yml`'s `DocsRef`: a local build carries no banner above the
Showcases and the figure pages, where a site published from a branch carries one (ADR-0110), so the
pictures show the product alone.

```sh
# 1. Publish the Docs Site as docs.yml does, and serve it (from this folder)
nix develop ../..#browser -c bash -c 'cd ../../dotnet && dotnet publish samples/ExGrid.Docs/ExGrid.Docs.csproj -c Release -o ../tools/readme-media/site'
node serve.mjs site/wwwroot 5310

# 2. Serve the chat's replay, for its scene alone (from the root)
npm ci && npm run replay -w samples/ExBoard.Chat         # http://localhost:5320/

# 3. Take them (from this folder; the npm workspace installs its dependencies at the root)
(cd ../.. && npm ci)
node record.mjs --base http://localhost:5310/            # every scene, into out/
node record.mjs --only blotter                           # one scene
node record.mjs --write                                  # also copy the animations into docs/readme/
node stills.mjs --base http://localhost:5310/            # every still, into out/
node stills.mjs --only grid-tree,chart-kinds --write     # these two, into docs/readme/ as well
node figures.mjs --base http://localhost:5310/           # every figure, into out/
node figures.mjs --write                                 # also the PNGs into the Docs Site, and the names
node figures.mjs --names                                 # the names alone, from the PNGs already there
node logo.mjs                                            # the mark, logo.svg, as the Docs Site's icons and the README's
```

The family's mark is `logo.svg`. Its "Ex" is text in Roboto 700, so `logo.mjs` draws it with the font the Docs
Site serves and writes PNGs (`favicon.png` and `apple-touch-icon.png` in the site's `wwwroot`, `docs/readme/logo.png`);
it needs no running site. Change the SVG, then run it again.

Set `CHROMIUM_PATH` to use an installed Chromium instead of Playwright's own.

A figure is as large as its page's frame and the names around it.
