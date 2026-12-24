namespace ExGrid.Docs;

/// <summary>
/// The Roadmap's rows written by hand (ADR-0191): what the next stable version requires, the records the
/// page links rather than copies, and what the family will not do beyond the scope tables' refused rows.
/// Every row cites the record that requires or refused it. The build reads this class and refuses a row
/// whose text holds a date, a quarter or a version, whose product is not one of the Roadmap's, or whose
/// citation leads nowhere. A row says only what its record says: change the record first.
/// </summary>
internal static class RoadmapByHand
{
    /// <summary>
    /// What every version without a suffix requires: its sign-off (ADR-0042), the family it carries at one
    /// version on both registries (ADR-0200, ADR-0042), how it is rehearsed and published (ADR-0205), the
    /// checks once made by hand (ADR-0208, ADR-0450), and where it says what it does not do (ADR-0202). What
    /// the first stable version alone had to build is in that version's Release Notes, not here. Kept to what
    /// those records require, without a version: the Roadmap carries none (ADR-0191).
    /// </summary>
    public static IReadOnlyList<RoadmapNote> TowardStable { get; } =
    [
        new("The Definition of Done is signed off: every MUST passes, every SHOULD passes or is accepted failing with a written reason, and the run is recorded.",
            ["ExGrid", "ExSheet", "ExPivot", "ExChart", "ExBoard", "Data"], ["ADR-0042", "DoD Step 7"]),
        new("The whole family is stable together: every package, on NuGet and on npm, at one version, from one tag. So every product's own criteria gate it, not only ExGrid's. It promises that sign-off, not a frozen API; where a minor version breaks one, its Release Notes say so.",
            ["ExGrid", "ExSheet", "ExPivot", "ExChart", "ExBoard", "Data"], ["ADR-0200", "ADR-0042", "DoD §2"]),
        new("The stable version is rehearsed by release candidates, published through every check a stable tag runs but the two that read its sign-off, their release notes included: a candidate's notes carry the release's blocks, and say that the sign-off is being made against that candidate. The release workflow publishes a version without a suffix only when its notes name the sign-off and the commit it was made at, a candidate's, and the tagged commit adds nothing to that one but the records and the notes.",
            ["ExGrid", "ExSheet", "ExPivot", "ExChart", "ExBoard", "Data"], ["ADR-0205", "ADR-0190"]),
        new("The rows once checked by hand, a Windows desktop at a fractional scale and a real IME among them, run on CI's hosted Windows and macOS desktops, at the commit being released. A row a later decision leaves to a person is run again only when the code it covers has changed since its record, and the workflow refuses a candidate or a stable version until each such check holds.",
            ["ExGrid", "ExSheet", "ExPivot", "ExChart", "ExBoard", "Data"], ["ADR-0450", "ADR-0208"]),
        new("What the stable version does not do is said where a reader meets it: on the product's page, and under Known limitations in its Release Notes.",
            ["ExGrid", "ExSheet", "ExPivot", "ExChart", "ExBoard", "Data"], ["ADR-0202"]),
    ];

    /// <summary>The records the section links at the ref the site was built from, rather than copies.</summary>
    public static IReadOnlyList<RoadmapRecord> Linked { get; } =
    [
        new("How the first products were verified", "docs/implementation-status.md",
            "A snapshot taken while the first Blazor versions were built, last extended before the family moved to TypeScript. History, not what is left: what is left is on this page."),
        new("Reserved with a named trigger", "DoD §21.11",
            "Questions a decision settles when the feature that triggers them is built. One with no trigger named there is not planned."),
    ];

    /// <summary>What the family will not do, each refused by a decision, beside the scope tables' refused rows.</summary>
    public static IReadOnlyList<RoadmapNote> NotPlanned { get; } =
    [
        new("Right-to-left layout, with columns flowing from the right. Right-to-left text in a cell is shown as Excel shows it on a left-to-right sheet.",
            ["ExGrid", "ExSheet", "ExPivot"], ["ADR-0031"]),
        new("A stacked layout on a narrow box: rows as cards, columns hidden or squeezed to fit. The grid stays a grid at every width, its columns reached by scrolling, as Excel's own mobile applications keep it.",
            ["ExGrid", "ExSheet", "ExPivot"], ["ADR-0045"]),
        new("Firefox. Chrome, Edge and Safari are the desktop browsers the family is built for and verified on.",
            ["ExGrid", "ExSheet", "ExPivot"], ["ADR-0017"]),
        new("The grid sorting, filtering or grouping rows itself. The Consumer, or a bundled source such as GridSource.From, decides the rows and their order, and the grid shows them as given.",
            ["ExGrid"], ["ADR-0001"]),
        new("Merged cells in a grid of records. Its rows sort and filter, and a merge would mean other rows after each. ExSheet's cells do merge.",
            ["ExGrid"], ["ADR-0877"]),
        new("Reading an Arrow timestamp in a zone other than UTC. Converting it would need a zone database and an answer to whose midnight it is, so it is refused, and a producer writes UTC or local clock values instead.",
            ["Data"], ["ADR-0065"]),
    ];
}
