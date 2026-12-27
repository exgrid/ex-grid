// Builds the script a Blazor adapter imports (ADR-0350 sections 7 and 9, ADR-0370 section 1, ADR-0411): the
// product's bridge and Script Core, read from their sources and bundled into one minified ES module with its source
// map, which the product's NuGet package ships: ExGrid's `ex-grid-core`, from packages/blazor, ExPivot's `ex-pivot`,
// from packages/pivot-blazor, ExSheet's `ex-sheet`, from packages/sheet-blazor, ExChart's `ex-chart-core`, from
// packages/chart-blazor, and ExBoard's `ex-board`, from packages/board-blazor. Nothing here is published to npm.
//
// `@ex-grid/core` and `@ex-grid/data` are bundled once, into the Shared Script ExGrid ships beside its bridge, and every
// product's module imports what it takes of them from it (ADR-0411). It is two files (ADR-1023, shared-script.mjs):
// `ex-grid-base.min.js`, all that a product that draws no grid loads (--over-base), and `ex-grid-script.min.js`, the rest.
// Each has one address, the plain one with the first twelve hex digits of the Shared Script's stamp as `?v=`, so a page with
// several products loads them once. ExGrid's build writes them (--ships-shared); every other product's reads the same
// sources for the stamp, which the addresses carry and its module expects.
//
// Each package asks for the files it was built with (ADR-0123): the module answers `stamp()`, the SHA-256 of
// every source it was bundled from and of the Shared Script's stamp, and the component compares it with the stamp it
// was built with before it attaches anything. The module answers another text when the Shared Script the browser
// handed it is not the one it was built with, so that one is refused the same way. Beside the module this writes `<name>.stamp.json`: the stamp, and the version the module's
// address carries, the first twelve hex digits of the shipped file's own SHA-256. Given --cs, it also writes both as
// the C# constants the product's build compiles (`ScriptCoreAsset`, in --namespace).
//
// ExBoard ships a second script, `ex-board-sheet` (--later-sheet, ADR-0803): ExSheet's Script Core and its engine, from
// packages/board-blazor's sheet-script.ts, which its module imports by address only once a Board holds a sheet. In the
// module, later-sheet.ts stands in place of the two packages. The module's stamp covers the second script's, and it checks
// the second's before it uses it.
//
// ExChart ships two more files (--later-script, ADR-1024): `ex-chart-core-later-<hash>`, with the parts its Script Core loads
// when one is first asked for (later-script.mjs), and `ex-chart-core-chunk-<hash>`, which that and the module both read. A name
// carries the hash of what the file holds, so under it the browser is handed what this build wrote or nothing, and neither needs
// a stamp. `<name>.files.txt`, beside the stamp, names both and their maps, which the product's build adds to the package.
//
// Run from the adapter's workspace, as its `npm run build`, or by the product's build:
//
//   node ../../tools/scripts/build-blazor.mjs [--name <module>] [--out <directory>] [--stamp <file>] [--cs <file>] [--namespace <C# namespace>] [--ships-shared] [--over-base] [--later-sheet] [--later-script]
//
// The module and its map go to --out, dist/ unless given; the stamp to --stamp, beside them unless given. The ExGrid
// build puts the stamp and the constants outside what the package serves.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inOneLaterScript } from './later-script.mjs';
import { baseName, blazorBuild, scriptName, sharedBundles, sharedCovers, sharedSettings, sharing, takesOnlyListed } from './shared-script.mjs';

const here = process.cwd();
// The folder of the packages, whose sources the bundles are built from and their maps name.
const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'packages');
const argument = (flag, otherwise) => {
    const at = process.argv.indexOf(flag);
    return at < 0 ? otherwise : process.argv[at + 1];
};
const out = path.resolve(argument('--out', path.join(here, 'dist')));
const name = argument('--name', 'ex-grid-core');
const namespace = argument('--namespace', 'ExGrid.Components');
const stampFile = path.resolve(argument('--stamp', path.join(out, `${name}.stamp.json`)));
const cs = argument('--cs', null);
const csFile = cs === null ? null : path.resolve(cs);
const shipsShared = process.argv.includes('--ships-shared');
const overBase = process.argv.includes('--over-base');
const laterSheet = process.argv.includes('--later-sheet');
const laterScript = process.argv.includes('--later-script');

/** Where a product's module finds the Shared Script: beside ExGrid's bridge, or in ExGrid's folder of `_content/` from any
 * other package's. */
const sharedFolder = shipsShared ? './' : '../ExGrid/';

const hashOf = (text) => createHash('sha256').update(text.replace(/\r\n/g, '\n'), 'utf8').digest('hex');

const common = blazorBuild(workspace);
const { alias } = common;

/** The SHA-256 of every source a build reads, in an order that never depends on the file system, by path relative
 * to the workspace and content, after what else the stamp is to cover. */
async function stampOf(settings, define, covered) {
    const probe = await build({ ...settings, splitting: false, write: false, metafile: true, define });
    const inputs = Object.keys(probe.metafile.inputs)
        .filter(input => !/^(shared|later):/.test(input))
        .map(input => path.resolve(process.cwd(), input))
        .map(file => [path.relative(workspace, file).split(path.sep).join('/'), file])
        .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const sources = inputs.map(([relative, file]) => `${relative}\n${fs.readFileSync(file, 'utf8')}`);
    return { stamp: hashOf([...covered, ...sources].join('\n')), count: inputs.length };
}

/** What the build wrote beside a module it split, by where each file is, and its text. */
const beside = new Map();

/** Builds one module into `outfile`, its map beside it naming each source by its place in the workspace; answers the
 * shipped text, which must answer `stamp`. */
async function bundle(settings, outfile, label, stamp, define) {
    const place = settings.splitting === true
        ? { outdir: path.dirname(outfile), entryNames: path.basename(outfile, '.js'), chunkNames: `${label}-[name]-[hash].min` } : { outfile };
    const { metafile } = await build({
        ...settings,
        ...place,
        metafile: true,
        minify: true,
        charset: 'utf8',
        sourcemap: 'linked',
        sourcesContent: true,
        banner: { js: `/*! ${label}.js sha256:${stamp} - built by tools/scripts/build-blazor.mjs (ADR-0123) from the Script Core's sources */` },
        define,
    });
    for (const output of Object.keys(metafile.outputs).filter(file => file.endsWith('.map'))) {
        const mapFile = path.resolve(output);
        const map = JSON.parse(fs.readFileSync(mapFile, 'utf8'));
        map.sources = map.sources.map(source => path.relative(workspace, path.resolve(path.dirname(mapFile), source)).split(path.sep).join('/'));
        fs.writeFileSync(mapFile, `${JSON.stringify(map)}\n`);
        const file = mapFile.slice(0, -'.map'.length);
        const text = fs.readFileSync(file, 'utf8');
        takesOnlyListed(text, file, overBase);
        if (file !== outfile) beside.set(file, text);
    }
    const shipped = fs.readFileSync(outfile, 'utf8');
    if (!shipped.includes(`"${stamp}"`)) throw new Error(`${outfile} does not answer its stamp; see ADR-0123`);
    return shipped;
}

fs.mkdirSync(out, { recursive: true });

// The Shared Script's stamp, which both its files answer, and their addresses.
const shared = await stampOf(sharedSettings(common, workspace), { EX_SHARED_SHA256: '""' }, sharedCovers);
const addressOf = file => `${sharedFolder}${file}.min.js?v=${shared.stamp.slice(0, 12)}`;
const sharedAddresses = { base: addressOf(baseName), script: addressOf(scriptName) };
const covered = `the Shared Script\n${shared.stamp}`;
const sharedDefine = { EX_SHARED_SHA256: JSON.stringify(shared.stamp) };
const sharedSaid = [];
if (shipsShared) {
    for (const [file, settings] of Object.entries(await sharedBundles(common, workspace, sharedDefine, sharedAddresses.base))) {
        const text = await bundle(settings, path.join(out, `${file}.min.js`), file, shared.stamp, sharedDefine);
        sharedSaid.push(`${path.relative(process.cwd(), path.join(out, `${file}.min.js`))}: ${text.length} bytes, the Shared Script's, from ${shared.count} sources`);
    }
}
const fromShared = await sharing(common, workspace, sharedAddresses, overBase);

/** Builds ExBoard's second script (ADR-0803), and answers what the module is built with: its address, its stamp, and
 * later-sheet.ts in the packages' place. */
async function sheetScript() {
    const sheetName = `${name}-sheet`;
    const ownSettings = { ...common, entryPoints: [path.join(here, 'src/sheet-script.ts')], plugins: [fromShared] };
    const own = await stampOf(ownSettings, { EX_SOURCE_SHA256: '""' }, [covered]);
    const file = path.join(out, `${sheetName}.min.js`);
    const text = await bundle(ownSettings, file, sheetName, own.stamp, { EX_SOURCE_SHA256: JSON.stringify(own.stamp) });
    const address = `./${sheetName}.min.js?v=${hashOf(text).slice(0, 12)}`;
    const later = path.join(here, 'src/later-sheet.ts');
    return {
        covered: [`${sheetName}\n${own.stamp}`],
        define: { EX_SHEET_ADDRESS: JSON.stringify(address), EX_SHEET_EXPECTED_SHA256: JSON.stringify(own.stamp) },
        alias: { ...alias, '@ex-grid/sheet': later, '@ex-grid/sheet-engine': later },
        plugins: [{ name: 'the-sheet-script', setup(builder) { builder.onResolve({ filter: /-sheet\.min\.js\?v=/ }, () => ({ path: address, external: true })); } }],
        address,
        said: `${path.relative(process.cwd(), file)}: ${text.length} bytes from ${own.count} sources`,
    };
}

const sheet = laterSheet ? await sheetScript() : null;
const settings = { ...common, entryPoints: [path.join(here, 'src/index.ts')], alias: sheet === null ? alias : sheet.alias, plugins: [fromShared, ...(sheet === null ? [] : sheet.plugins), ...(laterScript ? [inOneLaterScript(workspace)] : [])], splitting: laterScript };
const expected = { EX_SHARED_EXPECTED_SHA256: JSON.stringify(shared.stamp), ...(sheet === null ? {} : sheet.define) };
const { stamp, count } = await stampOf(settings, { EX_SOURCE_SHA256: '""', ...expected }, [covered, ...(sheet === null ? [] : sheet.covered)]);
const outfile = path.join(out, `${name}.min.js`);
const shipped = await bundle(settings, outfile, name, stamp, { EX_SOURCE_SHA256: JSON.stringify(stamp), ...expected });
const everything = [shipped, ...beside.values()].join('\n');
const takes = Object.fromEntries(Object.entries(sharedAddresses).map(([part, address]) => [part, everything.includes(address)]));
if (!takes.base || takes.script === overBase) throw new Error(`${outfile} takes ${overBase ? 'only the first file' : 'both files'} of the Shared Script, and what was built does not; see ADR-1023`);
// One that takes the second file and never asks for its stamp would run over another build's.
if (takes.script && !/\bsharedStamp\b/.test(shipped)) throw new Error(`${outfile} does not ask ${scriptName} for its stamp; see ADR-0411`);
if (sheet !== null && !shipped.includes(sheet.address)) throw new Error(`${outfile} does not import the script for sheets at ${sheet.address}; see ADR-0803`);
const version = hashOf(shipped).slice(0, 12);
fs.mkdirSync(path.dirname(stampFile), { recursive: true });
if (laterScript) {
    if (beside.size !== 2) throw new Error(`${outfile} was built with ${[...beside.keys()].join(', ')} beside it, and not with one later script and one file that both read; see ADR-1024`);
    // What the last build wrote under names that this one gives nothing: its own files, by its own list.
    const listFile = stampFile.replace(/(\.stamp)?\.json$/, '.files.txt');
    const written = [...beside.keys()].flatMap(file => [path.basename(file), `${path.basename(file)}.map`]);
    const last = fs.existsSync(listFile) ? fs.readFileSync(listFile, 'utf8').split('\n') : [];
    for (const old of last.filter(file => file.startsWith(`${name}-`) && !written.includes(file))) fs.rmSync(path.join(out, path.basename(old)), { force: true });
    fs.writeFileSync(listFile, `${written.join('\n')}\n`);
}
fs.writeFileSync(stampFile, `${JSON.stringify({ stamp, version, shared: { stamp: shared.stamp, version: shared.stamp.slice(0, 12) } })}\n`);
if (csFile !== null) {
    fs.mkdirSync(path.dirname(csFile), { recursive: true });
    fs.writeFileSync(csFile, [
        '// <auto-generated>Written by tools/scripts/build-blazor.mjs as the product builds (ADR-0123, ADR-0350 section 7).</auto-generated>',
        `namespace ${namespace};`,
        '',
        '/// <summary>The Script Core\'s module as this build of the product ships it.</summary>',
        'internal static class ScriptCoreAsset',
        '{',
        '    /// <summary>The first 12 hex digits of the SHA-256 of the shipped module: the version its address carries.</summary>',
        `    internal const string Version = "${version}";`,
        '',
        '    /// <summary>The SHA-256 of every source the module was bundled from, which it answers: its stamp.</summary>',
        `    internal const string Stamp = "${stamp}";`,
        '}',
        '',
    ].join('\n'));
}
console.log(`${path.relative(process.cwd(), outfile)}: ${shipped.length} bytes from ${count} sources, version ${version}`);
for (const [file, text] of beside) console.log(`${path.relative(process.cwd(), file)}: ${text.length} bytes`);
if (sheet !== null) console.log(sheet.said);
for (const said of sharedSaid) console.log(said);
