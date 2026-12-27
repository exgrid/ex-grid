// The later script of ExChart's Blazor package (ADR-1024): one file with every part its Script Core loads when one is first
// asked for. In the npm packages each part is a dynamic import of its own, which a Consumer's bundler puts in a file each. A
// NuGet package ships one file for all of them, so an application publishes three scripts of ExChart's and not twenty: the
// module the components import, what it and the later script both read, and the later script.
import fs from 'node:fs';
import path from 'node:path';

/** The modules whose dynamic imports the later script holds. */
const naming = ['chart/src/dom/late-parts.ts', 'chart/src/dom/late-surface.ts'];

/** One such import, as those modules write it. */
const imported = /\bimport\('(\.[^']+)'\)/g;

/** What the later script is called to esbuild, which names its file by it. */
const later = 'later';

/** Puts every module that `naming`'s dynamic imports name in one script, each under a name of its own there. */
export function inOneLaterScript(workspace) {
    const names = new Map();
    const sources = new Map(naming.map(named => {
        const file = path.join(workspace, named);
        return [file, fs.readFileSync(file, 'utf8').replace(imported, (_, specifier) => {
            const part = path.join(path.dirname(file), specifier);
            if (!names.has(part)) names.set(part, `$${names.size}`);
            return `import('${later}').then(script => script.${names.get(part)})`;
        })];
    }));
    const contents = [...names].map(([part, name]) => `export * as ${name} from ${JSON.stringify(part)};`).join('\n');
    return {
        name: 'one-later-script',
        setup(builder) {
            builder.onLoad({ filter: /[\\/]late-[a-z]+\.ts$/ }, ({ path: file }) => (sources.has(file) ? { contents: sources.get(file), loader: 'ts' } : undefined));
            builder.onResolve({ filter: new RegExp(`^${later}$`) }, () => ({ path: later, namespace: 'later' }));
            builder.onLoad({ filter: /.*/, namespace: 'later' }, () => ({ contents, loader: 'js', resolveDir: workspace }));
        },
    };
}
