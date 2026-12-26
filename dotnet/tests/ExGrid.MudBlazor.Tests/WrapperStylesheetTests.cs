using System.Text.RegularExpressions;
using Xunit;

namespace ExGrid.MudBlazor.Tests;

/// <summary>
/// What the Wrapper's stylesheet says about the core's Visual Tokens (ADR-0029/0030): it maps
/// them onto MudBlazor's palette variables and touches nothing else of the core's.
/// </summary>
public class WrapperStylesheetTests
{
    private static string WrapperStylesheet() => Stylesheet("ExGrid.MudBlazor", "mud-ex-grid.css");

    private static string Stylesheet(string package, string file)
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "dotnet", "ExGrid.slnx")))
            directory = directory.Parent;
        Assert.True(directory is not null, $"no dotnet/ExGrid.slnx above {AppContext.BaseDirectory}");
        var path = Path.Combine(directory!.FullName, "dotnet", "src", package, "Assets", file);
        Assert.True(File.Exists(path), $"the Wrapper's stylesheet is not at {path}");
        return File.ReadAllText(path);
    }

    [Fact] // ADR-0008 (2026-10-12) / ADR-0030 / UX-19: the Wrapper colours the Focus, and the Focus among several ranges follows it, with no mapping of the Wrapper's own
    public void The_focus_among_ranges_follows_the_focus_outline_the_wrapper_maps()
    {
        var css = Regex.Replace(WrapperStylesheet(), @"/\*.*?\*/", "", RegexOptions.Singleline);
        var root = Regex.Match(css, @"\.mud-ex-grid\s*\{([^}]*)\}");

        Assert.True(root.Success, "no .mud-ex-grid rule in the Wrapper's stylesheet");
        // The Focus outline is the palette's primary (ADR-0030), held to 3:1 in each scheme (#556)...
        Assert.Matches(new Regex(@"(^|[;\s])--ex-focus-outline:\s*var\(--mud-ex-strong\);"), root.Groups[1].Value);
        // ...and the border's own token is left unnamed, so the core's rule takes the Focus outline's
        // colour (2026-10-12, decided with the user: under the MudBlazor Wrappers it follows their
        // primary with no mapping of its own).
        Assert.DoesNotContain("ex-focus-among-ranges", css, StringComparison.Ordinal);
    }

    [Theory] // ADR-0008 (2026-10-12) / ADR-0030 / UX-19: the sibling Wrappers map nothing of the Focus among several ranges either
    [InlineData("ExSheet.MudBlazor", "mud-ex-sheet.css")]
    [InlineData("ExPivot.MudBlazor", "mud-ex-pivot.css")]
    public void No_wrapper_maps_the_focus_among_ranges(string package, string file)
        => Assert.DoesNotContain("ex-focus-among-ranges", Stylesheet(package, file), StringComparison.Ordinal);

    [Theory] // ADR-0008 (2026-10-13) / ADR-0030: the Heading Mark's line follows the Focus outline (its letters have their own token, ADR-0029 2026-11-09); shades are palette tokens, never internal selectors
    [InlineData("ExGrid.MudBlazor", "mud-ex-grid.css")]
    [InlineData("ExSheet.MudBlazor", "mud-ex-sheet.css")]
    [InlineData("ExPivot.MudBlazor", "mud-ex-pivot.css")]
    public void No_wrapper_maps_the_heading_mark_ink_or_its_internal_classes(string package, string file)
    {
        var css = Stylesheet(package, file);
        Assert.DoesNotMatch(@"--ex-heading-mark\s*:", css);
        Assert.DoesNotContain(".ex-heading-", css, StringComparison.Ordinal);
    }

    [Theory] // ADR-0008 D1 / ADR-0030: the core Wrapper's shades follow its palette on all three products.
    [InlineData("--ex-heading-mark-background", "rgb(from var(--mud-palette-text-primary) r g b / 1)", "12%")]
    [InlineData("--ex-heading-mark-whole-background", "var(--mud-palette-primary)", "20%")]
    public void ADR0008_heading_shades_map_to_opaque_palette_mixes(string token, string ink, string portion)
        => Assert.Contains($"{token}: color-mix(in srgb, {ink} {portion}, var(--mud-palette-surface));", WrapperStylesheet(), StringComparison.Ordinal);

    [Theory] // ADR-0052 (2026-09-29) / ADR-0029 / DC-44: the Wrapper paints the Size Tip from its tokens, as MudBlazor paints a tooltip
    [InlineData("--ex-size-tip-background", "var(--mud-palette-gray-darker)")]
    [InlineData("--ex-size-tip-color", "var(--mud-palette-dark-text)")]
    [InlineData("--ex-size-tip-outline", "none")]
    public void The_size_tip_tokens_are_mapped_onto_the_palette(string token, string value)
    {
        var root = Regex.Match(WrapperStylesheet(), @"\.mud-ex-grid\s*\{([^}]*)\}");

        Assert.True(root.Success, "no .mud-ex-grid rule in the Wrapper's stylesheet");
        Assert.Matches(new Regex($@"(^|[;\s]){Regex.Escape(token)}:\s*{Regex.Escape(value)};"), root.Groups[1].Value);
    }

    [Fact] // ADR-0052/0029 / DC-44: the Wrapper paints the Size Tip through its tokens alone; its box, place and size are the core's
    public void The_wrapper_writes_no_rule_against_the_size_tip()
        => Assert.DoesNotContain(".ex-size-tip", WrapperStylesheet());

    [Fact] // ADR-0057/0030 / DC-46: the Reference colours tell References apart and are not a brand, so the Wrapper leaves their tokens and classes at the core's
    public void The_wrapper_leaves_the_reference_colours_alone()
        => Assert.DoesNotContain("ex-reference", WrapperStylesheet());

    [Fact] // ADR-0068 / ADR-0030: the Wrapper maps the Change Highlight's token onto its palette, under its paper
    public void The_change_highlight_token_is_mapped_onto_the_palette()
    {
        var root = Regex.Match(WrapperStylesheet(), @"\.mud-ex-grid\s*\{([^}]*)\}");

        Assert.True(root.Success, "no .mud-ex-grid rule in the Wrapper's stylesheet");
        // The palette's info, translucent so the value reads through it in both schemes.
        Assert.Matches(new Regex(@"(^|[;\s])--ex-change-highlight-background:\s*rgba\(var\(--mud-palette-info-rgb\), 0\.16\);"),
            root.Groups[1].Value);
    }

    [Fact] // ADR-0068 / ADR-0029/0030: the Wrapper paints the mark through its token alone, and writes no rule against the class
    public void The_wrapper_writes_no_rule_against_the_change_highlight()
        => Assert.DoesNotContain("ex-changed", WrapperStylesheet());

    [Fact] // ADR-0020/0030, #553: the Action Column's buttons take the palette's colours, of no specificity, and nothing of their box
    public void The_action_buttons_take_the_palette_and_keep_their_box()
    {
        var css = Regex.Replace(WrapperStylesheet(), @"/\*.*?\*/", "", RegexOptions.Singleline);
        var rule = Regex.Match(css, @":where\(\.mud-ex-grid \.ex-action\)\s*\{([^}]*)\}");

        Assert.True(rule.Success, "no :where(.mud-ex-grid .ex-action) rule in the Wrapper's stylesheet");
        Assert.Contains("background-color: var(--mud-palette-surface);", rule.Groups[1].Value, StringComparison.Ordinal);
        Assert.Contains("color: var(--mud-palette-text-primary);", rule.Groups[1].Value, StringComparison.Ordinal);
        Assert.Contains("border-color: var(--mud-palette-lines-inputs);", rule.Groups[1].Value, StringComparison.Ordinal);
        // The box is geometry an Auto Action Column is sized by (ADR-0030): no width, padding, margin or border width.
        Assert.DoesNotMatch(new Regex(@"(^|[;\s])(width|height|padding|margin|border-width|font)[\w-]*\s*:"), rule.Groups[1].Value);
    }

    [Fact] // ADR-0068 / ADR-0027 P8 / UX-6 / DC-66: with the Wrapper's stylesheet loaded a mark still never animates — it transitions and animates nothing
    public void The_wrapper_transitions_and_animates_nothing()
    {
        var css = Regex.Replace(WrapperStylesheet(), @"/\*.*?\*/", "", RegexOptions.Singleline);

        Assert.DoesNotMatch(new Regex(@"(?<![\w-])(transition|animation)(-[\w-]+)?\s*:|@keyframes"), css);
    }

    [Fact] // ADR-0332 §4 / ADR-0030: the Wrapper maps the Match Mark's two tokens onto its palette, under its paper
    public void ADR0332_the_match_mark_tokens_are_mapped_onto_the_palette()
    {
        var root = Regex.Match(WrapperStylesheet(), @"\.mud-ex-grid\s*\{([^}]*)\}");

        Assert.True(root.Success, "no .mud-ex-grid rule in the Wrapper's stylesheet");
        // The matches in the secondary, the current in the tertiary, more strongly: neither the
        // selection's primary nor the Change Highlight's info.
        Assert.Matches(new Regex(@"(^|[;\s])--ex-match-mark-fill:\s*rgba\(var\(--mud-palette-secondary-rgb\), 0\.22\);"),
            root.Groups[1].Value);
        Assert.Matches(new Regex(@"(^|[;\s])--ex-match-mark-current-fill:\s*rgba\(var\(--mud-palette-tertiary-rgb\), 0\.45\);"),
            root.Groups[1].Value);
    }

    [Fact] // ADR-0332 §4 / ADR-0029/0030: the Wrapper paints the mark through its tokens alone, and writes no rule against its classes
    public void ADR0332_the_wrapper_writes_no_rule_against_the_match_mark()
        => Assert.DoesNotContain(".ex-match-mark", WrapperStylesheet());
}
