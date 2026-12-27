// The Shared Script (ADR-0411), which ships as two files beside ExGrid's bridge (ADR-1023): `ex-grid-base.min.js`, what a
// product that draws no grid takes, and `ex-grid-script.min.js`, the rest, which imports the first. Their entries are
// blazor/src/base.ts and blazor/src/shared.ts, `@ex-grid/blazor-base` and `@ex-grid/blazor-shared` to a product's sources, which
// list every name its module may take of `@ex-grid/core` and `@ex-grid/data` too. `sharing` puts the two files in place of all
// four in a product's build, and `takesOnlyListed` fails the build of a module that takes a name neither entry lists.
//
// A source stands in one of the two files, never in both, so a page that loads both runs one core. The first file holds each
// source that base.ts reaches. What the rest takes of such a source crosses under a name of its own: `$`, the source's number
// and the name. What crosses may reach sources base.ts does not, which then stand in the first file too, so the division is
// made again until it changes nothing.
import { build, version } from 'esbuild';
import path from 'node:path';

export const baseName = 'ex-grid-base';
export const scriptName = 'ex-grid-script';

/** What every Blazor script is built with. The packages are read from their sources, in `workspace`, so a script is the
 * checkout's code and needs no build of them. */
export const blazorBuild = workspace => ({
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    legalComments: 'none',
    logLevel: 'warning',
    alias: {
        '@ex-grid/core': path.join(workspace, 'core/src/index.ts'),
        '@ex-grid/data': path.join(workspace, 'data/src/index.ts'),
        '@ex-grid/pivot': path.join(workspace, 'pivot/src/index.ts'),
        '@ex-grid/chart': path.join(workspace, 'chart/src/index.ts'),
        // What draws a 3D surface, which ExChart's script loads with the first one (ADR-1024).
        '@ex-grid/chart-later': path.join(workspace, 'chart/src/dom/late-surface.ts'),
        '@ex-grid/pivot-chart': path.join(workspace, 'pivot-chart/src/index.ts'),
        '@ex-grid/pivot-engine': path.join(workspace, 'pivot-engine/src/index.ts'),
        '@ex-grid/sheet': path.join(workspace, 'sheet/src/index.ts'),
        '@ex-grid/sheet-engine': path.join(workspace, 'sheet-engine/src/index.ts'),
        '@ex-grid/board': path.join(workspace, 'board/src/index.ts'),
        // ExPivot's bridge for a C# Pivot Source, which ExBoard's asks a pivot over a source through too, and its Razor slots' kinds.
        '@ex-grid/pivot-blazor': path.join(workspace, 'pivot-blazor/src/for-board.ts'),
        // ExChart's Razor slots' kinds, which ExBoard's dresses its charts with.
        '@ex-grid/chart-blazor': path.join(workspace, 'chart-blazor/src/razor-slots.ts'),
    },
});

const entriesOf = workspace => ({ base: path.join(workspace, 'blazor/src/base.ts'), script: path.join(workspace, 'blazor/src/shared.ts') });

/** The build whose sources the Shared Script's stamp covers, and what it covers beside them: which source reaches which is
 * esbuild's to say, so the files of two esbuilds never pass for one build. */
export const sharedSettings = (common, workspace) => ({ ...common, entryPoints: [entriesOf(workspace).script] });
export const sharedCovers = [`esbuild ${version}`];

/** One order for every machine: that of the characters. */
const inOrder = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** The names that what esbuild wrote imports from `address`. */
function namesTaken(text, address) {
    const imports = [...text.matchAll(/\bimport\s*\{([^}]*)\}\s*from\s*"([^"]*)"/g)].filter(([, , from]) => from === address);
    return new Set(imports.flatMap(([, names]) => names.split(',').map(entry => entry.trim().split(/\s+as\s+/)[0])).filter(name => name !== ''));
}

/** Hands on each of `names` from `address`, in a statement of its own: esbuild keeps or drops a whole one, and what is built
 * must import what it takes and no more. */
const reexports = (names, address) => names.map(name => `export { ${name} } from ${JSON.stringify(address)};`);

/** The names each of `files` exports, in their order: through what it imports where `bundled`, and else its own alone. */
async function exportsOf(common, workspace, files, bundled) {
    const settings = bundled ? common : { ...common, alias: undefined, bundle: false };
    const { metafile } = await build({ ...settings, entryPoints: files, write: false, metafile: true, outdir: path.join(workspace, 'blazor/dist'), outbase: workspace });
    const exported = new Map(Object.values(metafile.outputs).map(output => [path.resolve(output.entryPoint), output.exports]));
    return files.map(file => exported.get(file));
}

/** The sources something of which stands in what a build wrote. */
const standing = ({ metafile }) => Object.values(metafile.outputs)
    .flatMap(output => Object.entries(output.inputs))
    .filter(([input, { bytesInOutput }]) => bytesInOutput > 0 && !input.startsWith('<'))
    .map(([input]) => path.resolve(input));

/** The rest of the Shared Script, over `crossing`: the sources of the first file, by the names each hands over at `address`. */
const overFirst = (crossing, address) => ({
    name: 'the-first-file',
    setup(builder) {
        const asked = Symbol('asked');
        builder.onResolve({ filter: /.*/ }, async ({ path: named, kind, resolveDir, importer, namespace, pluginData }) => {
            if (namespace === 'crossing') return { path: named, external: true, sideEffects: false };
            if (kind === 'entry-point' || pluginData === asked) return undefined;
            const found = await builder.resolve(named, { kind, resolveDir, importer, pluginData: asked });
            return crossing.has(found.path) ? { path: found.path, namespace: 'crossing', sideEffects: false } : found;
        });
        builder.onLoad({ filter: /.*/, namespace: 'crossing' }, ({ path: source }) => ({ contents: reexports(crossing.get(source), address).join('\n'), loader: 'js' }));
    },
});

/** The settings each of the two files is built with, by its name; `address` is where the second finds the first. */
export async function sharedBundles(common, workspace, define, address) {
    const entries = entriesOf(workspace);
    const written = async settings => await build({ ...settings, define, write: false, metafile: true });
    const [listed] = await exportsOf(common, workspace, [entries.base], true);
    let sources = standing(await written({ ...common, entryPoints: [entries.base] })).filter(source => source !== entries.base).toSorted(inOrder);
    for (;;) {
        const exported = await exportsOf(common, workspace, sources, false);
        const crossing = new Map(sources.map((source, i) => [source, exported[i].map(name => `$${i}_${name} as ${name}`)]));
        const second = { ...common, entryPoints: [entries.script], plugins: [overFirst(new Map([...crossing, [entries.base, listed]]), address)] };
        const [{ text }] = (await written(second)).outputFiles;
        const crossed = [...namesTaken(text, address)].filter(name => !listed.includes(name)).toSorted(inOrder).flatMap(name => {
            const [, i, plain] = /^\$(\d+)_(.*)$/.exec(name);
            return reexports([`${plain} as ${name}`], sources[Number(i)]);
        });
        const first = { ...common, stdin: { contents: [`export * from ${JSON.stringify(entries.base)};`, ...crossed].join('\n'), resolveDir: workspace, loader: 'ts' } };
        const further = standing(await written(first)).filter(source => source !== entries.base && !sources.includes(source));
        if (further.length === 0) return { [baseName]: first, [scriptName]: second };
        sources = [...sources, ...further].toSorted(inOrder);
    }
}

/** What a product's sources name the Shared Script by, and where a name neither entry lists is said to come from. */
const named = /^@ex-grid\/(core|data|blazor-base|blazor-shared)$/;
const unlisted = 'a name the Shared Script does not list';

/** Takes the core, the data and what every adapter shares from the Shared Script: each name from the file that lists it, at its
 * address, and from the first file alone where `baseOnly`. */
export async function sharing(common, workspace, addresses, baseOnly) {
    const entries = entriesOf(workspace);
    const packages = ['core', 'data'].map(name => path.join(workspace, name, 'src/index.ts'));
    const [base, script, ...whole] = await exportsOf(common, workspace, [entries.base, entries.script, ...packages], true);
    const second = baseOnly ? [] : script.filter(name => !base.includes(name));
    const listed = new Set([...base, ...second]);
    const others = [...new Set([script, ...whole].flat())].filter(name => !listed.has(name));
    const contents = [...reexports(base, addresses.base), ...reexports(second, addresses.script), ...reexports(others, unlisted)].join('\n');
    return {
        name: 'from-the-shared-script',
        setup(builder) {
            builder.onResolve({ filter: named }, () => ({ path: 'the Shared Script', namespace: 'shared', sideEffects: false }));
            builder.onLoad({ filter: /.*/, namespace: 'shared' }, () => ({ contents, loader: 'js' }));
            builder.onResolve({ filter: /.*/, namespace: 'shared' }, ({ path: address }) => ({ path: address, external: true, sideEffects: false }));
        },
    };
}

/** Refuses what a product's build wrote where it takes a name neither entry lists, and says which. */
export function takesOnlyListed(text, label, baseOnly) {
    const names = [...namesTaken(text, unlisted)];
    if (names.length === 0) return;
    const entry = `packages/blazor/src/${baseOnly ? 'base' : 'shared'}.ts`;
    throw new Error(`${label} takes ${names.join(', ')} from the Shared Script, which does not offer ${names.length === 1 ? 'it' : 'them'}: list ${names.length === 1 ? 'it' : 'them'} in ${entry} (ADR-1023)`);
}

/** The names what a product's build wrote takes of each file of the Shared Script. */
export const takenOf = (text, addresses) => ({ base: namesTaken(text, addresses.base), script: namesTaken(text, addresses.script) });
