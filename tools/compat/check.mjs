// `npm run compat`: refuses a script or a stylesheet the packages ship that uses what the oldest Safari or Firefox
// supported does not have (ADR-0017, ADR-0350 section 6). It is held to its fixtures first, as the lint is: an upgrade of the
// data or of the compiler that stopped it finding anything would otherwise pass everything.
//
// A finding is answered in one of two ways: write it another way, or, where a browser without it is still right, say
// so in `allowed` below with the reason. An allowance nothing uses any more fails too.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scriptFeatures, styleFeatures } from './features.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const touchCursor = 'no pointer to shape on iOS, but a mouse one attaches, which iOS shapes itself';

/** Every feature a supported browser lacks and the packages use all the same, and why that browser is still right. */
const allowed = new Map([
    ['Window.devicePixelRatio', 'before 26.4 Safari leaves the page zoom out of it: a line then falls between device pixels under a zoom, and is drawn all the same'],
    ['KeyboardEvent.isComposing', 'Safari says false of the key that ends a composition; every handler asks isImeKey, which reads the key code beside it'],
    ['InputEvent.isComposing', 'the same key; an input event is told apart from it by its type'],
    ['FontFaceSetLoadEvent.fontfaces', 'where the browser has no such event, a hidden line in the font says that a face arrived (observeFontLoading)'],
    ['FontFaceSet loadingdone', 'Safari names the event and never fires it, as the line above answers'],
    ['FontFaceSet loadingerror', 'Safari names the event and never fires it: a face that failed is not told there (ADR-0630)'],
    ['Clipboard clipboardchange', 'asked for before it is heard; a browser without it draws no Copied Range (ADR-0170)'],
    ['Element contextmenu', 'iOS sends none; the grid\'s long press opens the menu there (ADR-0700)'],
    ['Element wheel', 'iOS scrolls by touch, which begins with the pointerdown heard beside it'],
    ['Element touchend', 'a Mac has no touch to end'],
    ['cursor: default', touchCursor],
    ['cursor: pointer', touchCursor],
    ['cursor: grab', touchCursor],
    ['cursor: grabbing', touchCursor],
    ['cursor: col-resize', touchCursor],
    ['cursor: row-resize', touchCursor],
    ['cursor: ew-resize', touchCursor],
    ['cursor: move', touchCursor],
    ['cursor: nwse-resize', touchCursor],
    ['cursor: nesw-resize', touchCursor],
    ['cursor: progress', touchCursor],
    ['cursor: crosshair', touchCursor],
    ['resize: none', 'iOS gives a text field no handle to be rid of'],
    ['accent-color', 'before 26.2 a checkbox takes the colour without its tick being kept legible on it, on the Wrapper theme\'s own colours'],
    ['forced-color-adjust', 'Safari has no forced colours for it to step out of'],
    ['forced-color-adjust: none', 'Safari has no forced colours for it to step out of'],
    ['forced-color-adjust: auto', 'Safari has no forced colours for it to step back into'],
    ['scroll-initial-target', 'a timeline opens at its first date there, not at the first the report shows, and scrolls the same (ADR-0883)'],
    ['scroll-initial-target: nearest', 'a timeline opens at its first date there, not at the first the report shows, and scrolls the same (ADR-0883)'],
    ['resize', 'iOS shows a text area no grip; it scrolls'],
    ['resize: vertical', 'iOS shows a text area no grip; it scrolls'],
    ['field-sizing', 'before 26.2 the field of a sheet\'s name is as wide as a field is by default, within its own least and most'],
    ['field-sizing: content', 'before 26.2 the field of a sheet\'s name is as wide as a field is by default, within its own least and most'],
    ['overflow-anchor', 'a Safari before 27 takes no scroll anchors for it to keep out of'],
    ['overflow-anchor: none', 'a Safari before 27 takes no scroll anchors for it to keep out of'],
    ['-webkit-touch-callout', 'iOS\'s own, for its long press; no other browser has the callout it turns off'],
    ['text-decoration: wavy', '-webkit-text-decoration stands before it, which is how Safari has the style before 26.2'],
    ['::-webkit-scrollbar', 'Firefox takes the bar\'s colour from scrollbar-color, set for it, and keeps its own width, which it reports (ADR-0029)'],
    ['::-webkit-scrollbar-thumb', 'iOS draws its own scrollbars over the content, which take no room; Firefox as the line above'],
    ['::-webkit-scrollbar-corner', 'iOS draws its own scrollbars over the content, which take no room; Firefox as the line above'],
    ['scrollbar-color', 'read only where ::-webkit-scrollbar is not, and Safari has that'],
    ['::spelling-error', 'Firefox marks a word with an underline and paints its text no second time, which is what the rule takes away (ADR-0057)'],
    ['::grammar-error', 'Firefox marks no grammar'],
    ['text-box-trim', 'a Firefox before 154 trims no label, so there is no trim to undo'],
    ['text-box-trim: none', 'a Firefox before 154 trims no label, so there is no trim to undo'],
    ['::selection', 'on iOS a Reference\'s characters keep their colour while selected; the selection is still seen'],
]);

const listed = features => (features === undefined || features.size === 0 ? 'nothing' : [...features].toSorted().join(', '));

/** What the fixture's markers say each line must draw: line to features. */
function expected(file) {
    const wanted = new Map();
    fs.readFileSync(file, 'utf8').split('\n').forEach((text, index) => {
        const marker = /(?:\/\/|\/\*) expect: (.+?)(?: \*\/)?$/.exec(text);
        if (marker !== null) wanted.set(index + 1, new Set(marker[1].split(',').map(each => each.trim())));
    });
    return wanted;
}

function holdsToFixture(file, features) {
    const wanted = expected(file);
    const drawn = new Map();
    for (const { feature, at } of features([file], root).found) {
        for (const place of at) {
            const line = Number(/:(\d+)/.exec(place)[1]);
            drawn.set(line, (drawn.get(line) ?? new Set()).add(feature));
        }
    }
    const wrong = [...new Set([...wanted.keys(), ...drawn.keys()])].filter(line => listed(wanted.get(line)) !== listed(drawn.get(line)));
    for (const line of wrong) {
        console.error(`${path.relative(root, file)}:${line}: the check must find ${listed(wanted.get(line))}, and found ${listed(drawn.get(line))}.`);
    }
    return wanted.size > 0 && wrong.length === 0;
}

const fixture = name => path.join(root, 'tools/compat/fixtures', name);
if (![holdsToFixture(fixture('features.ts'), scriptFeatures), holdsToFixture(fixture('features.css'), styleFeatures)].every(Boolean)) {
    console.error('The check no longer finds what its fixtures hold (tools/compat/fixtures/). Fix it before trusting a green one.');
    process.exit(1);
}

// What runs in a browser: every package's sources but the MCP server's, which runs in Node, and the stylesheets as they
// ship. The geometry a script or a component writes inline is not read here.
const scripts = fs.globSync('packages/*/src/**/*.{ts,tsx}', { cwd: root, exclude: ['packages/mcp/**'] }).map(file => path.join(root, file));
const styles = fs.globSync(['dotnet/src/*/wwwroot/*.min.css', 'packages/*/styles.css'], { cwd: root }).map(file => path.join(root, file));
const read = [scriptFeatures(scripts, root), styleFeatures(styles, root)];
const found = read.flatMap(each => each.found);
const refused = found.filter(({ feature }) => !allowed.has(feature));
for (const { feature, lacks, at } of refused) {
    console.error(`${feature}: ${lacks}. Used at ${at.slice(0, 3).join(', ')}${at.length > 3 ? ` and ${at.length - 3} more` : ''}.`);
}
const used = new Set(found.map(({ feature }) => feature));
const unused = [...allowed.keys()].filter(feature => !used.has(feature));
for (const feature of unused) console.error(`${feature}: allowed in tools/compat/check.mjs, and nothing uses it, or every supported browser has it now. Remove the allowance.`);
if (refused.length > 0) console.error('Write it another way, or allow it in tools/compat/check.mjs with the reason that a browser without it is still right (ADR-0017).');
if (refused.length > 0 || unused.length > 0) process.exit(1);
console.log(`${scripts.length} scripts and ${styles.length} stylesheets use ${read[0].count + read[1].count} features of the browser's; every supported Safari and Firefox has them, or is allowed for by name.`);
