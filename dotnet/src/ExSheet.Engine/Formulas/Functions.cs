using System.Globalization;

namespace ExSheet.Engine.Formulas;

/// <summary>
/// The declared set: ADR-0047's first list, and the functions admitted after it
/// (<c>docs/specs/exsheet-functions/spec.md</c>). Each function is written to Microsoft's documented
/// behaviour for it: how it treats blanks, text, booleans and Error Values typed as arguments and
/// found inside ranges, and its rounding. Where ExSheet cannot give Excel's answer — a result that
/// would spill an array, XLOOKUP's binary search over data it cannot show to be sorted — it gives
/// an Error Value instead of another answer.
/// </summary>
internal static partial class FunctionLibrary
{
    private const int Open = 255;

    // ThreeD: what a 3D Reference given as each argument is to the function, as Excel answered for every
    // function ExSheet declares (ADR-0331 §7; verification/2026-10-24-windows-workbook-12). One left out
    // reads it as one Value at every argument: #REF!.
    private static ThreeDArgument Across(int index, int count) => ThreeDArgument.Range;

    private static ThreeDArgument AcrossFirst(int index, int count) => index == 0 ? ThreeDArgument.Range : ThreeDArgument.Value;

    private static ThreeDArgument AcrossSecond(int index, int count) => index == 1 ? ThreeDArgument.Range : ThreeDArgument.Value;

    private static ThreeDArgument AcrossText(int index, int count) => ThreeDArgument.TextRange;

    // TEXTJOIN reads its delimiters across a span, and its texts; ignore_empty is one Value.
    private static ThreeDArgument AcrossTexts(int index, int count) => index == 1 ? ThreeDArgument.Value : ThreeDArgument.TextRange;

    // IF's and CHOOSE's values, and IFERROR's and IFNA's fallback.
    private static ThreeDArgument HandedOnAfterFirst(int index, int count) => index == 0 ? ThreeDArgument.Value : ThreeDArgument.HandOn;

    private static ThreeDArgument IfsValues(int index, int count) => index % 2 == 1 ? ThreeDArgument.ValueError : ThreeDArgument.Value;

    // SWITCH's results stand after each value, and its default last, after the expression and its pairs.
    private static ThreeDArgument SwitchResults(int index, int count) =>
        (index >= 2 && index % 2 == 0) || (count % 2 == 0 && index == count - 1) ? ThreeDArgument.ValueError : ThreeDArgument.Value;

    private static ThreeDArgument OneSheetFirst(int index, int count) => index == 0 ? ThreeDArgument.OneSheet : ThreeDArgument.Value;

    private static ThreeDArgument OneSheetSecond(int index, int count) => index == 1 ? ThreeDArgument.OneSheet : ThreeDArgument.Value;

    private static ThreeDArgument OneSheetFirstTwo(int index, int count) => index <= 1 ? ThreeDArgument.OneSheet : ThreeDArgument.Value;

    // SUMIF's and AVERAGEIF's range and result range; their criterion is one Value.
    private static ThreeDArgument OneSheetCriteria(int index, int count) => index != 1 ? ThreeDArgument.OneSheet : ThreeDArgument.Value;

    // SUMIFS and its partners: the result range, then each criteria range before its criterion.
    private static ThreeDArgument OneSheetResultAndCriteria(int index, int count) => index == 0 || index % 2 == 1 ? ThreeDArgument.OneSheet : ThreeDArgument.Value;

    private static ThreeDArgument OneSheetCountCriteria(int index, int count) => index % 2 == 0 ? ThreeDArgument.OneSheet : ThreeDArgument.Value;

    // VLOOKUP's and HLOOKUP's table and the index after it.
    private static ThreeDArgument OneSheetTable(int index, int count) => index is 1 or 2 ? ThreeDArgument.OneSheet : ThreeDArgument.Value;

    // MATCH's array, and its match_type, which is #VALUE! where XMATCH's modes are #REF!.
    private static ThreeDArgument MatchArguments(int index, int count) => index switch
    {
        1 => ThreeDArgument.OneSheet,
        2 => ThreeDArgument.ValueError,
        _ => ThreeDArgument.Value,
    };

    // XLOOKUP's arrays, and its if_not_found, #VALUE! only where it is read.
    private static ThreeDArgument XLookupArguments(int index, int count) => index switch
    {
        1 or 2 => ThreeDArgument.OneSheet,
        3 => ThreeDArgument.ValueError,
        _ => ThreeDArgument.Value,
    };

    private static ThreeDArgument OneSheetAfterFirst(int index, int count) => index >= 1 ? ThreeDArgument.OneSheet : ThreeDArgument.Value;

    private static ThreeDArgument OneSheetAfterSecond(int index, int count) => index >= 2 ? ThreeDArgument.OneSheet : ThreeDArgument.Value;

    private static ThreeDArgument ValueErrorEverywhere(int index, int count) => ThreeDArgument.ValueError;

    /// <summary>Excel has not been asked what a 3D Reference is to it: the Formula is refused (ADR-0840 §4).</summary>
    private static ThreeDArgument Unasked(int index, int count) => ThreeDArgument.Unasked;

    private static partial IEnumerable<FunctionDefinition> Declare() =>
    [
        new("SUM", 1, Open, "number1, [number2], ...", "Adds its arguments.", Sum) { ThreeD = Across },
        new("AVERAGE", 1, Open, "number1, [number2], ...", "Returns the average (arithmetic mean) of its arguments.", Average) { ThreeD = Across },
        new("MIN", 1, Open, "number1, [number2], ...", "Returns the smallest number in a set of values.", Min) { ThreeD = Across },
        new("MAX", 1, Open, "number1, [number2], ...", "Returns the largest number in a set of values.", Max) { ThreeD = Across },
        new("COUNT", 1, Open, "value1, [value2], ...", "Counts how many numbers are in the list of arguments.", Count) { ThreeD = Across },
        new("COUNTA", 1, Open, "value1, [value2], ...", "Counts how many values are in the list of arguments.", CountA) { ThreeD = Across },
        new("SUMIF", 2, 3, "range, criteria, [sum_range]", "Adds numbers whose corresponding cells meet a condition.", SumIf) { ThreeD = OneSheetCriteria },
        new("SUMIFS", 3, Open, "sum_range, criteria_range1, criteria1, ...", "Adds numbers whose corresponding cells meet every condition.", SumIfs) { InPairs = true, PairOffset = 1, ThreeD = OneSheetResultAndCriteria },
        new("COUNTIF", 2, 2, "range, criteria", "Counts cells that meet a condition.", CountIf) { ThreeD = OneSheetFirst },
        new("COUNTIFS", 2, 254, "criteria_range1, criteria1, ...", "Counts cells that meet every condition.", CountIfs) { InPairs = true, ThreeD = OneSheetCountCriteria },
        new("AVERAGEIF", 2, 3, "range, criteria, [average_range]", "Averages numbers whose corresponding cells meet a condition.", AverageIf) { ThreeD = OneSheetCriteria },
        new("AVERAGEIFS", 3, Open, "average_range, criteria_range1, criteria1, ...", "Averages numbers whose corresponding cells meet every condition.", AverageIfs) { InPairs = true, PairOffset = 1, ThreeD = OneSheetResultAndCriteria },
        new("MAXIFS", 3, Open, "max_range, criteria_range1, criteria1, ...", "Returns the greatest number whose corresponding cells meet every condition.", MaxIfs) { InPairs = true, PairOffset = 1, ThreeD = OneSheetResultAndCriteria },
        new("MINIFS", 3, Open, "min_range, criteria_range1, criteria1, ...", "Returns the least number whose corresponding cells meet every condition.", MinIfs) { InPairs = true, PairOffset = 1, ThreeD = OneSheetResultAndCriteria },
        new("COUNTBLANK", 1, 1, "range", "Counts blank cells and cells whose formulas return empty text.", CountBlank) { ThreeD = OneSheetFirst },
        new("IF", 2, 3, "logical_test, value_if_true, [value_if_false]", "Returns one value if a condition is TRUE and another if it is FALSE.", If) { ReturnsReference = true, ThreeD = HandedOnAfterFirst },
        new("ROUND", 2, 2, "number, num_digits", "Rounds a number to a specified number of digits, half away from zero.", Round),
        new("IFERROR", 2, 2, "value, value_if_error", "Returns value_if_error if value is an Error Value, and value otherwise. #GETTING_DATA is not an error to it.", IfError) { ThreeD = HandedOnAfterFirst },
        new("ISERROR", 1, 1, "value", "Returns TRUE if value is an Error Value. #GETTING_DATA is not an error to it.", IsError),
        new("AND", 1, Open, "logical1, [logical2], ...", "Returns TRUE if all of its arguments are TRUE.", And) { ThreeD = Across },
        new("OR", 1, Open, "logical1, [logical2], ...", "Returns TRUE if any argument is TRUE.", Or) { ThreeD = Across },
        new("NOT", 1, 1, "logical", "Reverses the logic of its argument.", Not),
        new("IFNA", 2, 2, "value, value_if_na", "Returns value_if_na if value is #N/A, and value otherwise.", IfNa) { ThreeD = HandedOnAfterFirst },
        new("ISBLANK", 1, 1, "value", "Returns TRUE if value refers to an empty cell.", IsBlank),
        new("ISNUMBER", 1, 1, "value", "Returns TRUE if value is a number.", IsNumber),
        new("ROUNDUP", 2, 2, "number, num_digits", "Rounds a number up, away from zero.", RoundUp),
        new("ROUNDDOWN", 2, 2, "number, num_digits", "Rounds a number down, toward zero.", RoundDown),
        new("ABS", 1, 1, "number", "Returns the absolute value of a number.", Abs),
        new("INT", 1, 1, "number", "Rounds a number down to the nearest integer.", Int),
        new("CEILING.MATH", 1, 3, "number, [significance], [mode]", "Rounds a number up to a multiple of significance.", CeilingMath),
        new("FLOOR.MATH", 1, 3, "number, [significance], [mode]", "Rounds a number down to a multiple of significance.", FloorMath),
        new("MROUND", 2, 2, "number, multiple", "Rounds a number to a whole-number multiple; fractional multiples are refused.", MRound) { ThreeD = ValueErrorEverywhere },
        new("YEARFRAC", 2, 3, "start_date, end_date, [basis]", "Returns the year fraction represented by the whole days between two dates.", YearFrac)
        {
            ThreeD = ValueErrorEverywhere,
            Values = new Dictionary<int, IReadOnlyList<ArgumentValue>>
            {
                [2] = [new("0", "0 - US (NASD) 30/360"), new("1", "1 - Actual/actual"),
                    new("2", "2 - Actual/360"), new("3", "3 - Actual/365"), new("4", "4 - European 30/360")],
            },
        },
        new("DATEDIF", 3, 3, "start_date, end_date, unit", "Returns the difference between two dates in whole years, months or days.", DateDif),
        new("MOD", 2, 2, "number, divisor", "Returns the remainder from division, with the sign of the divisor.", Mod),
        new("DATE", 3, 3, "year, month, day", "Returns the serial number of a particular date.", Date),
        new("TODAY", 0, 0, "", "Returns the serial number of today's date: the Sheet Day.", Today),
        new("YEAR", 1, 1, "serial_number", "Converts a serial number to a year.", Year),
        new("MONTH", 1, 1, "serial_number", "Converts a serial number to a month.", Month),
        new("DAY", 1, 1, "serial_number", "Converts a serial number to a day of the month.", Day),
        new("EOMONTH", 2, 2, "start_date, months", "Returns the serial number of the last day of the month before or after a specified number of months.", EoMonth) { ThreeD = ValueErrorEverywhere },
        new("EDATE", 2, 2, "start_date, months", "Returns the serial number of the date that is the indicated number of months before or after the start date.", EDate) { ThreeD = ValueErrorEverywhere },
        new("LEFT", 1, 2, "text, [num_chars]", "Returns the leftmost characters from a text value.", Left),
        new("RIGHT", 1, 2, "text, [num_chars]", "Returns the rightmost characters from a text value.", Right),
        new("MID", 3, 3, "text, start_num, num_chars", "Returns a specific number of characters from a text string, starting at the position you specify.", Mid),
        new("LEN", 1, 1, "text", "Returns the number of characters in a text string.", Len),
        new("TRIM", 1, 1, "text", "Removes spaces from text, leaving single spaces between words.", Trim),
        new("TEXT", 2, 2, "value, format_text", "Formats a number and converts it to text.", FormatAsText),
        new("CONCAT", 1, 253, "text1, [text2], ...", "Combines the text from multiple ranges and strings.", Concat) { ThreeD = AcrossText },
        new("VLOOKUP", 3, 4, "lookup_value, table_array, col_index_num, [range_lookup]", "Searches the first column of a table and returns the value in the specified column of the matching row.", VLookup)
        {
            ThreeD = OneSheetTable,
            Values = new Dictionary<int, IReadOnlyList<ArgumentValue>>
            {
                [3] = [new("TRUE", "TRUE - Approximate match"), new("FALSE", "FALSE - Exact match")],
            },
        },
        new("HLOOKUP", 3, 4, "lookup_value, table_array, row_index_num, [range_lookup]", "Searches the first row of a table and returns the value in the specified row of the matching column.", HLookup)
        {
            ThreeD = OneSheetTable,
            Values = new Dictionary<int, IReadOnlyList<ArgumentValue>>
            {
                [3] = [new("TRUE", "TRUE - Approximate match"), new("FALSE", "FALSE - Exact match")],
            },
        },
        new("MATCH", 2, 3, "lookup_value, lookup_array, [match_type]", "Returns the relative position of an item in an array or range of cells.", Match)
        {
            ThreeD = MatchArguments,
            Values = new Dictionary<int, IReadOnlyList<ArgumentValue>>
            {
                [2] = [new("1", "1 - Less than"), new("0", "0 - Exact match"), new("-1", "-1 - Greater than")],
            },
        },
        new("INDEX", 2, 3, "array, row_num, [column_num]", "Returns the value of the cell at the intersection of a row and a column of a range.", Index) { ReturnsReference = true, ThreeD = OneSheetFirst },
        new("PRODUCT", 1, Open, "number1, [number2], ...", "Multiplies its arguments.", Product) { ThreeD = Across },
        new("MEDIAN", 1, Open, "number1, [number2], ...", "Returns the median of the given numbers.", Median) { ThreeD = Across },
        new("LARGE", 2, 2, "array, k", "Returns the k-th largest value in a data set.", Large) { ThreeD = AcrossFirst },
        new("SMALL", 2, 2, "array, k", "Returns the k-th smallest value in a data set.", Small) { ThreeD = AcrossFirst },
        new("ISTEXT", 1, 1, "value", "Returns TRUE if value is text.", IsText),
        new("ISNA", 1, 1, "value", "Returns TRUE if value is the #N/A error value.", IsNa),
        new("IFS", 2, 254, "logical_test1, value_if_true1, ...", "Checks whether one or more conditions are met, and returns a value that corresponds to the first TRUE condition.", Ifs) { InPairs = true, ReturnsReference = true, ThreeD = IfsValues },
        new("SWITCH", 3, 254, "expression, value1, result1, [default_or_value2], [result2], ...", "Evaluates an expression against a list of values, and returns the result corresponding to the first matching value.", Switch) { ReturnsReference = true, ThreeD = SwitchResults },
        new("NA", 0, 0, "", "Returns the error value #N/A.", Na),
        new("ERROR.TYPE", 1, 1, "error_val", "Returns a number corresponding to an error type.", ErrorType),
        new("XMATCH", 2, 4, "lookup_value, lookup_array, [match_mode], [search_mode]", "Returns the relative position of an item in an array or range of cells.", XMatch) { ThreeD = OneSheetSecond },
        new("CHOOSE", 2, Open, "index_num, value1, [value2], ...", "Chooses a value from a list of values.", Choose) { ReturnsReference = true, ThreeD = HandedOnAfterFirst },
        new("ROW", 0, 1, "[reference]", "Returns the row number of a reference.", Row) { ThreeD = OneSheetFirst },
        new("COLUMN", 0, 1, "[reference]", "Returns the column number of a reference.", Column) { ThreeD = OneSheetFirst },
        new("TRUNC", 1, 2, "number, [num_digits]", "Truncates a number to an integer, or to num_digits.", Trunc),
        new("POWER", 2, 2, "number, power", "Returns the result of a number raised to a power.", Power),
        new("SQRT", 1, 1, "number", "Returns a positive square root.", Sqrt),
        new("WEEKDAY", 1, 2, "serial_number, [return_type]", "Converts a serial number to a day of the week.", Weekday),
        new("DAYS", 2, 2, "end_date, start_date", "Returns the number of days between two dates.", Days),
        new("NETWORKDAYS", 2, 3, "start_date, end_date, [holidays]", "Returns the number of whole workdays between two dates.", NetworkDays) { ThreeD = ValueErrorEverywhere },
        new("WORKDAY", 2, 3, "start_date, days, [holidays]", "Returns the serial number of the date before or after a specified number of workdays.", Workday) { ThreeD = ValueErrorEverywhere },
        new("TEXTJOIN", 3, 252, "delimiter, ignore_empty, text1, [text2], ...", "Combines the text from multiple ranges and strings, with a delimiter between each value.", TextJoin) { ThreeD = AcrossTexts },
        new("CONCATENATE", 1, Open, "text1, [text2], ...", "Joins several text items into one text item.", Concatenate),
        new("SUBSTITUTE", 3, 4, "text, old_text, new_text, [instance_num]", "Substitutes new text for old text in a text string.", Substitute),
        new("REPLACE", 4, 4, "old_text, start_num, num_chars, new_text", "Replaces characters within text.", Replace),
        new("LOWER", 1, 1, "text", "Converts text to lowercase.", Lower),
        new("PROPER", 1, 1, "text", "Capitalizes the first letter of each word.", Proper),
        new("SEARCH", 2, 3, "find_text, within_text, [start_num]", "Finds one text value within another, ignoring case and accepting wildcards.", SearchText),
        new("UPPER", 1, 1, "text", "Converts text to uppercase.", Upper),
        new("FIND", 2, 3, "find_text, within_text, [start_num]", "Finds one text value within another, case-sensitive.", Find),
        new("PMT", 3, 5, "rate, nper, pv, [fv], [type]", "Returns the periodic payment for an annuity.", Pmt),
        new("PV", 3, 5, "rate, nper, pmt, [fv], [type]", "Returns the present value of an investment.", Pv),
        new("FV", 3, 5, "rate, nper, pmt, [pv], [type]", "Returns the future value of an investment.", Fv),
        new("RANK.EQ", 2, 3, "number, ref, [order]", "Returns the rank of a number in a list of numbers.", RankEq) { ReferenceOnly = (1, 1), ThreeD = AcrossSecond },
        new("STDEV.S", 1, Open, "number1, [number2], ...", "Estimates standard deviation based on a sample.", StdevS) { ThreeD = Across },
        new("STDEV.P", 1, Open, "number1, [number2], ...", "Calculates standard deviation based on the entire population.", StdevP) { ThreeD = Across },
        new("VAR.S", 1, Open, "number1, [number2], ...", "Estimates variance based on a sample.", VarS) { ThreeD = Across },
        new("VAR.P", 1, Open, "number1, [number2], ...", "Calculates variance based on the entire population.", VarP) { ThreeD = Across },
        new("XOR", 1, Open, "logical1, [logical2], ...", "Returns TRUE if an odd number of its arguments are TRUE.", Xor) { ThreeD = Across },
        new("SUBTOTAL", 2, Open, "function_num, ref1, [ref2], ...", "Returns a subtotal in a list or database.", Subtotal)
        {
            ThreeD = OneSheetAfterFirst,
            // Excel's list, character for character, as the seventeenth Windows run read it (Part B's
            // b4): the functions 1 to 11, and 101 to 111 that pass over hidden rows (ADR-0047,
            // 2026-10-10; a Sheet cannot hide a row yet).
            Values = new Dictionary<int, IReadOnlyList<ArgumentValue>>
            {
                [0] =
                [
                    new("1", "1 - AVERAGE"), new("2", "2 - COUNT"), new("3", "3 - COUNTA"), new("4", "4 - MAX"),
                    new("5", "5 - MIN"), new("6", "6 - PRODUCT"), new("7", "7 - STDEV.S"), new("8", "8 - STDEV.P"),
                    new("9", "9 - SUM"), new("10", "10 - VAR.S"), new("11", "11 - VAR.P"),
                    new("101", "101 - AVERAGE"), new("102", "102 - COUNT"), new("103", "103 - COUNTA"), new("104", "104 - MAX"),
                    new("105", "105 - MIN"), new("106", "106 - PRODUCT"), new("107", "107 - STDEV.S"), new("108", "108 - STDEV.P"),
                    new("109", "109 - SUM"), new("110", "110 - VAR.S"), new("111", "111 - VAR.P"),
                ],
            },
            // Its references take nothing but a Reference: Excel refuses SUBTOTAL(9,5) on entry.
            ReferenceOnly = (1, Open - 1),
        },
        new("AGGREGATE", 3, Open, "function_num, options, ref1, [ref2], ...", "Returns an aggregate in a list or database.", Aggregate)
        {
            ThreeD = OneSheetAfterSecond,
            // Excel's nineteen functions and
            // the eight options, with Excel's texts as the seventeenth Windows run read them (Part B's b4;
            // ADR-0047, 2026-10-10). Its third and fourth arguments take a Value (the array form's array
            // and k); from the fifth on, a Reference only: Excel refuses AGGREGATE(14,6,A1:A11,1,2) on entry.
            ReferenceOnly = (4, Open - 1),
            Values = new Dictionary<int, IReadOnlyList<ArgumentValue>>
            {
                [0] =
                [
                    new("1", "1 - AVERAGE"), new("2", "2 - COUNT"), new("3", "3 - COUNTA"), new("4", "4 - MAX"),
                    new("5", "5 - MIN"), new("6", "6 - PRODUCT"), new("7", "7 - STDEV.S"), new("8", "8 - STDEV.P"),
                    new("9", "9 - SUM"), new("10", "10 - VAR.S"), new("11", "11 - VAR.P"), new("12", "12 - MEDIAN"),
                    new("13", "13 - MODE.SNGL"), new("14", "14 - LARGE"), new("15", "15 - SMALL"), new("16", "16 - PERCENTILE.INC"),
                    new("17", "17 - QUARTILE.INC"), new("18", "18 - PERCENTILE.EXC"), new("19", "19 - QUARTILE.EXC"),
                ],
                [1] =
                [
                    new("0", "0 - Ignore nested SUBTOTAL and AGGREGATE functions"),
                    new("1", "1 - Ignore hidden rows, nested SUBTOTAL and AGGREGATE functions"),
                    new("2", "2 - Ignore error values, nested SUBTOTAL and AGGREGATE functions"),
                    new("3", "3 - Ignore hidden rows, error values, nested SUBTOTAL and AGGREGATE functions"),
                    new("4", "4 - Ignore nothing"),
                    new("5", "5 - Ignore hidden rows"),
                    new("6", "6 - Ignore error values"),
                    new("7", "7 - Ignore hidden rows and error values"),
                ],
            },
        },
        new("ROWS", 1, 1, "array", "Returns the number of rows in a reference.", Rows) { ThreeD = OneSheetFirst },
        new("COLUMNS", 1, 1, "array", "Returns the number of columns in a reference.", Columns) { ThreeD = OneSheetFirst },
        new("SIGN", 1, 1, "number", "Returns the sign of a number: 1, 0 or -1.", Sign),
        new("EXP", 1, 1, "number", "Returns e raised to the power of a given number.", Exp),
        new("LN", 1, 1, "number", "Returns the natural logarithm of a number.", Ln),
        new("LOG10", 1, 1, "number", "Returns the base-10 logarithm of a number.", Log10),
        new("PI", 0, 0, "", "Returns the value of pi.", Pi),
        new("TIME", 3, 3, "hour, minute, second", "Returns the serial number of a particular time.", Time),
        new("HOUR", 1, 1, "serial_number", "Converts a serial number to an hour.", Hour),
        new("MINUTE", 1, 1, "serial_number", "Converts a serial number to a minute.", Minute),
        new("SECOND", 1, 1, "serial_number", "Converts a serial number to a second.", Second),
        new("REPT", 2, 2, "text, number_times", "Repeats text a given number of times.", Rept),
        new("EXACT", 2, 2, "text1, text2", "Checks to see if two text values are identical, case-sensitive.", Exact),
        new("NUMBERVALUE", 1, 3, "text, [decimal_separator], [group_separator]", "Converts text to a number with the separators given.", NumberValue),
        new("XNPV", 3, 3, "rate, values, dates", "Returns the net present value for a schedule of cash flows that is not necessarily periodic.", XNpv) { ThreeD = ValueErrorEverywhere },
        new("VALUE", 1, 1, "text", "Converts a text argument to a number, read under the Sheet's culture.", ValueOf),
        new("NOW", 0, 0, "", "Returns the serial number of the current date and time.", Now),
        new("RAND", 0, 0, "", "Returns a random number from 0 up to 1, drawn from the Sheet Seed.", Rand),
        new("RANDBETWEEN", 2, 2, "bottom, top", "Returns a random whole number between the numbers you specify, drawn from the Sheet Seed.", RandBetween) { ThreeD = ValueErrorEverywhere },
        new("OFFSET", 3, 5, "reference, rows, cols, [height], [width]", "Returns a reference offset from a given reference.", Offset) { ReturnsReference = true, ThreeD = OneSheetFirst },
        new("INDIRECT", 1, 2, "ref_text, [a1]", "Returns a reference indicated by a text value.", Indirect) { ReturnsReference = true },
        new("FILTER", 2, 3, "array, include, [if_empty]", "Filters a range of data based on criteria you define.", Filter) { ThreeD = OneSheetFirstTwo },
        new("UNIQUE", 1, 3, "array, [by_col], [exactly_once]", "Returns a list of unique values in a list or range.", Unique),
        new("SORT", 1, 4, "array, [sort_index], [sort_order], [by_col]", "Sorts the contents of a range or array.", Sort),
        new("SORTBY", 2, Open, "array, by_array1, [sort_order1], ...", "Sorts the contents of a range or array based on the values in a corresponding range or array.", SortBy),
        new("SEQUENCE", 1, 4, "rows, [columns], [start], [step]", "Generates a list of sequential numbers in an array.", Sequence),
        new("TRANSPOSE", 1, 1, "array", "Returns the transpose of an array.", Transpose),
        new("LET", 3, 253, "name1, name_value1, calculation_or_name2, [name_value2, calculation_or_name3...]", "Assigns names to calculation results, to be used inside the Formula.", Let) { ReturnsReference = true },
        new("SUMPRODUCT", 1, Open, "array1, [array2], ...", "Returns the sum of the products of corresponding array components.", SumProduct),
        new("LOG", 1, 2, "number, [base]", "Returns the logarithm of a number to the base you specify.", Log),
        new("SIN", 1, 1, "number", "Returns the sine of an angle.", Sin),
        new("COS", 1, 1, "number", "Returns the cosine of an angle.", Cos),
        new("TAN", 1, 1, "number", "Returns the tangent of an angle.", Tan),
        new("COT", 1, 1, "number", "Returns the cotangent of an angle.", Cot),
        new("CSC", 1, 1, "number", "Returns the cosecant of an angle.", Csc),
        new("SEC", 1, 1, "number", "Returns the secant of an angle.", Sec),
        new("ASIN", 1, 1, "number", "Returns the arcsine of a number.", Asin),
        new("ACOS", 1, 1, "number", "Returns the arccosine of a number.", Acos),
        new("ATAN", 1, 1, "number", "Returns the arctangent of a number.", Atan),
        new("ATAN2", 2, 2, "x_num, y_num", "Returns the arctangent from x- and y-coordinates.", Atan2),
        new("ACOT", 1, 1, "number", "Returns the arccotangent of a number.", Acot),
        new("SINH", 1, 1, "number", "Returns the hyperbolic sine of a number.", Sinh),
        new("COSH", 1, 1, "number", "Returns the hyperbolic cosine of a number.", Cosh),
        new("TANH", 1, 1, "number", "Returns the hyperbolic tangent of a number.", Tanh),
        new("COTH", 1, 1, "number", "Returns the hyperbolic cotangent of a number.", Coth),
        new("CSCH", 1, 1, "number", "Returns the hyperbolic cosecant of an angle.", Csch),
        new("SECH", 1, 1, "number", "Returns the hyperbolic secant of an angle.", Sech),
        new("ASINH", 1, 1, "number", "Returns the inverse hyperbolic sine of a number.", Asinh),
        new("ACOSH", 1, 1, "number", "Returns the inverse hyperbolic cosine of a number.", Acosh),
        new("ATANH", 1, 1, "number", "Returns the inverse hyperbolic tangent of a number.", Atanh),
        new("ACOTH", 1, 1, "number", "Returns the hyperbolic arccotangent of a number.", Acoth),
        new("DEGREES", 1, 1, "angle", "Converts radians to degrees.", Degrees),
        new("RADIANS", 1, 1, "angle", "Converts degrees to radians.", Radians),
        new("XLOOKUP", 3, 6, "lookup_value, lookup_array, return_array, [if_not_found], [match_mode], [search_mode]", "Searches a range for a match and returns the corresponding item of a second range.", XLookup)
        {
            ThreeD = XLookupArguments,
            ReturnsReference = true,
            // Excel's lists, character for character: match_mode's as the Windows runs of
            // 2026-09-27 (item 14) and 2026-09-30 (case 13) saw them, search_mode's as the
            // second of them saw it (case 12).
            Values = new Dictionary<int, IReadOnlyList<ArgumentValue>>
            {
                [4] =
                [
                    new("0", "0 - Exact match"),
                    new("-1", "-1 - Exact match or next smaller item"),
                    new("1", "1 - Exact match or next larger item"),
                    new("2", "2 - Wildcard character match"),
                    new("3", "3 - Regex match"),
                ],
                [5] =
                [
                    new("1", "1 - Search first-to-last"),
                    new("-1", "-1 - Search last-to-first"),
                    new("2", "2 - Binary search (sorted ascending order)"),
                    new("-2", "-2 - Binary search (sorted descending order)"),
                ],
            },
        },
        // ADR-0840: the statistics that were left, and the legacy names of those already here.
        new("AVERAGEA", 1, Open, "value1, [value2], ...", "Returns the average of its arguments, text counting as 0 and TRUE as 1.", AverageA) { ThreeD = Across },
        new("MAXA", 1, Open, "value1, [value2], ...", "Returns the largest value in a list of arguments, text counting as 0 and TRUE as 1.", MaxA) { ThreeD = Across },
        new("MINA", 1, Open, "value1, [value2], ...", "Returns the smallest value in a list of arguments, text counting as 0 and TRUE as 1.", MinA) { ThreeD = Across },
        new("STDEVA", 1, Open, "value1, [value2], ...", "Estimates standard deviation based on a sample, text counting as 0 and TRUE as 1.", StdevA) { ThreeD = Across },
        new("STDEVPA", 1, Open, "value1, [value2], ...", "Calculates standard deviation based on the entire population, text counting as 0 and TRUE as 1.", StdevPA) { ThreeD = Across },
        new("VARA", 1, Open, "value1, [value2], ...", "Estimates variance based on a sample, text counting as 0 and TRUE as 1.", VarA) { ThreeD = Across },
        new("VARPA", 1, Open, "value1, [value2], ...", "Calculates variance based on the entire population, text counting as 0 and TRUE as 1.", VarPA) { ThreeD = Across },
        new("STDEV", 1, Open, "number1, [number2], ...", "Estimates standard deviation based on a sample. The same as STDEV.S.", StdevS) { ThreeD = Across },
        new("STDEVP", 1, Open, "number1, [number2], ...", "Calculates standard deviation based on the entire population. The same as STDEV.P.", StdevP) { ThreeD = Across },
        new("VAR", 1, Open, "number1, [number2], ...", "Estimates variance based on a sample. The same as VAR.S.", VarS) { ThreeD = Across },
        new("VARP", 1, Open, "number1, [number2], ...", "Calculates variance based on the entire population. The same as VAR.P.", VarP) { ThreeD = Across },
        new("RANK", 2, 3, "number, ref, [order]", "Returns the rank of a number in a list of numbers. The same as RANK.EQ.", RankEq) { ReferenceOnly = (1, 1), ThreeD = AcrossSecond },
        new("RANK.AVG", 2, 3, "number, ref, [order]", "Returns the rank of a number in a list of numbers, equal numbers sharing the mean of their ranks.", RankAvg) { ReferenceOnly = (1, 1), ThreeD = Unasked },
        new("SUMSQ", 1, Open, "number1, [number2], ...", "Returns the sum of the squares of the arguments.", SumSq) { ThreeD = Unasked },
        new("SUMX2MY2", 2, 2, "array_x, array_y", "Returns the sum of the difference of squares of corresponding values in two arrays.", SumX2MY2) { ThreeD = Unasked },
        new("SUMX2PY2", 2, 2, "array_x, array_y", "Returns the sum of the sum of squares of corresponding values in two arrays.", SumX2PY2) { ThreeD = Unasked },
        new("SUMXMY2", 2, 2, "array_x, array_y", "Returns the sum of squares of differences of corresponding values in two arrays.", SumXMY2) { ThreeD = Unasked },
        new("PERCENTILE.INC", 2, 2, "array, k", "Returns the k-th percentile of values in a range, where k is from 0 to 1, inclusive.", PercentileInc) { ThreeD = Unasked },
        new("PERCENTILE.EXC", 2, 2, "array, k", "Returns the k-th percentile of values in a range, where k is from 0 to 1, exclusive.", PercentileExc) { ThreeD = Unasked },
        new("PERCENTILE", 2, 2, "array, k", "Returns the k-th percentile of values in a range. The same as PERCENTILE.INC.", PercentileInc) { ThreeD = Unasked },
        new("QUARTILE.INC", 2, 2, "array, quart", "Returns the quartile of a data set, based on percentile values from 0 to 1, inclusive.", QuartileInc) { ThreeD = Unasked },
        new("QUARTILE.EXC", 2, 2, "array, quart", "Returns the quartile of a data set, based on percentile values from 0 to 1, exclusive.", QuartileExc) { ThreeD = Unasked },
        new("QUARTILE", 2, 2, "array, quart", "Returns the quartile of a data set. The same as QUARTILE.INC.", QuartileInc) { ThreeD = Unasked },
        new("PERCENTRANK.INC", 2, 3, "array, x, [significance]", "Returns the rank of a value in a data set as a percentage (0 to 1, inclusive) of the data set.", PercentRankInc) { ThreeD = Unasked },
        new("PERCENTRANK.EXC", 2, 3, "array, x, [significance]", "Returns the rank of a value in a data set as a percentage (0 to 1, exclusive) of the data set.", PercentRankExc) { ThreeD = Unasked },
        new("PERCENTRANK", 2, 3, "array, x, [significance]", "Returns the percentage rank of a value in a data set. The same as PERCENTRANK.INC.", PercentRankInc) { ThreeD = Unasked },
        new("MODE.SNGL", 1, Open, "number1, [number2], ...", "Returns the most frequently occurring value in a data set.", ModeSngl) { ThreeD = Unasked },
        new("MODE.MULT", 1, Open, "number1, [number2], ...", "Returns a vertical array of the most frequently occurring values in a data set.", ModeMult) { ThreeD = Unasked },
        new("MODE", 1, Open, "number1, [number2], ...", "Returns the most common value in a data set. The same as MODE.SNGL.", ModeSngl) { ThreeD = Unasked },
        new("GEOMEAN", 1, Open, "number1, [number2], ...", "Returns the geometric mean.", GeoMean) { ThreeD = Unasked },
        new("HARMEAN", 1, Open, "number1, [number2], ...", "Returns the harmonic mean.", HarMean) { ThreeD = Unasked },
        new("TRIMMEAN", 2, 2, "array, percent", "Returns the mean of the interior of a data set.", TrimMean) { ThreeD = Unasked },
        new("AVEDEV", 1, Open, "number1, [number2], ...", "Returns the average of the absolute deviations of data points from their mean.", AveDev) { ThreeD = Unasked },
        new("DEVSQ", 1, Open, "number1, [number2], ...", "Returns the sum of squares of deviations.", DevSq) { ThreeD = Unasked },
        new("SKEW", 1, Open, "number1, [number2], ...", "Returns the skewness of a distribution.", Skew) { ThreeD = Unasked },
        new("SKEW.P", 1, Open, "number1, [number2], ...", "Returns the skewness of a distribution based on a population.", SkewP) { ThreeD = Unasked },
        new("KURT", 1, Open, "number1, [number2], ...", "Returns the kurtosis of a data set.", Kurt) { ThreeD = Unasked },
        new("CORREL", 2, 2, "array1, array2", "Returns the correlation coefficient between two data sets.", Correl) { ThreeD = Unasked },
        new("PEARSON", 2, 2, "array1, array2", "Returns the Pearson product moment correlation coefficient.", Correl) { ThreeD = Unasked },
        new("RSQ", 2, 2, "known_y's, known_x's", "Returns the square of the Pearson product moment correlation coefficient.", RSq) { ThreeD = Unasked },
        new("COVARIANCE.P", 2, 2, "array1, array2", "Returns covariance, the average of the products of paired deviations.", CovarianceP) { ThreeD = Unasked },
        new("COVARIANCE.S", 2, 2, "array1, array2", "Returns the sample covariance, the average of the products of paired deviations.", CovarianceS) { ThreeD = Unasked },
        new("COVAR", 2, 2, "array1, array2", "Returns covariance. The same as COVARIANCE.P.", CovarianceP) { ThreeD = Unasked },
        new("SLOPE", 2, 2, "known_y's, known_x's", "Returns the slope of the linear regression line.", Slope) { ThreeD = Unasked },
        new("INTERCEPT", 2, 2, "known_y's, known_x's", "Returns the intercept of the linear regression line.", Intercept) { ThreeD = Unasked },
        new("STEYX", 2, 2, "known_y's, known_x's", "Returns the standard error of the predicted y-value for each x in the regression.", SteYX) { ThreeD = Unasked },
        new("FORECAST.LINEAR", 3, 3, "x, known_y's, known_x's", "Returns a future value along a linear trend.", ForecastLinear) { ThreeD = Unasked },
        new("FORECAST", 3, 3, "x, known_y's, known_x's", "Returns a future value along a linear trend. The same as FORECAST.LINEAR.", ForecastLinear) { ThreeD = Unasked },
        new("FREQUENCY", 2, 2, "data_array, bins_array", "Returns a frequency distribution as a vertical array.", Frequency) { ThreeD = Unasked },
        new("STANDARDIZE", 3, 3, "x, mean, standard_dev", "Returns a normalized value.", Standardize) { ThreeD = Unasked },
        new("PROB", 3, 4, "x_range, prob_range, lower_limit, [upper_limit]", "Returns the probability that values in a range are between two limits.", Prob) { ThreeD = Unasked },
        // ADR-0840: LOOKUP, ADDRESS, the rest of the information functions, and the calendar ones.
        new("LOOKUP", 2, 3, "lookup_value, lookup_vector, [result_vector]", "Looks up a value in a sorted row or column, and returns the value at the same place in another.", Lookup) { ThreeD = Unasked },
        new("ADDRESS", 2, 5, "row_num, column_num, [abs_num], [a1], [sheet_text]", "Returns a reference as text to a single cell in a worksheet.", Address) { ThreeD = Unasked },
        new("FORMULATEXT", 1, 1, "reference", "Returns the formula at the given reference as text.", FormulaText) { ReferenceOnly = (0, 0), ThreeD = Unasked },
        new("N", 1, 1, "value", "Returns a value converted to a number.", N) { ThreeD = Unasked },
        new("T", 1, 1, "value", "Returns text itself, and empty text for anything else.", T) { ThreeD = Unasked },
        new("TYPE", 1, 1, "value", "Returns a number indicating the data type of a value.", TypeFunction) { ThreeD = Unasked },
        new("ISERR", 1, 1, "value", "Returns TRUE if the value is any error value except #N/A.", IsErr) { ThreeD = Unasked },
        new("ISEVEN", 1, 1, "number", "Returns TRUE if the number is even.", IsEven) { ThreeD = Unasked },
        new("ISODD", 1, 1, "number", "Returns TRUE if the number is odd.", IsOdd) { ThreeD = Unasked },
        new("ISLOGICAL", 1, 1, "value", "Returns TRUE if the value is a logical value.", IsLogical) { ThreeD = Unasked },
        new("ISNONTEXT", 1, 1, "value", "Returns TRUE if the value is not text.", IsNonText) { ThreeD = Unasked },
        new("ISREF", 1, 1, "value", "Returns TRUE if the value is a reference.", IsRef) { ThreeD = Unasked },
        new("ISFORMULA", 1, 1, "reference", "Returns TRUE if there is a reference to a cell that contains a formula.", IsFormula) { ReferenceOnly = (0, 0), ThreeD = Unasked },
        new("TRUE", 0, 0, "", "Returns the logical value TRUE.", TrueFunction) { ThreeD = Unasked },
        new("FALSE", 0, 0, "", "Returns the logical value FALSE.", FalseFunction) { ThreeD = Unasked },
        new("WEEKNUM", 1, 2, "serial_number, [return_type]", "Converts a serial number to a number representing where the week falls numerically with a year.", WeekNum) { ThreeD = Unasked },
        new("ISOWEEKNUM", 1, 1, "date", "Returns the number of the ISO week number of the year for a given date.", IsoWeekNum) { ThreeD = Unasked },
        new("DAYS360", 2, 3, "start_date, end_date, [method]", "Calculates the number of days between two dates based on a 360-day year.", Days360) { ThreeD = Unasked },
        new("NETWORKDAYS.INTL", 2, 4, "start_date, end_date, [weekend], [holidays]", "Returns the number of whole workdays between two dates, with the weekend days named.", NetworkDaysIntl) { ThreeD = Unasked },
        new("WORKDAY.INTL", 2, 4, "start_date, days, [weekend], [holidays]", "Returns the serial number of the date before or after a specified number of workdays, with the weekend days named.", WorkdayIntl) { ThreeD = Unasked },
        new("DATEVALUE", 1, 1, "date_text", "Converts a date in the form of text to a serial number.", DateValue) { ThreeD = Unasked },
        new("TIMEVALUE", 1, 1, "time_text", "Converts a time in the form of text to a serial number.", TimeValue) { ThreeD = Unasked },
        // ADR-0840: the functions of whole numbers, the matrices, and the text functions that were left.
        new("CEILING", 2, 2, "number, significance", "Rounds a number to the nearest multiple of significance, away from zero where both have one sign.", Ceiling) { ThreeD = Unasked },
        new("FLOOR", 2, 2, "number, significance", "Rounds a number down to a multiple of significance, toward zero where both have one sign.", Floor) { ThreeD = Unasked },
        new("CEILING.PRECISE", 1, 2, "number, [significance]", "Rounds a number up to the nearest multiple of significance, whatever its sign.", CeilingMath) { ThreeD = Unasked },
        new("ISO.CEILING", 1, 2, "number, [significance]", "Rounds a number up to the nearest multiple of significance, whatever its sign. The same as CEILING.PRECISE.", CeilingMath) { ThreeD = Unasked },
        new("FLOOR.PRECISE", 1, 2, "number, [significance]", "Rounds a number down to the nearest multiple of significance, whatever its sign.", FloorMath) { ThreeD = Unasked },
        new("EVEN", 1, 1, "number", "Rounds a number away from zero to the nearest even integer.", Even) { ThreeD = Unasked },
        new("ODD", 1, 1, "number", "Rounds a number away from zero to the nearest odd integer.", Odd) { ThreeD = Unasked },
        new("QUOTIENT", 2, 2, "numerator, denominator", "Returns the integer portion of a division.", Quotient) { ThreeD = Unasked },
        new("GCD", 1, Open, "number1, [number2], ...", "Returns the greatest common divisor.", Gcd) { ThreeD = Unasked },
        new("LCM", 1, Open, "number1, [number2], ...", "Returns the least common multiple.", Lcm) { ThreeD = Unasked },
        new("FACT", 1, 1, "number", "Returns the factorial of a number.", Fact) { ThreeD = Unasked },
        new("FACTDOUBLE", 1, 1, "number", "Returns the double factorial of a number.", FactDouble) { ThreeD = Unasked },
        new("COMBIN", 2, 2, "number, number_chosen", "Returns the number of combinations for a given number of objects.", Combin) { ThreeD = Unasked },
        new("COMBINA", 2, 2, "number, number_chosen", "Returns the number of combinations with repetitions for a given number of items.", CombinA) { ThreeD = Unasked },
        new("PERMUT", 2, 2, "number, number_chosen", "Returns the number of permutations for a given number of objects.", Permut) { ThreeD = Unasked },
        new("PERMUTATIONA", 2, 2, "number, number_chosen", "Returns the number of permutations for a given number of objects, with repetitions.", PermutationA) { ThreeD = Unasked },
        new("MULTINOMIAL", 1, Open, "number1, [number2], ...", "Returns the multinomial of a set of numbers.", Multinomial) { ThreeD = Unasked },
        new("SQRTPI", 1, 1, "number", "Returns the square root of a number multiplied by pi.", SqrtPi) { ThreeD = Unasked },
        new("SERIESSUM", 4, 4, "x, n, m, coefficients", "Returns the sum of a power series based on the formula.", SeriesSum) { ThreeD = Unasked },
        new("ROMAN", 1, 2, "number, [form]", "Converts an arabic numeral to roman, as text.", Roman) { ThreeD = Unasked },
        new("ARABIC", 1, 1, "text", "Converts a Roman number to Arabic, as a number.", Arabic) { ThreeD = Unasked },
        new("BASE", 2, 3, "number, radix, [min_length]", "Converts a number into a text representation with the given radix (base).", Base) { ThreeD = Unasked },
        new("DECIMAL", 2, 2, "text, radix", "Converts a text representation of a number in a given base into a decimal number.", Decimal) { ThreeD = Unasked },
        new("MMULT", 2, 2, "array1, array2", "Returns the matrix product of two arrays.", MMult) { ThreeD = Unasked },
        new("MDETERM", 1, 1, "array", "Returns the matrix determinant of an array.", MDeterm) { ThreeD = Unasked },
        new("MINVERSE", 1, 1, "array", "Returns the matrix inverse of an array.", MInverse) { ThreeD = Unasked },
        new("MUNIT", 1, 1, "dimension", "Returns the unit matrix for the specified dimension.", MUnit) { ThreeD = Unasked },
        new("BIN2DEC", 1, 1, "number", "Converts a binary number to decimal.", Bin2Dec) { ThreeD = Unasked },
        new("BIN2HEX", 1, 2, "number, [places]", "Converts a binary number to hexadecimal.", Bin2Hex) { ThreeD = Unasked },
        new("BIN2OCT", 1, 2, "number, [places]", "Converts a binary number to octal.", Bin2Oct) { ThreeD = Unasked },
        new("DEC2BIN", 1, 2, "number, [places]", "Converts a decimal number to binary.", Dec2Bin) { ThreeD = Unasked },
        new("DEC2HEX", 1, 2, "number, [places]", "Converts a decimal number to hexadecimal.", Dec2Hex) { ThreeD = Unasked },
        new("DEC2OCT", 1, 2, "number, [places]", "Converts a decimal number to octal.", Dec2Oct) { ThreeD = Unasked },
        new("HEX2BIN", 1, 2, "number, [places]", "Converts a hexadecimal number to binary.", Hex2Bin) { ThreeD = Unasked },
        new("HEX2DEC", 1, 1, "number", "Converts a hexadecimal number to decimal.", Hex2Dec) { ThreeD = Unasked },
        new("HEX2OCT", 1, 2, "number, [places]", "Converts a hexadecimal number to octal.", Hex2Oct) { ThreeD = Unasked },
        new("OCT2BIN", 1, 2, "number, [places]", "Converts a octal number to binary.", Oct2Bin) { ThreeD = Unasked },
        new("OCT2DEC", 1, 1, "number", "Converts a octal number to decimal.", Oct2Dec) { ThreeD = Unasked },
        new("OCT2HEX", 1, 2, "number, [places]", "Converts a octal number to hexadecimal.", Oct2Hex) { ThreeD = Unasked },
        new("BITAND", 2, 2, "number1, number2", "Returns a bitwise And of two numbers.", BitAnd) { ThreeD = Unasked },
        new("BITOR", 2, 2, "number1, number2", "Returns a bitwise OR of two numbers.", BitOr) { ThreeD = Unasked },
        new("BITXOR", 2, 2, "number1, number2", "Returns a bitwise Exclusive Or of two numbers.", BitXor) { ThreeD = Unasked },
        new("BITLSHIFT", 2, 2, "number, shift_amount", "Returns a number shifted left by the specified number of bits.", BitLShift) { ThreeD = Unasked },
        new("BITRSHIFT", 2, 2, "number, shift_amount", "Returns a number shifted right by the specified number of bits.", BitRShift) { ThreeD = Unasked },
        new("DELTA", 1, 2, "number1, [number2]", "Tests whether two values are equal.", Delta) { ThreeD = Unasked },
        new("GESTEP", 1, 2, "number, [step]", "Tests whether a number is greater than a threshold value.", GeStep) { ThreeD = Unasked },
        new("CHAR", 1, 1, "number", "Returns the character specified by the code number.", Char) { ThreeD = Unasked },
        new("CODE", 1, 1, "text", "Returns a numeric code for the first character in a text string.", Code) { ThreeD = Unasked },
        new("UNICHAR", 1, 1, "number", "Returns the Unicode character referenced by the given numeric value.", UniChar) { ThreeD = Unasked },
        new("UNICODE", 1, 1, "text", "Returns the number (code point) that corresponds to the first character of the text.", Unicode) { ThreeD = Unasked },
        new("CLEAN", 1, 1, "text", "Removes all nonprintable characters from text.", Clean) { ThreeD = Unasked },
        new("FIXED", 1, 3, "number, [decimals], [no_commas]", "Formats a number as text with a fixed number of decimals.", Fixed) { ThreeD = Unasked },
        new("DOLLAR", 1, 2, "number, [decimals]", "Converts a number to text, using the dollar currency format.", Dollar) { ThreeD = Unasked },
        new("VALUETOTEXT", 1, 2, "value, [format]", "Returns text from any specified value.", ValueToText) { ThreeD = Unasked },
        new("ARRAYTOTEXT", 1, 2, "array, [format]", "Returns an array of text values from any specified range.", ArrayToText) { ThreeD = Unasked },
        new("ENCODEURL", 1, 1, "text", "Returns a URL-encoded string.", EncodeUrl) { ThreeD = Unasked },
        new("ASC", 1, 1, "text", "Changes full-width letters or katakana within a character string to half-width characters.", Asc) { ThreeD = Unasked },
        new("DBCS", 1, 1, "text", "Changes half-width letters or katakana within a character string to full-width characters.", Dbcs) { ThreeD = Unasked },
        // ADR-0840: the database functions and the regressions.
        new("DAVERAGE", 3, 3, "database, field, criteria", "Averages the values in a column of a list or database that match conditions you specify.", DAverage) { ThreeD = Unasked },
        new("DCOUNT", 3, 3, "database, field, criteria", "Counts the cells that contain numbers in a column of a list or database that match conditions you specify.", DCount) { ThreeD = Unasked },
        new("DCOUNTA", 3, 3, "database, field, criteria", "Counts the nonblank cells in a column of a list or database that match conditions you specify.", DCountA) { ThreeD = Unasked },
        new("DGET", 3, 3, "database, field, criteria", "Extracts a single value from a column of a list or database that matches conditions you specify.", DGet) { ThreeD = Unasked },
        new("DMAX", 3, 3, "database, field, criteria", "Returns the largest number in a column of a list or database that matches conditions you specify.", DMax) { ThreeD = Unasked },
        new("DMIN", 3, 3, "database, field, criteria", "Returns the smallest number in a column of a list or database that matches conditions you specify.", DMin) { ThreeD = Unasked },
        new("DPRODUCT", 3, 3, "database, field, criteria", "Multiplies the values in a column of a list or database that match conditions you specify.", DProduct) { ThreeD = Unasked },
        new("DSTDEV", 3, 3, "database, field, criteria", "Estimates the standard deviation from the selected database entries as a sample.", DStDev) { ThreeD = Unasked },
        new("DSTDEVP", 3, 3, "database, field, criteria", "Calculates the standard deviation of the selected database entries as the entire population.", DStDevP) { ThreeD = Unasked },
        new("DSUM", 3, 3, "database, field, criteria", "Adds the numbers in a column of a list or database that match conditions you specify.", DSum) { ThreeD = Unasked },
        new("DVAR", 3, 3, "database, field, criteria", "Estimates the variance from the selected database entries as a sample.", DVar) { ThreeD = Unasked },
        new("DVARP", 3, 3, "database, field, criteria", "Calculates the variance of the selected database entries as the entire population.", DVarP) { ThreeD = Unasked },
        new("LINEST", 1, 4, "known_y's, [known_x's], [const], [stats]", "Returns the statistics of the straight line that best fits the data, by least squares.", Linest) { ThreeD = Unasked },
        new("LOGEST", 1, 4, "known_y's, [known_x's], [const], [stats]", "Returns the statistics of the exponential curve that best fits the data.", Logest) { ThreeD = Unasked },
        new("TREND", 1, 4, "known_y's, [known_x's], [new_x's], [const]", "Returns values along the straight line that best fits the data.", Trend) { ThreeD = Unasked },
        new("GROWTH", 1, 4, "known_y's, [known_x's], [new_x's], [const]", "Returns values along the exponential curve that best fits the data.", Growth) { ThreeD = Unasked },
        // ADR-0840: the probability distributions, exact (ADR-0841).
        new("NORM.DIST", 4, 4, "x, mean, standard_dev, cumulative", "Returns the normal distribution for the specified mean and standard deviation.", NormDist) { ThreeD = Unasked },
        new("NORMDIST", 4, 4, "x, mean, standard_dev, cumulative", "Returns the normal distribution for the specified mean and standard deviation. The same as NORM.DIST.", NormDist) { ThreeD = Unasked },
        new("NORM.INV", 3, 3, "probability, mean, standard_dev", "Returns the inverse of the normal cumulative distribution.", NormInv) { ThreeD = Unasked },
        new("NORMINV", 3, 3, "probability, mean, standard_dev", "Returns the inverse of the normal cumulative distribution. The same as NORM.INV.", NormInv) { ThreeD = Unasked },
        new("NORM.S.DIST", 2, 2, "z, cumulative", "Returns the standard normal distribution.", NormSDist) { ThreeD = Unasked },
        new("NORMSDIST", 1, 1, "z", "Returns the standard normal cumulative distribution.", NormSDist) { ThreeD = Unasked },
        new("NORM.S.INV", 1, 1, "probability", "Returns the inverse of the standard normal cumulative distribution.", NormSInv) { ThreeD = Unasked },
        new("NORMSINV", 1, 1, "probability", "Returns the inverse of the standard normal cumulative distribution. The same as NORM.S.INV.", NormSInv) { ThreeD = Unasked },
        new("LOGNORM.DIST", 4, 4, "x, mean, standard_dev, cumulative", "Returns the lognormal distribution of x, where ln(x) is normally distributed.", LogNormDist) { ThreeD = Unasked },
        new("LOGNORMDIST", 3, 3, "x, mean, standard_dev", "Returns the cumulative lognormal distribution of x.", LogNormDist) { ThreeD = Unasked },
        new("LOGNORM.INV", 3, 3, "probability, mean, standard_dev", "Returns the inverse of the lognormal cumulative distribution.", LogNormInv) { ThreeD = Unasked },
        new("LOGINV", 3, 3, "probability, mean, standard_dev", "Returns the inverse of the lognormal cumulative distribution. The same as LOGNORM.INV.", LogNormInv) { ThreeD = Unasked },
        new("PHI", 1, 1, "x", "Returns the value of the density function for a standard normal distribution.", Phi) { ThreeD = Unasked },
        new("GAUSS", 1, 1, "z", "Returns 0.5 less than the standard normal cumulative distribution.", Gauss) { ThreeD = Unasked },
        new("CONFIDENCE.NORM", 3, 3, "alpha, standard_dev, size", "Returns the confidence interval for a population mean, using a normal distribution.", ConfidenceNorm) { ThreeD = Unasked },
        new("CONFIDENCE", 3, 3, "alpha, standard_dev, size", "Returns the confidence interval for a population mean, using a normal distribution. The same as CONFIDENCE.NORM.", ConfidenceNorm) { ThreeD = Unasked },
        new("CONFIDENCE.T", 3, 3, "alpha, standard_dev, size", "Returns the confidence interval for a population mean, using a Student's t distribution.", ConfidenceT) { ThreeD = Unasked },
        new("Z.TEST", 2, 3, "array, x, [sigma]", "Returns the one-tailed probability value of a z-test.", ZTest) { ThreeD = Unasked },
        new("ZTEST", 2, 3, "array, x, [sigma]", "Returns the one-tailed probability value of a z-test. The same as Z.TEST.", ZTest) { ThreeD = Unasked },
        new("EXPON.DIST", 3, 3, "x, lambda, cumulative", "Returns the exponential distribution.", ExponDist) { ThreeD = Unasked },
        new("EXPONDIST", 3, 3, "x, lambda, cumulative", "Returns the exponential distribution. The same as EXPON.DIST.", ExponDist) { ThreeD = Unasked },
        new("WEIBULL.DIST", 4, 4, "x, alpha, beta, cumulative", "Returns the Weibull distribution.", WeibullDist) { ThreeD = Unasked },
        new("WEIBULL", 4, 4, "x, alpha, beta, cumulative", "Returns the Weibull distribution. The same as WEIBULL.DIST.", WeibullDist) { ThreeD = Unasked },
        new("GAMMA.DIST", 4, 4, "x, alpha, beta, cumulative", "Returns the gamma distribution.", GammaDist) { ThreeD = Unasked },
        new("GAMMADIST", 4, 4, "x, alpha, beta, cumulative", "Returns the gamma distribution. The same as GAMMA.DIST.", GammaDist) { ThreeD = Unasked },
        new("GAMMA.INV", 3, 3, "probability, alpha, beta", "Returns the inverse of the gamma cumulative distribution.", GammaInv) { ThreeD = Unasked },
        new("GAMMAINV", 3, 3, "probability, alpha, beta", "Returns the inverse of the gamma cumulative distribution. The same as GAMMA.INV.", GammaInv) { ThreeD = Unasked },
        new("GAMMA", 1, 1, "number", "Returns the gamma function value.", Gamma) { ThreeD = Unasked },
        new("GAMMALN", 1, 1, "x", "Returns the natural logarithm of the gamma function.", GammaLn) { ThreeD = Unasked },
        new("GAMMALN.PRECISE", 1, 1, "x", "Returns the natural logarithm of the gamma function. The same as GAMMALN.", GammaLn) { ThreeD = Unasked },
        new("CHISQ.DIST", 3, 3, "x, deg_freedom, cumulative", "Returns the chi-squared distribution.", ChiSqDist) { ThreeD = Unasked },
        new("CHISQ.DIST.RT", 2, 2, "x, deg_freedom", "Returns the right-tailed probability of the chi-squared distribution.", ChiSqDistRt) { ThreeD = Unasked },
        new("CHIDIST", 2, 2, "x, deg_freedom", "Returns the right-tailed probability of the chi-squared distribution. The same as CHISQ.DIST.RT.", ChiSqDistRt) { ThreeD = Unasked },
        new("CHISQ.INV", 2, 2, "probability, deg_freedom", "Returns the inverse of the left-tailed probability of the chi-squared distribution.", ChiSqInv) { ThreeD = Unasked },
        new("CHISQ.INV.RT", 2, 2, "probability, deg_freedom", "Returns the inverse of the right-tailed probability of the chi-squared distribution.", ChiSqInvRt) { ThreeD = Unasked },
        new("CHIINV", 2, 2, "probability, deg_freedom", "Returns the inverse of the right-tailed probability of the chi-squared distribution. The same as CHISQ.INV.RT.", ChiSqInvRt) { ThreeD = Unasked },
        new("CHISQ.TEST", 2, 2, "actual_range, expected_range", "Returns the test for independence.", ChiSqTest) { ThreeD = Unasked },
        new("CHITEST", 2, 2, "actual_range, expected_range", "Returns the test for independence. The same as CHISQ.TEST.", ChiSqTest) { ThreeD = Unasked },
        new("POISSON.DIST", 3, 3, "x, mean, cumulative", "Returns the Poisson distribution.", PoissonDist) { ThreeD = Unasked },
        new("POISSON", 3, 3, "x, mean, cumulative", "Returns the Poisson distribution. The same as POISSON.DIST.", PoissonDist) { ThreeD = Unasked },
        new("BETA.DIST", 4, 6, "x, alpha, beta, cumulative, [A], [B]", "Returns the beta distribution.", BetaDist) { ThreeD = Unasked },
        new("BETADIST", 3, 5, "x, alpha, beta, [A], [B]", "Returns the cumulative beta distribution.", BetaDistLegacy) { ThreeD = Unasked },
        new("BETA.INV", 3, 5, "probability, alpha, beta, [A], [B]", "Returns the inverse of the beta cumulative distribution.", BetaInv) { ThreeD = Unasked },
        new("BETAINV", 3, 5, "probability, alpha, beta, [A], [B]", "Returns the inverse of the beta cumulative distribution. The same as BETA.INV.", BetaInv) { ThreeD = Unasked },
        new("F.DIST", 4, 4, "x, deg_freedom1, deg_freedom2, cumulative", "Returns the F probability distribution.", FDist) { ThreeD = Unasked },
        new("F.DIST.RT", 3, 3, "x, deg_freedom1, deg_freedom2", "Returns the right-tailed F probability distribution.", FDistRt) { ThreeD = Unasked },
        new("FDIST", 3, 3, "x, deg_freedom1, deg_freedom2", "Returns the right-tailed F probability distribution. The same as F.DIST.RT.", FDistRt) { ThreeD = Unasked },
        new("F.INV", 3, 3, "probability, deg_freedom1, deg_freedom2", "Returns the inverse of the F probability distribution.", FInv) { ThreeD = Unasked },
        new("F.INV.RT", 3, 3, "probability, deg_freedom1, deg_freedom2", "Returns the inverse of the right-tailed F probability distribution.", FInvRt) { ThreeD = Unasked },
        new("FINV", 3, 3, "probability, deg_freedom1, deg_freedom2", "Returns the inverse of the right-tailed F probability distribution. The same as F.INV.RT.", FInvRt) { ThreeD = Unasked },
        new("F.TEST", 2, 2, "array1, array2", "Returns the result of an F-test, the two-tailed probability that the variances are not significantly different.", FTest) { ThreeD = Unasked },
        new("FTEST", 2, 2, "array1, array2", "Returns the result of an F-test. The same as F.TEST.", FTest) { ThreeD = Unasked },
        new("T.DIST", 3, 3, "x, deg_freedom, cumulative", "Returns the Student's left-tailed t-distribution.", TDist) { ThreeD = Unasked },
        new("T.DIST.RT", 2, 2, "x, deg_freedom", "Returns the right-tailed Student's t-distribution.", TDistRt) { ThreeD = Unasked },
        new("T.DIST.2T", 2, 2, "x, deg_freedom", "Returns the two-tailed Student's t-distribution.", TDist2T) { ThreeD = Unasked },
        new("TDIST", 3, 3, "x, deg_freedom, tails", "Returns the percentage points for the Student's t-distribution, of one tail or two.", TDistLegacy) { ThreeD = Unasked },
        new("T.INV", 2, 2, "probability, deg_freedom", "Returns the left-tailed inverse of the Student's t-distribution.", TInv) { ThreeD = Unasked },
        new("T.INV.2T", 2, 2, "probability, deg_freedom", "Returns the two-tailed inverse of the Student's t-distribution.", TInv2T) { ThreeD = Unasked },
        new("TINV", 2, 2, "probability, deg_freedom", "Returns the two-tailed inverse of the Student's t-distribution. The same as T.INV.2T.", TInv2T) { ThreeD = Unasked },
        new("T.TEST", 4, 4, "array1, array2, tails, type", "Returns the probability associated with a Student's t-Test.", TTest) { ThreeD = Unasked },
        new("TTEST", 4, 4, "array1, array2, tails, type", "Returns the probability associated with a Student's t-Test. The same as T.TEST.", TTest) { ThreeD = Unasked },
        new("FISHER", 1, 1, "x", "Returns the Fisher transformation.", Fisher) { ThreeD = Unasked },
        new("FISHERINV", 1, 1, "y", "Returns the inverse of the Fisher transformation.", FisherInv) { ThreeD = Unasked },
        new("BINOM.DIST", 4, 4, "number_s, trials, probability_s, cumulative", "Returns the individual term binomial distribution probability.", BinomDist) { ThreeD = Unasked },
        new("BINOMDIST", 4, 4, "number_s, trials, probability_s, cumulative", "Returns the individual term binomial distribution probability. The same as BINOM.DIST.", BinomDist) { ThreeD = Unasked },
        new("BINOM.DIST.RANGE", 3, 4, "trials, probability_s, number_s, [number_s2]", "Returns the probability of a trial result using a binomial distribution.", BinomDistRange) { ThreeD = Unasked },
        new("BINOM.INV", 3, 3, "trials, probability_s, alpha", "Returns the smallest value for which the cumulative binomial distribution is at least a criterion value.", BinomInv) { ThreeD = Unasked },
        new("CRITBINOM", 3, 3, "trials, probability_s, alpha", "Returns the smallest value for which the cumulative binomial distribution is at least a criterion value. The same as BINOM.INV.", BinomInv) { ThreeD = Unasked },
        new("NEGBINOM.DIST", 4, 4, "number_f, number_s, probability_s, cumulative", "Returns the negative binomial distribution.", NegBinomDist) { ThreeD = Unasked },
        new("NEGBINOMDIST", 3, 3, "number_f, number_s, probability_s", "Returns the negative binomial distribution, of exactly that many failures.", NegBinomDist) { ThreeD = Unasked },
        new("HYPGEOM.DIST", 5, 5, "sample_s, number_sample, population_s, number_pop, cumulative", "Returns the hypergeometric distribution.", HypGeomDist) { ThreeD = Unasked },
        new("HYPGEOMDIST", 4, 4, "sample_s, number_sample, population_s, number_pop", "Returns the hypergeometric distribution, of exactly that many successes.", HypGeomDist) { ThreeD = Unasked },
        new("ERF", 1, 2, "lower_limit, [upper_limit]", "Returns the error function integrated between lower_limit and upper_limit.", Erf) { ThreeD = Unasked },
        new("ERF.PRECISE", 1, 1, "x", "Returns the error function integrated between 0 and x.", Erf) { ThreeD = Unasked },
        new("ERFC", 1, 1, "x", "Returns the complementary error function integrated between x and infinity.", Erfc) { ThreeD = Unasked },
        new("ERFC.PRECISE", 1, 1, "x", "Returns the complementary error function integrated between x and infinity. The same as ERFC.", Erfc) { ThreeD = Unasked },
        // ADR-0840: arrays taken apart and put together.
        new("VSTACK", 1, Open, "array1, [array2], ...", "Stacks arrays one under another into one array.", VStack) { ThreeD = Across },
        new("HSTACK", 1, Open, "array1, [array2], ...", "Puts arrays side by side into one array.", HStack) { ThreeD = Across },
        new("TAKE", 2, 3, "array, rows, [columns]", "Returns rows or columns from the start or, for a negative count, the end of an array.", Take) { ReturnsReference = true, ThreeD = Unasked },
        new("DROP", 2, 3, "array, rows, [columns]", "Returns an array without rows or columns at its start or, for a negative count, its end.", Drop) { ReturnsReference = true, ThreeD = Unasked },
        new("CHOOSECOLS", 2, Open, "array, col_num1, [col_num2], ...", "Returns the chosen columns of an array.", ChooseCols) { ThreeD = Unasked },
        new("CHOOSEROWS", 2, Open, "array, row_num1, [row_num2], ...", "Returns the chosen rows of an array.", ChooseRows) { ThreeD = Unasked },
        new("EXPAND", 2, 4, "array, rows, [columns], [pad_with]", "Makes an array larger, filling the new cells.", Expand) { ThreeD = Unasked },
        new("TOCOL", 1, 3, "array, [ignore], [scan_by_column]", "Returns the values of an array in one column.", ToCol) { ThreeD = Unasked },
        new("TOROW", 1, 3, "array, [ignore], [scan_by_column]", "Returns the values of an array in one row.", ToRow) { ThreeD = Unasked },
        new("WRAPROWS", 2, 3, "vector, wrap_count, [pad_with]", "Cuts a row or a column of values into rows of a given length.", WrapRows) { ThreeD = Unasked },
        new("WRAPCOLS", 2, 3, "vector, wrap_count, [pad_with]", "Cuts a row or a column of values into columns of a given length.", WrapCols) { ThreeD = Unasked },
        new("TRIMRANGE", 1, 3, "range, [trim_rows], [trim_cols]", "Returns a range without the blank rows and columns at its edges.", TrimRange) { ReturnsReference = true, ThreeD = Unasked },
        new("RANDARRAY", 0, 5, "[rows], [columns], [min], [max], [integer]", "Returns an array of random numbers.", RandArray) { ThreeD = Unasked },
        new("PERCENTOF", 2, 2, "data_subset, data_all", "Returns the sum of a subset as a part of the sum of all the data.", PercentOf) { ThreeD = Unasked },
        // ADR-0842: texts taken apart.
        new("TEXTSPLIT", 2, 6, "text, col_delimiter, [row_delimiter], [ignore_empty], [match_mode], [pad_with]", "Splits a text into columns and rows by delimiters.", TextSplit) { ThreeD = Unasked },
        new("TEXTBEFORE", 2, 6, "text, delimiter, [instance_num], [match_mode], [match_end], [if_not_found]", "Returns the text before a delimiter.", TextBefore) { ThreeD = Unasked },
        new("TEXTAFTER", 2, 6, "text, delimiter, [instance_num], [match_mode], [match_end], [if_not_found]", "Returns the text after a delimiter.", TextAfter) { ThreeD = Unasked },
        new("REGEXTEST", 2, 3, "text, pattern, [case_sensitivity]", "Tests whether any part of a text matches a regular expression.", RegexTest) { ThreeD = Unasked },
        new("REGEXEXTRACT", 2, 4, "text, pattern, [return_mode], [case_sensitivity]", "Returns what matches a regular expression in a text.", RegexExtract) { ThreeD = Unasked },
        new("REGEXREPLACE", 3, 5, "text, pattern, replacement, [occurrence], [case_sensitivity]", "Replaces what matches a regular expression in a text.", RegexReplace) { ThreeD = Unasked },
        // ADR-0844: interest, loans, cash flows and depreciation.
        new("NPV", 2, Open, "rate, value1, [value2], ...", "Returns the net present value of cash flows one period apart.", Npv) { ThreeD = Unasked },
        new("IRR", 1, 2, "values, [guess]", "Returns the rate at which cash flows one period apart are worth nothing.", Irr) { ThreeD = Unasked },
        new("XIRR", 2, 3, "values, dates, [guess]", "Returns the yearly rate at which cash flows on given dates are worth nothing.", XIrr) { ThreeD = Unasked },
        new("RATE", 3, 6, "nper, pmt, pv, [fv], [type], [guess]", "Returns the interest rate per period of an annuity.", Rate) { ThreeD = Unasked },
        new("MIRR", 3, 3, "values, finance_rate, reinvest_rate", "Returns the rate of return of cash flows whose receipts are reinvested.", Mirr) { ThreeD = Unasked },
        new("NPER", 3, 5, "rate, pmt, pv, [fv], [type]", "Returns the number of periods of an annuity.", NPer) { ThreeD = Unasked },
        new("IPMT", 4, 6, "rate, per, nper, pv, [fv], [type]", "Returns the interest in one payment of a loan.", Ipmt) { ThreeD = Unasked },
        new("PPMT", 4, 6, "rate, per, nper, pv, [fv], [type]", "Returns what one payment of a loan pays back.", Ppmt) { ThreeD = Unasked },
        new("CUMIPMT", 6, 6, "rate, nper, pv, start_period, end_period, type", "Returns the interest paid on a loan between two periods.", CumIpmt) { ThreeD = Unasked },
        new("CUMPRINC", 6, 6, "rate, nper, pv, start_period, end_period, type", "Returns what is paid back on a loan between two periods.", CumPrinc) { ThreeD = Unasked },
        new("ISPMT", 4, 4, "rate, per, nper, pv", "Returns the interest in one period of a loan paid back in even parts.", IsPmt) { ThreeD = Unasked },
        new("FVSCHEDULE", 2, 2, "principal, schedule", "Returns the future value of a principal after a series of interest rates.", FvSchedule) { ThreeD = Unasked },
        new("PDURATION", 3, 3, "rate, pv, fv", "Returns the periods an investment takes to reach a value.", PDuration) { ThreeD = Unasked },
        new("RRI", 3, 3, "nper, pv, fv", "Returns the interest rate at which an investment grows to a value.", Rri) { ThreeD = Unasked },
        new("EFFECT", 2, 2, "nominal_rate, npery", "Returns the effective yearly interest rate.", Effect) { ThreeD = Unasked },
        new("NOMINAL", 2, 2, "effect_rate, npery", "Returns the nominal yearly interest rate.", Nominal) { ThreeD = Unasked },
        new("DOLLARDE", 2, 2, "fractional_dollar, fraction", "Turns a price written with a fraction into a decimal number.", DollarDe) { ThreeD = Unasked },
        new("DOLLARFR", 2, 2, "decimal_dollar, fraction", "Turns a decimal price into one written with a fraction.", DollarFr) { ThreeD = Unasked },
        new("SLN", 3, 3, "cost, salvage, life", "Returns the straight-line depreciation of an asset for one period.", Sln) { ThreeD = Unasked },
        new("SYD", 4, 4, "cost, salvage, life, per", "Returns the depreciation of an asset by the sum of the years' digits.", Syd) { ThreeD = Unasked },
        new("DB", 4, 5, "cost, salvage, life, period, [month]", "Returns the depreciation of an asset by a fixed declining balance.", Db) { ThreeD = Unasked },
        new("DDB", 4, 5, "cost, salvage, life, period, [factor]", "Returns the depreciation of an asset by a double declining balance.", Ddb) { ThreeD = Unasked },
        new("VDB", 5, 7, "cost, salvage, life, start_period, end_period, [factor], [no_switch]", "Returns the depreciation of an asset between two times by a declining balance.", Vdb) { ThreeD = Unasked },
        new("AMORLINC", 6, 7, "cost, date_purchased, first_period, salvage, period, rate, [basis]", "Returns the depreciation of an asset in a French accounting period.", AmorLinc) { ThreeD = Unasked },
        new("AMORDEGRC", 6, 7, "cost, date_purchased, first_period, salvage, period, rate, [basis]", "Returns the depreciation of an asset in a French accounting period, with a coefficient for its life.", AmorDegrc) { ThreeD = Unasked },
        // ADR-0844: bonds, bills and other securities.
        new("ACCRINT", 6, 8, "issue, first_interest, settlement, rate, par, frequency, [basis], [calc_method]", "Returns the interest accrued on a security that pays it periodically.", AccrInt) { ThreeD = Unasked },
        new("ACCRINTM", 4, 5, "issue, settlement, rate, par, [basis]", "Returns the interest accrued on a security that pays it at maturity.", AccrIntM) { ThreeD = Unasked },
        new("COUPDAYBS", 3, 4, "settlement, maturity, frequency, [basis]", "Returns the days from the start of the coupon period to the settlement.", CoupDayBs) { ThreeD = Unasked },
        new("COUPDAYS", 3, 4, "settlement, maturity, frequency, [basis]", "Returns the days in the coupon period that holds the settlement.", CoupDays) { ThreeD = Unasked },
        new("COUPDAYSNC", 3, 4, "settlement, maturity, frequency, [basis]", "Returns the days from the settlement to the next coupon.", CoupDaysNc) { ThreeD = Unasked },
        new("COUPNCD", 3, 4, "settlement, maturity, frequency, [basis]", "Returns the date of the next coupon after the settlement.", CoupNcd) { ThreeD = Unasked },
        new("COUPNUM", 3, 4, "settlement, maturity, frequency, [basis]", "Returns the coupons payable between the settlement and the maturity.", CoupNum) { ThreeD = Unasked },
        new("COUPPCD", 3, 4, "settlement, maturity, frequency, [basis]", "Returns the date of the last coupon before the settlement.", CoupPcd) { ThreeD = Unasked },
        new("DISC", 4, 5, "settlement, maturity, pr, redemption, [basis]", "Returns the discount rate of a security.", Disc) { ThreeD = Unasked },
        new("DURATION", 5, 6, "settlement, maturity, coupon, yld, frequency, [basis]", "Returns the Macaulay duration of a bond in years.", Duration) { ThreeD = Unasked },
        new("INTRATE", 4, 5, "settlement, maturity, investment, redemption, [basis]", "Returns the interest rate of a fully invested security.", IntRate) { ThreeD = Unasked },
        new("MDURATION", 5, 6, "settlement, maturity, coupon, yld, frequency, [basis]", "Returns the modified duration of a bond.", MDuration) { ThreeD = Unasked },
        new("ODDFPRICE", 8, 9, "settlement, maturity, issue, first_coupon, rate, yld, redemption, frequency, [basis]", "Returns the price of a bond with an odd first period.", OddFPrice) { ThreeD = Unasked },
        new("ODDFYIELD", 8, 9, "settlement, maturity, issue, first_coupon, rate, pr, redemption, frequency, [basis]", "Returns the yield of a bond with an odd first period.", OddFYield) { ThreeD = Unasked },
        new("ODDLPRICE", 7, 8, "settlement, maturity, last_interest, rate, yld, redemption, frequency, [basis]", "Returns the price of a bond with an odd last period.", OddLPrice) { ThreeD = Unasked },
        new("ODDLYIELD", 7, 8, "settlement, maturity, last_interest, rate, pr, redemption, frequency, [basis]", "Returns the yield of a bond with an odd last period.", OddLYield) { ThreeD = Unasked },
        new("PRICE", 6, 7, "settlement, maturity, rate, yld, redemption, frequency, [basis]", "Returns the price of a bond per 100 of face value.", Price) { ThreeD = Unasked },
        new("PRICEDISC", 4, 5, "settlement, maturity, discount, redemption, [basis]", "Returns the price of a discounted security per 100 of face value.", PriceDisc) { ThreeD = Unasked },
        new("PRICEMAT", 5, 6, "settlement, maturity, issue, rate, yld, [basis]", "Returns the price of a security that pays interest at maturity.", PriceMat) { ThreeD = Unasked },
        new("RECEIVED", 4, 5, "settlement, maturity, investment, discount, [basis]", "Returns the amount received at maturity for a fully invested security.", Received) { ThreeD = Unasked },
        new("TBILLEQ", 3, 3, "settlement, maturity, discount", "Returns the bond-equivalent yield of a Treasury bill.", TBillEq) { ThreeD = Unasked },
        new("TBILLPRICE", 3, 3, "settlement, maturity, discount", "Returns the price of a Treasury bill per 100 of face value.", TBillPrice) { ThreeD = Unasked },
        new("TBILLYIELD", 3, 3, "settlement, maturity, pr", "Returns the yield of a Treasury bill.", TBillYield) { ThreeD = Unasked },
        new("YIELD", 6, 7, "settlement, maturity, rate, pr, redemption, frequency, [basis]", "Returns the yield of a bond.", Yield) { ThreeD = Unasked },
        new("YIELDDISC", 4, 5, "settlement, maturity, pr, redemption, [basis]", "Returns the yearly yield of a discounted security.", IntRate) { ThreeD = Unasked },
        new("YIELDMAT", 5, 6, "settlement, maturity, issue, rate, pr, [basis]", "Returns the yearly yield of a security that pays interest at maturity.", YieldMat) { ThreeD = Unasked },
        // ADR-0845: LAMBDA, and the functions that call one.
        new("LAMBDA", 1, 254, "parameter_or_calculation, ...", "Writes a function, to be called where it stands, by a LET name or by MAP and its kin.", LambdaFunction) { ReturnsReference = true, ThreeD = Unasked },
        new("MAP", 2, Open, "array1, lambda_or_array2, ...", "Returns the array a LAMBDA makes of each value.", Map) { ThreeD = Unasked },
        new("REDUCE", 3, 3, "[initial_value], array, lambda", "Reduces an array to one accumulated value by a LAMBDA.", Accumulate) { ReturnsReference = true, ThreeD = Unasked },
        new("SCAN", 3, 3, "[initial_value], array, lambda", "Returns every value REDUCE accumulates on its way.", Scan) { ThreeD = Unasked },
        new("BYROW", 2, 2, "array, lambda", "Returns what a LAMBDA answers for each row.", ByRow) { ThreeD = Unasked },
        new("BYCOL", 2, 2, "array, lambda", "Returns what a LAMBDA answers for each column.", ByCol) { ThreeD = Unasked },
        new("MAKEARRAY", 3, 3, "rows, cols, lambda", "Returns an array of the size asked, each value a LAMBDA's.", MakeArray) { ThreeD = Unasked },
        new("ISOMITTED", 1, 1, "argument", "Checks whether a LAMBDA's parameter was left out.", IsOmitted) { ThreeD = Unasked },
        // ADR-0846: a table grouped and totalled in one Formula.
        new("GROUPBY", 3, 8, "row_fields, values, function, [field_headers], [total_depth], [sort_order], [filter_array], [field_relationship]", "Groups rows by their fields and totals the values of each group.", GroupBy) { ThreeD = Unasked },
        new("PIVOTBY", 4, 11, "row_fields, col_fields, values, function, [field_headers], [row_total_depth], [row_sort_order], [col_total_depth], [col_sort_order], [filter_array], [relative_to]", "Groups by rows and by columns and totals the values where they cross.", PivotBy) { ThreeD = Unasked },
    ];

    // ---- Aggregates: SUM, AVERAGE, MIN, MAX ----------------------------------------------

    /// <summary>
    /// The numbers the aggregates take, per Microsoft's documentation: inside a range or
    /// Reference only numbers count, and blanks, text and booleans are ignored; typed directly as
    /// arguments, booleans and text that reads as a number count too, and other text is
    /// <c>#VALUE!</c>. An Error Value anywhere is the result, the first one found left to right. A kept
    /// blank (<see cref="Operand.KeptBlank"/>) is passed over as a blank cell is: Excel's <c>AVERAGE</c>
    /// and <c>MIN</c> passed over the one <c>FILTER</c>, <c>TRANSPOSE</c> and <c>UNIQUE</c> kept
    /// (FILTER-014, TRANSPOSE-007, UNIQUE-021, 022, run 18a), and <c>MAX</c>, <c>PRODUCT</c>, <c>MEDIAN</c>
    /// and the spreads that take their numbers here pass over it too, by generalisation.
    /// </summary>
    private static ErrorValue? CollectNumbers(FunctionCall call, List<double> numbers, int from = 0)
    {
        for (var i = from; i < call.Count; i++)
        {
            if (AddNumbers(call.Evaluator, call.KeepingBlanks(i), numbers, keptBlankAsZero: false) is { } error) return error;
        }
        return null;
    }

    /// <summary>
    /// The numbers one argument gives (<see cref="CollectNumbers"/>), or its first Error Value. A kept
    /// blank (<see cref="Operand.KeptBlank"/>) is passed over as a blank cell is, or, with
    /// <paramref name="keptBlankAsZero"/>, read as 0 where it stands (ADR-0125).
    /// </summary>
    private static ErrorValue? AddNumbers(Evaluator evaluator, Operand operand, List<double> numbers, bool keptBlankAsZero)
    {
        switch (operand.Kind)
        {
            case OperandKind.Array when operand.KeptBlank && keptBlankAsZero:
                foreach (var item in operand.Array!.All())
                {
                    if (item is not { } value) numbers.Add(0);
                    else if (value.Kind == ValueKind.Number) numbers.Add(value.Number);
                    else if (value.IsError) return value.Error;
                }
                break;
            case OperandKind.Area or OperandKind.Column or OperandKind.Array or OperandKind.ThreeD or OperandKind.Union:
                foreach (var value in evaluator.RangeValues(operand))
                {
                    if (value.Kind == ValueKind.Number) numbers.Add(value.Number);
                    else if (value.IsError) return value.Error;
                }
                break;
            case OperandKind.Missing:
                numbers.Add(0);
                break;
            default:
                if (operand.Scalar is not { } scalar)
                {
                    if (!operand.KeptBlank || keptBlankAsZero) numbers.Add(0);
                    break;
                }
                var number = evaluator.ToNumber(scalar, out var error);
                if (error is { } e) return e;
                numbers.Add(number);
                break;
        }
        return null;
    }

    /// <summary>
    /// SUM of the numbers taken (<see cref="CollectNumbers"/>). A kept blank (<see cref="Operand.KeptBlank"/>)
    /// is passed over, as over a blank cell: where it would be the last number, reading it as 0 would make
    /// another last addition, and Excel's <c>=SUM(SORT(A1:A4))</c> over 0.1, 0.2, -0.3 and a blank is 0,
    /// the last addition of 0.2 cancelling, not 2.78E-17 (SORT-037, run 18a).
    /// </summary>
    private static Operand Sum(FunctionCall call)
    {
        var numbers = new List<double>();
        return CollectNumbers(call, numbers) is { } error ? Operand.Of(error) : SumOf(numbers);
    }

    /// <summary>
    /// SUM of the numbers taken. Its last addition cancels as a Formula's final addition does
    /// (ADR-0047, second run: <c>=SUM(0.1,0.2,-0.3)</c> is 0), wherever SUM stands in the Formula.
    /// </summary>
    private static Operand SumOf(List<double> numbers)
    {
        var total = 0.0;
        for (var i = 0; i < numbers.Count; i++) total = i == numbers.Count - 1 ? Arithmetic.FinalAdd(total, numbers[i]) : total + numbers[i];
        return Operand.Of(Evaluator.Number(total));
    }

    private static Operand Average(FunctionCall call)
    {
        var numbers = new List<double>();
        if (CollectNumbers(call, numbers) is { } error) return Operand.Of(error);
        return AverageOf(numbers);
    }

    /// <summary>AVERAGE of the numbers taken; with none, <c>#DIV/0!</c>.</summary>
    private static Operand AverageOf(List<double> numbers)
    {
        if (numbers.Count == 0) return Operand.Of(ErrorValue.Div0);
        var total = 0.0;
        foreach (var n in numbers) total += n;
        return Operand.Of(Evaluator.Number(total / numbers.Count));
    }

    private static Operand Min(FunctionCall call)
    {
        var numbers = new List<double>();
        if (CollectNumbers(call, numbers) is { } error) return Operand.Of(error);
        return MinOf(numbers);
    }

    /// <summary>MIN of the numbers taken; with none, 0.</summary>
    private static Operand MinOf(List<double> numbers) => Operand.Of(Value.FromNumber(numbers.Count == 0 ? 0 : numbers.Min()));

    private static Operand Max(FunctionCall call)
    {
        var numbers = new List<double>();
        if (CollectNumbers(call, numbers) is { } error) return Operand.Of(error);
        return MaxOf(numbers);
    }

    /// <summary>MAX of the numbers taken; with none, 0.</summary>
    private static Operand MaxOf(List<double> numbers) => Operand.Of(Value.FromNumber(numbers.Count == 0 ? 0 : numbers.Max()));

    // ---- COUNT, COUNTA ---------------------------------------------------------------------

    /// <summary>
    /// Inside a range, only numbers are counted. Typed directly, numbers, booleans and text that
    /// reads as a number are counted; Error Values and other text are not, and are not errors. A kept
    /// blank (<see cref="Operand.KeptBlank"/>) is no number, and is not counted, as Excel's <c>COUNT</c>
    /// did not count <c>SORT</c>'s (SORT-034, run 18a).
    /// </summary>
    private static Operand Count(FunctionCall call)
    {
        var evaluator = call.Evaluator;
        var count = 0;
        for (var i = 0; i < call.Count; i++)
        {
            var operand = call.KeepingBlanks(i);
            switch (operand.Kind)
            {
                case OperandKind.Area or OperandKind.Column or OperandKind.Array or OperandKind.ThreeD or OperandKind.Union:
                    count += evaluator.RangeValues(operand).Count(v => v.Kind == ValueKind.Number);
                    break;
                case OperandKind.Missing:
                    count++;
                    break;
                default:
                    if (operand.Scalar is not { } scalar) break;
                    if (scalar.Kind is ValueKind.Number or ValueKind.Boolean) count++;
                    else if (scalar.Kind == ValueKind.Text && ConstantParser.TryParseNumber(scalar.Text, evaluator.Culture, out _)) count++;
                    break;
            }
        }
        return Operand.Of(Value.FromNumber(count));
    }

    /// <summary>
    /// Counts every value that is not blank: Error Values and empty text included. A kept blank in its
    /// array (<see cref="Operand.KeptBlank"/>) is counted, as Excel counted <c>SORT</c>'s and
    /// <c>UNIQUE</c>'s (SORT-021, UNIQUE-017; ADR-0125), and <c>SORTBY</c>'s, <c>FILTER</c>'s and
    /// <c>TRANSPOSE</c>'s are counted as those are, which SORTBY-011, FILTER-012 and TRANSPOSE-005 ask;
    /// and given as one Value it is counted too, as Excel counted the one <c>INDEX</c> took out of
    /// <c>SORT</c>'s array and <c>UNIQUE</c>'s of one blank cell (SORT-035, UNIQUE-023, run 18a).
    /// </summary>
    private static Operand CountA(FunctionCall call)
    {
        var evaluator = call.Evaluator;
        var count = 0;
        for (var i = 0; i < call.Count; i++)
        {
            var operand = call.KeepingBlanks(i);
            if (operand.KeptBlank && operand.Kind != OperandKind.Array)
            {
                count++;
                continue;
            }
            switch (operand.Kind)
            {
                case OperandKind.Array when operand.KeptBlank:
                    count += operand.Array!.Rows * operand.Array.Columns;
                    break;
                case OperandKind.Area or OperandKind.Column or OperandKind.Array or OperandKind.ThreeD or OperandKind.Union:
                    count += evaluator.RangeValues(operand).Count();
                    break;
                case OperandKind.Missing:
                    count++;
                    break;
                default:
                    if (operand.Scalar is not null) count++;
                    break;
            }
        }
        return Operand.Of(Value.FromNumber(count));
    }

    // ---- IF, IFERROR, ISERROR ---------------------------------------------------------------

    /// <summary>
    /// Whether an argument where one Value is wanted holds several: a range of several cells, a Linked
    /// Table's column of several, an array, or a 3D Reference that reached a function reading it across its
    /// span (<c>TEXTJOIN</c>'s delimiter, which Excel cycles through, as through a range's). Excel 365 applies the function to each Value and spills
    /// the results; the engine does not yet (ADR-0125, "Not yet: functions lifted over arrays"), so the
    /// function refuses the Formula (<see cref="Unlifted"/>).
    /// </summary>
    private static bool IsArray(Operand operand) =>
        (operand.Kind == OperandKind.Area && !operand.Area.IsSingleCell)
        || (operand.Kind == OperandKind.Column && operand.Column!.Count != 1)
        || (operand.Kind == OperandKind.Array && (operand.IsSpillRange || !operand.Array!.IsSingle))
        || operand.Kind is OperandKind.ThreeD or OperandKind.Union;

    /// <summary>
    /// The refusal of an array where a function wants one Value (<see cref="IsArray"/>): <c>#VALUE!</c>,
    /// and the Formula's (<see cref="Evaluator.Refuse"/>), as a Formula that meets <c>#CIRC!</c> is
    /// <c>#CIRC!</c> (ADR-0047). ADR-0125 keeps it "an Error Value, never another answer", and IFERROR-009
    /// records that <c>IFERROR</c> does not turn it into a fallback. An Error Value the call returned
    /// would be read by whatever is around it: <c>=IFERROR(LEN(A1:A3),0)</c> would be 0,
    /// <c>=ISERROR(ROUND(A1:A3,0))</c> TRUE and <c>=COUNTA(ROUND(A1:A3,0))</c> 1, answers about a
    /// <c>#VALUE!</c> the engine made, where Excel 365 applies the function to each Value (ADR-0125).
    /// </summary>
    private static Operand Unlifted(FunctionCall call) => call.Evaluator.Refuse();

    private static Operand If(FunctionCall call)
    {
        var test = call.Operand(0);
        if (IsArray(test)) return Unlifted(call);
        var condition = call.Evaluator.ScalarOf(test);
        var truth = false;
        if (condition is { } value && !TryTruth(value, out truth)) return Operand.Of(value.IsError ? value.Error : ErrorValue.Value);
        // The branch taken is handed on as it is, a kept blank still marked: Excel's ISBLANK read
        // SORT's kept blank through IF as blank (SORT-039, run 18a).
        if (truth) return call.Has(1) ? call.KeepingBlanks(1) : Operand.Of(Value.FromNumber(0));
        if (call.Count < 3) return Operand.Of(Value.FromBoolean(false));
        return call.Has(2) ? call.KeepingBlanks(2) : Operand.Of(Value.FromNumber(0));
    }

    /// <summary>
    /// A Value read as a logical one, as <c>IF</c>'s test and <c>NOT</c> read it: a number is TRUE
    /// unless it is 0, and text is TRUE or FALSE only when it spells one, without regard to case.
    /// <see langword="false"/> for any other text and for an Error Value.
    /// </summary>
    private static bool TryTruth(Value value, out bool truth)
    {
        truth = false;
        switch (value.Kind)
        {
            case ValueKind.Number:
                truth = value.Number != 0;
                return true;
            case ValueKind.Boolean:
                truth = value.Boolean;
                return true;
            case ValueKind.Text when value.Text.Equals("TRUE", StringComparison.OrdinalIgnoreCase):
                truth = true;
                return true;
            case ValueKind.Text when value.Text.Equals("FALSE", StringComparison.OrdinalIgnoreCase):
                return true;
            default:
                return false;
        }
    }

    /// <summary>
    /// An empty cell as either argument gives an empty value: a Formula whose result it is shows
    /// 0, as Excel was observed to show (verification/2026-09-27-windows-excel), and joined to
    /// text it is "" (IFERROR-013, verification/2026-09-27-windows-excel-2). A value_if_error
    /// left out is empty too, not 0 (IFERROR-016, verification/2026-09-28-windows-excel-3). An Error Value is caught — but not <c>#GETTING_DATA</c>,
    /// which waits (ADR-0049), nor <c>#CIRC!</c>, which a Formula reading a cycle shows whatever it
    /// computes (ADR-0047).
    /// </summary>
    private static Operand IfError(FunctionCall call)
    {
        var operand = call.Operand(0);
        if (IsArray(operand)) return Unlifted(call);
        var value = call.Evaluator.ScalarOf(operand);
        if (value is { IsError: true } e && e.Error is not (ErrorValue.GettingData or ErrorValue.Circ))
        {
            if (!call.Has(1)) return Operand.Blank;
            var fallback = call.Operand(1);
            // A 3D Reference is handed on, as Excel's fallback was (ADR-0331 §7).
            if (fallback.Kind is OperandKind.ThreeD or OperandKind.Union) return fallback;
            if (IsArray(fallback)) return Unlifted(call);
            return call.Evaluator.ScalarOf(fallback) is { } caught ? Operand.Of(caught) : Operand.Blank;
        }
        return value is { } v ? Operand.Of(v) : Operand.Blank;
    }

    private static Operand IsError(FunctionCall call)
    {
        var operand = call.OneValue(0);
        if (IsArray(operand)) return Unlifted(call);
        var value = call.Evaluator.ScalarOf(operand);
        if (value is { IsError: true } e && e.Error is ErrorValue.GettingData or ErrorValue.Circ) return Operand.Of(e);
        return Operand.Of(Value.FromBoolean(value is { IsError: true }));
    }

    // ---- ROUND ---------------------------------------------------------------------------

    private static Operand Round(FunctionCall call)
    {
        var evaluator = call.Evaluator;
        var first = call.Operand(0);
        var second = call.Operand(1);
        if (IsArray(first) || IsArray(second)) return Unlifted(call);
        var number = evaluator.ToNumber(evaluator.ScalarOf(first), out var error);
        if (error is { } e1) return Operand.Of(e1);
        var digits = evaluator.ToNumber(evaluator.ScalarOf(second), out error);
        if (error is { } e2) return Operand.Of(e2);
        return Operand.Of(Evaluator.Number(RoundHalfAwayFromZero(number, Math.Truncate(digits))));
    }

    /// <summary>How ROUND, ROUNDUP and ROUNDDOWN treat the digits they drop.</summary>
    internal enum Rounding
    {
        HalfAwayFromZero,
        AwayFromZero,
        TowardZero,
    }

    /// <summary>Excel's ROUND: half away from zero (<see cref="RoundAt"/>).</summary>
    internal static double RoundHalfAwayFromZero(double number, double digits) => RoundAt(number, digits, Rounding.HalfAwayFromZero);

    /// <summary>
    /// Excel's ROUND, ROUNDUP and ROUNDDOWN, applied to the number as Excel holds it to 15
    /// significant digits — so 2.675, which is 2.67499999999999982236431605997495353221893310546875
    /// as a double, rounds to 2.68 as its decimal spelling says, and 0.1+0.2 rounds up to 0.3 at one
    /// digit, not 0.4. <paramref name="digits"/> is already a whole number.
    /// </summary>
    internal static double RoundAt(double number, double digits, Rounding rounding)
    {
        if (number == 0) return 0;
        var (mantissa, exponent) = Arithmetic.FifteenDigits(Math.Abs(number));
        // How many of the 15 digits sit at or above the 10^-digits place.
        var kept = exponent + 1 + digits;
        if (kept >= 15) return number;
        if (kept < 0)
        {
            // Every digit is dropped: a number below half the place is 0, and away from zero it is the place itself.
            if (rounding != Rounding.AwayFromZero) return 0;
            var place = PortableMath.PowWhole(10, -digits);
            return number < 0 ? -place : place;
        }
        var keep = (int)kept;
        var retained = mantissa[..keep];
        var roundUp = rounding switch
        {
            Rounding.HalfAwayFromZero => mantissa[keep] >= '5',
            Rounding.AwayFromZero => mantissa[keep..].Any(c => c != '0'),
            _ => false,
        };
        decimal magnitude = (keep == 0 ? 0 : decimal.Parse(retained, CultureInfo.InvariantCulture)) + (roundUp ? 1 : 0);
        if (magnitude == 0) return 0;
        // magnitude is an integer of at most 16 digits; place it back at 10^(exponent + 1 - keep).
        var scale = exponent + 1 - keep;
        var result = double.Parse(
            magnitude.ToString(CultureInfo.InvariantCulture) + "E" + scale.ToString(CultureInfo.InvariantCulture),
            NumberStyles.Float,
            CultureInfo.InvariantCulture);
        return number < 0 ? -result : result;
    }

    // ---- XLOOKUP ---------------------------------------------------------------------------

    private static Operand XLookup(FunctionCall call)
    {
        // The lookup value's own refusal and Error Value come first, before the arrays are looked at.
        var lookupOperand = call.Operand(0);
        if (IsArray(lookupOperand)) return Unlifted(call);
        if (call.Evaluator.ScalarOf(lookupOperand) is { IsError: true } lookupError) return Operand.Of(lookupError);

        var lookupArray = ArrayOrValue(call.Operand(1));
        // A return array that holds a kept blank (ADR-0125) is answered where the blank is not what is
        // returned: how XLOOKUP gives one back no run has read.
        var returnArray = ArrayOrValue(call.KeepingBlanks(2));
        if (returnArray.KeptBlank && returnArray.Kind != OperandKind.Array) return call.Evaluator.Refuse();
        if (!lookupArray.IsRange) return lookupArray.IsError ? lookupArray : Operand.Of(ErrorValue.Value);
        if (!returnArray.IsRange) return returnArray.IsError ? returnArray : Operand.Of(ErrorValue.Value);
        // A range of one row or one column; a Linked Table's column runs down.
        if (Vector.Of(lookupArray) is not { } vector) return Operand.Of(ErrorValue.Value);
        // The return array lies along the lookup array. Several cells across it return the whole
        // row (or column) found, which spills (ADR-0125).
        var (along, across) = returnArray.Kind switch
        {
            OperandKind.Area => vector.Vertical ? (returnArray.Area.Rows, returnArray.Area.Columns) : (returnArray.Area.Columns, returnArray.Area.Rows),
            OperandKind.Array => vector.Vertical ? (returnArray.Array!.Rows, returnArray.Array.Columns) : (returnArray.Array!.Columns, returnArray.Array.Rows),
            _ => vector.Vertical ? (returnArray.Column!.Count, 1) : (1, returnArray.Column!.Count),
        };
        if (along != vector.Length) return Operand.Of(ErrorValue.Value);
        var outcome = Search(call, vector, modesAt: 4);
        if (outcome.Failure is { } failure) return failure;
        if (outcome.Found is not { } index) return call.Has(3) ? call.Operand(3) : Operand.Of(ErrorValue.NA);
        if (across == 1)
        {
            var item = Vector.Of(returnArray)!.Value.ItemAt(index);
            return returnArray.KeptBlank && item is { Kind: OperandKind.Scalar, Scalar: null } ? call.Evaluator.Refuse() : item;
        }
        if (returnArray.Kind == OperandKind.Area)
        {
            var area = returnArray.Area;
            return returnArray.SameSheet(vector.Vertical
                ? new Area(area.Row1 + index, area.Column1, area.Row1 + index, area.Column2)
                : new Area(area.Row1, area.Column1 + index, area.Row2, area.Column1 + index));
        }
        var array = returnArray.Array!;
        var slice = vector.Vertical ? Slice(array, index, index, 0, array.Columns - 1) : Slice(array, 0, array.Rows - 1, index, index);
        return returnArray.KeptBlank && slice.All().Any(v => v is null) ? call.Evaluator.Refuse() : Operand.Of(slice);
    }

    /// <summary>
    /// An argument that takes an array, where a computation gave one Value that is not an Error
    /// Value: that Value as an array of one, as Excel's array of one row. A blank argument, a
    /// Reference or a column stays as it is.
    /// </summary>
    private static Operand ArrayOrValue(Operand operand) =>
        operand.Kind == OperandKind.Scalar && operand.Scalar is { IsError: false } value ? Operand.AsArray(value) : operand;

    /// <summary>What a search answered: the position found, or none; or the Error Value an argument was.</summary>
    private readonly record struct SearchOutcome(int? Found, Operand? Failure);

    /// <summary>
    /// XLOOKUP's and XMATCH's search of <paramref name="vector"/> for argument 0, with
    /// <c>match_mode</c> and <c>search_mode</c> at <paramref name="modesAt"/> and the one after. A mode
    /// outside Excel's list is Excel's own <c>#VALUE!</c>, not a refusal: observed for XLOOKUP's
    /// <c>search_mode</c> 3 (XLOOKUP-058), and for every other mode outside the lists, XMATCH's among them,
    /// by generalisation from it (2026-10-13). So is the regular expression mode under a binary search
    /// (XLOOKUP-104, observed). Refused
    /// (<see cref="Evaluator.Refuse"/>: <c>#VALUE!</c>, the Formula's): a binary search over data that is
    /// not sorted as the mode says (<see cref="TryBinarySearch"/>), and a regular expression
    /// <see cref="PortableRegex"/> does not take, or a text it would read otherwise than PCRE2. The engine
    /// cannot tell a pattern PCRE2 rejects from one it reads otherwise, so it refuses both, also where Excel
    /// was seen to give <c>#VALUE!</c> (XLOOKUP-103, 157).
    /// </summary>
    private static SearchOutcome Search(FunctionCall call, Vector vector, int modesAt)
    {
        var evaluator = call.Evaluator;
        var lookupOperand = call.Operand(0);
        if (IsArray(lookupOperand)) return new SearchOutcome(null, Unlifted(call));
        var lookup = evaluator.ScalarOf(lookupOperand);
        if (lookup is { IsError: true } lookupError) return new SearchOutcome(null, Operand.Of(lookupError));

        var matchMode = 0;
        if (call.Has(modesAt))
        {
            if (!TryNumber(call, modesAt, out var mode, out var modeFailure)) return new SearchOutcome(null, modeFailure);
            matchMode = (int)Math.Truncate(mode);
            if (matchMode is not (0 or -1 or 1 or 2 or 3)) return new SearchOutcome(null, Operand.Of(ErrorValue.Value));
        }
        var searchMode = 1;
        if (call.Has(modesAt + 1))
        {
            if (!TryNumber(call, modesAt + 1, out var mode, out var modeFailure)) return new SearchOutcome(null, modeFailure);
            searchMode = (int)Math.Truncate(mode);
            if (searchMode is not (1 or -1 or 2 or -2)) return new SearchOutcome(null, Operand.Of(ErrorValue.Value));
        }

        int? found = null;
        if (searchMode is 2 or -2)
        {
            if (matchMode == 3) return new SearchOutcome(null, Operand.Of(ErrorValue.Value));
            if (!TryBinarySearch(vector, evaluator, lookup, matchMode, ascending: searchMode == 2, out found)) return new SearchOutcome(null, evaluator.Refuse());
        }
        else if (lookup is { } wanted)
        {
            var candidates = vector.Candidates(evaluator);
            if (searchMode == -1) candidates = candidates.Reverse();
            if (matchMode == 3)
            {
                // Numbers and booleans are matched by their text; Error Values match nothing.
                var texts = candidates.Where(c => !c.Value.IsError).Select(c => (c.Index, evaluator.ToText(c.Value)));
                if (!PortableRegex.TryFirstMatch(evaluator.ToText(wanted), texts, out found)) return new SearchOutcome(null, evaluator.Refuse());
            }
            else
            {
                found = matchMode switch
                {
                    0 => FirstExact(candidates, wanted),
                    2 => FirstWildcard(candidates, wanted),
                    _ => Nearest(candidates, wanted, matchMode),
                };
            }
        }
        else if (matchMode == 0)
        {
            // A blank lookup value matches a blank cell, as Excel was observed to (XLOOKUP-067).
            found = vector.FirstBlank(evaluator, fromEnd: searchMode == -1);
        }
        return new SearchOutcome(found, null);
    }

    /// <summary>
    /// XLOOKUP's binary search (<c>search_mode</c> 2 and −2), admitted only over a lookup array that
    /// is sorted as the mode says, ascending for 2 and descending for −2 (ADR-0047).
    /// <see langword="false"/> is a refusal (<see cref="Evaluator.Refuse"/>): the array is not sorted as the mode
    /// says; it holds blanks, Error Values, or values of more than one kind (Excel's ordering across
    /// kinds is not pinned here, so mixed kinds count as unsorted); the lookup value is blank or of
    /// another kind; text holds anything but ASCII letters, digits and spaces (Excel's collation of
    /// other characters is not pinned here); or the match mode is the wildcard one. The regular
    /// expression one never comes here: Excel's answer to it is <c>#VALUE!</c> (XLOOKUP-104; <see cref="Search"/>).
    /// </summary>
    /// <remarks>
    /// Where the matching key appears more than once, the one returned is the one Excel was observed
    /// to return (verification/2026-09-27-windows-excel, Part A item 9; ADR-0047). A key equal to the
    /// lookup value is the first of its run ascending and the last descending. A nearest key that is
    /// not equal is the one of its run closest to where the lookup value would sit: ascending, the
    /// last of the next smaller and the first of the next larger; descending, the first of the next
    /// smaller and the last of the next larger. Layouts longer than the eight observed are corpus
    /// cases still to be asked.
    /// </remarks>
    /// <param name="vector">The lookup array.</param>
    /// <param name="evaluator">What reads its cells.</param>
    /// <param name="lookup">The lookup value; blank as <see langword="null"/>.</param>
    /// <param name="matchMode">XLOOKUP's <c>match_mode</c>: 0, −1, 1, 2 or 3.</param>
    /// <param name="ascending">Whether the mode is 2 (ascending) rather than −2 (descending).</param>
    /// <param name="found">The position matched, or <see langword="null"/> when nothing matches.</param>
    private static bool TryBinarySearch(Vector vector, Evaluator evaluator, Value? lookup, int matchMode, bool ascending, out int? found)
    {
        found = null;
        if (matchMode is 2 or 3 || lookup is not { } wanted || wanted.IsError || !Orderable(wanted)) return false;
        var candidates = vector.Candidates(evaluator).ToList();
        if (candidates.Count != vector.Length) return false;
        foreach (var (_, value) in candidates)
        {
            if (value.Kind != wanted.Kind || !Orderable(value)) return false;
        }
        for (var i = 1; i < candidates.Count; i++)
        {
            var order = Evaluator.Compare(candidates[i - 1].Value, candidates[i].Value);
            if (ascending ? order > 0 : order < 0) return false;
        }

        // The value that matches: the wanted one, or failing that the nearest smaller (−1) or larger (1).
        Value? match = null;
        foreach (var (_, value) in candidates)
        {
            var order = Evaluator.Compare(value, wanted);
            if (order == 0)
            {
                match = value;
                break;
            }
            if (matchMode == -1 && order < 0 && (match is null || Evaluator.Compare(value, match) > 0)) match = value;
            if (matchMode == 1 && order > 0 && (match is null || Evaluator.Compare(value, match) < 0)) match = value;
        }
        if (match is not { } matched || (matchMode == 0 && Evaluator.Compare(matched, wanted) != 0)) return true;

        // Of a run of equal keys, the one Excel was observed to return (Part A item 9): an equal key
        // is the first ascending and the last descending; a nearest one is the end of its run
        // nearer the lookup value.
        var first = Evaluator.Compare(matched, wanted) == 0
            ? ascending
            : matchMode == 1 ? ascending : !ascending;
        foreach (var (i, value) in candidates)
        {
            if (Evaluator.Compare(value, matched) != 0) continue;
            found = i;
            if (first) break;
        }
        return true;

        static bool Orderable(Value value) =>
            value.Kind is ValueKind.Number or ValueKind.Boolean
            || (value.Kind == ValueKind.Text && value.Text.All(c => char.IsAsciiLetterOrDigit(c) || c == ' '));
    }

    /// <summary>A range of one row or one column, as XLOOKUP reads it: rectangle of cells or a Linked Table's column.</summary>
    private readonly record struct Vector(Operand Source, bool Vertical, int Length)
    {
        public static Vector? Of(Operand range)
        {
            if (range.Kind == OperandKind.Column) return new Vector(range, true, range.Column!.Count);
            if (range.Kind == OperandKind.Array)
            {
                var array = range.Array!;
                if (array.Columns == 1) return new Vector(range, true, array.Rows);
                if (array.Rows == 1) return new Vector(range, false, array.Columns);
                return null;
            }
            var area = range.Area;
            if (area.Columns == 1) return new Vector(range, true, area.Rows);
            if (area.Rows == 1) return new Vector(range, false, area.Columns);
            return null;
        }

        /// <summary>The Values that are not blank, with their positions along the vector, in order.</summary>
        public IEnumerable<(int Index, Value Value)> Candidates(Evaluator evaluator)
        {
            if (Source.Kind == OperandKind.Column)
            {
                var column = Source.Column!;
                return Enumerable.Range(0, column.Count).Where(i => column[i] is not null).Select(i => (i, column[i]!.Value));
            }
            if (Source.Kind == OperandKind.Array)
            {
                var array = Source.Array!;
                var down = Vertical;
                return Enumerable.Range(0, Length)
                    .Select(i => (Index: i, Value: down ? array[i, 0] : array[0, i]))
                    .Where(c => c.Value is not null)
                    .Select(c => (c.Index, c.Value!.Value));
            }
            var area = Source.Area;
            var vertical = Vertical;
            var cells = Source.Cells!;
            return cells.NonBlankIn(area).Select(a => (vertical ? a.Row - area.Row1 : a.Column - area.Column1, cells.Read(a)!.Value));
        }

        /// <summary>The first blank position in search order, from the end when <paramref name="fromEnd"/>; <see langword="null"/> when none is blank.</summary>
        public int? FirstBlank(Evaluator evaluator, bool fromEnd)
        {
            var filled = new HashSet<int>(Candidates(evaluator).Select(c => c.Index));
            if (filled.Count == Length) return null;
            for (var k = 0; k < Length; k++)
            {
                var index = fromEnd ? Length - 1 - k : k;
                if (!filled.Contains(index)) return index;
            }
            return null;
        }

        /// <summary>The item at a position: a cell, read as a Reference, or a Linked Table's Value.</summary>
        public Operand ItemAt(int index)
        {
            if (Source.Kind == OperandKind.Column) return Source.Column![index] is { } value ? Operand.Of(value) : Operand.Blank;
            if (Source.Kind == OperandKind.Array) return At(Source.Array!, index) is { } item ? Operand.Of(item) : Operand.Blank;
            var area = Source.Area;
            var row = Vertical ? area.Row1 + index : area.Row1;
            var column = Vertical ? area.Column1 : area.Column1 + index;
            return Source.SameSheet(new Area(row, column, row, column));
        }

        private Value? At(ValueArray array, int index) => Vertical ? array[index, 0] : array[0, index];
    }

    private static bool SameKindEqual(Value candidate, Value wanted) =>
        candidate.Kind == wanted.Kind && candidate.Kind != ValueKind.Error && Evaluator.Compare(candidate, wanted) == 0;

    private static int? FirstExact(IEnumerable<(int Index, Value Value)> candidates, Value wanted)
    {
        foreach (var (index, value) in candidates)
        {
            if (SameKindEqual(value, wanted)) return index;
        }
        return null;
    }

    private static int? FirstWildcard(IEnumerable<(int Index, Value Value)> candidates, Value wanted)
    {
        if (wanted.Kind != ValueKind.Text) return FirstExact(candidates, wanted);
        var pattern = wanted.Text;
        foreach (var (index, value) in candidates)
        {
            if (value.Kind == ValueKind.Text && Wildcard.Matches(pattern, value.Text)) return index;
        }
        return null;
    }

    /// <summary>
    /// An exact match first; otherwise the nearest smaller (mode −1) or larger (mode 1) value, the
    /// first such in search order. Values of another kind take part in Excel's order across kinds —
    /// numbers before text, text before booleans — so over 10, x, 30, y the next smaller value
    /// than "m" is 30, as Excel was observed to answer (XLOOKUP-071). Error Values take no part.
    /// </summary>
    private static int? Nearest(IEnumerable<(int Index, Value Value)> candidates, Value wanted, int mode)
    {
        int? best = null;
        Value bestValue = default;
        foreach (var (index, value) in candidates)
        {
            if (value.Kind == ValueKind.Error) continue;
            var order = Evaluator.Compare(value, wanted);
            if (order == 0) return index;
            if (mode == -1 ? order > 0 : order < 0) continue;
            if (best is null || (mode == -1 ? Evaluator.Compare(value, bestValue) > 0 : Evaluator.Compare(value, bestValue) < 0))
            {
                best = index;
                bestValue = value;
            }
        }
        return best;
    }
}

/// <summary>Excel's wildcards: <c>*</c> any run, <c>?</c> one character, <c>~</c> escapes the next; without regard to case.</summary>
internal static class Wildcard
{
    public static bool Matches(string pattern, string text) => Match(pattern, 0, text, 0);

    private static bool Match(string pattern, int p, string text, int t)
    {
        while (p < pattern.Length)
        {
            var c = pattern[p];
            if (c == '*')
            {
                while (p < pattern.Length && pattern[p] == '*') p++;
                if (p == pattern.Length) return true;
                for (var start = t; start <= text.Length; start++)
                {
                    if (Match(pattern, p, text, start)) return true;
                }
                return false;
            }
            if (t >= text.Length) return false;
            if (c == '?')
            {
                p++;
                t++;
                continue;
            }
            if (c == '~' && p + 1 < pattern.Length && pattern[p + 1] is '*' or '?' or '~')
            {
                c = pattern[p + 1];
                p++;
            }
            if (char.ToUpperInvariant(c) != char.ToUpperInvariant(text[t])) return false;
            p++;
            t++;
        }
        return t == text.Length;
    }
}
