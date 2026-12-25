// Which projects of dotnet/ExGrid.slnx one of CI's .NET jobs builds and tests (ADR-0920 section 9), written as the
// solution filter dotnet/half.slnf, which `dotnet build` and `dotnet test` take in the solution's place.
//
//     node tools/scripts/solution-half.mjs packages   what ships, with every test that needs no sample and no tool
//     node tools/scripts/solution-half.mjs samples    the samples, the Docs Site and the tools, with the tests that do
//     node tools/scripts/solution-half.mjs all        the whole solution, where coverage is measured over all of it
//
// A project's half is read from what it references, never listed here: a project is in exactly one half from the day the
// solution names it, so none can be left out of both.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dotnet = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'dotnet');
const HALVES = ['packages', 'samples', 'all'];

const args = process.argv.slice(2);
if (args.length !== 1 || !HALVES.includes(args[0])) throw new Error(`Name one of ${HALVES.join(', ')}.`);
const [half] = args;

/** A project file's path from dotnet/, as the solution writes it. @param {string} file @returns {string} */
const named = file => path.relative(dotnet, file).split(path.sep).join('/');

/** @type {Map<string, boolean>} */
const answered = new Map();
/** Whether a project is a sample or a tool, or references one, itself or through another. @param {string} project @returns {boolean} */
function needsSample(project) {
    const known = answered.get(project);
    if (known !== undefined) return known;
    const text = fs.readFileSync(path.join(dotnet, project), 'utf8');
    const references = [...text.matchAll(/<ProjectReference\s[^>]*?Include="([^"]+)"/g)].map(([, reference]) =>
        named(path.resolve(dotnet, path.dirname(project), reference.replaceAll('\\', '/'))));
    const needs = /^(samples|tools)\//.test(project) || references.some(needsSample);
    answered.set(project, needs);
    return needs;
}

const solution = fs.readFileSync(path.join(dotnet, 'ExGrid.slnx'), 'utf8');
const projects = [...solution.matchAll(/<Project Path="([^"]+)"/g)].map(([, project]) => project);
if (projects.length === 0) throw new Error('ExGrid.slnx names no project in the form this reads.');
// A test project the solution does not name would be built and run by nothing, and no run would say so.
for (const file of fs.globSync('tests/*/*.csproj', { cwd: dotnet })) {
    const project = file.split(path.sep).join('/');
    if (!projects.includes(project) && fs.readFileSync(path.join(dotnet, project), 'utf8').includes('Include="xunit.v3"')) {
        throw new Error(`${project} holds tests, and ExGrid.slnx does not name it: no job would run them.`);
    }
}
const taken = projects.filter(project => half === 'all' || needsSample(project) === (half === 'samples'));
fs.writeFileSync(path.join(dotnet, 'half.slnf'), `${JSON.stringify({ solution: { path: 'ExGrid.slnx', projects: taken } }, null, 2)}\n`);
console.log(`${taken.length} of the solution's ${projects.length} projects:\n${taken.map(project => `  ${project}`).join('\n')}`);
