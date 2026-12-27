#!/usr/bin/env bash
# Packs the family's eighteen packages — ExGrid and ExGrid.MudBlazor; ExSheet.Engine, ExSheet,
# ExSheet.MudBlazor and ExSheet.Xlsx; ExGrid.Data, ExGrid.Data.Arrow and ExGrid.Data.Xlsx; ExPivot.Engine, ExPivot,
# ExPivot.MudBlazor, ExPivot.Xlsx (ADR-0640) and ExPivot.Chart (ADR-0752); ExChart.Engine, ExChart and ExChart.MudBlazor (ADR-0283); and ExBoard
# (ADR-0340) — reads back what
# each declares, and builds and publishes an application that takes them from the packed files
# alone (ADR-0042; the family ships at one version since its note of 2026-10-03). A Snapshot is written to an Arrow stream and read back through the packed data
# packages, and the check fails if it comes back different (DA-16). A trimmed Consumer also
# round-trips report Windows, Window Changes and versioned operations with reflection disabled (ADR-0152).
#
# A workbook is written and read back through ExGrid.Data.Xlsx, and opened and saved again through
# ExSheet.Xlsx (ADR-0330). Until 2026-10-24 those two were packed to a feed of their own and not
# published; ADR-0042 names them since.
#
#   tests/ExGrid.PackageSmoke/check.sh [version]      (from dotnet/; it runs there wherever it is called from)
#
# The Starter for Blazor, ExGrid.Templates (ADR-0550), is packed into the same feed at the same version, read back by
# its own rules, installed into a template store of its own, and each application it writes is restored from the feed,
# published with warnings as errors, started and opened in Chrome (tools/starters/probe.mjs).
#
# The version defaults to a throwaway 0.0.0-smoke.<time>; CI passes its own, and the release
# workflow the tag's. The packages are left in dotnet/tests/ExGrid.PackageSmoke/.feed, which is what
# the release publishes: the files this script tested.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
# Every dotnet command runs in dotnet/, where the SDK finds global.json (ADR-0370 section 9).
cd "$root"
version=${1:-0.0.0-smoke.$(date +%s)}
feed="$here/.feed"
cache="$here/.nuget-packages"
out="$here/.publish"

fail() { echo "package check: $*" >&2; exit 1; }

rm -rf "$feed" "$cache" "$out" "$here/bin" "$here/obj" "$here/RoundTrip/bin" "$here/RoundTrip/obj"
mkdir -p "$feed"

echo "== pack $version"
packages="ExGrid ExGrid.MudBlazor ExSheet.Engine ExSheet ExSheet.MudBlazor ExSheet.Xlsx ExGrid.Data ExGrid.Data.Arrow ExGrid.Data.Xlsx ExPivot.Engine ExPivot ExPivot.MudBlazor ExPivot.Xlsx ExPivot.Chart ExChart.Engine ExChart ExChart.MudBlazor ExBoard"
for project in $packages; do
  dotnet pack "$root/src/$project" -c Release -o "$feed" -p:Version="$version" --nologo
done
# The Starter is no library: it is packed from dotnet/starters/, and carries no assembly and no symbols (ADR-0550).
starters="ExGrid.Templates"
for project in $starters; do
  dotnet pack "$root/starters/$project" -c Release -o "$feed" -p:Version="$version" --nologo
done

echo "== what the packages declare"
nupkg() { echo "$feed/$1.$version.nupkg"; }
nuspec() { unzip -p "$(nupkg "$1")" "$1.nuspec"; }
# Read into a string before a grep -q, never piped to one: grep -q exits at its first match, unzip
# then dies of SIGPIPE, and under pipefail the pipeline fails — a file that is there reported missing,
# or, inside an if, a forbidden one passed over.
entries() { unzip -Z1 "$(nupkg "$1")"; }
for id in $packages; do
  [ -f "$(nupkg "$id" | sed 's/\.nupkg$/.snupkg/')" ] || fail "$id has no symbol package"
  spec=$(nuspec "$id")
  grep -q '<license type="expression">MIT</license>' <<<"$spec" || fail "$id does not declare MIT"
  grep -q '<readme>README.md</readme>' <<<"$spec" || fail "$id has no readme"
  grep -qE '<repository type="git" url="https://github.com/exgrid/ex-grid"[^>]* commit="[0-9a-f]{40}"' <<<"$spec" \
    || fail "$id does not name its repository and commit"
  files=$(entries "$id")
  for f in README.md "lib/net10.0/$id.dll" "lib/net10.0/$id.xml" "lib/net11.0/$id.dll" "lib/net11.0/$id.xml"; do
    grep -qxF "$f" <<<"$files" || fail "$id is missing $f"
  done
done
# What each target declares. A package that targets two frameworks declares its dependencies once per
# target, and the core's Blazor is each target's own lowest (ADR-0022's note of 2026-12-11): 10.0.0 for
# net10.0 and 11.0.0 for net11.0. Every other list is the same under both.
group() { nuspec "$1" | sed -n "/<group targetFramework=\"$tfm\"/,/<\/group>/p"; }
for tfm in net10.0 net11.0; do
case "$tfm" in net10.0) blazor=10.0.0 ;; net11.0) blazor=11.0.0 ;; esac
# The core's dependencies: Blazor at the floor ADR-0022 fixes, and exactly the ExGrid.Data it was
# built with, for the Aggregations' one definition (ADR-0130, DA-1).
coredeps=$(grep -o '<dependency id="[^"]*" version="[^"]*"' <<<"$(group ExGrid)" | sort)
[ "$coredeps" = "$(printf '%s\n' "<dependency id=\"Microsoft.AspNetCore.Components.Web\" version=\"$blazor\"" "<dependency id=\"ExGrid.Data\" version=\"[$version]\"" | sort)" ] \
  || fail "ExGrid's $tfm dependencies are not exactly Microsoft.AspNetCore.Components.Web $blazor and ExGrid.Data $version: $coredeps"
# The Wrapper takes exactly this core (ADR-0042) and MudBlazor 9, from its floor, 9.6.0, and not
# 10: a Consumer on an earlier 9.x or on MudBlazor 10 is told at restore (ADR-0205). Each Wrapper
# declares that one range.
mudblazor='<dependency id="MudBlazor" version="[9.6.0, 10.0.0)"'
# Nothing else: what PRE-3 names for it, read as the other packages' lists are.
gridmuddeps=$(grep -o '<dependency id="[^"]*" version="[^"]*"' <<<"$(group ExGrid.MudBlazor)" | sort)
[ "$gridmuddeps" = "$(printf '%s\n' "<dependency id=\"ExGrid\" version=\"[$version]\"" "$mudblazor" | sort)" ] \
  || fail "ExGrid.MudBlazor's dependencies are not exactly ExGrid $version and MudBlazor [9.6.0, 10.0.0): $gridmuddeps"
# The engine depends on nothing at all: a server computes a Sheet with it alone (ADR-0047, SH-1).
if grep -q '<dependency ' <<<"$(group ExSheet.Engine)"; then fail "ExSheet.Engine declares a dependency"; fi
# ExSheet depends on exactly the core and the engine it was built with, and on nothing else: the
# one direction there is (ADR-0046, SH-1). Anything more comes to it through ExGrid.
sheetdeps=$(grep -o '<dependency id="[^"]*" version="[^"]*"' <<<"$(group ExSheet)" | sort)
[ "$sheetdeps" = "$(printf '%s\n' "<dependency id=\"ExGrid\" version=\"[$version]\"" "<dependency id=\"ExSheet.Engine\" version=\"[$version]\"" | sort)" ] \
  || fail "ExSheet's dependencies are not exactly ExGrid $version and ExSheet.Engine $version: $sheetdeps"

# ExSheet.MudBlazor depends on exactly the ExSheet and the Wrapper it was built with, and on
# MudBlazor in the Wrapper's range; nothing else (SH-47, ADR-0205). And it ships no script of its own: its
# one static asset is its stylesheet (ADR-0021).
mudsheetdeps=$(grep -o '<dependency id="[^"]*" version="[^"]*"' <<<"$(group ExSheet.MudBlazor)" | sort)
[ "$mudsheetdeps" = "$(printf '%s\n' "<dependency id=\"ExGrid.MudBlazor\" version=\"[$version]\"" "<dependency id=\"ExSheet\" version=\"[$version]\"" "$mudblazor" | sort)" ] \
  || fail "ExSheet.MudBlazor's dependencies are not exactly ExGrid.MudBlazor $version, ExSheet $version and MudBlazor [9.6.0, 10.0.0): $mudsheetdeps"
if grep -qiE '\.(js|mjs|cjs)$' <<<"$(entries ExSheet.MudBlazor)"; then fail "ExSheet.MudBlazor ships a script"; fi
grep -qxF 'staticwebassets/mud-ex-sheet.min.css' <<<"$(entries ExSheet.MudBlazor)" || fail "ExSheet.MudBlazor is missing staticwebassets/mud-ex-sheet.min.css"
# What ships is minified, with its source map, and the sources stay home (ADR-0123): every script
# and stylesheet a package serves is a .min file, and none packs its Assets folder.
for p in ExGrid ExGrid.MudBlazor ExSheet ExSheet.MudBlazor ExPivot ExPivot.MudBlazor ExChart ExChart.MudBlazor; do
  unminified=$(entries "$p" | grep -E '^staticwebassets/.*\.(css|js)$' | grep -vE '\.min\.(css|js)$' || true)
  [ -z "$unminified" ] || fail "$p ships an asset that is not minified: $unminified"
  grep -qE '^staticwebassets/.*\.min\.css\.map$' <<<"$(entries "$p")" || fail "$p ships no source map for its stylesheet"
  if grep -qiE '(^|/)Assets/' <<<"$(entries "$p")"; then fail "$p packs its Assets sources"; fi
done
# The Script Core's module is bundled as ExGrid builds, never committed (ADR-0350 section 7): a pack that
# found no Node, or ran before the bundle, would ship without it.
grep -qxF 'staticwebassets/ex-grid-core.min.js' <<<"$(entries ExGrid)" || fail "ExGrid ships no Script Core module"
grep -qxF 'staticwebassets/ex-grid-core.min.js.map' <<<"$(entries ExGrid)" || fail "ExGrid ships no source map for its Script Core module"
# The Shared Script every product's Blazor module imports the core from (ADR-0411), in its two files (ADR-1023).
grep -qxF 'staticwebassets/ex-grid-base.min.js' <<<"$(entries ExGrid)" || fail "ExGrid ships no first file of its Shared Script"
grep -qxF 'staticwebassets/ex-grid-base.min.js.map' <<<"$(entries ExGrid)" || fail "ExGrid ships no source map for the first file of its Shared Script"
grep -qxF 'staticwebassets/ex-grid-script.min.js' <<<"$(entries ExGrid)" || fail "ExGrid ships no Shared Script"
grep -qxF 'staticwebassets/ex-grid-script.min.js.map' <<<"$(entries ExGrid)" || fail "ExGrid ships no source map for its Shared Script"
# ExPivot's, bundled as ExPivot builds (ADR-0370 section 1).
grep -qxF 'staticwebassets/ex-pivot.min.js' <<<"$(entries ExPivot)" || fail "ExPivot ships no Script Core module"
grep -qxF 'staticwebassets/ex-pivot.min.js.map' <<<"$(entries ExPivot)" || fail "ExPivot ships no source map for its Script Core module"
# ExSheet's, bundled as ExSheet builds (ADR-0370 section 1).
grep -qxF 'staticwebassets/ex-sheet.min.js' <<<"$(entries ExSheet)" || fail "ExSheet ships no Script Core module"
grep -qxF 'staticwebassets/ex-sheet.min.js.map' <<<"$(entries ExSheet)" || fail "ExSheet ships no source map for its Script Core module"
# ExChart's, bundled as ExChart builds (ADR-0370 section 1).
grep -qxF 'staticwebassets/ex-chart-core.min.js' <<<"$(entries ExChart)" || fail "ExChart ships no Script Core module"
grep -qxF 'staticwebassets/ex-chart-core.min.js.map' <<<"$(entries ExChart)" || fail "ExChart ships no source map for its Script Core module"
# And beside it the script with what a page asks for later and the one both read, each named by the hash of what it holds
# (ADR-1024): exactly those the scripts name, so that none is missing and none is left of an earlier build.
chartscript() { unzip -p "$(nupkg ExChart)" "staticwebassets/$1.min.js"; }
chartnamed() { grep -oE "ex-chart-core-$1-[A-Z0-9]{8}" | sort -u; }
chartchunk=$(chartscript ex-chart-core | chartnamed chunk)
chartlater=$(chartscript "$chartchunk" | chartnamed later)
chartassets=$(grep -E '^staticwebassets/ex-chart-core' <<<"$(entries ExChart)" | sort)
[ "$chartassets" = "$(printf 'staticwebassets/%s\n' {ex-chart-core,"$chartchunk","$chartlater"}.min.js{,.map} | sort)" ] \
  || fail "ExChart's scripts are not exactly its Script Core module, the two it loads beside it and their source maps: $chartassets"

# The Wrapper still takes no ExSheet package: the direction is one-way (SH-47).
if grep -q '<dependency id="ExSheet' <<<"$(group ExGrid.MudBlazor)"; then fail "ExGrid.MudBlazor depends on an ExSheet package"; fi

# The family's data package depends on nothing at all, not even on the grid (ADR-0064, DA-1).
if grep -q '<dependency ' <<<"$(group ExGrid.Data)"; then fail "ExGrid.Data declares a dependency"; fi
# Its Arrow package depends on exactly the ExGrid.Data it was built with, and on Apache.Arrow
# within the major version it was built and tested with, and on nothing else (ADR-0065, DA-1).
arrowdeps=$(grep -o '<dependency id="[^"]*" version="[^"]*"' <<<"$(group ExGrid.Data.Arrow)" | sort)
[ "$arrowdeps" = "$(printf '%s\n' "<dependency id=\"Apache.Arrow\" version=\"[23.0.0, 24.0.0)\"" "<dependency id=\"ExGrid.Data\" version=\"[$version]\"" | sort)" ] \
  || fail "ExGrid.Data.Arrow's dependencies are not exactly ExGrid.Data $version and Apache.Arrow [23.0.0, 24.0.0): $arrowdeps"
# Its xlsx package depends on exactly the ExGrid.Data it was built with, and on nothing else: the
# file layer is the platform's zip and XML (ADR-0330).
xlsxdeps=$(grep -o '<dependency id="[^"]*" version="[^"]*"' <<<"$(group ExGrid.Data.Xlsx)" | sort)
[ "$xlsxdeps" = "<dependency id=\"ExGrid.Data\" version=\"[$version]\"" ] \
  || fail "ExGrid.Data.Xlsx's dependencies are not exactly ExGrid.Data $version: $xlsxdeps"
# ExSheet's xlsx package depends on exactly the file layer and the engine it was built with, and on
# nothing else: no component, so a server converts files with no Blazor (ADR-0330 §2).
sheetxlsxdeps=$(grep -o '<dependency id="[^"]*" version="[^"]*"' <<<"$(group ExSheet.Xlsx)" | sort)
[ "$sheetxlsxdeps" = "$(printf '%s\n' "<dependency id=\"ExGrid.Data.Xlsx\" version=\"[$version]\"" "<dependency id=\"ExSheet.Engine\" version=\"[$version]\"" | sort)" ] \
  || fail "ExSheet.Xlsx's dependencies are not exactly ExGrid.Data.Xlsx $version and ExSheet.Engine $version: $sheetxlsxdeps"
# ExPivot's xlsx package depends on exactly the file layer and the engine it was built with, and on
# nothing else: no component, so a server writes a report's file with no Blazor (ADR-0640 §2).
pivotxlsxdeps=$(grep -o '<dependency id="[^"]*" version="[^"]*"' <<<"$(group ExPivot.Xlsx)" | sort)
[ "$pivotxlsxdeps" = "$(printf '%s\n' "<dependency id=\"ExGrid.Data.Xlsx\" version=\"[$version]\"" "<dependency id=\"ExPivot.Engine\" version=\"[$version]\"" | sort)" ] \
  || fail "ExPivot.Xlsx's dependencies are not exactly ExGrid.Data.Xlsx $version and ExPivot.Engine $version: $pivotxlsxdeps"
# ExPivot's chart package depends on exactly the two engines it was built with, and on nothing else: no
# component, so the definition is drawn by the ExChart the application has (ADR-0752 §1).
pivotchartdeps=$(grep -o '<dependency id="[^"]*" version="[^"]*"' <<<"$(group ExPivot.Chart)" | sort)
[ "$pivotchartdeps" = "$(printf '%s\n' "<dependency id=\"ExChart.Engine\" version=\"[$version]\"" "<dependency id=\"ExPivot.Engine\" version=\"[$version]\"" | sort)" ] \
  || fail "ExPivot.Chart's dependencies are not exactly ExChart.Engine $version and ExPivot.Engine $version: $pivotchartdeps"
# ExPivot's engine depends on exactly the ExGrid.Data it was built with, and on nothing else: it
# aggregates a Snapshot (ADR-0064, PV-1).
enginedeps=$(grep -o '<dependency id="[^"]*" version="[^"]*"' <<<"$(group ExPivot.Engine)" | sort)
[ "$enginedeps" = "<dependency id=\"ExGrid.Data\" version=\"[$version]\"" ] \
  || fail "ExPivot.Engine's dependencies are not exactly ExGrid.Data $version: $enginedeps"
# Nothing else the family packs references a data package directly (DA-1), but for ExChart.Engine, held
# to ExGrid.Data alone below (ADR-0420), and ExBoard, whose Script adapter sends Snapshots as Arrow
# (ADR-0065's note of 2026-10-28), held to its exact list below; and nothing but the
# Arrow and xlsx packages themselves reference ExGrid.Data.Arrow or ExGrid.Data.Xlsx.
if grep -qE '<dependency id="ExGrid\.Data\.(Arrow|Xlsx)"' <<<"$(group ExGrid)"; then fail "ExGrid references ExGrid.Data.Arrow or ExGrid.Data.Xlsx"; fi
if grep -q '<dependency id="ExGrid.Data.Arrow"' <<<"$(group ExGrid.Data.Xlsx)"; then fail "ExGrid.Data.Xlsx references ExGrid.Data.Arrow"; fi
if grep -q '<dependency id="ExGrid.Data.Xlsx"' <<<"$(group ExGrid.Data.Arrow)"; then fail "ExGrid.Data.Arrow references ExGrid.Data.Xlsx"; fi
for id in ExGrid.MudBlazor ExSheet.Engine ExSheet ExSheet.MudBlazor ExPivot ExPivot.MudBlazor ExChart ExChart.MudBlazor; do
  if grep -qE '<dependency id="ExGrid\.Data(\.Arrow|\.Xlsx)?"' <<<"$(group "$id")"; then fail "$id references a data package"; fi
done
# ExPivot depends on exactly the core and the engine it was built with, and on nothing else.
pivotdeps=$(grep -o '<dependency id="[^"]*" version="[^"]*"' <<<"$(group ExPivot)" | sort)
[ "$pivotdeps" = "$(printf '%s\n' "<dependency id=\"ExGrid\" version=\"[$version]\"" "<dependency id=\"ExPivot.Engine\" version=\"[$version]\"" | sort)" ] \
  || fail "ExPivot's dependencies are not exactly ExGrid $version and ExPivot.Engine $version: $pivotdeps"
# Its Wrapper depends on exactly ExPivot and the grid's Wrapper it was built with, and on MudBlazor
# in the range the grid's Wrapper takes (ADR-0062, ADR-0205).
muddeps=$(grep -o '<dependency id="[^"]*" version="[^"]*"' <<<"$(group ExPivot.MudBlazor)" | sort)
[ "$muddeps" = "$(printf '%s\n' "<dependency id=\"ExGrid.MudBlazor\" version=\"[$version]\"" "<dependency id=\"ExPivot\" version=\"[$version]\"" "$mudblazor" | sort)" ] \
  || fail "ExPivot.MudBlazor's dependencies are not exactly ExPivot and ExGrid.MudBlazor $version and MudBlazor [9.6.0, 10.0.0): $muddeps"

# ExChart's engine depends on the family's data alone, which holds the format-code reader, and on no grid:
# a chart without a grid (ADR-0250, ADR-0420, CH-13).
enginedeps=$(grep -o '<dependency id="[^"]*" version="[^"]*"' <<<"$(group ExChart.Engine)" | sort)
[ "$enginedeps" = "<dependency id=\"ExGrid.Data\" version=\"[$version]\"" ] \
  || fail "ExChart.Engine's dependencies are not exactly ExGrid.Data $version: $enginedeps"
# ExChart depends on exactly the core and the engine it was built with, and on nothing else (CH-13).
chartdeps=$(grep -o '<dependency id="[^"]*" version="[^"]*"' <<<"$(group ExChart)" | sort)
[ "$chartdeps" = "$(printf '%s\n' "<dependency id=\"ExChart.Engine\" version=\"[$version]\"" "<dependency id=\"ExGrid\" version=\"[$version]\"" | sort)" ] \
  || fail "ExChart's dependencies are not exactly ExGrid $version and ExChart.Engine $version: $chartdeps"
# Its Wrapper depends on exactly ExChart and the grid's Wrapper it was built with, and on MudBlazor
# in the range the grid's Wrapper takes (ADR-0281, ADR-0205); it ships no script of its own.
mudchartdeps=$(grep -o '<dependency id="[^"]*" version="[^"]*"' <<<"$(group ExChart.MudBlazor)" | sort)
[ "$mudchartdeps" = "$(printf '%s\n' "<dependency id=\"ExChart\" version=\"[$version]\"" "<dependency id=\"ExGrid.MudBlazor\" version=\"[$version]\"" "$mudblazor" | sort)" ] \
  || fail "ExChart.MudBlazor's dependencies are not exactly ExChart and ExGrid.MudBlazor $version and MudBlazor [9.6.0, 10.0.0): $mudchartdeps"
if grep -qiE '\.(js|mjs|cjs)$' <<<"$(entries ExChart.MudBlazor)"; then fail "ExChart.MudBlazor ships a script"; fi

# ExBoard depends on exactly the four products it lays out (ExSheet since ADR-0800), of the version it was built with, and on the
# Arrow form its Script adapter sends each input's Snapshot in (ADR-0065's note of 2026-10-28), and on nothing
# else: no engine references it (ADR-0340). The files it serves are its Script Core's module (ADR-0370 section 1) and the
# one a Board with a sheet loads (ADR-0803).
boarddeps=$(grep -o '<dependency id="[^"]*" version="[^"]*"' <<<"$(group ExBoard)" | sort)
[ "$boarddeps" = "$(printf '%s\n' "<dependency id=\"ExChart\" version=\"[$version]\"" "<dependency id=\"ExGrid\" version=\"[$version]\"" "<dependency id=\"ExGrid.Data.Arrow\" version=\"[$version]\"" "<dependency id=\"ExPivot\" version=\"[$version]\"" "<dependency id=\"ExSheet\" version=\"[$version]\"" | sort)" ] \
  || fail "ExBoard's dependencies are not exactly ExGrid, ExGrid.Data.Arrow, ExPivot, ExSheet and ExChart $version: $boarddeps"
done
boardassets=$(grep -E '^staticwebassets/' <<<"$(entries ExBoard)" | sort)
[ "$boardassets" = "$(printf '%s\n' staticwebassets/ex-board-sheet.min.js staticwebassets/ex-board-sheet.min.js.map staticwebassets/ex-board.min.js staticwebassets/ex-board.min.js.map | sort)" ] \
  || fail "ExBoard's static assets are not exactly its Script Core module, the one for sheets (ADR-0803) and their source maps: $boardassets"

# What a page of one product loads of the family's scripts, gzipped (ADR-1023): said, and never judged, as no
# measurement is (ADR-0041). The first page of a visit downloads it all; a browser that has it asks for none of it.
echo "== what a Blazor page downloads"
zipped() { unzip -p "$(nupkg "$1")" "staticwebassets/$2.min.js" | gzip -9 | wc -c; }
base=$(zipped ExGrid ex-grid-base)
gridcore=$((base + $(zipped ExGrid ex-grid-script)))
loads() { echo "| $1 | $((($2 + 500) / 1000)) kB |"; }
sizes=$(
  echo "### What a Blazor page downloads"
  echo
  echo "The family's scripts, gzipped, on a page with one product."
  echo
  echo "| A page with | Scripts |"
  echo "|---|---:|"
  loads "a grid" $((gridcore + $(zipped ExGrid ex-grid-core)))
  loads "a chart" $((base + $(zipped ExChart ex-chart-core) + $(zipped ExChart "$chartchunk")))
  loads "what a chart of a later kind, a drawing tool, a saved file or a surface adds, once" $(zipped ExChart "$chartlater")
  loads "a pivot table" $((gridcore + $(zipped ExPivot ex-pivot)))
  loads "a sheet" $((gridcore + $(zipped ExSheet ex-sheet)))
  loads "a board without a sheet" $((gridcore + $(zipped ExBoard ex-board)))
)
echo "$sizes"
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then echo "$sizes" >> "$GITHUB_STEP_SUMMARY"; fi

# The Starter (ADR-0550): a template package, MIT, with its readme and the commit it was packed from; no
# dependency, no assembly, no symbols; and a template whose manifest says this version, which the application it
# writes takes the family at, and no longer the working tree's 0.0.0-dev.
for id in $starters; do
  spec=$(nuspec "$id")
  grep -q '<packageType name="Template" />' <<<"$spec" || fail "$id is not a template package"
  grep -q '<license type="expression">MIT</license>' <<<"$spec" || fail "$id does not declare MIT"
  grep -q '<readme>README.md</readme>' <<<"$spec" || fail "$id has no readme"
  grep -qE '<repository type="git" url="https://github.com/exgrid/ex-grid"[^>]* commit="[0-9a-f]{40}"' <<<"$spec" \
    || fail "$id does not name its repository and commit"
  if grep -q '<dependency ' <<<"$spec"; then fail "$id declares a dependency"; fi
  files=$(entries "$id")
  if grep -qE '^lib/|\.dll$|\.pdb$' <<<"$files"; then fail "$id carries an assembly"; fi
  if grep -qE '/(bin|obj)/' <<<"$files"; then fail "$id carries a template's build output"; fi
  manifest=$(unzip -p "$(nupkg "$id")" content/BlazorApp/.template.config/template.json)
  grep -qF "\"value\": \"$version\"" <<<"$manifest" || fail "$id's template does not write the family at $version"
  if grep -qF '0.0.0-dev' <<<"$manifest"; then fail "$id's template still names 0.0.0-dev"; fi
done

# The release publishes .feed as it is, so it holds the eighteen packages and their symbol packages, and the
# Starter, and nothing else (ADR-0042, ADR-0550).
expected=$( (for id in $packages; do printf '%s\n' "$id.$version.nupkg" "$id.$version.snupkg"; done
             for id in $starters; do printf '%s\n' "$id.$version.nupkg"; done) | sort)
[ "$(ls "$feed" | sort)" = "$expected" ] || fail "the release feed $feed does not hold exactly the eighteen packages and the Starter: $(ls "$feed" | tr '\n' ' ')"

echo "== an application that takes them, on each target"
for tfm in net10.0 net11.0; do
app="$out/$tfm"
dotnet publish "$here" -c Release -o "$app" --nologo \
  -p:ConsumerFramework="$tfm" -p:ExGridVersion="$version" -p:RestorePackagesPath="$cache"

# Restored from the packed files, not from anywhere else.
for id in $packages; do
  id=${id,,}
  meta="$cache/$id/$version/.nupkg.metadata"
  [ -f "$meta" ] || fail "$id $version was not restored"
  grep -qF "$feed" "$meta" || fail "$id $version came from somewhere other than $feed"
done

# Each package asks for the files it was built with (ADR-0123): its stylesheet component, and the
# grid's import, ask for the shipped file at its path with the first twelve hex digits of its SHA-256
# as ?v=, and the grid compares the script's stamp, its source's SHA-256, with the one it was built
# with. So each packed assembly must carry the version of the file packed beside it, and the
# stamp that file names; and the application must serve that same file at that path. The
# application links nothing itself: its eight stylesheets are the packages' components.
if grep -q '_content/Ex' "$app/wwwroot/index.html"; then fail "the application's index.html still links a package's file itself"; fi
utf16() { LC_ALL=C tr -d '\000'; }
for pair in ExGrid:ex-grid.min.css ExGrid:ex-grid-core.min.js ExGrid.MudBlazor:mud-ex-grid.min.css \
            ExSheet:ex-sheet.min.css ExSheet.MudBlazor:mud-ex-sheet.min.css \
            ExPivot:ex-pivot.min.css ExPivot.MudBlazor:mud-ex-pivot.min.css \
            ExChart:ex-chart.min.css ExChart:ex-chart-core.min.js ExChart.MudBlazor:mud-ex-chart.min.css; do
  id=${pair%%:*}; f=${pair#*:}
  packed=$(unzip -p "$feed/$id.$version.nupkg" "staticwebassets/$f" | sha256sum | cut -c1-64)
  served="$app/wwwroot/_content/$id/$f"
  [ -f "$served" ] || fail "the published application has no _content/$id/$f"
  [ "$(sha256sum < "$served" | cut -c1-64)" = "$packed" ] || fail "_content/$id/$f is not the file $id packed"
  shipped=$(unzip -p "$feed/$id.$version.nupkg" "staticwebassets/$f")
  stamp=$(grep -m1 -oE 'sha256:[0-9a-f]{64}' <<<"${shipped:0:300}" | cut -c8- || true)
  [ -n "$stamp" ] || fail "$id's $f names no source hash"
  assembly=$(unzip -p "$feed/$id.$version.nupkg" "lib/$tfm/$id.dll" | utf16)
  grep -qF "${packed:0:12}" <<<"$assembly" || fail "$id.dll does not carry the version of the $f it packs (${packed:0:12}): run tools/assets/minify.mjs"
  grep -qF "$stamp" <<<"$assembly" || fail "$id.dll does not carry the stamp of the $f it packs ($stamp)"
done
done

echo "== trimmed packed Consumer: Arrow, xlsx and report protocol round trips"
# RoundTrip runs what the application above compiled for a browser: it writes a Snapshot of every
# kind, with Blanks, captions, a Record Key and a version, and reads it back (ADR-0065, DA-16).
dotnet publish "$here/RoundTrip" -c Release --nologo -o "$out/roundtrip" --self-contained true -p:PublishTrimmed=true \
  -p:ExGridVersion="$version" -p:RestorePackagesPath="$cache"
for id in exgrid.data exgrid.data.arrow exgrid.data.xlsx exsheet.xlsx expivot.engine; do
  grep -qF "$feed" "$cache/$id/$version/.nupkg.metadata" || fail "the round trip took $id $version from somewhere other than $feed"
done
# Its own executable: a self-contained application carries the runtime it was published with, and the
# muxer of the SDK on the PATH (11's) aborts on a net10.0 runtime beside it.
"$out/roundtrip/PackageSmoke.RoundTrip" \
  || fail "a packed data, workbook or report protocol round trip changed its result"

echo "== the applications the Starter writes"
# Outside the repository, as a Consumer's are: no Directory.Build.props, no global.json, no nuget.config of ours
# reaches them. The template store is the check's own, so an ExGrid.Templates installed on the machine is not the
# one that writes them; and the family comes from the feed, everything else from nuget.org.
apps=$(mktemp -d "${TMPDIR:-/tmp}/ex-grid-starter-XXXXXX")
trap 'if [ -z "${EXGRID_KEEP_STARTERS:-}" ]; then rm -rf "$apps"; else echo "   the applications are kept at $apps"; fi' EXIT
hive="$apps/.templates"
DOTNET_CLI_HOME="$hive" dotnet new install "$feed/ExGrid.Templates.$version.nupkg" >/dev/null \
  || fail "dotnet new could not install ExGrid.Templates $version"
probe_port=5361
for pair in builtin: mudblazor:div.mud-ex-grid; do
  chrome=${pair%%:*}; surface=${pair#*:}
  app="$apps/StarterApp${chrome^}"
  (cd "$apps" && DOTNET_CLI_HOME="$hive" dotnet new exgrid -o "$(basename "$app")" --chrome "$chrome" >/dev/null) \
    || fail "dotnet new exgrid --chrome $chrome failed"
  project="$app/$(basename "$app").csproj"
  refs=$(grep -o '<PackageReference Include="ExGrid[^"]*" Version="[^"]*"' "$project" | sort)
  wanted='<PackageReference Include="ExGrid" Version="'"$version"'"'
  if [ "$chrome" = mudblazor ]; then
    wanted=$(printf '%s\n' "$wanted" '<PackageReference Include="ExGrid.MudBlazor" Version="'"$version"'"' | sort)
  fi
  [ "$refs" = "$wanted" ] || fail "the $chrome application takes the family as $refs, where it takes exactly $wanted"
  if [ "$chrome" = builtin ] && grep -rqi mudblazor "$app" --include='*.razor' --include='*.cs' --include='*.csproj'; then
    fail "the builtin application still names MudBlazor"
  fi
  if grep -rqE '#if|#else|#endif' "$app" --include='*.razor' --include='*.cs' --include='*.csproj' --include='*.css'; then
    fail "the $chrome application still holds the template's conditions"
  fi
  sed "s|value=\".feed\"|value=\"$feed\"|" "$here/nuget.config" > "$app/nuget.config"
  dotnet publish "$project" -c Release -o "$app/.publish" --nologo -warnaserror -p:RestorePackagesPath="$cache" \
    || fail "the $chrome application did not publish with warnings as errors"
  grep -qF "$feed" "$cache/exgrid/$version/.nupkg.metadata" || fail "the $chrome application took ExGrid $version from somewhere other than $feed"
  port=$((probe_port++))
  (cd "$app/.publish" && ASPNETCORE_ENVIRONMENT=Production exec dotnet "$(basename "$app").dll" --urls "http://127.0.0.1:$port") > "$app/host.log" 2>&1 &
  host=$!
  for _ in $(seq 1 120); do curl -fs -o /dev/null "http://127.0.0.1:$port/" && break; kill -0 "$host" 2>/dev/null || break; sleep 0.5; done
  picture=()
  [ -n "${EXGRID_STARTER_PICTURES:-}" ] && picture=(--picture "$EXGRID_STARTER_PICTURES/blazor-$chrome.png")
  surfaced=()
  [ -n "$surface" ] && surfaced=(--surface "$surface")
  probed=0
  (cd "$root/.." && node tools/starters/probe.mjs "http://127.0.0.1:$port/" "${surfaced[@]}" "${picture[@]}") || probed=$?
  kill "$host" 2>/dev/null; wait "$host" 2>/dev/null || true
  # The host's own log: anything it reports as failing is a failure, as a console error is in the browser.
  if grep -E '^(fail|crit):' "$app/host.log"; then fail "the $chrome application's host reported a failure"; fi
  [ "$probed" -eq 0 ] || fail "the $chrome application does not stand in Chrome (above)"
  echo "   $chrome: written, published and opened in Chrome"
done

echo "package check: $version passed"
