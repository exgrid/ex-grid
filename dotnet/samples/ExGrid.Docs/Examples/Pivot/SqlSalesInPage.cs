using System.Globalization;
using ExPivot.Engine;

namespace ExGrid.Docs.Examples.Pivot;

/// <summary>
/// Stands for the database, which a page cannot hold: each question becomes the statement
/// <see cref="SqlPivotSource"/> would send, and is answered from the sample's sales in the browser. <c>asked</c> hears
/// the report's statement, and under it the last one Filter… or Show Details needed.
/// </summary>
public static class SqlSalesInPage
{
    private static readonly Dictionary<string, Func<Sale, object?>> Read = new()
    {
        ["Region"] = sale => sale.Region,
        ["Country"] = sale => sale.Country,
        ["Category"] = sale => sale.Category,
        ["Product"] = sale => sale.Product,
        ["Channel"] = sale => sale.Channel,
        ["Year"] = sale => sale.Date.Year,
        ["Quarter"] = sale => (sale.Date.Month + 2) / 3,
        ["Date"] = sale => sale.Date,
        ["Units"] = sale => sale.Units,
        ["Revenue"] = sale => sale.Revenue,
        ["Cost"] = sale => sale.Cost,
    };

    public static FetchingPivotSource Source(Action<string> asked)
    {
        var fields = SqlSales.Sql.Fields.Select(declared => declared.Field).ToArray();
        var sales = PivotSource.From(Sales.Sample(), fields.Select(field => new PivotField<Sale>(field.Name, field.Type, Read[field.Name], format: field.Format)).ToArray());
        var report = "";
        return PivotSource.Fetch(fields, SqlPivotSource.Offered,
            (query, token) =>
            {
                asked(report = Written("The report", SqlSales.Sql.Aggregate(query)));
                return sales.AggregateAsync(query, token);
            },
            (query, token) =>
            {
                if (SqlSales.Sql.Find(query.Field) is { } field)
                    asked($"{report}\n\n{Written($"The Items of {query.Field}", SqlSales.Sql.Items(field))}");
                return sales.ItemsAsync(query, token);
            },
            (query, token) =>
            {
                asked($"{report}\n\n{Written("The records behind a cell", SqlSales.Sql.Details(query))}");
                return sales.DetailsAsync(query, token);
            });
    }

    private static string Written(string purpose, SqlStatement statement) => $"-- {purpose}\n{statement.Text}"
        + string.Concat(statement.Parameters.Select((value, i) => string.Create(CultureInfo.InvariantCulture, $"\n-- @p{i} = {value}")));
}
