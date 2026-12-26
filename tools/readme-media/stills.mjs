// Takes the README's still pictures from the running product (ADR-0110): one per product for the table at its
// top, what a grid can show, the kinds of chart, and one pivot under each design system.
//
//   node stills.mjs --base http://localhost:5310/ [--only product-sheet,chart-kinds] [--write]
//
// The Docs Site must already be running (see README.md).
// Each still in stills/ opens a page of the site, waits until it is ready, may make the state it shows with a
// user's gestures, and is taken as the page stands, at twice the pixels. A still of several `panels` is taken a
// panel at a time and laid out side by side under their labels. --write puts the PNGs into docs/readme/, which
// the README reads; without it they stay in out/.

import { chromium } from 'playwright';
import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, arg, i, all) => {
  if (arg.startsWith('--')) pairs.push([arg.slice(2), all[i + 1]?.startsWith('--') || all[i + 1] === undefined ? true : all[i + 1]]);
  return pairs;
}, []));

const base = String(args.base ?? 'http://localhost:5310/').replace(/\/?$/, '/');
const only = args.only ? String(args.only).split(',') : null;
const out = join(here, 'out');
mkdirSync(out, { recursive: true });

const stills = [];
for (const file of readdirSync(join(here, 'stills')).filter(f => f.endsWith('.mjs')).sort()) {
  const still = (await import(join(here, 'stills', file))).default;
  if (!only || only.includes(still.name)) stills.push(still);
}
if (stills.length === 0) throw new Error('No still matches --only.');

const browser = await chromium.launch({
  // A container's bundled Chromium when there is one; otherwise Playwright's own.
  executablePath: process.env.CHROMIUM_PATH || undefined,
});

/**
 * One page as it stands: `size` of it from the top left of `from`, `margin` around that corner, or the whole of `frame`.
 * `scale` is the pixels to a CSS pixel; a small `size` at a larger scale reads better where the README shows it small.
 */
async function take({ path, viewport, scale = 2, ready, run, from, margin = 16, size, frame }, name) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale, colorScheme: 'light' });
  const page = await context.newPage();
  const problems = [];
  // A failed load is judged by its response, which names it: a deep link of the site is answered by
  // 404.html with a 404 status, which is the site working, not a problem.
  page.on('console', m => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) problems.push(m.text()); });
  page.on('response', r => { if (r.status() >= 400 && !r.request().isNavigationRequest()) problems.push(`${r.status()} ${r.url()}`); });
  page.on('pageerror', e => problems.push(e.message));

  await page.goto(`${base}${path}`);
  await ready(page);
  await run?.(page);
  await page.evaluate(() => document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))));

  let picture;
  if (frame) picture = await page.locator(frame).screenshot();
  else {
    const at = from(page);
    await at.evaluate(e => { e.scrollIntoView({ block: 'center' }); });
    const box = await at.boundingBox();
    if (box === null) throw new Error(`${name}: what it starts from is not on the page`);
    // Slid left where the page is no wider than the picture, so a page as wide as it is taken whole.
    const clip = { x: Math.min(Math.max(0, box.x - margin), viewport.width - size.width), y: Math.max(0, box.y - margin), ...size };
    if (clip.x < 0 || clip.y + clip.height > viewport.height) throw new Error(`${name}: ${size.width} by ${size.height} from there runs out of the viewport`);
    picture = await page.screenshot({ clip });
  }
  await context.close();
  if (problems.length > 0) throw new Error(`${name}: the page reported problems, so its picture is not used:\n${problems.join('\n')}`);
  return picture;
}

/** The panels side by side, two to a row, each under its label. */
async function layOut(panels, { width, height }) {
  const context = await browser.newContext({ viewport: { width: width * 2 + 60, height: 200 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const cells = panels.map(({ label, picture }) =>
    `<figure><figcaption>${label}</figcaption><img src="data:image/png;base64,${picture.toString('base64')}" width="${width}" height="${height}"></figure>`);
  await page.setContent(`<style>
    body { margin: 0; background: #fff; }
    main { display: grid; grid-template-columns: ${width}px ${width}px; gap: 24px 20px; padding: 20px; }
    figure { margin: 0; }
    figcaption { font: 600 15px/24px Roboto, Helvetica, Arial, sans-serif; color: #1c2024; margin-bottom: 6px; }
    img { display: block; border: 1px solid #d9dce1; border-radius: 6px; box-sizing: border-box; }
  </style><main>${cells.join('')}</main>`);
  const picture = await page.locator('main').screenshot();
  await context.close();
  return picture;
}

for (const still of stills) {
  let picture;
  if (still.panels) {
    const taken = await Promise.all(still.panels.map(async panel => ({ label: panel.label, picture: await take(panel, `${still.name}, ${panel.label}`) })));
    picture = await layOut(taken, still.panel);
  } else picture = await take(still, still.name);
  const file = join(out, `${still.name}.png`);
  writeFileSync(file, picture);
  console.log(`${still.name}: ${Math.round(picture.length / 1024)} KB -> ${file}`);
  if (args.write) {
    const target = join(here, '..', '..', 'docs', 'readme', `${still.name}.png`);
    copyFileSync(file, target);
    console.log(`  written to ${target}`);
  }
}

await browser.close();
