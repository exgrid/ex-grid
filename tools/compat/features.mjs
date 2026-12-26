// What a script and a stylesheet ask of a browser, looked up in MDN's compatibility data
// (@mdn/browser-compat-data), for check.mjs beside this.
//
// A script is read with the type checker, so `list.toSorted()` is Array's and `signal.any` AbortSignal's
// whatever the variables are called, and an event is looked up on what hears it. What it does not see, it cannot
// refuse: an option's member (`{ preventScroll: true }`), and a name that is not written where it is read.
import bcd from '@mdn/browser-compat-data' with { type: 'json' };
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import postcss from 'postcss';

// TypeScript 7 has no JavaScript API. API Extractor, which holds the packages to their public surface, brings the
// compiler that has one.
const require = createRequire(import.meta.url);
const ts = createRequire(require.resolve('@microsoft/api-extractor'))('typescript');

/**
 * The browsers the check holds the packages to, by the name the data gives each, and the oldest version of it that
 * is supported (ADR-0017).
 */
export const floors = Object.freeze({ safari: 26, safari_ios: 26, firefox: 153 });

const statementsOf = (compat, browser) => [compat.support[browser] ?? []].flat();
const versionOf = version => (typeof version === 'string' && /^≤?\d/.test(version) ? Number.parseFloat(version.replace('≤', '')) : undefined);

/** Whether a support statement holds in the floor's version, its prefix aside. */
function holds(statement, floor) {
    const added = versionOf(statement.version_added);
    const removed = versionOf(statement.version_removed);
    return added !== undefined && added <= floor && (removed === undefined || removed > floor)
        && statement.flags === undefined && statement.alternative_name === undefined;
}

/**
 * What a feature lacks in the oldest browsers supported, in words, or undefined where every one has it. `prefixed`
 * says whether the feature stands beside itself under a prefix.
 */
function lacking(compat, prefixed = () => false) {
    const lacks = [];
    for (const [browser, floor] of Object.entries(floors)) {
        const statements = statementsOf(compat, browser);
        if (statements.length === 0) continue; // The data says nothing of this browser.
        const held = statements.filter(statement => holds(statement, floor) && (statement.prefix === undefined || prefixed(statement.prefix)));
        if (held.some(statement => statement.partial_implementation !== true)) continue;
        const first = statements[0];
        const since = held.length > 0 ? 'has it in part' : first.version_added === false ? 'does not have it'
            : first.prefix !== undefined ? `has it as ${first.prefix}` : `has it from ${first.version_added}`;
        lacks.push(`${browser} ${since}`);
    }
    return lacks.length === 0 ? undefined : lacks.join(', ');
}

const { api, css, javascript: { builtins } } = bcd;

function memberCompat(owner, member) {
    const name = owner.replace(/Constructor$/, '');
    const inApi = api[name];
    const inBuiltins = builtins[name] ?? builtins.Intl[name];
    const found = inApi?.[member] ?? inApi?.[`${member}_static`] ?? inApi?.[`${member}_event`] ?? inBuiltins?.[member]
        ?? (['Window', 'WindowOrWorkerGlobalScope'].includes(name) ? api[member] : undefined);
    return found?.__compat;
}

// A global function is the window's member too, such as requestIdleCallback.
const globalCompat = name => (api[name] ?? builtins[name] ?? api.Window[name])?.__compat;

/** The name of the global a call or a test reads by a string, such as Temporal in Reflect.get(globalThis, 'Temporal'). */
function globalNamed(node) {
    const isGlobal = each => ts.isIdentifier(each) && ['globalThis', 'window', 'self'].includes(each.text);
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText() === 'Reflect') {
        const [target, name] = node.arguments;
        return target !== undefined && isGlobal(target) && name !== undefined && ts.isStringLiteralLike(name) ? name.text : undefined;
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.InKeyword) {
        return isGlobal(node.right) && ts.isStringLiteralLike(node.left) ? node.left.text : undefined;
    }
    return ts.isElementAccessExpression(node) && isGlobal(node.expression) && ts.isStringLiteralLike(node.argumentExpression)
        ? node.argumentExpression.text : undefined;
}

/**
 * What the scripts use that the oldest browsers supported lack: each feature once, with where it is used. `count` is
 * how many features of the browser's were looked up.
 */
export function scriptFeatures(files, root) {
    const { config } = ts.readConfigFile(path.join(root, 'tsconfig.base.json'), ts.sys.readFile);
    const { options } = ts.parseJsonConfigFileContent({ ...config, files: [], include: [] }, ts.sys, root);
    const program = ts.createProgram(files, { ...options, noEmit: true, composite: false, incremental: false, jsx: ts.JsxEmit.ReactJSX });
    const checker = program.getTypeChecker();
    const looked = new Set();
    const found = new Map();
    const use = (feature, compat, file, node) => {
        if (compat === undefined) return;
        looked.add(feature);
        const lacks = lacking(compat);
        if (lacks === undefined) return;
        const { line } = file.getLineAndCharacterOfPosition(node.getStart());
        const each = found.get(feature) ?? { feature, lacks, at: [] };
        each.at.push(`${path.relative(root, file.fileName)}:${line + 1}`);
        found.set(feature, each);
    };
    const identifier = (file, node) => {
        if (ts.isPartOfTypeNode(node)) return;
        const at = checker.getSymbolAtLocation(node);
        if (at === undefined) return;
        const symbol = at.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(at) : at;
        // The first of its declarations in the compiler's own libraries that the data knows.
        for (const declared of symbol.declarations ?? []) {
            if (!/\/lib\.[^/]*\.d\.ts$/.test(declared.getSourceFile().fileName)) continue;
            const owner = declared.parent !== undefined && ts.isInterfaceDeclaration(declared.parent) ? declared.parent.name.text
                : declared.parent !== undefined && ts.isTypeLiteralNode(declared.parent) ? declared.parent.parent.name?.getText() : undefined;
            const compat = owner === undefined ? globalCompat(symbol.name) : memberCompat(owner, symbol.name);
            if (compat === undefined) continue;
            use(owner === undefined ? symbol.name : `${owner.replace(/Constructor$/, '')}.${symbol.name}`, compat, file, node);
            return;
        }
    };
    /** The names of a type and of what it extends, the nearest first, such as HTMLDivElement, HTMLElement, Element. */
    const lineage = type => (type.isUnion() ? type.types.flatMap(lineage)
        : [type.symbol?.name, ...(type.isClassOrInterface() ? checker.getBaseTypes(type) : []).flatMap(lineage)].filter(name => name !== undefined));
    const eventHeard = (file, node) => {
        if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression) || node.expression.name.text !== 'addEventListener') return;
        const [type] = node.arguments;
        if (type === undefined || !ts.isStringLiteralLike(type)) return;
        const target = checker.getNonNullableType(checker.getTypeAtLocation(node.expression.expression));
        const owner = lineage(target).find(name => api[name]?.[`${type.text}_event`] !== undefined);
        if (owner !== undefined) use(`${owner} ${type.text}`, api[owner][`${type.text}_event`].__compat, file, type);
    };
    const taken = new Set(files.map(file => path.resolve(file)));
    for (const file of program.getSourceFiles()) {
        if (!taken.has(path.resolve(file.fileName))) continue;
        const visit = node => {
            if (ts.isIdentifier(node)) identifier(file, node);
            const name = globalNamed(node);
            if (name !== undefined) use(name, globalCompat(name), file, node);
            eventHeard(file, node);
            ts.forEachChild(node, visit);
        };
        visit(file);
    }
    return { count: looked.size, found: [...found.values()] };
}

const words = (text, pattern) => new Set(text.match(pattern) ?? []);

/** What the stylesheets use that the oldest browsers supported lack, as `scriptFeatures` answers it. */
export function styleFeatures(files, root) {
    const looked = new Set();
    const found = new Map();
    for (const file of files) {
        const name = path.relative(root, file);
        const use = (feature, candidates, node, prefixed) => {
            const known = candidates.filter(compat => compat !== undefined);
            if (known.length === 0) return;
            looked.add(feature);
            // One name can be several features (round() is a length's and a corner's): any that holds is taken.
            const lacks = known.map(compat => lacking(compat, prefixed));
            if (lacks.includes(undefined)) return;
            const each = found.get(feature) ?? { feature, lacks: lacks[0], at: [] };
            const rule = node.type === 'decl' ? node.parent.selector ?? `@${node.parent.name}` : node.selector ?? `@${node.name}`;
            each.at.push(`${name}:${node.source.start.line} ${rule.slice(0, 80)}`);
            found.set(feature, each);
        };
        postcss.parse(fs.readFileSync(file, 'utf8')).walk(node => {
            if (node.type === 'decl') {
                // A declaration inside @supports of its own property is read only where the property is.
                for (let above = node.parent; above !== undefined; above = above.parent) {
                    if (above.type === 'atrule' && above.name === 'supports' && above.params.includes(node.prop)) return;
                }
                const property = css.properties[node.prop];
                use(node.prop, [property?.__compat], node, prefix => node.parent.some(({ prop }) => prop === `${prefix}${node.prop}`));
                for (const word of words(node.value, /(?<![\w-])[a-z][a-z-]*(?![\w(-])/g)) {
                    use(`${node.prop}: ${word}`, [property?.[word]?.__compat], node);
                }
                for (const called of words(node.value, /(?<![\w-])[a-z][a-z-]*(?=\()/g)) {
                    use(`${called}()`, [property?.[called], css.types[called], ...Object.values(css.types).map(type => type[called])]
                        .map(feature => feature?.__compat), node);
                }
            } else if (node.type === 'rule') {
                for (const selector of words(node.selector, /::?[a-z-]+/g)) {
                    use(selector, [css.selectors[selector.replace(/^:+/, '')]?.__compat], node);
                }
            } else if (node.type === 'atrule') {
                use(`@${node.name}`, [css['at-rules'][node.name]?.__compat], node);
                for (const feature of words(node.params, /[a-z][a-z-]+(?=\s*[:)])/g)) {
                    use(`@${node.name} (${feature})`, [css['at-rules'][node.name]?.[feature]?.__compat], node);
                }
            }
        });
    }
    return { count: looked.size, found: [...found.values()] };
}
