using ExSheet.Engine;
using Xunit;

namespace ExSheet.Xlsx.Tests;

/// <summary>
/// The writer's list of Excel's newer functions against every function the engine declares (ADR-0330 §4): one the engine adds
/// fails here until it is placed. How a Formula is written is held by the shared cases (<c>tests/cases/sheet-xlsx/calls.json</c>).
/// </summary>
public class WrittenFormulaTests
{
    [Fact] // ADR-0330 §4: every function the engine declares that Excel stores with a prefix is in the writer's list
    public void ADR0330_every_newer_declared_function_is_written_with_its_prefix()
    {
        string[] newer =
        [
            "ACOT", "ACOTH", "AGGREGATE", "ARABIC", "ARRAYTOTEXT", "BASE", "BITAND", "BITLSHIFT", "BITOR", "BITRSHIFT", "BITXOR",
            "CEILING.MATH", "CEILING.PRECISE", "COMBINA", "CONCAT", "COT", "COTH", "COVARIANCE.P", "COVARIANCE.S", "CSC", "CSCH", "DAYS",
            "DECIMAL", "ENCODEURL", "FILTER", "FLOOR.MATH", "FLOOR.PRECISE", "FORECAST.LINEAR", "FORMULATEXT", "IFNA", "IFS", "ISFORMULA",
            "ISOWEEKNUM", "LET", "MAXIFS", "MINIFS", "MODE.MULT", "MODE.SNGL", "MUNIT", "NUMBERVALUE", "PERCENTILE.EXC", "PERCENTILE.INC",
            "PERCENTRANK.EXC", "PERCENTRANK.INC", "PERMUTATIONA", "QUARTILE.EXC", "QUARTILE.INC", "RANK.AVG", "RANK.EQ", "SEC", "SECH",
            "SEQUENCE", "SKEW.P", "SORT", "SORTBY", "STDEV.P", "STDEV.S", "SWITCH", "TEXTJOIN", "UNICHAR", "UNICODE", "UNIQUE",
            "VALUETOTEXT", "VAR.P", "VAR.S", "XLOOKUP", "XMATCH", "XOR",
        ];

        Assert.Equal(newer, DeclaredFunction.All.Select(f => f.Name).Where(WrittenFormula.Newer.Contains).Order(StringComparer.Ordinal));
    }

    /// <summary>Excel 2007's functions the engine declares, which a file stores with no prefix.</summary>
    private static readonly string[] Excel2007 =
    [
        "ABS", "ACOS", "ACOSH", "ADDRESS", "AND", "ASC", "ASIN", "ASINH", "ATAN", "ATAN2", "ATANH", "AVEDEV", "AVERAGE", "AVERAGEA",
        "AVERAGEIF", "AVERAGEIFS", "BIN2DEC", "BIN2HEX", "BIN2OCT", "CEILING", "CHAR", "CHOOSE", "CLEAN", "CODE", "COLUMN", "COLUMNS",
        "COMBIN", "CONCATENATE", "CORREL", "COS", "COSH", "COUNT", "COUNTA", "COUNTBLANK", "COUNTIF", "COUNTIFS", "COVAR", "DATE",
        "DATEDIF", "DATEVALUE", "DAVERAGE", "DAY", "DAYS360", "DBCS", "DCOUNT", "DCOUNTA", "DEC2BIN", "DEC2HEX", "DEC2OCT", "DEGREES",
        "DELTA", "DEVSQ", "DGET", "DMAX", "DMIN", "DOLLAR", "DPRODUCT", "DSTDEV", "DSTDEVP", "DSUM", "DVAR", "DVARP", "EDATE", "EOMONTH",
        "ERROR.TYPE", "EVEN", "EXACT", "EXP", "FACT", "FACTDOUBLE", "FALSE", "FIND", "FIXED", "FLOOR", "FORECAST", "FREQUENCY", "FV",
        "GCD", "GEOMEAN", "GESTEP", "GROWTH", "HARMEAN", "HEX2BIN", "HEX2DEC", "HEX2OCT", "HLOOKUP", "HOUR", "IF", "IFERROR", "INDEX",
        "INDIRECT", "INT", "INTERCEPT", "ISBLANK", "ISERR", "ISERROR", "ISEVEN", "ISLOGICAL", "ISNA", "ISNONTEXT", "ISNUMBER",
        "ISO.CEILING", "ISODD", "ISREF", "ISTEXT", "KURT", "LARGE", "LCM", "LEFT", "LEN", "LINEST", "LN", "LOG", "LOG10", "LOGEST",
        "LOOKUP", "LOWER", "MATCH", "MAX", "MAXA", "MDETERM", "MEDIAN", "MID", "MIN", "MINA", "MINUTE", "MINVERSE", "MMULT", "MOD",
        "MODE", "MONTH", "MROUND", "MULTINOMIAL", "N", "NA", "NETWORKDAYS", "NETWORKDAYS.INTL", "NOT", "NOW", "OCT2BIN", "OCT2DEC",
        "OCT2HEX", "ODD", "OFFSET", "OR", "PEARSON", "PERCENTILE", "PERCENTRANK", "PERMUT", "PI", "PMT", "POWER", "PROB", "PRODUCT",
        "PROPER", "PV", "QUARTILE", "QUOTIENT", "RADIANS", "RAND", "RANDBETWEEN", "RANK", "REPLACE", "REPT", "RIGHT", "ROMAN", "ROUND",
        "ROUNDDOWN", "ROUNDUP", "ROW", "ROWS", "RSQ", "SEARCH", "SECOND", "SERIESSUM", "SIGN", "SIN", "SINH", "SKEW", "SLOPE", "SMALL",
        "SQRT", "SQRTPI", "STANDARDIZE", "STDEV", "STDEVA", "STDEVP", "STDEVPA", "STEYX", "SUBSTITUTE", "SUBTOTAL", "SUM", "SUMIF",
        "SUMIFS", "SUMPRODUCT", "SUMSQ", "SUMX2MY2", "SUMX2PY2", "SUMXMY2", "T", "TAN", "TANH", "TEXT", "TIME", "TIMEVALUE", "TODAY",
        "TRANSPOSE", "TREND", "TRIM", "TRIMMEAN", "TRUE", "TRUNC", "TYPE", "UPPER", "VALUE", "VAR", "VARA", "VARP", "VARPA", "VLOOKUP",
        "WEEKDAY", "WEEKNUM", "WORKDAY", "WORKDAY.INTL", "XNPV", "YEAR", "YEARFRAC",
    ];

    [Fact] // ADR-0330 §4: every function the engine declares is either one of Excel 2007's, written bare, or a newer one, written with its prefix; one the engine adds fails here until it is placed
    public void ADR0330_every_declared_function_is_placed_as_excel_2007s_or_newer()
    {
        var excel2007 = Excel2007.ToHashSet(StringComparer.OrdinalIgnoreCase);

        Assert.All(DeclaredFunction.All.Select(f => f.Name), name =>
            Assert.True(excel2007.Contains(name) != WrittenFormula.Newer.Contains(name), $"{name} is placed in {(excel2007.Contains(name) ? "both lists" : "neither list")}."));
    }
}
