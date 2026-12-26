// The Upstream Watch's .NET trial (ADR-0530): the repository's tests and hosts moved onto a .NET above the one the
// hosts run, as an application on that .NET takes them. The packages stay as they ship (ADR-0022, ADR-0560): on a .NET
// they target, the trial is the hosts and layer 3 there, which CI does not run, since the hosts stay on the LTS; on a
// .NET above every target, a preview, it is the claim that an application there loads the newest target unchanged and
// computes what it computes on the others. A Consumer's application on .NET 11 targets net11.0 and resolves
// Microsoft.AspNetCore.Components.* to 11, so that is what the tests and the hosts do here:
//
//     node tools/scripts/dotnet-trial.mjs plan
//         every .NET above the hosts' that Microsoft still supports or previews, as JSON: its channel, its newest
//         SDK and runtime, the target framework its applications name, and whether the packages target it
//     node tools/scripts/dotnet-trial.mjs apply 11.0.101 11.0.1
//         global.json moved to that SDK; every project under dotnet/tests and dotnet/samples moved to that runtime's
//         target framework, its ASP.NET Core packages to that version, and the Blazor a test loads from packages to it too
//
// dotnet/src is never touched. What the release metadata or a project file does not say, or says in a form this does
// not read, refuses the run.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson } from './read-json.mjs';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RELEASES = 'https://builds.dotnet.microsoft.com/dotnet/release-metadata/releases-index.json';
const NUGET = 'https://api.nuget.org/v3-flatcontainer';
/** The Blazor packages bUnit brings to a component test, which the trial holds to the runtime's version. */
/** The project that says which .NET the hosts run, and the one that says what the packages target. */
const HOSTS = 'dotnet/samples/ExGrid.DemoHost.Server/ExGrid.DemoHost.Server.csproj';
const SHIPPED = 'dotnet/src/ExGrid/ExGrid.csproj';
const BLAZOR_ROOT = 'Microsoft.AspNetCore.Components.Web';
const BLAZOR = [BLAZOR_ROOT, 'Microsoft.AspNetCore.Components.Authorization', 'Microsoft.AspNetCore.Components.WebAssembly', 'Microsoft.AspNetCore.Components.WebAssembly.Authentication'];

/** A channel as two numbers, 11.0 as [11, 0]. @param {string} channel @returns {[number, number]} */
function channelOf(channel) {
    const match = /^(\d+)\.(\d+)$/.exec(channel);
    if (match === null) throw new Error(`'${channel}' is not a channel this reads, as 11.0.`);
    return [Number(match[1]), Number(match[2])];
}

/** The projects a trial moves: every one under dotnet/tests and dotnet/samples. @returns {string[]} */
function projects() {
    const found = [];
    for (const folder of ['dotnet/tests', 'dotnet/samples']) {
        for (const entry of fs.readdirSync(path.join(workspace, folder), { withFileTypes: true })) {
            if (!entry.isDirectory()) continue;
            for (const file of fs.readdirSync(path.join(workspace, folder, entry.name))) {
                if (file.endsWith('.csproj')) found.push(`${folder}/${entry.name}/${file}`);
            }
        }
    }
    if (found.length === 0) throw new Error('No project under dotnet/tests or dotnet/samples.');
    return found.toSorted((a, b) => (a < b ? -1 : 1));
}

/**
 * The text of every project a project builds with: itself, the projects it references and theirs. A reference
 * written with an MSBuild property is not followed, since nothing here can resolve it.
 * @param {string} file @returns {string[]}
 */
function closure(file) {
    /** @type {Map<string, string>} */
    const seen = new Map();
    const pending = [path.join(workspace, file)];
    for (let at = pending.pop(); at !== undefined; at = pending.pop()) {
        if (seen.has(at)) continue;
        const text = fs.readFileSync(at, 'utf8');
        seen.set(at, text);
        for (const found of text.matchAll(/<ProjectReference Include="([^"$]+)"/g)) {
            pending.push(path.resolve(path.dirname(at), found[1].replaceAll('\\', '/')));
        }
    }
    return [...seen.values()];
}

/** A project's one target framework. @param {string} file @returns {string} */
function soleFramework(file) {
    const named = /<TargetFramework>(net\d+\.\d+)<\/TargetFramework>/.exec(fs.readFileSync(path.join(workspace, file), 'utf8'));
    if (named === null) throw new Error(`${file} names no single target framework of the form net11.0.`);
    return named[1];
}

const [command, ...args] = process.argv.slice(2);

if (command === 'plan' && args.length === 0) {
    const ours = channelOf(soleFramework(HOSTS).replace(/^net/, ''));
    const targets = new Set(fs.readFileSync(path.join(workspace, SHIPPED), 'utf8').match(/net\d+\.\d+/g));
    const index = (await readJson(RELEASES))['releases-index'];
    if (!Array.isArray(index)) throw new Error(`${RELEASES} is not a releases index: it has no 'releases-index'.`);
    const trials = [];
    for (const entry of index) {
        for (const key of ['channel-version', 'latest-sdk', 'latest-runtime', 'support-phase']) {
            if (typeof entry[key] !== 'string') throw new Error(`An entry of ${RELEASES} has no '${key}'.`);
        }
        const [major, minor] = channelOf(entry['channel-version']);
        if (major < ours[0] || (major === ours[0] && minor <= ours[1])) continue;
        if (entry['support-phase'] === 'eol') continue;
        const framework = `net${major}.${minor}`;
        trials.push({ channel: entry['channel-version'], sdk: entry['latest-sdk'], runtime: entry['latest-runtime'], framework, phase: entry['support-phase'], target: targets.has(framework) });
    }
    console.log(JSON.stringify(trials));
} else if (command === 'apply' && args.length === 2) {
    const [sdk, runtime] = args;
    const version = /^(\d+)\.(\d+)\.\d+(-[0-9A-Za-z.-]+)?$/;
    const match = version.exec(runtime);
    if (match === null || !version.test(sdk)) throw new Error(`'${sdk}' and '${runtime}' are not an SDK's and a runtime's versions.`);
    const framework = `net${match[1]}.${match[2]}`;

    // ASP.NET Core's packages carry the runtime's version. Read from nuget.org, never assumed.
    const listed = (await readJson(`${NUGET}/microsoft.aspnetcore.components.web/index.json`)).versions;
    if (!Array.isArray(listed) || !listed.includes(runtime)) throw new Error(`nuget.org lists no Microsoft.AspNetCore.Components.Web ${runtime}.`);

    const globalFile = path.join(workspace, 'dotnet/global.json');
    const global = JSON.parse(fs.readFileSync(globalFile, 'utf8'));
    global.sdk.version = sdk;
    if (sdk.includes('-')) global.sdk.allowPrerelease = true;
    fs.writeFileSync(globalFile, `${JSON.stringify(global, null, 2)}\n`);

    for (const file of projects()) {
        const at = path.join(workspace, file);
        let text = fs.readFileSync(at, 'utf8');
        const named = [...text.matchAll(/<(TargetFrameworks?)>([^<]*)<\/TargetFrameworks?>/g)];
        if (named.length !== 1) throw new Error(`${file} names its target frameworks ${named.length} times, where this reads one.`);
        const [element, , list] = named[0];
        // A source generator or an analyzer is loaded by the compiler, not by the application: it stays where it is.
        if (list === 'netstandard2.0') continue;
        // The package check's consumer is given its framework by check.sh, which publishes one for each target.
        if (list.startsWith('$(')) continue;
        if (!list.split(';').every(name => /^net\d+\.\d+$/.test(name))) throw new Error(`${file} targets '${list}', which this does not read.`);
        // Everything a project asks of one target is lost when its targets become one: refused rather than dropped.
        if (text.includes("'$(TargetFramework)'")) throw new Error(`${file} asks something of one target, which this does not move.`);
        text = text.replace(element, `<TargetFramework>${framework}</TargetFramework>`);
        text = text.replace(/(<PackageReference Include="Microsoft\.AspNetCore\.[^"]*" Version=")[^"]*"/g, `$1${runtime}"`);
        // A test that loads Blazor from packages would run one no application on that .NET does: bUnit asks for
        // the Blazor its own build for that framework was made against (a preview, for a bUnit older than the
        // framework), and ExGrid for ADR-0022's floor. A project's own reference wins over a package's, as CI's
        // mudblazor-range job pins MudBlazor. A test whose host takes ASP.NET Core as a framework loads the
        // runtime's, and is left alone.
        if (file.startsWith('dotnet/tests/')) {
            const reached = closure(file);
            const hosted = reached.some(project => project.includes('Sdk="Microsoft.NET.Sdk.Web"') || project.includes('<FrameworkReference Include="Microsoft.AspNetCore.App"'));
            const wanted = text.includes('<PackageReference Include="bunit"') ? BLAZOR : reached.some(project => project.includes(`<PackageReference Include="${BLAZOR_ROOT}"`)) ? [BLAZOR_ROOT] : [];
            const pins = hosted ? [] : wanted.filter(name => !text.includes(`Include="${name}"`)).map(name => `<PackageReference Include="${name}" Version="${runtime}" />`);
            if (pins.length > 0) text = text.replace(/<\/Project>\s*$/, `  <ItemGroup>${pins.join('')}</ItemGroup>\n</Project>\n`);
        }
        fs.writeFileSync(at, text);
        console.log(`${file}: ${framework}`);
    }
} else {
    throw new Error('Say plan, or apply <sdk> <runtime>.');
}
