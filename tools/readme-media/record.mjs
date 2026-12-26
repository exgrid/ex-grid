// Records the README's GIFs from the Docs Site's Showcases (ADR-0110).
//
//   node record.mjs --base http://localhost:5310/ [--chat http://localhost:5320/] [--only blotter,sales] [--chrome builtin,mud] [--write]
//
// The site must already be running, and for the chat's scene its replay (see README.md). Each scene in scenes/ opens its Showcase,
// waits for it to be ready, and plays its gestures; the recording is cut from the moment the
// scene starts and turned into a GIF with ffmpeg. --write puts the GIFs into docs/readme/,
// which the README reads; without it they stay in out/.

import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, copyFileSync } from 'node:fs';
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

const scenes = [];
for (const file of readdirSync(join(here, 'scenes')).filter(f => f.endsWith('.mjs')).sort()) {
  const scene = (await import(join(here, 'scenes', file))).default;
  if (!only || only.includes(scene.name)) scenes.push(scene);
}
if (scenes.length === 0) throw new Error('No scene matches --only.');

const browser = await chromium.launch({
  // A container's bundled Chromium when there is one; otherwise Playwright's own.
  executablePath: process.env.CHROMIUM_PATH || undefined,
});

for (const scene of scenes) {
  // A scene may be recorded under one Chrome only, where the other would show the same thing again.
  for (const chrome of chromes.filter(c => !scene.chromes || scene.chromes.includes(c))) {
    const name = `${scene.name}-${chrome}`;
    // 1280×720 unless the scene needs more room, as a screen that lays out side by side only when wide.
    const { width, height } = scene.viewport ?? { width: 1280, height: 720 };
    const videoDir = join(out, `video-${name}`);
    rmSync(videoDir, { recursive: true, force: true });
    const context = await browser.newContext({
      viewport: { width, height },
      recordVideo: { dir: videoDir, size: { width, height } },
      colorScheme: 'light',
    });
    const page = await context.newPage();
    const opened = Date.now();
    const problems = [];
    // A failed load is judged by its response, which names it: GitHub Pages answers a deep link
    // with 404.html and a 404 status, which is the site working, not a problem.
    page.on('console', m => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) problems.push(m.text()); });
    page.on('response', r => { if (r.status() >= 400 && !r.request().isNavigationRequest()) problems.push(`${r.status()} ${r.url()}`); });
    page.on('pageerror', e => problems.push(e.message));

    await page.goto(`${sites[scene.site ?? 'docs']}${scene.path}${chrome === 'mud' ? '?chrome=mud' : ''}`);
    await scene.ready(page);
    await dress(page);
    await page.mouse.move(width * 0.62, height * 0.55);
    await page.waitForTimeout(400);
    const start = (Date.now() - opened) / 1000;
    // What a GIF shows first is what a reader sees where it does not play, and an empty page says nothing: a scene that
    // begins on one names the moment that stands before it.
    let cover = null;
    await scene.run(page, { cover: () => { cover = (Date.now() - opened) / 1000 - 0.3; } });
    const end = (Date.now() - opened) / 1000;
    await context.close();

    if (problems.length > 0)
      throw new Error(`${name}: the page reported problems, so its recording is not used:\n${problems.join('\n')}`);

    const video = join(videoDir, readdirSync(videoDir)[0]);
    const gif = join(out, `${name}.gif`);
    // A scene may ask for a narrower GIF, or fewer frames or colours, to keep a long one small.
    const { width: gifWidth = 960, fps = 10, colours = 96, dither = 'bayer:bayer_scale=5' } = scene.gif ?? {};
    const size = `fps=${fps},scale=${gifWidth}:-1:flags=lanczos,setsar=1`;
    const story = cover === null
      ? `[0:v]${size}[s]`
      : `[1:v]trim=end_frame=1,loop=loop=-1:size=1,trim=duration=1.6,setpts=N/FRAME_RATE/TB,${size}[c];[0:v]setpts=PTS-STARTPTS,${size}[v];[c][v]concat=n=2:v=1[s]`;
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(start), '-t', String(end - start), '-i', video,
      ...(cover === null ? [] : ['-ss', String(cover), '-t', '1', '-i', video]),
      '-filter_complex', `${story};[s]split[a][b];[a]palettegen=max_colors=${colours}:stats_mode=diff[p];[b][p]paletteuse=dither=${dither}:diff_mode=rectangle`,
      gif]);
    rmSync(videoDir, { recursive: true, force: true });
    console.log(`${name}: ${(end - start).toFixed(1)} s -> ${gif}`);

    if (args.write) {
      const target = join(here, '..', '..', 'docs', 'readme', `${name}.gif`);
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(gif, target);
      console.log(`  written to ${target}`);
    }
  }
}

await browser.close();
