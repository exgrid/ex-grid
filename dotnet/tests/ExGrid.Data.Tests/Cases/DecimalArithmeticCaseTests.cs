using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Xunit;

namespace ExGrid.Data.Tests.Cases;

/// <summary>
/// The shared decimal cases (<c>tests/cases/data/decimal-arithmetic.json</c>, kind <c>decimalArithmetic</c>;
/// ADR-0802, ADR-0060): what C#'s own <see cref="decimal"/> answers for a product, a quotient and a sum, which
/// <c>@ex-grid/data</c>'s transcription is held to. Run on every .NET the packages target, so an answer a newer one
/// changed fails here (ADR-0560). With <c>EXGRID_WRITE_DATA_CASES=1</c>, the runner writes .NET's answers into the
/// file instead.
/// </summary>
public class DecimalArithmeticCaseTests
{
    private const string FileName = "decimal-arithmetic.json";

    private static readonly Lock WriteGate = new();

    public static TheoryData<string> Cases()
        => [.. Read(Path.Combine(AppContext.BaseDirectory, "cases", "data", FileName))["cases"]!.AsArray().Select(c => (string)c!["name"]!)];

    [Theory, MemberData(nameof(Cases))] // ADR-0802 / ADR-0060: C#'s decimal answers as the case says
    public void Decimal_arithmetic(string name)
    {
        var entry = Case(Read(Path.Combine(AppContext.BaseDirectory, "cases", "data", FileName)), name);
        var operation = (string)entry["operation"]!;
        var answers = new JsonArray([.. entry["pairs"]!.AsArray().Select(pair => (JsonNode?)Answer(operation, Number(pair![0]!), Number(pair[1]!)))]);
        if (Environment.GetEnvironmentVariable("EXGRID_WRITE_DATA_CASES") == "1")
        {
            Write(name, answers);
            return;
        }
        Assert.Equal(entry["is"]!.ToJsonString(), answers.ToJsonString());
    }

    // The answer without trailing zeros, or null where no decimal holds it.
    private static string? Answer(string operation, decimal a, decimal b)
    {
        try
        {
            var answer = operation switch
            {
                "product" => a * b,
                "quotient" => a / b,
                "sum" => a + b,
                _ => throw new InvalidOperationException($"'{operation}' is no operation the cases name."),
            };
            return Storage.DecimalMath.Canonical(answer).ToString(CultureInfo.InvariantCulture);
        }
        catch (OverflowException)
        {
            return null;
        }
    }

    private static decimal Number(JsonNode text)
    {
        var number = decimal.Parse((string)text!, NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture);
        // A parse rounds digits past what a decimal holds, and the case would ask another question than it writes.
        Assert.Equal((string)text!, number.ToString(CultureInfo.InvariantCulture));
        return number;
    }

    private static JsonObject Case(JsonObject document, string name)
        => document["cases"]!.AsArray().Single(c => (string?)c!["name"] == name)!.AsObject();

    private static JsonObject Read(string path) => JsonNode.Parse(File.ReadAllText(path))!.AsObject();

    private static void Write(string name, JsonArray answers)
    {
        lock (WriteGate)
        {
            var source = SourceOf();
            var document = Read(source);
            Case(document, name)["is"] = answers;
            File.WriteAllText(source, document.ToJsonString(new JsonSerializerOptions
            {
                WriteIndented = true,
                IndentSize = 2,
                Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
            }) + "\n");
        }
    }

    private static string SourceOf()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            if (File.Exists(Path.Combine(dir.FullName, "dotnet", "ExGrid.slnx")))
                return Path.Combine(dir.FullName, "tests", "cases", "data", FileName);
        }
        throw new InvalidOperationException("The repository holding dotnet/ExGrid.slnx is not above the test's directory.");
    }
}
