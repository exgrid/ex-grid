// Films the README's moving pictures from the Docs Site's Showcases (ADR-0110).
//
//   node record.mjs --base http://localhost:5310/ [--chat http://localhost:5320/] [--only blotter,sales] [--chrome builtin,mud] [--write]
//
// The site must already be running, and for the chat's scene its replay (see README.md). Each scene in scenes/ opens its
// Showcase, waits for it to be ready, and plays its gestures. The browser hands over every frame it paints, at twice the
// pixels and with the time it was painted, and ffmpeg makes them into an animated WebP. --write puts the pictures into
// docs/readme/, which the README reads; without it they stay in out/.

import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, copyFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dress } from './studio.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, arg, i, all) => {
  if (arg.startsWith('--')) pairs.push([arg.slice(2), all[i + 1]?.startsWith('--') || all[i + 1] === undefined ? true : all[i + 1]]);
  return pairs;
}, []));

const address = (given, otherwise) => String(given ?? otherwise).replace(/\/?$/, '/');
const sites = { docs: address(args.base, 'http://localhost:5310/'), chat: address(args.chat, 'http://localhost:5320/') };
const only = args.only ? String(args.only).split(',') : null;
const chromes = String(args.chrome ?? 'builtin,mud').split(',');
const out = join(here, 'out');
mkdirSync(out, { recursive: true });

/** Two device pixels to each of the page's: the picture is shown at about half its width, on a screen that has both. */
const scale = 2;

/** How long the cover stands before the story, in seconds. */
const coverSeconds = 1.6;

/** Makes the page's own area `width` by `height`: some Chromiums count the browser's bars into a window's size. */
async function fitWindow(page, session, { width, height }) {
  const inside = () => page.evaluate(() => ({ width: innerWidth, height: innerHeight, scale: devicePixelRatio }));
  const before = await inside();
  const { windowId, bounds } = await session.send('Browser.getWindowForTarget');
  await session.send('Browser.setWindowBounds', {
    windowId, bounds: { width: bounds.width + width - before.width, height: bounds.height + height - before.height },
  });
  await page.waitForFunction(size => innerWidth === size.width && innerHeight === size.height, { width, height });
  if ((await inside()).scale !== scale) throw new Error(`The browser paints ${(await inside()).scale} pixels to the page's one, not ${scale}.`);
}

const scenes = [];
for (const file of readdirSync(join(here, 'scenes')).filter(f => f.endsWith('.mjs')).sort()) {
  const scene = (await import(join(here, 'scenes', file))).default;
  if (!only || only.includes(scene.name)) scenes.push(scene);
}
if (scenes.length === 0) throw new Error('No scene matches --only.');

for (const scene of scenes) {
  // A scene may be filmed under one Chrome only, where the other would show the same thing again.
  for (const chrome of chromes.filter(c => !scene.chromes || scene.chromes.includes(c))) {
    const name = `${scene.name}-${chrome}`;
    // 1280×720 unless the scene needs more room, as a screen that lays out side by side only when wide.
    const { width, height } = scene.viewport ?? { width: 1280, height: 720 };
    const reel = join(out, `frames-${name}`);
    rmSync(reel, { recursive: true, force: true });
    mkdirSync(reel);

    // The window itself has the size and the scale: the frames a browser hands over are the window's, and a scale
    // emulated on the page alone is not in them.
    const browser = await chromium.launch({
      // A container's bundled Chromium when there is one; otherwise Playwright's own.
      executablePath: process.env.CHROMIUM_PATH || undefined,
      args: [`--window-size=${width},${height}`, `--force-device-scale-factor=${scale}`],
    });
    const context = await browser.newContext({ viewport: null, colorScheme: 'light' });
    const page = await context.newPage();
    const session = await context.newCDPSession(page);
    await fitWindow(page, session, { width, height });
    const problems = [];
    // A failed load is judged by its response, which names it: GitHub Pages answers a deep link
    // with 404.html and a 404 status, which is the site working, not a problem.
    page.on('console', m => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) problems.push(m.text()); });
    page.on('response', r => { if (r.status() >= 400 && !r.request().isNavigationRequest()) problems.push(`${r.status()} ${r.url()}`); });
    page.on('pageerror', e => problems.push(e.message));

    await page.goto(`${sites[scene.site ?? 'docs']}${scene.path}${chrome === 'mud' ? '?chrome=mud' : ''}`);
    await scene.ready(page);
    await dress(page);
    // Over the bar at the top, unless the scene says where, so that no tooltip stands in the first frame.
    const [x, y] = scene.pointer ?? [width * 0.42, 28];
    await page.mouse.move(x, y);
    await page.waitForTimeout(400);

    const frames = [];
    session.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      const file = `${String(frames.length).padStart(5, '0')}.jpg`;
      writeFileSync(join(reel, file), Buffer.from(data, 'base64'));
      frames.push({ file, at: metadata.timestamp });
      session.send('Page.screencastFrameAck', { sessionId }).catch(e => { if (page.isClosed() === false) problems.push(e.message); });
    });
    await session.send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: width * scale, maxHeight: height * scale });
    // What a moving picture shows first is what a reader sees where it does not play, and an empty page says nothing: a
    // scene that begins on one names the moment that stands before it.
    let cover = null;
    await scene.run(page, { cover: () => { cover = Date.now() / 1000 - 0.3; } });
    const end = Date.now() / 1000;
    await session.send('Page.stopScreencast');
    await browser.close();

    if (problems.length > 0)
      throw new Error(`${name}: the page reported problems, so its film is not used:\n${problems.join('\n')}`);

    // Each frame stands until the next was painted, the last until the scene ended.
    const story = frames.map(({ file, at }, i) => ({ file, seconds: Math.max((frames[i + 1]?.at ?? end) - at, 0.001) }));
    if (cover !== null) story.unshift({ file: frames.findLast(frame => frame.at <= cover).file, seconds: coverSeconds });
    const list = join(reel, 'story.txt');
    // ffmpeg passes over the last file's duration unless a file follows it.
    writeFileSync(list, `ffconcat version 1.0\n${story.map(({ file, seconds }) => `file ${file}\nduration ${seconds.toFixed(4)}\n`).join('')}file ${story.at(-1).file}\n`);

    const picture = join(out, `${name}.webp`);
    // A scene may ask for a narrower picture, or fewer frames or less detail, to keep a long one small.
    const { width: pictureWidth = 1920, fps = 12, quality = 75 } = scene.film ?? {};
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-i', list,
      '-vf', `fps=${fps},scale=${pictureWidth}:-1:flags=lanczos,setsar=1`,
      '-c:v', 'libwebp_anim', '-quality', String(quality), '-compression_level', '4', '-loop', '0', picture]);
    rmSync(reel, { recursive: true, force: true });
    console.log(`${name}: ${story.reduce((sum, { seconds }) => sum + seconds, 0).toFixed(1)} s, ${frames.length} frames, ${(statSync(picture).size / 1e6).toFixed(2)} MB -> ${picture}`);

    if (args.write) {
      const target = join(here, '..', '..', 'docs', 'readme', `${name}.webp`);
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(picture, target);
      console.log(`  written to ${target}`);
    }
  }
}
