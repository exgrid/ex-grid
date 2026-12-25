using ExSheet.Engine;
using Xunit;
using static ExSheet.Engine.Tests.SheetTestExtensions;

namespace ExSheet.Engine.Tests;

/// <summary>
/// ADR-0047 admits a function only with Excel's result, edge cases included (SH-7). What each
/// function answers is in the Excel case corpus (<c>ExcelCases/*.json</c>, run by
/// <see cref="ExcelCaseTests"/> and by the Excel oracle); what stays here is the engine's own
/// surface: the declared list. Dependencies, refusals on entry and XLOOKUP's regular expressions are shared cases
/// (<c>tests/cases/sheet/functions.json</c>).
/// </summary>
public class FunctionTests
{
    [Fact] // ADR-0047/0051: the declared list is exposed for completion and hints, and is exactly ADR-0047's set with its additions
    public void The_declared_functions_are_exactly_adr_0047s_set()
    {
        Assert.Equal(
            [
                "ABS", "ACOS", "ACOSH", "ACOT", "ACOTH", "ADDRESS", "AGGREGATE", "AND", "ASIN", "ASINH", "ATAN", "ATAN2", "ATANH", "AVEDEV", "AVERAGE", "AVERAGEA", "AVERAGEIF", "AVERAGEIFS", "CEILING.MATH", "CHOOSE", "COLUMN", "COLUMNS", "CONCAT", "CONCATENATE", "CORREL", "COS", "COSH", "COT", "COTH", "COUNT", "COUNTA", "COUNTBLANK", "COUNTIF", "COUNTIFS", "COVAR", "COVARIANCE.P", "COVARIANCE.S", "CSC", "CSCH", "DATE", "DATEDIF", "DATEVALUE", "DAY", "DAYS", "DAYS360", "DEGREES", "DEVSQ", "EDATE", "EOMONTH", "ERROR.TYPE", "EXACT", "EXP", "FALSE", "FILTER", "FIND", "FLOOR.MATH", "FORECAST", "FORECAST.LINEAR", "FORMULATEXT", "FREQUENCY", "FV", "GEOMEAN", "HARMEAN", "HLOOKUP", "HOUR", "IF", "IFERROR", "IFNA", "IFS", "INDEX", "INDIRECT", "INT", "INTERCEPT", "ISBLANK", "ISERR", "ISERROR", "ISEVEN", "ISFORMULA", "ISLOGICAL", "ISNA", "ISNONTEXT", "ISNUMBER", "ISODD", "ISOWEEKNUM", "ISREF", "ISTEXT", "KURT", "LARGE", "LEFT", "LEN", "LET", "LN", "LOG", "LOG10", "LOOKUP", "LOWER", "MATCH", "MAX", "MAXA", "MAXIFS", "MEDIAN", "MID", "MIN", "MINA", "MINIFS", "MINUTE", "MOD", "MODE", "MODE.MULT", "MODE.SNGL", "MONTH", "MROUND", "N", "NA", "NETWORKDAYS", "NETWORKDAYS.INTL", "NOT", "NOW", "NUMBERVALUE", "OFFSET", "OR", "PEARSON", "PERCENTILE", "PERCENTILE.EXC", "PERCENTILE.INC", "PERCENTRANK", "PERCENTRANK.EXC", "PERCENTRANK.INC", "PI", "PMT", "POWER", "PROB", "PRODUCT", "PROPER", "PV", "QUARTILE", "QUARTILE.EXC", "QUARTILE.INC", "RADIANS", "RAND", "RANDBETWEEN", "RANK", "RANK.AVG", "RANK.EQ", "REPLACE", "REPT", "RIGHT", "ROUND", "ROUNDDOWN", "ROUNDUP", "ROW", "ROWS", "RSQ", "SEARCH", "SEC", "SECH", "SECOND", "SEQUENCE", "SIGN", "SIN", "SINH", "SKEW", "SKEW.P", "SLOPE", "SMALL", "SORT", "SORTBY", "SQRT", "STANDARDIZE", "STDEV", "STDEV.P", "STDEV.S", "STDEVA", "STDEVP", "STDEVPA", "STEYX", "SUBSTITUTE", "SUBTOTAL", "SUM", "SUMIF", "SUMIFS", "SUMPRODUCT", "SUMSQ", "SUMX2MY2", "SUMX2PY2", "SUMXMY2", "SWITCH", "T", "TAN", "TANH", "TEXT", "TEXTJOIN", "TIME", "TIMEVALUE", "TODAY", "TRANSPOSE", "TRIM", "TRIMMEAN", "TRUE", "TRUNC", "TYPE", "UNIQUE", "UPPER", "VALUE", "VAR", "VAR.P", "VAR.S", "VARA", "VARP", "VARPA", "VLOOKUP", "WEEKDAY", "WEEKNUM", "WORKDAY", "WORKDAY.INTL", "XLOOKUP", "XMATCH", "XNPV", "XOR", "YEAR", "YEARFRAC",
            ],
            DeclaredFunction.All.Select(f => f.Name));
        Assert.Equal("SUM(number1, [number2], ...)", DeclaredFunction.Find("sum")!.Signature);
        Assert.Equal(
            "XLOOKUP(lookup_value, lookup_array, return_array, [if_not_found], [match_mode], [search_mode])",
            DeclaredFunction.Find("XLOOKUP")!.Signature);
        Assert.Null(DeclaredFunction.Find("IRR"));
        Assert.Null(DeclaredFunction.Find("NPV")); // ADR-0202, note of 2026-10-12: refused for 0.1.0 as IRR is
        Assert.All(DeclaredFunction.All, f => Assert.False(string.IsNullOrWhiteSpace(f.Description)));
    }
}
