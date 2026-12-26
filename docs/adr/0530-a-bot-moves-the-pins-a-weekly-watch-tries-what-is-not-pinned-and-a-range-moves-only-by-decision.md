# A bot moves the pins, a weekly watch tries what is not pinned, and a range moves only by decision

*(Proposed 2026-12-11. The user asked for keeping up with upstream to be automated, from the research of
2026-12-10 into what to develop next, which found no dependency bot and nothing that runs the family against
the next major of Mantine, MUI, TypeScript or .NET. The user chose Dependabot for the bot the same day, over
Renovate and over no bot. The rest is this ADR's proposal, decided by its pull request. Revised 2026-12-12,
before it merged, for [ADR-0560](./0560-what-the-packages-compute-does-not-move-with-the-net-they-run-on.md),
which made .NET 11 a target: the .NET trials now start above the .NET the hosts run, see (3) and the end of
"What the first trials found".)*

## Three kinds of version

The repository names versions of other people's software in three ways, and until now it kept only one of
them honest.

- **A pin** is what the repository builds and tests with: the exact versions in the root `package.json` and
  the samples', the packages of the test projects and the samples, the tool manifest, the Actions.
  Nothing a Consumer installs carries one.
- **A declared range** is what a shipped package asks of its Consumer's application:
  `Microsoft.AspNetCore.Components.Web` at 10.0.0 for `net10.0` and 11.0.0 for `net11.0`
  ([ADR-0022](./0022-packages-target-net10-and-run-on-everything-newer.md)), MudBlazor in `[9.6.0,10.0.0)`,
  Apache Arrow in `[23.0.0,24.0.0)`, and on npm React `^19.0.0` for the adapters, React `^19.2.0` with
  Mantine `^9.7.0` or MUI `^9.5.0` for the Wrappers
  ([ADR-0390](./0390-react-takes-two-design-system-wrappers-mantine-first-and-mui-over-the-same-chrome-slots.md)).
  Its floor is the Consumer's floor, and its ceiling is a major nothing here has run.
- **What comes next** is outside both: the prerelease of an upstream's next major, a .NET above the one the
  packages target or the hosts run.

On 2026-12-11:

| | State |
|---|---|
| The pins | Moved by hand, when a change needed one. Mantine 9.7.4 where 9.9.1 was out, MUI 9.5.0 (9.6.0), React 19.2.8 (19.3.1), MudBlazor 9.9.0 in the samples (9.15.0), bUnit 2.9.0 (2.15.2), Playwright 1.62.1 (1.66.0) |
| The NuGet ranges | Held: `check.sh` reads each `.nuspec` back and refuses another floor or range. MudBlazor's floor, and every version of its range, run by WR-10 (ADR-0205, ADR-0450) |
| The npm ranges | Held by nothing, and run nowhere but at the pin. `@ex-grid/react` declared React 19.0.0 and no test had run on it |
| What comes next | Run by nothing. ADR-0022 says every newer runtime is supported by construction; no test had run on one |

A range that is declared and never run is the spine's first rule turned on ourselves: the package says
something plausible about where it works, and nobody has looked.

## Decision

### 1. A bot moves the pins, and only the pins

Dependabot (`.github/dependabot.yml`) proposes a newer version of what the repository pins: npm, NuGet and
the Actions, once a week.

- **A version is proposed a week after it was published** (`cooldown`), never on its first day. A release
  taken back within days, or one published by somebody who should not have, is not proposed at all.
- **Minor and patch updates of one ecosystem are one pull request a week**; a major is a pull request of
  its own. Every pull request runs the whole of CI, so one a week per ecosystem is what the runners are
  spent on, and a major that fails is not mixed with twenty updates that pass.
- **It never rewrites a range.** On npm it moves an exact pin and leaves a range the new version satisfies
  as written (`increase-if-necessary`; the default would rewrite `^9.7.0` to the new version). On NuGet what
  `dotnet/src` declares a floor or a range of is named, and no version of it is proposed anywhere: ASP.NET Core's
  components, MudBlazor and Apache Arrow *(2026-12-25: this said that `dotnet/src` is outside what the bot reads, and its
  NuGet updater cannot be told that; see Consequences)*.
- **It does not propose the major of anything a package declares a range of**: React, Mantine, MUI,
  Emotion, MudBlazor, Apache Arrow, nor ASP.NET Core's packages of the next .NET for the tests and the
  hosts, which target the .NET the repository runs them on. The Upstream Watch tries those (3), and a person widens the range (2).
- **A family that must be one version arrives in one pull request** (2026-12-12, after the bot's first run): React
  with React DOM and their types, Mantine's packages, MUI with Emotion, and xunit.v3 with what stands on its test
  platform (2026-12-25). The first run opened them one package to
  a pull request, because a Starter's templates, which name the same versions, were read as directories beside the
  root and a pull request across directories can only be made one dependency at a time (`group-by:
  dependency-name`); `react` came without `react-dom`, `@mantine/core` without `@mantine/hooks`, and each was
  red alone, while the limit of open pull requests held their partners back.
- **What a Starter's templates name is a person's to finish**
  ([ADR-0550](./0550-a-starter-writes-a-first-application-and-ships-on-the-train.md)): the npm templates name
  exactly the workspace's versions, are not workspace members and have no lock, and the bot does not read them,
  except the Vite plugin for React, which the workspace does not build with and which has an entry of its own,
  one pull request across the three. A bot's pull request that moves a version a template names is red in the
  Starter's test until a person runs `node tools/starters/sync-versions.mjs` and pushes what it writes to the
  bot's branch; the test's message says so. That costs a person a command on some of the bot's pull requests
  (React, Mantine, MUI, TypeScript, Vite), and keeps the family in one pull request. The family's own packages,
  which the Blazor template names at a version its pack writes, are not proposed. The three templates could
  instead name no version and take the workspace's when the Starter is packed; that is a change to ADR-0550, and
  is not made here.
- **Not the bot's, each moved by hand under a rule of its own:** Node (`.node-version`, the flake and the
  `engines` ranges move together on a security release), the flake's inputs (the SDK input carries the
  runtime and the ICU the differential oracles run on), `global.json` (it names a feature band's first SDK
  and rolls forward), and a source generator's Roslyn (the oldest compiler that must load it).
- **Its pull request is merged by a person**, when CI is green, and never while a Release Candidate waits
  for its sign-off: a merge there costs a new candidate (ADR-0205). It waits open; five open pull requests
  an ecosystem is the bot's limit.
- **Its pull request changes nothing a Consumer installs**, so it carries no Change Note and no Docs Site
  change, and its description is the bot's own. Where a pin's move changes what a host of this repository
  shows, layer 3 says so, and the fix is an ordinary pull request with its pictures.

### 2. A declared range moves only by decision, and CI holds it

ADR-0022's rule for the .NET floor, extended to the MudBlazor floor on 2026-10-12, holds for every
declared range, npm's included: **a floor is raised, or a ceiling lifted, as a deliberate change with its
ADR note and its Change Note, never as a side effect of the version the workspace builds against.**

`tools/npm-package/check.mjs` now refuses a packed npm package whose peers are not exactly its family's
ranges, as `check.sh` refuses a `.nuspec`. A pull request that moves one, a bot's or a person's, is red
until the table in the check moves with it, which is where the decision shows.

### 3. The Upstream Watch tries what is not pinned, once a week

`.github/workflows/upstream.yml`, Sunday 19:47 UTC and on demand *(Monday 05:47 UTC until
[ADR-0920](./0920-layer-three-runs-in-lanes-and-a-tree-judged-green-is-not-judged-again.md) section 5's note)*. Each trial
installs other versions over the repository as it stands and runs the checks CI runs. What it installed is read back from the files,
never assumed, as WR-10's runs read back the MudBlazor they loaded.

**The npm trials** (`tools/scripts/upstream.mjs`). A family is the packages that declare one upstream as
a peer: the React adapters, the Mantine Wrappers, the MUI Wrappers. Its ranges are read from its
packages' manifests.

| Trial | Installs | Says |
|---|---|---|
| `floor` | every peer the family declares, at the lowest version its range admits | the floor the packages declare is one they run on |
| `newest` | every peer, at the newest stable version its range admits | the range's top is one they run on, before the bot moves the pin there |
| `next` | the upstream ahead of what is declared: the prerelease it tags above its latest (`next` for Mantine and MUI, `rc` or `beta` for React and TypeScript), or a latest the range does not admit | what the next major will break, while it is still an alpha |

A trial type-checks and builds the whole workspace, holds every public surface to its API report, and runs
the tests of the family's packages (every package's, for TypeScript). Then, for a family, layer 3 on the
React DemoHost built at those versions, on Chrome: the spec file under that design system, or every spec
of the host for React itself. Every manifest of the workspace is pinned to the trial, the samples' too:
a host that kept its own pin would be served its own copy, and layer 3 would look at the pinned version
and pass.

**The .NET trials** (`tools/scripts/dotnet-trial.mjs`). Every .NET above the one the hosts run that
Microsoft supports or previews, read from its release metadata: the hosts run the LTS, .NET 10, so .NET 11
today, and .NET 12's previews when they start. The packages stay as they ship, which is the claim under
trial. The tests and the hosts move to that .NET's target framework and its ASP.NET Core, as a Consumer's
application on it resolves them; a test that loads Blazor from packages has it held there as well, since
bUnit would otherwise bring the one its own build was made against and ExGrid its floor. Layers 1 and 2,
then layer 3's Blazor specs on both Blazor hosts, on Chrome. On a .NET the packages target, CI runs layers 1
and 2 on every push ([ADR-0560](./0560-what-the-packages-compute-does-not-move-with-the-net-they-run-on.md)
section 4), so what the trial adds is the hosts, which stay on the LTS; on a .NET above every target, it
is the claim that an application there takes the newest target and computes what the others compute. A newer
SDK's new warnings do not fail a trial: they are about this repository's code, not about the packages on
that .NET.

**A trial there is nothing to try for is not run**, and the plan says why: a family whose newest is the
pin already, an upstream that tags nothing ahead of its latest.

**Node's security releases** (`tools/scripts/node-security.mjs`) *(added 2026-12-26)*. The rule of (1) moves Node by
hand on a security release, and nothing said when one landed: 26.13.1 had been out for six weeks and 26.15.0 for
nearly three before anybody looked. The watch asks nodejs.org's own index, which marks them, and is red while
the Node `.node-version` names, or the version at which a line of the `engines` range begins, is older than the last
of its line. It installs and tries nothing: a person moves the three places together, as before, and CI judges that.

### 4. The watch gates nothing

No pull request waits on it, it is not a required check, and `release.yml` does not call it. A red trial
is news about an upstream. It is not a defect of the commit it ran on, which is the same commit that was
green the week before. A person reads it, and one of three things follows:

- **The family is wrong** in a way the pin hid (it used something the floor does not have; it leaned on
  what the next major removes). An ordinary fix, in an ordinary pull request.
- **The upstream is wrong**, or not finished. It is reported there, or waited for.
- **The range should move**: the floor up, because the family cannot hold it, or the ceiling up, because
  the next major is out and runs. That is the decision of (2).

WR-10 stays as it is: the MudBlazor floor and range gate a Release Candidate and a version without a suffix
through the long run. Whether the React, Mantine and MUI floors should gate the same way is not decided
here (see below).

## What the first trials found (2026-12-11)

Run by hand on this ADR's branch before the workflow existed, then by the workflow on its own pull request
(run 48683915866, Chrome 158).

| Trial | Versions | Found |
|---|---|---|
| `floor:react` | React 19.0.0 | held; all 809 tests of the React host in layer 3 |
| `floor:mantine` | Mantine 9.7.0, React 19.2.0 | held, `mantine.spec.mjs` included |
| `floor:mui` | MUI 9.5.0, Emotion 11.14.0, React 19.2.0 | held, `mui.spec.mjs` included |
| `newest:react` | React 19.3.1 | held, layer 3 included |
| `newest:mantine` | Mantine 9.9.1, React 19.3.1 | held, layer 3 included |
| `newest:mui` | MUI 9.6.0, Emotion 11.14.1, React 19.3.1 | held, layer 3 included |
| `next:mantine` | Mantine 10.0.0-alpha.0 (2026-12-04) | held, layer 3 included |
| `next:mui` | MUI 10.0.0-alpha.0 (2026-10-12) | held, layer 3 included |
| `next:typescript` | TypeScript 7.1.1-rc | held, every API report unchanged |
| .NET 11 | SDK 11.0.101, runtime and ASP.NET Core 11.0.1 | **layers 1 and 2: 18 tests fail in four projects.** Layer 3's Blazor specs held on both hosts |

The research feared for API Extractor under TypeScript 7.1, whose compiler API has a new shape. It did not
show: API Extractor analyses the declarations the build emits with a TypeScript of its own (5.9.3 in
7.59.4), so what matters to it is the syntax of the declarations, not the compiler's API.

**.NET 11 is where ADR-0022's "supported by construction" met a measurement, and did not hold.** The
packages load unchanged, as that ADR says. They do not behave unchanged, because the runtime does not:

- **A `double` or a `float` converted to `decimal` is no longer rounded to 15 or 7 significant digits.**
  From .NET 11 the conversion is correctly rounded to the nearest `decimal`, existing binaries included,
  and there is no switch back ([dotnet/docs #55743](https://github.com/dotnet/docs/issues/55743)).
  [ADR-0023](./0023-filter-and-sort-semantics-of-the-reference-implementation.md)'s code leans on the old rounding.
  On .NET 11 a `float` column refuses to cross to the Script Core (`0.1f` arrives as
  `0.100000001490116119384765625`, past the fifteen digits `ScriptValues` allows), `GridSource.From`
  no longer compares numbers at fifteen significant digits, a sum and an average carry the binary
  remainder (`10000.000000000000208…` for 10000), and a format code shows it. Fifteen of the eighteen,
  the DemoApi's three among them.
- **.NET 11 reads two dates this repository's readers refuse**: `30.1.1999 24:00` under `d.M.yyyy H:mm`
  (the CSV reader is held to what .NET reads), and a View State's `DateTime` in a form ADR-0207 has
  refused. Two tests.
- **A zip entry that inflates past its declared size is refused by the runtime before the reader's own
  bound**, so one `.xlsx` refusal says "cannot be inflated" where the shared case holds "not well-formed
  XML": the same refusal, another sentence. One test, of the kind .NET 10.0.16 brought (PR #585).

Layer 3 held because no page of the DemoHost carries a `float` column or sums in C#. A Consumer's can.
What the packages do about .NET 11 was a change of its own, not made here.

**It was made the same day**, in [ADR-0560](./0560-what-the-packages-compute-does-not-move-with-the-net-they-run-on.md)
(pull request #601): the packages read a `double` and a date as .NET 10 does on every .NET, they target
`net10.0` and `net11.0`, and CI runs layers 1 and 2 on both on every push. That moved the .NET trial. It
read its channels from `global.json`, whose SDK is now 11's, and would have found nothing to try until .NET
12's previews; the hosts, which stay on .NET 10, would never have been run on .NET 11. It now reads the
.NET the hosts run, from the Server DemoHost's project. Run again on this ADR's branch with #601 merged:
the 21 test projects on `net11.0` with ASP.NET Core 11.0.1, every test passing; layer 3 on the WebAssembly host
with Blazor 11.0.1 (680 tests) and on the Server host on `net11.0` (731 passed, 1 failed). The one failure:
RI-3 opens every page of the Server host in turn, and once a Board's question to its C# source (`Shape`) was
answered with an exception the browser did not catch ("There was an exception invoking 'Shape'"). It did not
happen again in three runs of RI-3, in 125 loads of the Board pages on the same build, or in the watch's next
run. This ADR first read nothing in it that pointed to .NET 11, and called it a race of the Board's own; that
was wrong. [ADR-0451](./0451-layer-three-reds-are-fixed-by-their-cause-and-the-cause-is-guarded.md)'s section
"The Upstream Watch's run of 2026-12-12" found the cause (pull request #606): a Board disposed as it attached
refused its questions before its browser half was told to stop, and only .NET 11 answers a refusal by
cancellation to the browser, where .NET 10 left it unanswered. The watch found what it is for: a .NET's change
seen on the hosts, which CI does not run on it.

## Rejected

- **Renovate.** Its rules are finer (a rule per dependency type, the flake and `.node-version` as managers).
  It needs its GitHub App installed on the repository, or a workflow of ours holding a token; Dependabot
  needs a file. What Renovate's rules would protect, the floors and the ranges, CI already refuses to move.
- **A bot that also proposes the next major of a peer.** Its pull request would widen a range to make
  itself installable, which is the decision of (2) made by a version number.
- **Merging the bot's pull requests automatically.** A pin's move can change what a host shows, and a
  merge during a Release Candidate costs a candidate.
- **Gating on the watch.** A prerelease that breaks the family would stop every pull request, and a
  release, on something no commit of this repository did.
- **Running the `next` trials on every pull request.** The answer changes when the upstream publishes, not
  when this repository changes, and a week is how often a prerelease moves.
- **Putting the flake and Node into the bot.** Each moves under a rule that names other files which must
  move with it, and the bot moves one file.

## Not decided here

- **Whether the React, Mantine and MUI floors gate a release**, as WR-10's MudBlazor floor does. They are
  now run weekly. A criterion in the Definition of Done is a change to it, made with the user.
- **How a red that is known is kept from hiding a new one.** Nothing is red for a known reason today. The
  first trial that stays red by decision (an alpha waited for) is when this is decided.
- **MudBlazor's next major.** nuget.org lists no MudBlazor 10 prerelease; a trial for it is added when
  one is listed.
- **A sentence on the Docs Site that the packages are verified on .NET 11** was left here, and was settled
  by ADR-0560 section 4: a .NET is said to be supported when CI runs layers 1 and 2 on it on every push.

## Consequences

- `.github/dependabot.yml`, `.github/workflows/upstream.yml`, `tools/scripts/upstream.mjs`,
  `tools/scripts/dotnet-trial.mjs`, `tools/scripts/node-security.mjs`; `tools/npm-package/check.mjs` holds the peer
  ranges.
- Dependabot runs only from the default branch, so what it first proposes is seen once this merges, and
  three things are read then, not before: whether it updates the Vite plugin in the templates' `package.json`,
  which have no lock, whether its NuGet updater reaches the Blazor template's project under `dotnet/starters` (whose MudBlazor
  moves with the samples'), and how it reads the solution from `/dotnet`. Its
  alerts and security updates are switched on in the repository's settings, not by the file.
  *(2026-12-25. **Nobody had read them, and the NuGet updater had moved nothing.** Each of its six runs since
  2026-12-12 ended with "Missing SDK". It downloads exactly the SDK `global.json` names, and `11.0.100-rc.1` is the
  name of a release, which the download server has under its build only. `global.json` names the same SDK by its build
  now, `11.0.100-rc.1.26425.128`, the one the flake carries, and `.github/actions/sdk` refuses the other kind of
  name in every job. The same log says that there is no tool manifest: the updater looks for `.config/dotnet-tools.json`
  alone, so the manifest moves there from beside the solution, where `dotnet` finds it as well. What the updater makes
  of the solution and of `dotnet/starters` is read from its first run after this. A bot's failed run is no check of any
  pull request, so the morning reading takes it in
  ([ADR-0451](./0451-layer-three-reds-are-fixed-by-their-cause-and-the-cause-is-guarded.md) section 4).)*
  *(2026-12-25, later. **Its first run after that took 41 minutes and did most of what is asked here**
  ([run 51810392450](https://github.com/exgrid/ex-grid/actions/runs/51810392450)): the minor and patch updates in one
  pull request (#896), four majors alone (#897 to #900). Three things it did not do as this ADR has them. **It moved a
  declared range**, the Wrappers' `[9.6.0,10.0.0)` of MudBlazor to `[9.16.0, 10.0.0)`, and two jobs of CI refused it, as
  (1) says they do. `exclude-paths` was to keep it out of `dotnet/src`, and the NuGet updater does not read that key: it
  moves a package in every project that one of its projects refers to, whatever directory the entry names. What a shipped
  package declares a floor or a range of is therefore left out by its name, in the samples and the tests too, where a
  person moves it. **It proposed the test runner and its coverage apart**, xunit.v3 4 (#900) and
  Microsoft.Testing.Extensions.CodeCoverage 18 (#899). Both stand on major 2 of Microsoft's test platform, where the
  repository's xunit.v3 stands on major 1, so they are one group now. A person finishes its pull request: that major
  does not run under `dotnet test` until `global.json` opts in to it, and `dotnet test` is then called otherwise. **It
  does not reach `dotnet/starters`**, which the solution leaves out, so the Blazor template's MudBlazor moves by hand,
  with the samples'.)*
  *(2026-12-26. **That group's first major was finished in a pull request of its own**, which takes the place of the
  bot's (#921): the two versions, the opt-in in `global.json`, and what the new runner does otherwise, CI's coverage and
  the sign-off's Step 1 ([ADR-0041](./0041-ci-runs-every-layer-and-layer-three-gates-on-linux.md)'s note of that day).
  The flake's released SDK came with it, because the release candidate's `dotnet test` could not build a project named
  by a relative path, so `global.json` names a release again, `11.0.100`.)*
- *(2026-12-26, later. **Node moved from 26.12.1 to 26.15.1**, over two security releases, 26.13.1 of 2026-11-10 and
  26.15.0 of 2026-12-07, which mends seventeen vulnerabilities. Each line of the `engines` range begins at its own
  release of 2026-12-07 now, 22.24.0, 24.24.0 and 26.15.0, in `@ex-grid/create` too, the one place a Consumer meets it:
  `npm create @ex-grid` on an older Node warns and goes on, and refuses only under `engine-strict`. Its npm is 11.21.3,
  which moves a dist-tag through Trusted Publishing, so `release.yml` no longer fetches another npm for that.)*
- A new family of npm packages with a peer of its own (a third design system) adds its upstream to
  `upstream.mjs` and its ranges to `check.mjs`; a package that declares a peer no upstream there names
  refuses the package check.
- When the hosts move to the next LTS, the .NET trials follow without a change: they read the hosts' .NET
  from `dotnet/samples/ExGrid.DemoHost.Server`'s project. A trial says on its plan whether the packages
  target its .NET.
