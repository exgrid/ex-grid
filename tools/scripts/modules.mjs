// Builds a package's modules as files of their own (ADR-1020): every module src/index.ts reaches, at its own path under
// dist/, importing the others by relative names a browser and Node read as they stand. A Consumer's bundler then leaves
// out what the application does not reach, which it cannot do as well inside one large module.
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

/** What each module is written by, and what a bundle that reaches them is asked about. */
const options = {
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    logLevel: 'warning',
};

/**
 * Writes `packageDir`'s modules into its dist/, each with its source map. Its own are at their paths under src/, and those
 * it takes from packages/shared, which is no package, at theirs under dist/shared/. What `external` names stays an import
 * of the package it comes from. A JSON file is written into the module that reads it.
 */
export async function buildModules(packageDir, external) {
    const src = path.join(packageDir, 'src');
    const shared = path.join(path.dirname(packageDir), 'shared', 'src');
    const outdir = path.join(packageDir, 'dist');
    const { metafile } = await build({
        ...options, external, entryPoints: [path.join(src, 'index.ts')], absWorkingDir: packageDir, outdir, write: false, metafile: true,
    });
    const reached = Object.keys(metafile.inputs).map(input => path.resolve(packageDir, input)).filter(file => !file.endsWith('.json'));
    /** A module's path under dist/, without its extension. */
    const placeOf = file => {
        const own = path.relative(src, file);
        const taken = path.relative(shared, file);
        const place = !own.startsWith('..') ? own : !taken.startsWith('..') ? path.join('shared', taken) : undefined;
        if (place === undefined) throw new Error(`${packageDir} takes ${file}, another package's: name that package in its dependencies.`);
        return place.replace(/\.tsx?$/, '').split(path.sep).join('/');
    };
    const files = new Map(reached.map(file => [placeOf(file), file]));
    if (files.size !== reached.length) throw new Error(`Two modules of ${packageDir} have one place in its dist/.`);
    await build({
        ...options,
        external,
        entryPoints: Object.fromEntries(files),
        absWorkingDir: packageDir,
        outdir,
        sourcemap: true,
        plugins: [{
            name: 'modules-stay-apart',
            setup(building) {
                building.onResolve({ filter: /^\./ }, async ({ path: asked, importer, resolveDir, kind, pluginData }) => {
                    if (pluginData === resolving || kind === 'entry-point' || asked.endsWith('.json')) return undefined;
                    const { path: file, errors } = await building.resolve(asked, { importer, resolveDir, kind, pluginData: resolving });
                    if (errors.length > 0) return { errors };
                    const from = path.posix.dirname(placeOf(importer));
                    const to = path.posix.relative(from, `${placeOf(file)}.js`);
                    return { path: to.startsWith('.') ? to : `./${to}`, external: true };
                });
            },
        }],
    });
}

const resolving = Symbol('resolved by esbuild itself');

const imports = /^\s*(?:import|export)\b[^'";]*?\bfrom\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)|\b(?:__)?require\(\s*['"]([^'"]+)['"]\s*\)|^\/\/\/\s*<reference\s+types=['"]([^'"]+)['"]/gm;

/** What a module or a declaration file asks for: a static import or re-export as a statement of its own, a dynamic import
 * or an import type, a require esbuild left for a module it did not bundle, and a reference to a package's types. */
export function importsOf(source) {
    return [...new Set([...source.matchAll(imports)].map(match => match.slice(1).find(group => group !== undefined)))];
}

/**
 * Follows a package's modules from `entry`, a path inside `dir`, by what each imports. Answers the files reached, by their
 * paths in `dir`, the specifiers each asks another package for, and the relative ones that name no file.
 */
export function followModules(dir, entry) {
    const files = new Map();
    const missing = [];
    const waiting = [entry];
    for (let file = waiting.pop(); file !== undefined; file = waiting.pop()) {
        if (files.has(file)) continue;
        const asked = importsOf(fs.readFileSync(path.join(dir, file), 'utf8'));
        files.set(file, asked.filter(specifier => !specifier.startsWith('.')));
        for (const specifier of asked.filter(name => name.startsWith('.'))) {
            const target = path.posix.join(path.posix.dirname(file), specifier);
            if (target.startsWith('..') || !fs.existsSync(path.join(dir, target))) missing.push({ file, specifier });
            else waiting.push(target);
        }
    }
    return { files, missing };
}
