# Packages target net10.0; every newer runtime is supported by construction

*(Rewritten 2026-09-25. This ADR first read "Packages target net8.0" and rejected `net10.0`
only, on the ground that **Consumers on .NET 8 must be able to reference the package**. That
ground has an end date: .NET 8 (LTS) and .NET 9 (STS, extended to 24 months) both leave
support on 2026-11-10, and no release of any package had been published, so raising the floor
now breaks no Consumer. The rejected option's own entry below already called it "defensible
for a library born after net8's end of support" — this package is. The decision was taken
while designing the Blazor Server host, but it does not depend on it: nothing in that work
needs an API newer than net8. What changed is the floor, not a need. The file was renamed
with the title; the old name was `0022-packages-target-net8-and-run-on-everything-newer.md`.)*

*(Corrected when this rewrite met `main`, the same day. "No release had been published" was
true on the branch where the decision was taken, and not by the time it merged: `0.1.0-beta.1`
went to nuget.org on 2026-09-25 targeting `net8.0`
([ADR-0042](./0042-prereleases-ship-before-sign-off-and-only-a-stable-version-waits-for-it.md)).
So the floor is raised under a published prerelease, not before any release. The first
version after it needs .NET 10. That leaves a Consumer on .NET 8 or 9 on `0.1.0-beta.1` —
a prerelease, on a runtime whose support ends six weeks later.)*

*(2026-12-11, decided with the user. **"Every newer runtime" was a prediction, and .NET 11 is where it
stopped holding.** The assembly loads into a .NET 11 application as the text below says; what it computes
there is not what it computes on .NET 10. .NET 11 rounds a `double` or a `float` converted to `decimal`
correctly, where the runtimes before it kept 15 and 7 significant digits ("Decimal and BigInteger
floating-point conversions are correctly rounded", among .NET 11's breaking changes), and
[ADR-0023](./0023-filter-and-sort-semantics-of-the-reference-implementation.md)'s number
line is built on the conversion as it was. The repository's .NET suites, run on 2026-12-11 with the tests and
the hosts on .NET 11.0.1 and the packages as they ship (the Upstream Watch of pull request #599), failed 18 of
12,980 tests. Fifteen are about numbers: a `float` column throws as its values cross to the Script Core,
`GridSource.From` no longer compares at fifteen significant digits, a sum and an average taken in C# carry
a `double`'s binary noise, and a format code prints a `double` otherwise. Three are not: a CSV time of
`24:00`, which .NET 11 reads and the reader refuses; a View State's `DateTime` in another form, no longer
refused; and an `.xlsx` refusal said in other words. The code is 0.3.0's as much as 0.4.0's. So 0.4.0 says
that .NET 11 is not supported: in its Release Notes' Known limitations, and wherever a document said ".NET 10
or newer". The floor and the single target stand as decided. Making the packages right on .NET 11 is owed,
and a runtime no run gates is not supported "by construction": the title is kept as it was written, and
is wrong as of this note.)*

*(Decided with the user 2026-12-11, with [ADR-0560](./0560-what-the-packages-compute-does-not-move-with-the-net-they-run-on.md).
**What was owed is paid there, and "supported" is given a meaning a run holds.** The packages no longer ask
the runtime for what .NET 11 answers otherwise: a `double` is read as a `decimal` by the family's own steps,
which give .NET 10's decimal bit for bit, and an hour written 24 is refused as it was. The eighteen tests
pass on .NET 10 and on .NET 11, with one refusal's words the runtime's own (ADR-0560 section 3). A .NET is
supported when CI runs layers 1 and 2 on it on every push, the packages as they ship; that is true of .NET 10
and of .NET 11, and the documents say those two, not "or newer". The floor stands; the single target did not, as the note below says.)*

*(2026-12-11, decided with the user, the same day. **Two targets, `net10.0` and `net11.0`.** The user asked how
packages usually support more than one runtime, was told the two ways (one low target that newer runtimes load,
or one target per runtime, as MudBlazor ships `net8.0` to `net11.0`), and chose the second. What a `net11.0`
target is for: an application on .NET 11 takes `lib/net11.0`, whose Blazor floor is
`Microsoft.AspNetCore.Components.Web` 11.0.0 beside the application's own .NET 11, not the 10.0.0 that
GHSA-rqwp-67g9-2w53 names; the next .NET 11-only API can be used behind its target; and a target is something CI
can build and test, which "loads as-is" never was. What it is not for: it does not choose what the packages
compute. The target is no `#if` on a number or a date, and ADR-0560's readings are the same code under both. The
floor rule holds per target: each target's `Components.Web` is the lowest of its own major, 10.0.0 and 11.0.0.
What it costs, all of it paid in the same pull request: the SDK that builds is 11's (`global.json` names
`11.0.100-rc.1`, by its build since 2026-12-25 (ADR-0530), with prereleases allowed, so a release SDK of 11.0
satisfies it, and the flake carries SDK 11 with SDK 10 for the runtime the `net10.0` tests execute on); CI installs the 10.0 runtime beside the SDK; every
test project targets both and each assembly runs on its own runtime, with no roll-forward; the package check
reads each target's dependency group and publishes an application for each target; the language stays what each
target defaults to, C# 14 on `net10.0`, and the same source builds under both. Components.Web 11's analyzer
BL0016 (a JS interop call must sit in a try/catch) is not applied to the `net11.0` build: the family lets a
Consumer's call throw what the browser or the circuit said and guards only what a closing circuit may fail, which
is the spine's first rule, and sixteen sites say so. It is a decision to revisit with the first .NET 11 host's
circuit logs. What stays on `net10.0`: the samples, the tools (`ExGrid.Mcp` among them, a program that rolls forward to the newest runtime, with its tests on both) and layer 3's hosts, which take the packages'
`net10.0` build, so a browser does not yet exercise `lib/net11.0`; that is a gap of this decision, not an
oversight. The user's answer to it, 2026-12-11: the samples stay on the LTS .NET, which is 10 until 12 takes
over, rather than follow every release. A target leaves when its .NET leaves support, and one is added with its CI, as ADR-0560 section 4 says.)*

*(2026-12-26. **The SDK is the released one.** `global.json` names `11.0.100` and allows no prerelease, and the flake
carries 11.0.101 with 10.0.405, so a local run executes on the runtimes CI installs, 11.0.1 and 10.0.16, where it had
11.0.0-rc.1 and 10.0.12. The two SDKs come from an input of their own, `nixpkgs-dotnet`: Node stays where `.node-version`
holds it, and moves by its own rule.)*

The shipped NuGet packages (`ExGrid`, the integration packages, later `ExSheet`) target
**`net10.0`, single-target** *(two targets since 2026-12-11, the note above)*. A `net10.0` Razor class library loads into net10 and every newer
application unchanged — NuGet unifies `Microsoft.AspNetCore.Components.*` to the
application's own version. So "support .NET 10 and everything above it" is satisfied by
**one** target, not a list of them.

The **SDK used to build this repository is a separate question** and stays on the current LTS
(.NET 10, pinned by the flake and `global.json`). Today the SDK and the target coincide; when
the next LTS SDK arrives the SDK moves and the target does not, which is the normal shape for
a library.

## Reasons

**The floor is the oldest runtime still supported, and from 2026-11-10 that is .NET 10.** A
floor below it would promise Consumers a runtime Microsoft no longer patches, and would keep
this repository on C# 12 and on a second runtime in the dev shell for nobody's benefit.

**Nothing in the other ADRs needs an API newer than net8** — which is why this is a floor
decision and not a feature one. Virtualisation arithmetic, `ShouldRender()` memoisation, the
Chrome seams and the allowlisted JS uses
([ADR-0021](./0021-javascript-is-allowlisted-not-minimised.md)) all existed in net8. The
features that *are* recent — the Popover API and CSS Anchor Positioning
([ADR-0017](./0017-target-chromium-browsers-only.md)) — live in the **browser**, not the
framework. Code written after this rewrite may use what net10 offers (for instance
`RendererInfo`, which tells a component whether it is interactive yet); it is no longer held
to net8's surface.

Rejected:

- **Multi-target `net8.0;net9.0;net10.0`** — pays the cost now (a matrix, `#if` seams,
  per-TFM package references) for runtimes that leave support within weeks of this decision.
  *(2026-12-11: two targets are taken, `net10.0;net11.0`, for runtimes that are both in support, with no `#if` seam
  and one per-target package reference; the note above.)*
- **Keep `net8.0`** — the original decision. Its requirement was real while net8 was
  supported; after 2026-11-10 it would be a floor under an unsupported runtime.

## Consequences

- **`Microsoft.AspNetCore.Components.Web` is referenced at the lowest 10.0.x version.** The
  Consumer's application resolves it upward; referencing a higher version would silently raise
  the real floor.
  *(2026-12-10, decided with the user. **An advisory against the floor does not raise it.** That
  day nuget.org's vulnerability data gained GHSA-rqwp-67g9-2w53 (CVE-2026-136568), a High
  advisory of a denial of service in ASP.NET Core's validation, against
  `Microsoft.Extensions.Validation` below 10.0.16, which `Microsoft.AspNetCore.Components.Web`
  10.0.0 brings with it. NuGet's audit reports it at restore (NU1903), this repository treats
  warnings as errors, and so every project that reaches the reference stopped restoring, the
  shipped packages among them, on a commit a release candidate had been tagged on five hours before.
  The advisory is about what an application runs, and the application resolves these packages to
  its own version: a Server application takes them from its shared framework, and a WebAssembly
  application from the version it references. No package this repository ships contains it.
  So the floor stays, and this repository's own restore suppresses that one advisory by its id
  (`NuGetAuditSuppress` in `dotnet/Directory.Build.props`); any other advisory still fails the
  restore, and is decided as this one was. A Consumer whose own graph resolves the package below
  10.0.16 is told so by NuGet in its own build, which is the truth about that build. Raising the
  reference to 10.0.16 was the option rejected: it restores too, but it makes every Consumer's
  floor a patch level, which the rule below calls a breaking change, for a defect the floor does
  not carry. Reporting the audit as a warning was rejected too: the next advisory would pass
  unread. A lowest-patch floor will meet the next advisory as it met this one; each is an entry
  here and a line in that file. Not decided here: this repository's own WebAssembly samples, the
  Docs Site among them, reference ASP.NET Core 10.0.7, and the flake's SDK carries runtime 10.0.7;
  moving them to a patched level is a change to the samples and the toolchain, not to the floor.)*
- **The code is C# 14**, the language `net10.0` defaults to. `LangVersion` stays unset: the
  compiler ties the language to the target framework by itself, so a newer SDK does not let
  newer syntax slip in. Do not raise `LangVersion` to get around it.
- **Raising the floor is a breaking change.** It happens only as a deliberate decision — a
  major version bump and a rewrite of this ADR, as this one was — never as a side effect of
  wanting a newer API.
  *(2026-10-12, decided with the user, with [ADR-0205](./0205-0-1-0-is-grown-on-a-release-branch-rehearsed-by-release-candidates-and-signed-off-before-its-tag.md)'s
  note of the same day. **This rule covers the MudBlazor floor of the three Wrappers**, which take
  the one dependency each adds by this ADR's rule: its lowest version, resolved upward by the
  application. **A `0.x` prerelease line may raise a floor without a major version bump**, as a
  deliberate decision written in an ADR and told to Consumers by a Breaking Change Note. No version
  without a suffix has been published, so a raise reaches only `0.1.0-beta.N` Consumers, whom
  [ADR-0042](./0042-prereleases-ship-before-sign-off-and-only-a-stable-version-waits-for-it.md)
  already tells that a beta may break between numbers; SemVer promises nothing across `0.x`; and
  this ADR's rewrite of 2026-09-25 raised the runtime floor under a published prerelease, as its
  correction of that day records. The first raise made under this note is the Wrappers' MudBlazor
  floor, from 9.0.0 to 9.6.0, because below 9.6.0 they are wrong in ways the screen does not show
  (ADR-0205). This note does not decide what a raise needs once a version without a suffix has been
  published.)*
- **The gating tests execute on the target runtime.** They target `net10.0`, the same runtime
  the SDK carries, so the dev shell no longer needs a second runtime alongside the SDK.
  *(2026-12-11. **"Every newer runtime" is now tried, not only argued.** Until this day no test had
  run on a runtime above the target. The Upstream Watch
  ([ADR-0530](./0530-a-bot-moves-the-pins-a-weekly-watch-tries-what-is-not-pinned-and-a-range-moves-only-by-decision.md))
  moves the tests and the hosts, never the packages, to every .NET above the one the hosts run once a
  week, with that .NET's ASP.NET Core, and runs all three layers there. It gates nothing; what it
  finds is decided as any defect is. **Its first run found the claim false as this ADR states it.**
  On .NET 11.0.1 the packages load unchanged and eighteen tests of layers 1 and 2 fail, most because
  .NET 11 converts a `double` or a `float` to `decimal` correctly rounded where every earlier runtime
  kept 15 or 7 significant digits, for existing binaries too (ADR-0530 lists them). One target is
  still enough to load everywhere; it was never enough to behave alike everywhere, and "by
  construction" said more than a target framework can. What the packages do on .NET 11 is decided
  by [ADR-0560](./0560-what-the-packages-compute-does-not-move-with-the-net-they-run-on.md) and this
  ADR's note of the same day above. The same ADR states this ADR's floor rule for every range a
  package declares, npm's peer ranges among them, and puts the bot that moves this repository's
  pins outside `dotnet/src`.)*
- **The hosts (`samples/`) and `spikes/render-bench` are unaffected.** They are not shipped
  and target whatever the SDK provides, which today is the same `net10.0`.
