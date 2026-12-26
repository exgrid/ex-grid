// Reads, in every page layer 3 opens in Chrome or Edge, whether the family's own text can be read: the contrast of each
// text and icon the page has not shown before, as the page stands, in the dark scheme, and beside the stylesheets of
// three applications (ADR-1010). A test opens a menu or a dialog to judge something else, and the text in it is read on
// the way: no test asks for it, and none has to list what there is to read. What cannot be read is written to the
// console as an error, which fails the test that showed it (CON-1). README.md, "Whether the text can be read".
//
// No host of the repository carries a page's own CSS, so nothing before this ran beside a rule such as
// `button { color: white }`, and the letters of a menu whose ground the grid paints were white on white in 0.6.0 (#954).

// The applications: each a page's own stylesheet, which styles elements by their names and knows nothing of ExGrid. It is
// put on after the family's, where it wins at the same specificity, which is the harder of the two orders.
const BUTTONS = `
button { background: #2563eb; color: #fff; border: 0; border-radius: 6px; padding: 8px 16px; }
button:hover { background: #1d4ed8; }`;

// Written by hand for a dark page that never says \`color-scheme: dark\`, so what the browser paints stays light.
const DARK_PAGE = `
html, body { background: #111827; color: #f3f4f6; }
h1, h2, h3, h4, p, label, li, legend, time, figcaption, summary { color: #f3f4f6; }
a { color: #93c5fd; }
code { background: #1f2937; color: #f9fafb; }
button { background: #374151; color: #f9fafb; border: 1px solid #4b5563; border-radius: 6px; }
button:hover { background: #4b5563; }
input, select, textarea { background: #1f2937; color: #f9fafb; border: 1px solid #4b5563; }
table, th, td, caption { color: #f3f4f6; }`;

// What a class-less framework (Pico, Water, MVP, Simple) does: it paints every element, and a control in each state, at
// a specificity above one class.
const CLASSLESS = `
html, body { background: #fff; color: #373c44; }
h1, h2, h3, h4, legend { color: #2d3138; }
button, [type="button"], [type="submit"], [type="reset"], [role="button"] { background: #0172ad; color: #fff; border: 1px solid #0172ad; border-radius: 4px; }
button:is(:hover, :active, :focus), [type="button"]:is(:hover, :active, :focus), [type="submit"]:is(:hover, :active, :focus) { background: #015887; color: #fff; }
button:focus { box-shadow: 0 0 0 2px rgba(2, 154, 232, 0.5); }
a { color: #0172ad; }
label, li, p, summary { color: #373c44; }
th, td { background: #fff; color: #373c44; border-bottom: 1px solid #e7eaf0; }
code, kbd { background: #f3f5f7; color: #646b79; }
input:not([type="checkbox"], [type="radio"], [type="range"], [type="file"]), select, textarea { background: #fbfcfc; color: #373c44; border: 1px solid #cfd5e2; }
input:not([type="checkbox"], [type="radio"], [type="range"], [type="file"]):is(:active, :focus), select:is(:active, :focus) { background: #fff; }`;

// A Theme that gives the header a ground of its own, as the Docs Site's Examples do: the grid gives a popover the header's
// tokens, and what a design system's controls write in it must still be read. Under the built-in Chrome the popover does
// wear them, and a refusal's red on whatever ground the Consumer chose is theirs to set.
const HEADER = `
.ex-grid, .ex-sheet, .ex-pivot, .ex-search-area, .mud-ex-grid.mud-ex-grid, .mantine-ex-grid.mantine-ex-grid, .mui-ex-grid.mui-ex-grid {
    --ex-header-background: #3b2fc9;
    --ex-header-color: #fff;
}`;

const PAGES = [
    { name: 'in the dark scheme', css: ':root { color-scheme: dark; }', dark: true },
    { name: 'in a popover, under a header of its own colours', css: HEADER, within: ':is(.mud-ex-grid, .mantine-ex-grid, .mui-ex-grid) .ex-popover' },
    { name: 'beside a page whose buttons are blue with white letters', css: BUTTONS, application: true },
    { name: 'beside a dark page that does not declare its scheme', css: DARK_PAGE, application: true },
    { name: 'beside a class-less framework', css: CLASSLESS, application: true },
];

// What is not read, each with its reason. `at` is a selector the text itself or an ancestor matches.
const LEFT_OUT = [
    { at: ':disabled, [aria-disabled="true"], .mud-disabled, .Mui-disabled, [data-disabled], .mud-ex-sheet-script-choice-disabled', why: 'a control that cannot be used is exempt (WCAG 1.4.3), and its label with it' },
    { at: '[class*=" ex-font-"], [class*=" ex-fill-"]', why: 'a Cell Format\'s Font colour and Fill are the document\'s, painted as they were chosen (ADR-0071)' },
    { at: '.ex-row-panel-slot', why: 'what stands in a panel under a row is the Consumer\'s own content (ADR-0876)' },
    {
        at: '.ex-pivot-dragging, .mud-ex-pivot-dragging, .mantine-ex-pivot-dragging, .mui-ex-pivot-dragging, .ex-column-panel-held',
        why: 'what a drag holds fades while it is held, and stands in full again once it is let go',
    },
    { at: '.ex-chart-swatch', why: 'a series\' key is drawn as the series is, and its name stands beside it in words (ADR-0256)' },
    { at: '.ex-chart-paler', why: 'what a choice elsewhere leaves out is drawn paler, and in full again once the choice is gone' },
    { at: '.ex-chart-hidden', why: 'a legend entry whose series is hidden is a control in its off state, and says so by fading' },
    {
        at: '.mantine-Button-root, .mantine-Checkbox-root, .mantine-Radio-root, .mantine-Tabs-tab, .mantine-ComboboxChevron-chevron, '
            + '.mud-button-text-primary, .mud-button-outlined-primary, .mud-button-filled-primary, .mud-tab-active, '
            + '.mud-input-control-input-container:focus-within > .mud-input-label',
        why: 'a component of the design system in that system\'s own colours, which are its theme\'s to choose',
    },
    {
        at: '.MuiButtonBase-root:is(:hover, :focus, :active), .mud-button-root:is(:hover, :focus, :active)',
        why: 'what a design system\'s control wears under the pointer, focused or pressed is that system\'s, and it is read at rest',
    },
];

// What a test draws in a colour of its own, to tell two pictures apart (`stillPictures`): read again once it has let go.
const A_TESTS_OWN = '[data-drawn], [data-harness-way]';

// Runs in the page, before the page's own scripts.
function readInPage({ pages, leftOut, testsOwn, said }) {
    if (window !== window.top) return;
    const own = /^(ex|mud-ex|mantine-ex|mui-ex)-/;
    const leftOutAt = leftOut.map((one) => one.at).join(', ');
    // What a Wrapper or its Chrome draws.
    const wrapped = '[class*="mud-ex-"], [class*="mantine-ex-"], [class*="mui-ex-"]';
    const read = new Set();
    let owed = 0;
    let last = 0;
    let sheets = null;

    // A colour as the browser paints it: whatever notation it is written in, one pixel of it is read back.
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const pixel = canvas.getContext('2d', { willReadFrequently: true });
    const known = new Map();
    const rgba = (colour) => {
        let answer = known.get(colour);
        if (answer === undefined) {
            pixel.clearRect(0, 0, 1, 1);
            pixel.fillStyle = colour;
            pixel.fillRect(0, 0, 1, 1);
            const [r, g, b, a] = pixel.getImageData(0, 0, 1, 1).data;
            answer = [r, g, b, a / 255];
            known.set(colour, answer);
        }
        return answer;
    };
    const over = (top, ground, opacity = 1) => [0, 1, 2].map((i) => top[i] * top[3] * opacity + ground[i] * (1 - top[3] * opacity));
    const luminance = (colour) => {
        const [r, g, b] = colour.map((channel) => (channel / 255 <= 0.04045 ? channel / 255 / 12.92 : ((channel / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (one, other) => {
        const [dark, light] = [luminance(one), luminance(other)].sort((a, b) => a - b);
        return (light + 0.05) / (dark + 0.05);
    };
    const hex = (colour) => `#${colour.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`;

    // Which kind of place a text stands in: its element and four above it, by class and by state, so that a cell is read
    // once and not once a row.
    const step = (element) => {
        const classes = [...element.classList].filter((name) => !/^(css-|m_)/.test(name)).map((name) => name.replace(/\d+/g, 'N')).slice(0, 5);
        const states = [':hover', ':focus', ':active', ':disabled', '[aria-selected="true"]', '[aria-checked="true"]', '[aria-pressed="true"]']
            .filter((state) => element.matches(state) && (state[0] === '[' || element.matches('button, a, input, select, textarea, li, [role]:not([role="grid"], [role="row"], [role="rowgroup"])')));
        return `${element.localName}${classes.map((name) => `.${name}`).join('')}${states.join('')}`;
    };
    const place = (element) => {
        const steps = [];
        for (let one = element; one !== null && one !== document.body && steps.length < 5; one = one.parentElement) steps.unshift(step(one));
        return steps.join(' > ');
    };
    const isOurs = (element) => {
        for (let one = element; one !== null; one = one.parentElement) {
            for (const name of one.classList) if (own.test(name)) return true;
        }
        return false;
    };

    // The ground a text stands on: what its ancestors paint, up to the first that hides what is behind it, and then the
    // page's canvas. Null where a picture is part of it, whose colour is not a style's to say.
    const groundOf = (element) => {
        const layers = [];
        let opacity = 1;
        let ground = null;
        for (let one = element; one !== null; one = one.parentElement) {
            const style = getComputedStyle(one);
            if (style.backgroundImage !== 'none') return null;
            // Inside a drawing nothing paints a background: what a page gives `[role="button"]` stays off its marks.
            const paint = one.ownerSVGElement ? [0, 0, 0, 0] : rgba(style.backgroundColor);
            if (paint[3] === 1 && Number(style.opacity) === 1) {
                ground = paint.slice(0, 3);
                break;
            }
            layers.push([paint, opacity]);
            opacity *= Number(style.opacity);
        }
        ground ??= rgba(canvasIsDark() ? '#121212' : '#ffffff').slice(0, 3);
        for (const [paint, through] of layers.reverse()) ground = over(paint, ground, through);
        return { ground, opacity };
    };
    const canvasIsDark = () => {
        const scheme = getComputedStyle(document.documentElement).colorScheme;
        return /dark/.test(scheme) && (!/light/.test(scheme) || matchMedia('(prefers-color-scheme: dark)').matches);
    };
    // A text drawn in SVG stands on the last shape drawn under it: a rectangle says its colour, and any other shape,
    // whose box is not its outline, leaves the ground unknown.
    const shapeUnder = (text) => {
        const box = text.getBoundingClientRect();
        const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
        let under = null;
        for (const shape of text.ownerSVGElement.querySelectorAll('rect, path, circle, ellipse, polygon, polyline, image')) {
            if (!(shape.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING)) break;
            const at = shape.getBoundingClientRect();
            if (x < at.left || x > at.right || y < at.top || y > at.bottom) continue;
            const { fill, fillOpacity } = getComputedStyle(shape);
            if (shape.localName !== 'image' && (fill === 'none' || rgba(fill)[3] === 0 || Number(fillOpacity) === 0)) continue;
            under = shape;
        }
        return under;
    };

    const measure = (found) => {
        const style = getComputedStyle(found.element);
        const stands = groundOf(found.element);
        if (stands === null) return null;
        let { ground } = stands;
        let inks = [style.webkitTextFillColor];
        if (found.kind === 'drawn text') {
            inks = [style.fill];
            if (style.paintOrder.startsWith('stroke') && style.stroke !== 'none') {
                ground = over(rgba(style.stroke), ground);
            } else if (found.under !== null) {
                const { fill, fillOpacity } = getComputedStyle(found.under);
                if (found.under.localName !== 'rect' || fill.startsWith('url')) return null;
                ground = over(rgba(fill), ground, Number(fillOpacity));
            }
        } else if (found.kind === 'icon') {
            // An icon's shape is seen by its fill or by its stroke, whichever stands out.
            inks = [style.fill, style.stroke];
        }
        const seen = inks.filter((ink) => ink !== 'none' && !ink.startsWith('url') && rgba(ink)[3] * stands.opacity > 0)
            .map((ink) => over(rgba(ink), ground, stands.opacity));
        if (seen.length === 0) return null;
        const letters = seen.reduce((best, one) => (contrast(one, ground) > contrast(best, ground) ? one : best));
        const size = parseFloat(style.fontSize);
        const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
        return { ratio: contrast(letters, ground), least: found.kind === 'icon' || large ? 3 : 4.5, letters: hex(letters), ground: hex(ground) };
    };

    const newPlaces = () => {
        const found = [];
        const add = (element, kind, words) => {
            const at = `${kind} ${place(element)}`;
            if (read.has(at) || element.closest(testsOwn) !== null) return;
            if (!element.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return;
            const box = element.getBoundingClientRect();
            if (box.width < 2 || box.height < 2) return;
            read.add(at);
            if (!isOurs(element) || element.closest(leftOutAt) !== null) return;
            found.push({ element, kind, at, words: words.trim().slice(0, 40), under: kind === 'drawn text' ? shapeUnder(element) : null });
        };
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
        for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
            if (node.nodeType === Node.TEXT_NODE) {
                const holder = node.parentElement;
                if (node.nodeValue.trim() === '' || holder.matches('script, style, option, title, noscript')) continue;
                add(holder, holder instanceof SVGElement ? 'drawn text' : 'text', node.nodeValue);
            } else if (node.matches('input:not([type="checkbox"], [type="radio"], [type="range"], [type="color"], [type="file"], [type="hidden"]), textarea')) {
                if (node.value !== '') add(node, 'text', node.value);
            } else if (node.matches('select')) {
                add(node, 'text', node.selectedOptions[0]?.text ?? '');
            } else if (node.matches('path, circle, rect, line, polyline, polygon')) {
                const icon = node.closest('svg');
                if (icon !== null && icon.clientWidth >= 6 && icon.clientWidth <= 48 && icon.querySelector('text') === null) add(node, 'icon', '');
            }
        }
        return found;
    };

    // Puts the design systems' pages in their dark scheme, which each says on an element of its own (the DemoHost's
    // pages), and answers what puts them back. MudBlazor's is written by its theme provider, and is read where a test
    // turns it on.
    const darken = () => {
        const undo = [];
        for (const one of document.querySelectorAll('[data-mantine-color-scheme="light"]')) {
            one.setAttribute('data-mantine-color-scheme', 'dark');
            undo.push(() => one.setAttribute('data-mantine-color-scheme', 'light'));
        }
        for (const one of document.querySelectorAll('.demo-mui-light')) {
            one.classList.replace('demo-mui-light', 'demo-mui-dark');
            undo.push(() => one.classList.replace('demo-mui-dark', 'demo-mui-light'));
        }
        return () => undo.forEach((put) => put());
    };

    const scan = () => {
        owed = 0;
        last = performance.now();
        if (document.body === null || matchMedia('(forced-colors: active)').matches) return;
        // A test that sets Visual Tokens on the body paints the page in colours of its own.
        if (document.body.getAttribute('style')?.includes('--ex-')) return;
        // Until a stylesheet the page links has come, what is drawn is not yet what the page shows. One that never comes is
        // a console error of its own.
        if ([...document.querySelectorAll('link[rel~="stylesheet"]:not([disabled])')].some((one) => one.sheet === null)) return later();
        // A fade under way is read once it has ended, and never cut short.
        if (document.getAnimations().some((one) => one.playState === 'running' && one.effect.getComputedTiming().endTime !== Infinity)) return later();
        const found = newPlaces();
        if (found.length === 0) return;
        sheets ??= pages.map((page) => {
            const sheet = new CSSStyleSheet();
            sheet.replaceSync(page.css);
            return { ...page, sheet };
        });
        const still = new CSSStyleSheet();
        still.replaceSync('*, *::before, *::after { transition: none !important; }');
        const stood = [...document.adoptedStyleSheets];
        const underWrapper = document.querySelector(wrapped) !== null;
        const settle = () => {
            for (const one of found) void getComputedStyle(one.element).color;
        };
        const tell = (page) => {
            for (const one of found) {
                // MudBlazor's palette is still its light one here (`darken`).
                if (page.dark && one.element.closest('[class*="mud-ex-"]') !== null) continue;
                if (page.within && one.element.closest(page.within) === null) continue;
                const answer = measure(one);
                if (answer !== null && answer.ratio < answer.least - 0.005) {
                    console.error(`${said} ${page.name}: ${answer.ratio.toFixed(2)} to 1, where ${answer.least} is the least; `
                        + `${answer.letters} on ${answer.ground}, "${one.words}" at ${location.pathname}: ${one.at}`);
                }
            }
        };
        // Every page is put on and taken off again before the browser paints, so nothing of it is ever seen, and no
        // transition runs from one to the next.
        document.adoptedStyleSheets = [...stood, still];
        settle();
        try {
            tell({ name: 'as it is shipped' });
            for (const page of sheets) {
                // A Wrapper's page is its design system's, whose own components an application's stylesheet recolours.
                if (page.application && underWrapper) continue;
                document.adoptedStyleSheets = [...stood, still, page.sheet];
                const putBack = page.dark ? darken() : null;
                tell(page);
                putBack?.();
            }
        } finally {
            document.adoptedStyleSheets = [...stood, still];
            settle();
            document.adoptedStyleSheets = stood;
        }
    };
    function later() {
        if (owed === 0) owed = setTimeout(scan, Math.max(30, 120 - (performance.now() - last)));
    }
    new MutationObserver(later).observe(document, {
        subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'disabled', 'aria-selected', 'aria-checked', 'aria-pressed', 'open', 'hidden'],
    });
    for (const type of ['mouseover', 'keyup', 'focusin', 'scroll']) window.addEventListener(type, later, { capture: true, passive: true });
}

/** How every line this writes to the console starts, for the test that provokes one (`expectedErrors`). */
export const UNREADABLE = /^layer 3: text that cannot be read,/;

/** Has every page `context` opens read its text as it comes to stand (Chromium only). */
export async function readTextContrast(context) {
    await context.addInitScript(readInPage, { pages: PAGES, leftOut: LEFT_OUT, testsOwn: A_TESTS_OWN, said: 'layer 3: text that cannot be read,' });
}
