using ExGrid.Cells;
using ExGrid.Columns;
using Xunit;

namespace ExGrid.Tests;

/// <summary>ADR-0878: which columns may show repeated values once. What they then paint is the Script Core's, held by its own tests.</summary>
public class RepeatedValuesTests
{
    private sealed record Line(string Desk, decimal Var);

    [Fact] // ADR-0878: refused by name, where it is declared; a number and a date repeat as a text does
    public void ADR0878_only_a_column_that_paints_its_values_shows_repeats_once()
    {
        Assert.Equal(RepeatedValues.EveryRow, new GridColumn<Line>("Desk", ColumnType.Text, line => line.Desk).RepeatedValues);
        Assert.Equal(RepeatedValues.Once, new GridColumn<Line>("Var", ColumnType.Number, line => line.Var) { RepeatedValues = RepeatedValues.Once }.RepeatedValues);

        Assert.Contains("Column 'Do' shows repeated values once and paints actions", Assert.Throws<ArgumentException>(
            () => GridColumn<Line>.ActionColumn("Do", [new GridAction("open", "Open")]) with { RepeatedValues = RepeatedValues.Once }).Message, StringComparison.Ordinal);
        Assert.Contains("paints a template", Assert.Throws<ArgumentException>(
            () => GridColumn<Line>.TemplateColumn("Desk", ColumnType.Text, line => line.Desk, _ => _ => { }) with { RepeatedValues = RepeatedValues.Once }).Message, StringComparison.Ordinal);
        Assert.Contains("paints checkboxes", Assert.Throws<ArgumentException>(
            () => GridColumn<Line>.MarkColumn() with { RepeatedValues = RepeatedValues.Once }).Message, StringComparison.Ordinal);
        var active = new GridColumn<Line>("Active", ColumnType.Boolean, line => line.Var > 0, editable: true);
        Assert.Contains("paints checkboxes", Assert.Throws<ArgumentException>(
            () => active with { RepeatedValues = RepeatedValues.Once, Editor = ColumnEditor<Line>.Checkbox }).Message, StringComparison.Ordinal);
        Assert.Contains("paints checkboxes", Assert.Throws<ArgumentException>(
            () => active with { Editor = ColumnEditor<Line>.Checkbox, RepeatedValues = RepeatedValues.Once }).Message, StringComparison.Ordinal);
        Assert.Throws<ArgumentOutOfRangeException>(() => new GridColumn<Line>("Desk", ColumnType.Text, line => line.Desk) { RepeatedValues = (RepeatedValues)2 });
    }
}
