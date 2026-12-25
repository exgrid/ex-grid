import zlib from 'node:zlib';
import { alterPage, circuitQuiet, expect, test, twoFrames } from './fixtures.mjs';

// What the browser put on the screen, read in device pixels: a screenshot at the device's own
// scale, decoded here. A computed style says what the cascade resolved; it cannot say that a
// layer painted above an outline hid one of its pixels, which is what UX-17/18/19 are about.
// When to read pixels at all, and how, is README.md's "Reading pixels".

/** Decodes the PNG a Chromium screenshot writes: 8-bit RGB or RGBA, not interlaced. */
export function decodePng(buffer) {
    let offset = 8;
    let width = 0;
    let height = 0;
    let colourType = 0;
    const data = [];
    while (offset < buffer.length) {
        const length = buffer.readUInt32BE(offset);
        const type = buffer.toString('ascii', offset + 4, offset + 8);
        const chunk = buffer.subarray(offset + 8, offset + 8 + length);
        if (type === 'IHDR') {
            width = chunk.readUInt32BE(0);
            height = chunk.readUInt32BE(4);
            if (chunk[8] !== 8 || chunk[12] !== 0 || (chunk[9] !== 2 && chunk[9] !== 6)) {
                throw new Error('decodePng reads 8-bit, non-interlaced RGB or RGBA only');
            }
            colourType = chunk[9];
        } else if (type === 'IDAT') {
            data.push(chunk);
        }
        offset += 12 + length;
    }
    const channels = colourType === 6 ? 4 : 3;
    const raw = zlib.inflateSync(Buffer.concat(data));
    const stride = width * channels;
    const pixels = Buffer.alloc(height * stride);
    for (let y = 0; y < height; y++) {
        const filter = raw[y * (stride + 1)];
        for (let x = 0; x < stride; x++) {
            const a = x >= channels ? pixels[y * stride + x - channels] : 0;
            const b = y > 0 ? pixels[(y - 1) * stride + x] : 0;
            const c = x >= channels && y > 0 ? pixels[(y - 1) * stride + x - channels] : 0;
            let v = raw[y * (stride + 1) + 1 + x];
            if (filter === 1) v += a;
            else if (filter === 2) v += b;
            else if (filter === 3) v += Math.floor((a + b) / 2);
            else if (filter === 4) {
                const p = a + b - c;
                const pa = Math.abs(p - a);
                const pb = Math.abs(p - b);
                const pc = Math.abs(p - c);
                v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
            }
            pixels[y * stride + x] = v & 0xff;
        }
    }
    return {
        width,
        height,
        at: (x, y) => {
            const i = (y * stride) + (x * channels);
            return [pixels[i], pixels[i + 1], pixels[i + 2]];
        },
    };
}

/**
 * A region of the page as painted, in device pixels. Every coordinate given is a page point in
 * CSS px; `across` and `down` answer the device pixels along a line through the region.
 */
export async function painted(page, { x, y, width, height }) {
    // Chromium's picture begins at the fraction asked for. WebKit and Firefox move a clip to whole pixels and do not say
    // which way, so they are asked for whole ones, around the region.
    const engine = page.context().browser().browserType().name();
    const whole = engine !== 'chromium';
    const [left, top] = whole ? [Math.floor(x), Math.floor(y)] : [x, y];
    // Firefox 159 keeps a page scrolled to a fraction of a pixel, and from a half up the picture comes a pixel late.
    const [lateX, lateY] = engine === 'firefox' ? await page.evaluate(() => [scrollX, scrollY].map((at) => Math.round(at) - Math.floor(at))) : [0, 0];
    const clip = whole
        ? { x: left + lateX, y: top + lateY, width: Math.ceil(x + width) - left, height: Math.ceil(y + height) - top }
        : { x, y, width, height };
    const image = decodePng(await page.screenshot({ clip, scale: 'device', animations: 'disabled', caret: 'hide' }));
    const scale = image.width / clip.width;
    const col = (px) => Math.min(image.width - 1, Math.max(0, Math.floor((px - left) * scale)));
    const row = (py) => Math.min(image.height - 1, Math.max(0, Math.floor((py - top) * scale)));
    return {
        scale,
        at: (px, py) => image.at(col(px), row(py)),
        across: (py, fromX, toX) => {
            const out = [];
            for (let i = col(fromX); i <= col(toX); i++) out.push(image.at(i, row(py)));
            return out;
        },
        down: (px, fromY, toY) => {
            const out = [];
            for (let j = row(fromY); j <= row(toY); j++) out.push(image.at(col(px), j));
            return out;
        },
    };
}

/** Whether two painted colours are the same to within `tolerance` on each channel. */
export const sameColour = (a, b, tolerance = 12) => a.every((v, i) => Math.abs(v - b[i]) <= tolerance);

/** The lengths, in device pixels, of the runs of `colour` along a line of pixels. */
export function runsOf(pixels, colour, tolerance = 48) {
    const runs = [];
    let run = 0;
    for (const pixel of pixels) {
        if (sameColour(pixel, colour, tolerance)) {
            run++;
        } else if (run > 0) {
            runs.push(run);
            run = 0;
        }
    }
    if (run > 0) runs.push(run);
    return runs;
}

/** A CSS colour as the page resolves it, in sRGB bytes — whatever syntax the cascade kept it in. */
export function resolvedColour(page, css) {
    return page.evaluate((colour) => {
        // An element, not an OffscreenCanvas: a system colour means something to Firefox's only in a document.
        const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
        const context = canvas.getContext('2d', { willReadFrequently: true });
        context.fillStyle = colour;
        context.fillRect(0, 0, 1, 1);
        return Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3));
    }, css);
}

/**
 * A CSS colour as the page resolves it, in sRGB channels of 0 to 255 kept to their fraction where the cascade
 * kept one: a mix the browser holds as `color(srgb …)` can land between two bytes, which a canvas rounds one way and
 * the compositor may round the other, so `paints` takes the exact value and allows either byte.
 */
export async function exactColour(page, css) {
    const srgbMatch = /^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)\)$/.exec(css);
    return srgbMatch === null ? resolvedColour(page, css) : srgbMatch.slice(1, 4).map((channel) => Number(channel) * 255);
}

/** WCAG's contrast ratio between two sRGB colours. */
export function contrast(a, b) {
    const luminance = (rgb) => {
        const [r, g, bl] = rgb.map((v) => {
            const c = v / 255;
            return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    };
    const la = luminance(a);
    const lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * The weakest contrasts a marked Heading and the Focus make, over a sweep of primaries: every hue in steps of 15
 * degrees, fully saturated, and grey, each at ten lightnesses. Each is set as `variable` on the Wrapper's element
 * `frame` (a selector its grid's ancestors match) for its reading and taken off after the sweep; every colour is as
 * the browser resolves it through the Wrapper's relative colours. `state` is the Heading's class,
 * `ex-heading-marked` or `ex-heading-whole`. `letters` is the weakest of the letters against the Heading's shade,
 * which text needs at 4.5:1 (ADR-0029's note of 2026-11-09, #550); `marks` the weakest of the Heading Mark's line
 * against that shade and against the grid's ground, and of the Focus outline against the ground and the Focus band's
 * tint over it where the grid draws one, which a mark needs at 3:1 (#556).
 */
export async function weakestHeadingMarks(grid, { frame, variable, state }) {
    const samples = await grid.evaluate((g, { frame: selector, variable: name, state: which }) => {
        const wrapper = g.closest(selector);
        const heading = g.querySelector(`.ex-header-cell.${which}`);
        const line = g.querySelector('.ex-heading-mark-column');
        const focus = [...g.querySelectorAll('.ex-focus')].find((el) => el.getBoundingClientRect().width > 0);
        if (wrapper === null || heading === null || line === null || focus === undefined) {
            throw new Error(`No ${selector} around the grid, or no .${which} Heading, Heading Mark line or Focus in it.`);
        }
        const context = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
        const srgb = (...colours) => {
            context.clearRect(0, 0, 1, 1);
            for (const colour of colours) {
                context.fillStyle = colour;
                context.fillRect(0, 0, 1, 1);
            }
            return Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3));
        };
        const band = g.querySelector('.ex-focus-row');
        const primaries = [...Array.from({ length: 24 }, (_, h) => h * 15).map((h) => `${h} 100%`), '0 0%']
            .flatMap((hue) => Array.from({ length: 10 }, (_, i) => `hsl(${hue} ${5 + i * 10}%)`));
        try {
            return primaries.map((primary) => {
                wrapper.style.setProperty(name, primary);
                const seen = getComputedStyle(heading);
                const ground = getComputedStyle(g).backgroundColor;
                return {
                    primary,
                    letters: srgb(seen.color),
                    shade: srgb(seen.backgroundColor),
                    line: srgb(getComputedStyle(line).borderBottomColor),
                    focus: srgb(getComputedStyle(focus, '::after').borderTopColor),
                    ground: srgb(ground),
                    // The Focus band's translucent tint as it lies over the ground, where the grid draws one.
                    band: band === null ? null : srgb(ground, getComputedStyle(band).backgroundColor),
                };
            });
        } finally {
            wrapper.style.removeProperty(name);
        }
    }, { frame, variable, state });
    const weakest = (rated) => rated.reduce((low, sample) => (sample.ratio < low.ratio ? sample : low));
    return {
        letters: weakest(samples.map((sample) => ({ ...sample, ratio: contrast(sample.letters, sample.shade) }))),
        marks: weakest(samples.flatMap((sample) => [
            { ...sample, against: 'the line on the shade', ratio: contrast(sample.line, sample.shade) },
            { ...sample, against: 'the line on the ground', ratio: contrast(sample.line, sample.ground) },
            { ...sample, against: 'the Focus outline on the ground', ratio: contrast(sample.focus, sample.ground) },
            ...(sample.band === null ? [] : [{ ...sample, against: 'the Focus outline on the Focus band', ratio: contrast(sample.focus, sample.band) }]),
        ])),
    };
}

/**
 * An Action Column button's background and text as painted, beside the two theme variables a Wrapper maps them onto
 * (#553), each as sRGB bytes, read off the grid's first `.ex-action`.
 */
export async function actionColours(page, grid, { background, color }) {
    const css = await grid.evaluate((g, names) => {
        const style = getComputedStyle(g.querySelector('.ex-action'));
        const theme = getComputedStyle(g);
        return {
            background: style.backgroundColor, color: style.color,
            themeBackground: theme.getPropertyValue(names.background), themeColor: theme.getPropertyValue(names.color),
        };
    }, { background, color });
    return {
        painted: [await resolvedColour(page, css.background), await resolvedColour(page, css.color)],
        theme: [await resolvedColour(page, css.themeBackground), await resolvedColour(page, css.themeColor)],
    };
}

/** A colour's OKLCH hue, in degrees, from sRGB bytes: to say that a Wrapper's raise or cap kept its primary's hue. */
export function oklchHue([r, g, b]) {
    const linear = (v) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    const [lr, lg, lb] = [linear(r), linear(g), linear(b)];
    const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
    const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
    const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    const a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
    const bb = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
    return ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360;
}

/** How far apart two colours' OKLCH hues are, in degrees, the short way round. */
export function hueApart(a, b) {
    const apart = Math.abs(oklchHue(a) - oklchHue(b));
    return Math.min(apart, 360 - apart);
}

// ---------------------------------------------------------------------------------------------
// The one allowance for rounding

/**
 * The exact colour `over`, at opacity `alpha`, paints on an opaque `under`: each channel as a
 * real number, not rounded, in sRGB bytes as the browser blends them. `alpha` is the one the
 * browser holds, a whole number of 255ths: rgba(255, 255, 255, 0.12) is held as 31/255.
 */
export const blend = (over, alpha, under) => under.map((u, i) => u + (over[i] - u) * alpha);

/**
 * Whether a painted pixel is the colour `exact` names, each channel given as its exact value.
 * This is the one allowance for rounding, and it is not a tolerance. A pixel holds whole bytes,
 * so a channel whose exact value lies between two bytes is either of them, depending on the
 * path that painted it: MudBlazor's dark row rule is 78.53 in red and green on its ground, and
 * Chrome on Linux painted it 79 on a pinned cell and 78 on the scrollable cell beside it
 * (ticket 92). Both are that colour, and no other byte is. A whole exact value admits only
 * itself, so this never widens a comparison of opaque colours, and the requirement is the one
 * the exact value states. Two paints that ought to be one paint are not compared through this:
 * they are compared with each other, exactly (ticket 92 found its defect that way).
 */
export function paints(pixel, exact) {
    return exact.every((value, i) => {
        const whole = Math.round(value);
        return Math.abs(value - whole) < 1e-6
            ? pixel[i] === whole
            : pixel[i] === Math.floor(value) || pixel[i] === Math.ceil(value);
    });
}

// ---------------------------------------------------------------------------------------------
// Where to read

/**
 * The edges of a CSS box that do not lie on the device pixel grid at `scale`, each named: none
 * for a box whose every edge does. A device pixel an edge cuts through is painted with both
 * sides blended, so a reading of it says nothing about either; a test that reads at an edge
 * checks first that the edge is on the grid, and fails there, saying so, if it is not. Chrome
 * lays out in 64ths of a CSS px, so an edge off the grid is off by a 64th or more.
 */
export function offDevicePixels({ x, y, width, height }, scale) {
    const edges = { left: x, top: y, right: x + width, bottom: y + height };
    return Object.entries(edges)
        .filter(([, at]) => Math.abs(at * scale - Math.round(at * scale)) > 1e-3)
        .map(([edge, at]) => `${edge} at ${at} CSS px, ${+(at * scale).toFixed(4)} device px`);
}

/**
 * The centres, in CSS px, of the device pixels a box covers whole: where a reading of its own
 * paint can be trusted. A pixel its edge cuts through is left out. Read them through a region
 * that `onDeviceGrid` gave `painted`, so the region's pixels are the page's.
 */
export function wholePixelCentres({ x, y, width, height }, scale) {
    const centres = (from, length) => {
        const out = [];
        for (let i = Math.ceil(from * scale - 1e-3); i < Math.floor((from + length) * scale + 1e-3); i++) {
            out.push((i + 0.5) / scale);
        }
        return out;
    };
    return { xs: centres(x, width), ys: centres(y, height) };
}

/**
 * A CSS box grown by `margin` CSS px on each side and out to the device pixels it touches. As
 * `painted`'s region, each pixel of its picture is then one device pixel of the page, and `at`
 * reads the pixel it is pointed at. A region whose corner falls inside a device pixel leaves
 * the browser to decide which pixel comes first.
 */
export function onDeviceGrid({ x, y, width, height }, scale, margin = 0) {
    const left = Math.floor((x - margin) * scale + 1e-3) / scale;
    const top = Math.floor((y - margin) * scale + 1e-3) / scale;
    const right = Math.ceil((x + width + margin) * scale - 1e-3) / scale;
    const bottom = Math.ceil((y + height + margin) * scale - 1e-3) / scale;
    return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * `locator`'s box, with the page moved, if it must be, so that each of its edges lies on a device
 * pixel: what `edgePixels` reads. A grid lies wherever the page's own content puts it, and that is a
 * fraction of a device pixel more often than not (/wide's rows start at 471.875 CSS px). So the body
 * is offset by the fraction its top left corner is off, through alterPage, which takes the offset
 * away when the test ends. A relative offset moves what is painted and lays nothing out again, so
 * the box's width and height, the grid's own and on Device Pixels (ADR-0090), are what they were.
 * Chrome holds an offset in 64ths of a device pixel and takes a CSS length down to one, so each
 * offset asks for a quarter of a 64th more than the fraction, and the box is read again until it
 * lies on the grid. Fails, naming the edges, if one is still off.
 */
export async function onDevicePixels(page, locator) {
    const scale = await page.evaluate(() => devicePixelRatio);
    let box = await locator.boundingBox();
    for (let attempt = 0; attempt < 4 && offDevicePixels(box, scale).length > 0; attempt++) {
        const short = (at) => {
            const off = Math.ceil(at * scale - 1e-3) - at * scale;
            return off < 1e-3 ? 0 : (off + 0.25 / 64) / scale;
        };
        await alterPage(page, ([dx, dy]) => {
            const style = document.body.style;
            const was = { position: style.position, left: style.left, top: style.top };
            const now = getComputedStyle(document.body);
            const by = (offset) => (now.position === 'relative' ? parseFloat(offset) || 0 : 0);
            style.left = `${by(now.left) + dx}px`;
            style.top = `${by(now.top) + dy}px`;
            style.position = 'relative';
            return () => Object.assign(style, was);
        }, [short(box.x), short(box.y)]);
        await twoFrames(page);
        box = await locator.boundingBox();
    }
    expect(offDevicePixels(box, scale), `${JSON.stringify(box)} at a scale of ${scale}: each edge on a device pixel`).toEqual([]);
    return box;
}

/**
 * The device pixels across each edge of a CSS box, counted from that edge: 0 is the box's own device
 * pixel at that edge, 1 the next one in, and -1 the first outside it. Each edge is read across on
 * one line, `inset` CSS px in from the box's top left corner, which is clear of a cell's text, padded
 * further in; from `outside` device pixels out to `inside` in. `at(side, index)` is the pixel there.
 * The box's edges must lie on device pixels (`onDevicePixels` puts them there): a device pixel an
 * edge cuts through is a blend of both sides, so a box off the grid is refused, naming the edges,
 * before anything is read.
 */
export async function acrossEdges(page, box, { inset = 4, outside = 2, inside = 4 } = {}) {
    const scale = await page.evaluate(() => devicePixelRatio);
    const off = offDevicePixels(box, scale);
    if (off.length > 0) {
        throw new Error(`a box read at its edges lies on device pixels, and this one has ${off.join('; ')} at a scale of ${scale}`);
    }
    // The region's corners on whole CSS pixels that are whole device pixels too: a clip whose
    // corner is a fraction of a CSS pixel is moved by the screenshot, and at 150% a device pixel's
    // edge is a whole CSS pixel only every second one (device-pixel-225.spec.mjs reads at 2.25 on
    // multiples of 4 for the same reason).
    let step = 1;
    while (step < 64 && Math.abs(step * scale - Math.round(step * scale)) > 1e-6) step++;
    const margin = (outside + 1) / scale;
    const left = Math.floor((box.x - margin) / step) * step;
    const top = Math.floor((box.y - margin) / step) * step;
    const right = Math.ceil((box.x + box.width + margin) / step) * step;
    const bottom = Math.ceil((box.y + box.height + margin) / step) * step;
    const region = await painted(page, { x: left, y: top, width: right - left, height: bottom - top });
    const centre = (index) => (index + 0.5) / scale;
    const read = {
        left: (index) => region.at(box.x + centre(index), box.y + inset),
        right: (index) => region.at(box.x + box.width - centre(index), box.y + inset),
        top: (index) => region.at(box.x + inset, box.y + centre(index)),
        bottom: (index) => region.at(box.x + inset, box.y + box.height - centre(index)),
    };
    const reach = [];
    for (let i = -outside; i <= inside; i++) reach.push(i);
    return { scale, reach, at: (side, index) => read[side](index) };
}

/**
 * Which device pixels across each edge of a CSS box paint `colour` exactly (`paints`), counted as
 * `acrossEdges` counts them. What a line drawn inside a box at whole Device Pixels from its edges is
 * read with: where each side lies, and how wide it is. A line blended over two device pixels paints
 * neither exactly, and is read as none.
 */
export async function edgePixels(page, box, colour, options = {}) {
    const { scale, reach, at } = await acrossEdges(page, box, options);
    const on = (side) => reach.filter((i) => paints(at(side, i), colour));
    return { scale, left: on('left'), right: on('right'), top: on('top'), bottom: on('bottom') };
}

// ---------------------------------------------------------------------------------------------
// Pictures compared with each other

/**
 * How two PNG pictures of one thing differ: how many pixels differ at all, how many by more
 * than `threshold` on some channel, and the largest difference, which says how near the
 * threshold the rest came. Pictures of different sizes are not compared.
 */
export function pixelsApart(a, b, threshold) {
    const one = decodePng(a);
    const other = decodePng(b);
    if (one.width !== other.width || one.height !== other.height) {
        throw new Error(`pictures of ${one.width}×${one.height} and ${other.width}×${other.height} px are not of one thing`);
    }
    let differing = 0;
    let apart = 0;
    let largest = 0;
    for (let y = 0; y < one.height; y++) {
        for (let x = 0; x < one.width; x++) {
            const p = one.at(x, y);
            const q = other.at(x, y);
            const d = Math.max(...p.map((v, i) => Math.abs(v - q[i])));
            differing += d > 0 ? 1 : 0;
            apart += d > threshold ? 1 : 0;
            largest = Math.max(largest, d);
        }
    }
    return { differing, apart, largest };
}

// The page watched while stillPictures takes its pictures. Every change to the document is
// kept except the test's own mark and Playwright's preparation for a screenshot, and so is every
// scroll. Playwright makes the caret transparent on every field with an inline style before a
// shot, and writes back what was there after it — which leaves `style=""` where there was none;
// given the screenshot option `style`, it also lays a <style> under <html> for the shot. In WebKit it hides the caret with
// a <style> in the head instead (`headIsPlaywrights`).
function watchThePage(marked, [mark, headIsPlaywrights]) {
    const records = [];
    const observer = new MutationObserver((list) => records.push(...list));
    observer.observe(document, {
        subtree: true, childList: true, attributes: true, attributeOldValue: true, characterData: true,
    });
    const scrolled = [];
    const onScroll = (event) => scrolled.push(event.target);
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });

    const name = (node) => {
        const element = node instanceof Element ? node : node.parentElement;
        if (!element) {
            return node === document ? 'the document' : node.nodeName;
        }
        return element.tagName.toLowerCase() + (element.id ? `#${element.id}` : '')
            + [...element.classList].slice(0, 3).map((c) => `.${c}`).join('');
    };
    // An inline style as its declarations, the caret's colour aside.
    const declarations = (css) => {
        const probe = document.createElement('div');
        probe.setAttribute('style', css ?? '');
        const style = probe.style;
        return Array.from({ length: style.length }, (_, i) => style[i])
            .filter((property) => property !== 'caret-color').sort()
            .map((property) => `${property}: ${style.getPropertyValue(property)} ${style.getPropertyPriority(property)}`)
            .join('; ');
    };
    const clip = (text) => (text === null ? 'none' : JSON.stringify(text.length > 80 ? `${text.slice(0, 80)}…` : text));

    return {
        stop() {
            records.push(...observer.takeRecords());
            observer.disconnect();
            document.removeEventListener('scroll', onScroll, { capture: true });
            const changes = [];
            const styles = new Map();
            for (const record of records) {
                if (record.type === 'attributes' && record.target === marked && record.attributeName === mark) {
                    continue;
                }
                if (record.type === 'attributes' && record.attributeName === 'style') {
                    if (!styles.has(record.target)) {
                        styles.set(record.target, []);
                    }
                    styles.get(record.target).push(record.oldValue);
                } else if (record.type === 'attributes') {
                    changes.push(`${record.attributeName} on ${name(record.target)}, ${clip(record.oldValue)} → `
                        + `${clip(record.target.getAttribute(record.attributeName))} now`);
                } else if (record.type === 'childList') {
                    const nodes = [...record.addedNodes, ...record.removedNodes];
                    const playwrights = (record.target === document.documentElement || (headIsPlaywrights && record.target === document.head))
                        && nodes.every((node) => node.nodeName === 'STYLE' && !node.isConnected);
                    if (!playwrights) {
                        changes.push(`children of ${name(record.target)}: ${record.addedNodes.length} added, `
                            + `${record.removedNodes.length} removed`);
                    }
                } else {
                    changes.push(`text in ${name(record.target)}`);
                }
            }
            // Each value a style held in turn, the last being what it holds now: a step that changed
            // a declaration other than the caret's colour is not Playwright's.
            for (const [element, olds] of styles) {
                const values = [...olds, element.getAttribute('style')];
                for (let i = 1; i < values.length; i++) {
                    if (declarations(values[i - 1]) !== declarations(values[i])) {
                        changes.push(`style on ${name(element)}, ${clip(values[i - 1])} → ${clip(values[i])}`);
                    }
                }
            }
            changes.push(...[...new Set(scrolled)].map((target) => `a scroll of ${name(target)}`));
            return changes;
        },
    };
}

/**
 * Pictures of `subject` drawn several ways, taken while nothing but the test changed the page.
 * Each way is drawn by setting the attribute `mark` on `on` (the subject, unless named) to the
 * way, which a stylesheet the test laid over the page through alterPage keys on. The mark is
 * the test's only write; draw both ways in a colour of the test's choosing when the question is
 * where the ink stands rather than what colour it is (README.md, "Reading pixels").
 *
 * Before the first mark it waits for the circuit to be quiet, and from the first mark to the
 * last picture it watches the page. Any change to the document other than the mark and
 * Playwright's own preparation for a screenshot, and any scroll, means the pictures may be of
 * two different pages: they are all taken again, up to `attempts` times in all, and a retake is
 * noted on the test. A page that never holds still fails the test, naming what changed.
 * Answers the pictures by way; the mark is taken off.
 */
export async function stillPictures(subject, {
    mark, ways, on = subject, attempts = 3,
    shoot = (thing) => thing.screenshot({ animations: 'disabled', caret: 'hide' }),
}) {
    const page = subject.page();
    const webkit = page.context().browser().browserType().name() === 'webkit';
    const seen = [];
    for (let attempt = 1; attempt <= attempts; attempt++) {
        await circuitQuiet();
        const watch = await on.evaluateHandle(watchThePage, [mark, webkit]);
        const pictures = {};
        let changes;
        try {
            for (const way of ways) {
                await on.evaluate((element, [name, value]) => element.setAttribute(name, value), [mark, way]);
                await twoFrames(page);
                pictures[way] = await shoot(subject);
            }
        } finally {
            changes = await watch.evaluate((watcher) => watcher.stop()).catch(() => []);
            await watch.dispose().catch(() => { });
            await on.evaluate((element, name) => element.removeAttribute(name), mark).catch(() => { });
        }
        if (changes.length === 0) {
            return pictures;
        }
        seen.push(`attempt ${attempt}: ${changes.slice(0, 8).join('; ')}${changes.length > 8 ? `; and ${changes.length - 8} more` : ''}`);
        test.info().annotations.push({ type: 'stillPictures: taken again', description: seen.at(-1) });
    }
    throw new Error(`the page did not hold still while it was pictured ${ways.join(' and ')}, in ${attempts} attempts:\n`
        + seen.join('\n'));
}
