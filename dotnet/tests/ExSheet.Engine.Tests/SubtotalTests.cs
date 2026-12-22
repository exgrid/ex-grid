using System.Reflection;
using System.Text.RegularExpressions;
using ExSheet.Engine;
using Xunit;

namespace ExSheet.Engine.Tests;

/// <summary>
/// <c>SUBTOTAL</c> and <c>AGGREGATE</c> were admitted while a Sheet could not hide a row (ADR-0047's note of 2026-10-10,
/// docs/specs/exsheet-functions ticket 16, SH-68). Rows hidden by hand were decided with the user in ADR-0731, and both
/// pass over them (<c>tests/cases/sheet/hidden-rows-and-columns.json</c>). What stays here is .NET's own: the test that
/// fails on the day the engine's surface can filter a row out, which is still undecided. What they compute is in the
/// shared cases (<c>tests/cases/sheet/subtotal.json</c>), and their answers to Excel's cases in
/// <c>ExcelCases/subtotal.json</c> and <c>ExcelCases/aggregate.json</c>.
/// </summary>
public class SubtotalTests
{
    /// <summary>Names a public member of the engine would carry if a row could be filtered out or folded away.</summary>
    private static readonly Regex Filtering = new("filter(ed|s)?row|autofilter|collapse|outline(level|row)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    private static string RowsCanBeFiltered(string what) =>
        $"A row can now be filtered out: {what}. SUBTOTAL's 101 to 111 and AGGREGATE's options 1, 3, 5 and 7 pass over rows hidden by hand (ADR-0731), "
        + "and a filtered row is not yet decided. Open ADR-0047's note of 2026-10-10 and ADR-0731, "
        + "and decide with the user how they pass over a filtered row. Do not make this test pass by changing its expectation.";

    [Fact] // ADR-0047 (2026-10-10), ADR-0731: fails on the day a row can be filtered, and says to revisit SUBTOTAL and AGGREGATE
    public void ADR0731_subtotal_and_aggregate_pass_over_hidden_rows_alone_while_no_row_can_be_filtered()
    {
        var filtering = typeof(Sheet).Assembly.GetExportedTypes()
            .SelectMany(type => type.GetMembers(BindingFlags.Public | BindingFlags.Instance | BindingFlags.Static | BindingFlags.DeclaredOnly)
                .Select(member => $"{type.Name}.{member.Name}")
                .Prepend(type.Name))
            .Where(name => Filtering.IsMatch(name))
            .ToList();
        Assert.True(filtering.Count == 0, RowsCanBeFiltered($"the engine has {string.Join(", ", filtering)}"));
    }
}
