using ExPivot.Engine;

namespace ExGrid.Docs.Examples.Pivot;

/// <summary>The sales as a table of a database, <c>sales</c>, with each Pivot Field's SQL.</summary>
public static class SqlSales
{
    public static readonly PivotSql Sql = new("sales", orderBy: "id",
    [
        new(new PivotField("Region", PivotFieldType.Text), "region"),
        new(new PivotField("Country", PivotFieldType.Text), "country"),
        new(new PivotField("Category", PivotFieldType.Text), "category"),
        new(new PivotField("Product", PivotFieldType.Text), "product"),
        new(new PivotField("Channel", PivotFieldType.Text), "channel"),
        new(new PivotField("Year", PivotFieldType.Number), "extract(year FROM sold_on)"),
        new(new PivotField("Quarter", PivotFieldType.Number), "extract(quarter FROM sold_on)"),
        new(new PivotField("Date", PivotFieldType.Date, format: "yyyy-MM-dd"), "sold_on"),
        new(new PivotField("Units", PivotFieldType.Number), "units"),
        new(new PivotField("Revenue", PivotFieldType.Number, format: "#,##0.00"), "revenue"),
        new(new PivotField("Cost", PivotFieldType.Number, format: "#,##0.00"), "cost"),
    ]);
}
