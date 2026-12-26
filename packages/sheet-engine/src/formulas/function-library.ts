// The declared set of functions (ADR-0047; C#'s FunctionLibrary.cs and the declarations of Functions.cs): ADR-0047's
// first list, and the functions admitted after it (docs/specs/exsheet-functions/spec.md). Each function is
// written to Microsoft's documented behaviour for it: how it treats blanks, text, booleans and Error Values typed
// as arguments and found inside ranges, and its rounding. Where ExSheet cannot give Excel's answer — a result
// that would spill an array, XLOOKUP's binary search over data it cannot show to be sorted — it gives an Error
// Value instead of another answer. A name outside the set is `#NAME?`.
import { compareOrdinal, ignoreCaseKey } from '../dotnet';
import { type FunctionCall, FunctionDefinition, type ThreeDArgument } from './function-definition';
import type { Operand } from './operand';
import * as arrays from './functions/arrays';
import * as calendar from './functions/calendar';
import * as characters from './functions/characters';
import * as core from './functions/core';
import * as criteria from './functions/criteria';
import * as database from './functions/database';
import * as dates from './functions/dates';
import * as depreciation from './functions/depreciation';
import * as distributions from './functions/distributions';
import * as financial from './functions/financial';
import * as grouping from './functions/grouping';
import * as information from './functions/information';
import * as lambdas from './functions/lambdas';
import * as loans from './functions/loans';
import * as logic from './functions/logic';
import * as lookup from './functions/lookup';
import * as math from './functions/math';
import * as matrices from './functions/matrices';
import * as regression from './functions/regression';
import * as reshaping from './functions/reshaping';
import * as securities from './functions/securities';
import * as splitting from './functions/splitting';
import * as statistics from './functions/statistics';
import * as subtotal from './functions/subtotal';
import * as text from './functions/text';
import * as trigonometry from './functions/trigonometry';
import * as wholeNumbers from './functions/whole-numbers';

/** The most arguments an open-ended function takes: Excel's limit. */
const open = 255;

// threeD: what a 3D Reference given as each argument is to the function, as Excel answered for every
// function ExSheet declares (ADR-0331 §7; verification/2026-10-24-windows-workbook-12). One left out
// reads it as one Value at every argument: #REF!.
const across = (): ThreeDArgument => 'range';

const acrossFirst = (index: number): ThreeDArgument => index === 0 ? 'range' : 'value';

const acrossSecond = (index: number): ThreeDArgument => index === 1 ? 'range' : 'value';

// TEXTJOIN reads its delimiters across a span, and its texts; ignore_empty is one Value.
const acrossTexts = (index: number): ThreeDArgument => index === 1 ? 'value' : 'textRange';

// IF's and CHOOSE's values, and IFERROR's and IFNA's fallback.
const handedOnAfterFirst = (index: number): ThreeDArgument => index === 0 ? 'value' : 'handOn';

const ifsValues = (index: number): ThreeDArgument => index % 2 === 1 ? 'valueError' : 'value';

// SWITCH's results stand after each value, and its default last, after the expression and its pairs.
const switchResults = (index: number, count: number): ThreeDArgument =>
    (index >= 2 && index % 2 === 0) || (count % 2 === 0 && index === count - 1) ? 'valueError' : 'value';

const oneSheetFirst = (index: number): ThreeDArgument => index === 0 ? 'oneSheet' : 'value';

const oneSheetSecond = (index: number): ThreeDArgument => index === 1 ? 'oneSheet' : 'value';

const oneSheetFirstTwo = (index: number): ThreeDArgument => index <= 1 ? 'oneSheet' : 'value';

// SUMIF's and AVERAGEIF's range and result range; their criterion is one Value.
const oneSheetCriteria = (index: number): ThreeDArgument => index !== 1 ? 'oneSheet' : 'value';

// SUMIFS and its partners: the result range, then each criteria range before its criterion.
const oneSheetResultAndCriteria = (index: number): ThreeDArgument => index === 0 || index % 2 === 1 ? 'oneSheet' : 'value';

const oneSheetCountCriteria = (index: number): ThreeDArgument => index % 2 === 0 ? 'oneSheet' : 'value';

// VLOOKUP's and HLOOKUP's table and the index after it.
const oneSheetTable = (index: number): ThreeDArgument => index === 1 || index === 2 ? 'oneSheet' : 'value';

// MATCH's array, and its match_type, which is #VALUE! where XMATCH's modes are #REF!.
const matchArguments = (index: number): ThreeDArgument => index === 1 ? 'oneSheet' : index === 2 ? 'valueError' : 'value';

// XLOOKUP's arrays, and its if_not_found, #VALUE! only where it is read.
const xLookupArguments = (index: number): ThreeDArgument => index === 1 || index === 2 ? 'oneSheet' : index === 3 ? 'valueError' : 'value';

const oneSheetAfterFirst = (index: number): ThreeDArgument => index >= 1 ? 'oneSheet' : 'value';

const oneSheetAfterSecond = (index: number): ThreeDArgument => index >= 2 ? 'oneSheet' : 'value';

const valueErrorEverywhere = (): ThreeDArgument => 'valueError';

/** Excel has not been asked what a 3D Reference is to it: the Formula is refused (ADR-0840 §4). */
const unasked = (): ThreeDArgument => 'unasked';

/** ROUNDUP: away from zero. */
function roundUp(call: FunctionCall): Operand {
    return core.roundBy(call, 'awayFromZero');
}

/** ROUNDDOWN: toward zero. */
function roundDown(call: FunctionCall): Operand {
    return core.roundBy(call, 'towardZero');
}

/**
 * The declarations, made when first asked for: the function modules import the evaluator, which imports the
 * parser, which reads this table, so building it as the module loads would read a module not yet evaluated.
 */
function declare(): FunctionDefinition[] {
    return [
        new FunctionDefinition('SUM', 1, open, 'number1, [number2], ...', 'Adds its arguments.', core.sum, { threeD: across }),
        new FunctionDefinition('AVERAGE', 1, open, 'number1, [number2], ...', 'Returns the average (arithmetic mean) of its arguments.', core.average, { threeD: across }),
        new FunctionDefinition('MIN', 1, open, 'number1, [number2], ...', 'Returns the smallest number in a set of values.', core.min, { threeD: across }),
        new FunctionDefinition('MAX', 1, open, 'number1, [number2], ...', 'Returns the largest number in a set of values.', core.max, { threeD: across }),
        new FunctionDefinition('COUNT', 1, open, 'value1, [value2], ...', 'Counts how many numbers are in the list of arguments.', core.count, { threeD: across }),
        new FunctionDefinition('COUNTA', 1, open, 'value1, [value2], ...', 'Counts how many values are in the list of arguments.', core.countA, { threeD: across }),
        new FunctionDefinition('SUMIF', 2, 3, 'range, criteria, [sum_range]', 'Adds numbers whose corresponding cells meet a condition.', criteria.sumIf, { threeD: oneSheetCriteria }),
        new FunctionDefinition('SUMIFS', 3, open, 'sum_range, criteria_range1, criteria1, ...', 'Adds numbers whose corresponding cells meet every condition.', criteria.sumIfs, { threeD: oneSheetResultAndCriteria, inPairs: true, pairOffset: 1 }),
        new FunctionDefinition('COUNTIF', 2, 2, 'range, criteria', 'Counts cells that meet a condition.', criteria.countIf, { threeD: oneSheetFirst }),
        new FunctionDefinition('COUNTIFS', 2, 254, 'criteria_range1, criteria1, ...', 'Counts cells that meet every condition.', criteria.countIfs, { threeD: oneSheetCountCriteria, inPairs: true }),
        new FunctionDefinition('AVERAGEIF', 2, 3, 'range, criteria, [average_range]', 'Averages numbers whose corresponding cells meet a condition.', criteria.averageIf, { threeD: oneSheetCriteria }),
        new FunctionDefinition('AVERAGEIFS', 3, open, 'average_range, criteria_range1, criteria1, ...', 'Averages numbers whose corresponding cells meet every condition.', criteria.averageIfs, { threeD: oneSheetResultAndCriteria, inPairs: true, pairOffset: 1 }),
        new FunctionDefinition('MAXIFS', 3, open, 'max_range, criteria_range1, criteria1, ...', 'Returns the greatest number whose corresponding cells meet every condition.', criteria.maxIfs, { threeD: oneSheetResultAndCriteria, inPairs: true, pairOffset: 1 }),
        new FunctionDefinition('MINIFS', 3, open, 'min_range, criteria_range1, criteria1, ...', 'Returns the least number whose corresponding cells meet every condition.', criteria.minIfs, { threeD: oneSheetResultAndCriteria, inPairs: true, pairOffset: 1 }),
        new FunctionDefinition('COUNTBLANK', 1, 1, 'range', 'Counts blank cells and cells whose formulas return empty text.', criteria.countBlank, { threeD: oneSheetFirst }),
        new FunctionDefinition('IF', 2, 3, 'logical_test, value_if_true, [value_if_false]', 'Returns one value if a condition is TRUE and another if it is FALSE.', core.ifFunction, { threeD: handedOnAfterFirst, returnsReference: true }),
        new FunctionDefinition('ROUND', 2, 2, 'number, num_digits', 'Rounds a number to a specified number of digits, half away from zero.', core.round),
        new FunctionDefinition('IFERROR', 2, 2, 'value, value_if_error', 'Returns value_if_error if value is an Error Value, and value otherwise. #GETTING_DATA is not an error to it.', core.ifError, { threeD: handedOnAfterFirst }),
        new FunctionDefinition('ISERROR', 1, 1, 'value', 'Returns TRUE if value is an Error Value. #GETTING_DATA is not an error to it.', core.isError),
        new FunctionDefinition('AND', 1, open, 'logical1, [logical2], ...', 'Returns TRUE if all of its arguments are TRUE.', logic.and, { threeD: across }),
        new FunctionDefinition('OR', 1, open, 'logical1, [logical2], ...', 'Returns TRUE if any argument is TRUE.', logic.or, { threeD: across }),
        new FunctionDefinition('NOT', 1, 1, 'logical', 'Reverses the logic of its argument.', logic.not),
        new FunctionDefinition('IFNA', 2, 2, 'value, value_if_na', 'Returns value_if_na if value is #N/A, and value otherwise.', logic.ifNa, { threeD: handedOnAfterFirst }),
        new FunctionDefinition('ISBLANK', 1, 1, 'value', 'Returns TRUE if value refers to an empty cell.', logic.isBlank),
        new FunctionDefinition('ISNUMBER', 1, 1, 'value', 'Returns TRUE if value is a number.', logic.isNumber),
        new FunctionDefinition('ROUNDUP', 2, 2, 'number, num_digits', 'Rounds a number up, away from zero.', roundUp),
        new FunctionDefinition('ROUNDDOWN', 2, 2, 'number, num_digits', 'Rounds a number down, toward zero.', roundDown),
        new FunctionDefinition('ABS', 1, 1, 'number', 'Returns the absolute value of a number.', math.abs),
        new FunctionDefinition('INT', 1, 1, 'number', 'Rounds a number down to the nearest integer.', math.int),
        new FunctionDefinition('CEILING.MATH', 1, 3, 'number, [significance], [mode]', 'Rounds a number up to a multiple of significance.', math.ceilingMath),
        new FunctionDefinition('FLOOR.MATH', 1, 3, 'number, [significance], [mode]', 'Rounds a number down to a multiple of significance.', math.floorMath),
        new FunctionDefinition('MROUND', 2, 2, 'number, multiple', 'Rounds a number to a whole-number multiple; fractional multiples are refused.', math.mRound, { threeD: valueErrorEverywhere }),
        new FunctionDefinition('YEARFRAC', 2, 3, 'start_date, end_date, [basis]',
            'Returns the year fraction represented by the whole days between two dates.',
            dates.yearFrac, {
            threeD: valueErrorEverywhere,
            values: {
                2: [
                    { value: '0', text: '0 - US (NASD) 30/360' },
                    { value: '1', text: '1 - Actual/actual' },
                    { value: '2', text: '2 - Actual/360' },
                    { value: '3', text: '3 - Actual/365' },
                    { value: '4', text: '4 - European 30/360' },
                ],
            },
        }),
        new FunctionDefinition('DATEDIF', 3, 3, 'start_date, end_date, unit', 'Returns the difference between two dates in whole years, months or days.', dates.dateDif),
        new FunctionDefinition('MOD', 2, 2, 'number, divisor', 'Returns the remainder from division, with the sign of the divisor.', math.mod),
        new FunctionDefinition('DATE', 3, 3, 'year, month, day', 'Returns the serial number of a particular date.', dates.dateFunction),
        new FunctionDefinition('TODAY', 0, 0, '', 'Returns the serial number of today\'s date: the Sheet Day.', dates.today),
        new FunctionDefinition('YEAR', 1, 1, 'serial_number', 'Converts a serial number to a year.', dates.yearFunction),
        new FunctionDefinition('MONTH', 1, 1, 'serial_number', 'Converts a serial number to a month.', dates.monthFunction),
        new FunctionDefinition('DAY', 1, 1, 'serial_number', 'Converts a serial number to a day of the month.', dates.dayFunction),
        new FunctionDefinition('EOMONTH', 2, 2, 'start_date, months', 'Returns the serial number of the last day of the month before or after a specified number of months.', dates.eoMonth, { threeD: valueErrorEverywhere }),
        new FunctionDefinition('EDATE', 2, 2, 'start_date, months', 'Returns the serial number of the date that is the indicated number of months before or after the start date.', dates.eDate, { threeD: valueErrorEverywhere }),
        new FunctionDefinition('LEFT', 1, 2, 'text, [num_chars]', 'Returns the leftmost characters from a text value.', text.left),
        new FunctionDefinition('RIGHT', 1, 2, 'text, [num_chars]', 'Returns the rightmost characters from a text value.', text.right),
        new FunctionDefinition('MID', 3, 3, 'text, start_num, num_chars', 'Returns a specific number of characters from a text string, starting at the position you specify.', text.mid),
        new FunctionDefinition('LEN', 1, 1, 'text', 'Returns the number of characters in a text string.', text.len),
        new FunctionDefinition('TRIM', 1, 1, 'text', 'Removes spaces from text, leaving single spaces between words.', text.trim),
        new FunctionDefinition('TEXT', 2, 2, 'value, format_text', 'Formats a number and converts it to text.', text.formatAsText),
        new FunctionDefinition('CONCAT', 1, 253, 'text1, [text2], ...', 'Combines the text from multiple ranges and strings.', text.concat, { threeD: () => 'textRange' }),
        new FunctionDefinition('VLOOKUP', 3, 4, 'lookup_value, table_array, col_index_num, [range_lookup]',
            'Searches the first column of a table and returns the value in the specified column of the matching row.',
            lookup.vLookup, {
            threeD: oneSheetTable,
            values: {
                3: [
                    { value: 'TRUE', text: 'TRUE - Approximate match' },
                    { value: 'FALSE', text: 'FALSE - Exact match' },
                ],
            },
        }),
        new FunctionDefinition('HLOOKUP', 3, 4, 'lookup_value, table_array, row_index_num, [range_lookup]',
            'Searches the first row of a table and returns the value in the specified row of the matching column.',
            lookup.hLookup, {
            threeD: oneSheetTable,
            values: {
                3: [
                    { value: 'TRUE', text: 'TRUE - Approximate match' },
                    { value: 'FALSE', text: 'FALSE - Exact match' },
                ],
            },
        }),
        new FunctionDefinition('MATCH', 2, 3, 'lookup_value, lookup_array, [match_type]',
            'Returns the relative position of an item in an array or range of cells.',
            lookup.matchFunction, {
            threeD: matchArguments,
            values: {
                2: [
                    { value: '1', text: '1 - Less than' },
                    { value: '0', text: '0 - Exact match' },
                    { value: '-1', text: '-1 - Greater than' },
                ],
            },
        }),
        new FunctionDefinition('INDEX', 2, 3, 'array, row_num, [column_num]', 'Returns the value of the cell at the intersection of a row and a column of a range.', lookup.indexFunction, { threeD: oneSheetFirst, returnsReference: true }),
        new FunctionDefinition('PRODUCT', 1, open, 'number1, [number2], ...', 'Multiplies its arguments.', math.product, { threeD: across }),
        new FunctionDefinition('MEDIAN', 1, open, 'number1, [number2], ...', 'Returns the median of the given numbers.', math.median, { threeD: across }),
        new FunctionDefinition('LARGE', 2, 2, 'array, k', 'Returns the k-th largest value in a data set.', math.large, { threeD: acrossFirst }),
        new FunctionDefinition('SMALL', 2, 2, 'array, k', 'Returns the k-th smallest value in a data set.', math.small, { threeD: acrossFirst }),
        new FunctionDefinition('ISTEXT', 1, 1, 'value', 'Returns TRUE if value is text.', logic.isText),
        new FunctionDefinition('ISNA', 1, 1, 'value', 'Returns TRUE if value is the #N/A error value.', logic.isNa),
        new FunctionDefinition('IFS', 2, 254, 'logical_test1, value_if_true1, ...', 'Checks whether one or more conditions are met, and returns a value that corresponds to the first TRUE condition.', logic.ifs, { threeD: ifsValues, inPairs: true, returnsReference: true }),
        new FunctionDefinition('SWITCH', 3, 254, 'expression, value1, result1, [default_or_value2], [result2], ...', 'Evaluates an expression against a list of values, and returns the result corresponding to the first matching value.', logic.switchFunction, { threeD: switchResults, returnsReference: true }),
        new FunctionDefinition('NA', 0, 0, '', 'Returns the error value #N/A.', logic.na),
        new FunctionDefinition('ERROR.TYPE', 1, 1, 'error_val', 'Returns a number corresponding to an error type.', logic.errorType),
        new FunctionDefinition('XMATCH', 2, 4, 'lookup_value, lookup_array, [match_mode], [search_mode]', 'Returns the relative position of an item in an array or range of cells.', lookup.xMatch, { threeD: oneSheetSecond }),
        new FunctionDefinition('CHOOSE', 2, open, 'index_num, value1, [value2], ...', 'Chooses a value from a list of values.', lookup.choose, { threeD: handedOnAfterFirst, returnsReference: true }),
        new FunctionDefinition('ROW', 0, 1, '[reference]', 'Returns the row number of a reference.', lookup.rowFunction, { threeD: oneSheetFirst }),
        new FunctionDefinition('COLUMN', 0, 1, '[reference]', 'Returns the column number of a reference.', lookup.columnFunction, { threeD: oneSheetFirst }),
        new FunctionDefinition('TRUNC', 1, 2, 'number, [num_digits]', 'Truncates a number to an integer, or to num_digits.', math.trunc),
        new FunctionDefinition('POWER', 2, 2, 'number, power', 'Returns the result of a number raised to a power.', math.power),
        new FunctionDefinition('SQRT', 1, 1, 'number', 'Returns a positive square root.', math.sqrt),
        new FunctionDefinition('WEEKDAY', 1, 2, 'serial_number, [return_type]', 'Converts a serial number to a day of the week.', dates.weekday),
        new FunctionDefinition('DAYS', 2, 2, 'end_date, start_date', 'Returns the number of days between two dates.', dates.daysFunction),
        new FunctionDefinition('NETWORKDAYS', 2, 3, 'start_date, end_date, [holidays]', 'Returns the number of whole workdays between two dates.', dates.networkDays, { threeD: valueErrorEverywhere }),
        new FunctionDefinition('WORKDAY', 2, 3, 'start_date, days, [holidays]', 'Returns the serial number of the date before or after a specified number of workdays.', dates.workday, { threeD: valueErrorEverywhere }),
        new FunctionDefinition('TEXTJOIN', 3, 252, 'delimiter, ignore_empty, text1, [text2], ...', 'Combines the text from multiple ranges and strings, with a delimiter between each value.', text.textJoin, { threeD: acrossTexts }),
        new FunctionDefinition('CONCATENATE', 1, open, 'text1, [text2], ...', 'Joins several text items into one text item.', text.concatenate),
        new FunctionDefinition('SUBSTITUTE', 3, 4, 'text, old_text, new_text, [instance_num]', 'Substitutes new text for old text in a text string.', text.substitute),
        new FunctionDefinition('REPLACE', 4, 4, 'old_text, start_num, num_chars, new_text', 'Replaces characters within text.', text.replace),
        new FunctionDefinition('LOWER', 1, 1, 'text', 'Converts text to lowercase.', text.lower),
        new FunctionDefinition('PROPER', 1, 1, 'text', 'Capitalizes the first letter of each word.', text.proper),
        new FunctionDefinition('SEARCH', 2, 3, 'find_text, within_text, [start_num]', 'Finds one text value within another, ignoring case and accepting wildcards.', text.searchText),
        new FunctionDefinition('UPPER', 1, 1, 'text', 'Converts text to uppercase.', text.upper),
        new FunctionDefinition('FIND', 2, 3, 'find_text, within_text, [start_num]', 'Finds one text value within another, case-sensitive.', text.find),
        new FunctionDefinition('PMT', 3, 5, 'rate, nper, pv, [fv], [type]', 'Returns the periodic payment for an annuity.', financial.pmt),
        new FunctionDefinition('PV', 3, 5, 'rate, nper, pmt, [fv], [type]', 'Returns the present value of an investment.', financial.pv),
        new FunctionDefinition('FV', 3, 5, 'rate, nper, pmt, [pv], [type]', 'Returns the future value of an investment.', financial.fv),
        new FunctionDefinition('RANK.EQ', 2, 3, 'number, ref, [order]', 'Returns the rank of a number in a list of numbers.', math.rankEq, { threeD: acrossSecond, referenceOnly: { first: 1, last: 1 } }),
        new FunctionDefinition('STDEV.S', 1, open, 'number1, [number2], ...', 'Estimates standard deviation based on a sample.', math.stdevS, { threeD: across }),
        new FunctionDefinition('STDEV.P', 1, open, 'number1, [number2], ...', 'Calculates standard deviation based on the entire population.', math.stdevP, { threeD: across }),
        new FunctionDefinition('VAR.S', 1, open, 'number1, [number2], ...', 'Estimates variance based on a sample.', math.varS, { threeD: across }),
        new FunctionDefinition('VAR.P', 1, open, 'number1, [number2], ...', 'Calculates variance based on the entire population.', math.varP, { threeD: across }),
        new FunctionDefinition('XOR', 1, open, 'logical1, [logical2], ...', 'Returns TRUE if an odd number of its arguments are TRUE.', logic.xor, { threeD: across }),
        new FunctionDefinition('SUBTOTAL', 2, open, 'function_num, ref1, [ref2], ...',
            'Returns a subtotal in a list or database.',
            subtotal.subtotal, {
            threeD: oneSheetAfterFirst,
            referenceOnly: { first: 1, last: open - 1 },
            values: {
                0: [
                    { value: '1', text: '1 - AVERAGE' },
                    { value: '2', text: '2 - COUNT' },
                    { value: '3', text: '3 - COUNTA' },
                    { value: '4', text: '4 - MAX' },
                    { value: '5', text: '5 - MIN' },
                    { value: '6', text: '6 - PRODUCT' },
                    { value: '7', text: '7 - STDEV.S' },
                    { value: '8', text: '8 - STDEV.P' },
                    { value: '9', text: '9 - SUM' },
                    { value: '10', text: '10 - VAR.S' },
                    { value: '11', text: '11 - VAR.P' },
                    { value: '101', text: '101 - AVERAGE' },
                    { value: '102', text: '102 - COUNT' },
                    { value: '103', text: '103 - COUNTA' },
                    { value: '104', text: '104 - MAX' },
                    { value: '105', text: '105 - MIN' },
                    { value: '106', text: '106 - PRODUCT' },
                    { value: '107', text: '107 - STDEV.S' },
                    { value: '108', text: '108 - STDEV.P' },
                    { value: '109', text: '109 - SUM' },
                    { value: '110', text: '110 - VAR.S' },
                    { value: '111', text: '111 - VAR.P' },
                ],
            },
        }),
        new FunctionDefinition('AGGREGATE', 3, open, 'function_num, options, ref1, [ref2], ...',
            'Returns an aggregate in a list or database.',
            subtotal.aggregate, {
            threeD: oneSheetAfterSecond,
            referenceOnly: { first: 4, last: open - 1 },
            values: {
                0: [
                    { value: '1', text: '1 - AVERAGE' },
                    { value: '2', text: '2 - COUNT' },
                    { value: '3', text: '3 - COUNTA' },
                    { value: '4', text: '4 - MAX' },
                    { value: '5', text: '5 - MIN' },
                    { value: '6', text: '6 - PRODUCT' },
                    { value: '7', text: '7 - STDEV.S' },
                    { value: '8', text: '8 - STDEV.P' },
                    { value: '9', text: '9 - SUM' },
                    { value: '10', text: '10 - VAR.S' },
                    { value: '11', text: '11 - VAR.P' },
                    { value: '12', text: '12 - MEDIAN' },
                    { value: '13', text: '13 - MODE.SNGL' },
                    { value: '14', text: '14 - LARGE' },
                    { value: '15', text: '15 - SMALL' },
                    { value: '16', text: '16 - PERCENTILE.INC' },
                    { value: '17', text: '17 - QUARTILE.INC' },
                    { value: '18', text: '18 - PERCENTILE.EXC' },
                    { value: '19', text: '19 - QUARTILE.EXC' },
                ],
                1: [
                    { value: '0', text: '0 - Ignore nested SUBTOTAL and AGGREGATE functions' },
                    { value: '1', text: '1 - Ignore hidden rows, nested SUBTOTAL and AGGREGATE functions' },
                    { value: '2', text: '2 - Ignore error values, nested SUBTOTAL and AGGREGATE functions' },
                    { value: '3', text: '3 - Ignore hidden rows, error values, nested SUBTOTAL and AGGREGATE functions' },
                    { value: '4', text: '4 - Ignore nothing' },
                    { value: '5', text: '5 - Ignore hidden rows' },
                    { value: '6', text: '6 - Ignore error values' },
                    { value: '7', text: '7 - Ignore hidden rows and error values' },
                ],
            },
        }),
        new FunctionDefinition('ROWS', 1, 1, 'array', 'Returns the number of rows in a reference.', lookup.rowsFunction, { threeD: oneSheetFirst }),
        new FunctionDefinition('COLUMNS', 1, 1, 'array', 'Returns the number of columns in a reference.', lookup.columnsFunction, { threeD: oneSheetFirst }),
        new FunctionDefinition('SIGN', 1, 1, 'number', 'Returns the sign of a number: 1, 0 or -1.', math.signFunction),
        new FunctionDefinition('EXP', 1, 1, 'number', 'Returns e raised to the power of a given number.', math.exp),
        new FunctionDefinition('LN', 1, 1, 'number', 'Returns the natural logarithm of a number.', math.ln),
        new FunctionDefinition('LOG10', 1, 1, 'number', 'Returns the base-10 logarithm of a number.', math.log10),
        new FunctionDefinition('PI', 0, 0, '', 'Returns the value of pi.', math.pi),
        new FunctionDefinition('TIME', 3, 3, 'hour, minute, second', 'Returns the serial number of a particular time.', dates.time),
        new FunctionDefinition('HOUR', 1, 1, 'serial_number', 'Converts a serial number to an hour.', dates.hourFunction),
        new FunctionDefinition('MINUTE', 1, 1, 'serial_number', 'Converts a serial number to a minute.', dates.minuteFunction),
        new FunctionDefinition('SECOND', 1, 1, 'serial_number', 'Converts a serial number to a second.', dates.secondFunction),
        new FunctionDefinition('REPT', 2, 2, 'text, number_times', 'Repeats text a given number of times.', text.rept),
        new FunctionDefinition('EXACT', 2, 2, 'text1, text2', 'Checks to see if two text values are identical, case-sensitive.', text.exact),
        new FunctionDefinition('NUMBERVALUE', 1, 3, 'text, [decimal_separator], [group_separator]', 'Converts text to a number with the separators given.', text.numberValue),
        new FunctionDefinition('XNPV', 3, 3, 'rate, values, dates', 'Returns the net present value for a schedule of cash flows that is not necessarily periodic.', financial.xNpv, { threeD: valueErrorEverywhere }),
        new FunctionDefinition('VALUE', 1, 1, 'text', 'Converts a text argument to a number, read under the Sheet\'s culture.', text.valueOf),
        new FunctionDefinition('NOW', 0, 0, '', 'Returns the serial number of the current date and time.', dates.now),
        new FunctionDefinition('RAND', 0, 0, '', 'Returns a random number from 0 up to 1, drawn from the Sheet Seed.', math.rand),
        new FunctionDefinition('RANDBETWEEN', 2, 2, 'bottom, top', 'Returns a random whole number between the numbers you specify, drawn from the Sheet Seed.', math.randBetween, { threeD: valueErrorEverywhere }),
        new FunctionDefinition('OFFSET', 3, 5, 'reference, rows, cols, [height], [width]', 'Returns a reference offset from a given reference.', lookup.offset, { threeD: oneSheetFirst, returnsReference: true }),
        new FunctionDefinition('INDIRECT', 1, 2, 'ref_text, [a1]', 'Returns a reference indicated by a text value.', lookup.indirect, { returnsReference: true }),
        new FunctionDefinition('FILTER', 2, 3, 'array, include, [if_empty]', 'Filters a range of data based on criteria you define.', arrays.filter, { threeD: oneSheetFirstTwo }),
        new FunctionDefinition('UNIQUE', 1, 3, 'array, [by_col], [exactly_once]', 'Returns a list of unique values in a list or range.', arrays.unique),
        new FunctionDefinition('SORT', 1, 4, 'array, [sort_index], [sort_order], [by_col]', 'Sorts the contents of a range or array.', arrays.sort),
        new FunctionDefinition('SORTBY', 2, open, 'array, by_array1, [sort_order1], ...', 'Sorts the contents of a range or array based on the values in a corresponding range or array.', arrays.sortBy),
        new FunctionDefinition('SEQUENCE', 1, 4, 'rows, [columns], [start], [step]', 'Generates a list of sequential numbers in an array.', arrays.sequence),
        new FunctionDefinition('TRANSPOSE', 1, 1, 'array', 'Returns the transpose of an array.', arrays.transpose),
        new FunctionDefinition('LET', 3, 253, 'name1, name_value1, calculation_or_name2, [name_value2, calculation_or_name3...]', 'Assigns names to calculation results, to be used inside the Formula.', logic.letFunction, { returnsReference: true }),
        new FunctionDefinition('SUMPRODUCT', 1, open, 'array1, [array2], ...', 'Returns the sum of the products of corresponding array components.', arrays.sumProduct),
        new FunctionDefinition('LOG', 1, 2, 'number, [base]', 'Returns the logarithm of a number to the base you specify.', trigonometry.log),
        new FunctionDefinition('SIN', 1, 1, 'number', 'Returns the sine of an angle.', trigonometry.sin),
        new FunctionDefinition('COS', 1, 1, 'number', 'Returns the cosine of an angle.', trigonometry.cos),
        new FunctionDefinition('TAN', 1, 1, 'number', 'Returns the tangent of an angle.', trigonometry.tan),
        new FunctionDefinition('COT', 1, 1, 'number', 'Returns the cotangent of an angle.', trigonometry.cot),
        new FunctionDefinition('CSC', 1, 1, 'number', 'Returns the cosecant of an angle.', trigonometry.csc),
        new FunctionDefinition('SEC', 1, 1, 'number', 'Returns the secant of an angle.', trigonometry.sec),
        new FunctionDefinition('ASIN', 1, 1, 'number', 'Returns the arcsine of a number.', trigonometry.asin),
        new FunctionDefinition('ACOS', 1, 1, 'number', 'Returns the arccosine of a number.', trigonometry.acos),
        new FunctionDefinition('ATAN', 1, 1, 'number', 'Returns the arctangent of a number.', trigonometry.atan),
        new FunctionDefinition('ATAN2', 2, 2, 'x_num, y_num', 'Returns the arctangent from x- and y-coordinates.', trigonometry.atan2),
        new FunctionDefinition('ACOT', 1, 1, 'number', 'Returns the arccotangent of a number.', trigonometry.acot),
        new FunctionDefinition('SINH', 1, 1, 'number', 'Returns the hyperbolic sine of a number.', trigonometry.sinh),
        new FunctionDefinition('COSH', 1, 1, 'number', 'Returns the hyperbolic cosine of a number.', trigonometry.cosh),
        new FunctionDefinition('TANH', 1, 1, 'number', 'Returns the hyperbolic tangent of a number.', trigonometry.tanh),
        new FunctionDefinition('COTH', 1, 1, 'number', 'Returns the hyperbolic cotangent of a number.', trigonometry.coth),
        new FunctionDefinition('CSCH', 1, 1, 'number', 'Returns the hyperbolic cosecant of an angle.', trigonometry.csch),
        new FunctionDefinition('SECH', 1, 1, 'number', 'Returns the hyperbolic secant of an angle.', trigonometry.sech),
        new FunctionDefinition('ASINH', 1, 1, 'number', 'Returns the inverse hyperbolic sine of a number.', trigonometry.asinh),
        new FunctionDefinition('ACOSH', 1, 1, 'number', 'Returns the inverse hyperbolic cosine of a number.', trigonometry.acosh),
        new FunctionDefinition('ATANH', 1, 1, 'number', 'Returns the inverse hyperbolic tangent of a number.', trigonometry.atanh),
        new FunctionDefinition('ACOTH', 1, 1, 'number', 'Returns the hyperbolic arccotangent of a number.', trigonometry.acoth),
        new FunctionDefinition('DEGREES', 1, 1, 'angle', 'Converts radians to degrees.', trigonometry.degrees),
        new FunctionDefinition('RADIANS', 1, 1, 'angle', 'Converts degrees to radians.', trigonometry.radians),
        new FunctionDefinition('XLOOKUP', 3, 6, 'lookup_value, lookup_array, return_array, [if_not_found], [match_mode], [search_mode]',
            'Searches a range for a match and returns the corresponding item of a second range.',
            lookup.xLookup, {
            threeD: xLookupArguments,
            returnsReference: true,
            values: {
                4: [
                    { value: '0', text: '0 - Exact match' },
                    { value: '-1', text: '-1 - Exact match or next smaller item' },
                    { value: '1', text: '1 - Exact match or next larger item' },
                    { value: '2', text: '2 - Wildcard character match' },
                    { value: '3', text: '3 - Regex match' },
                ],
                5: [
                    { value: '1', text: '1 - Search first-to-last' },
                    { value: '-1', text: '-1 - Search last-to-first' },
                    { value: '2', text: '2 - Binary search (sorted ascending order)' },
                    { value: '-2', text: '-2 - Binary search (sorted descending order)' },
                ],
            },
        }),
        // ADR-0840: the statistics that were left, and the legacy names of those already here.
        new FunctionDefinition('AVERAGEA', 1, open, 'value1, [value2], ...', 'Returns the average of its arguments, text counting as 0 and TRUE as 1.', statistics.averageA, { threeD: across }),
        new FunctionDefinition('MAXA', 1, open, 'value1, [value2], ...', 'Returns the largest value in a list of arguments, text counting as 0 and TRUE as 1.', statistics.maxA, { threeD: across }),
        new FunctionDefinition('MINA', 1, open, 'value1, [value2], ...', 'Returns the smallest value in a list of arguments, text counting as 0 and TRUE as 1.', statistics.minA, { threeD: across }),
        new FunctionDefinition('STDEVA', 1, open, 'value1, [value2], ...', 'Estimates standard deviation based on a sample, text counting as 0 and TRUE as 1.', statistics.stdevA, { threeD: across }),
        new FunctionDefinition('STDEVPA', 1, open, 'value1, [value2], ...', 'Calculates standard deviation based on the entire population, text counting as 0 and TRUE as 1.', statistics.stdevPA, { threeD: across }),
        new FunctionDefinition('VARA', 1, open, 'value1, [value2], ...', 'Estimates variance based on a sample, text counting as 0 and TRUE as 1.', statistics.varA, { threeD: across }),
        new FunctionDefinition('VARPA', 1, open, 'value1, [value2], ...', 'Calculates variance based on the entire population, text counting as 0 and TRUE as 1.', statistics.varPA, { threeD: across }),
        new FunctionDefinition('STDEV', 1, open, 'number1, [number2], ...', 'Estimates standard deviation based on a sample. The same as STDEV.S.', math.stdevS, { threeD: across }),
        new FunctionDefinition('STDEVP', 1, open, 'number1, [number2], ...', 'Calculates standard deviation based on the entire population. The same as STDEV.P.', math.stdevP, { threeD: across }),
        new FunctionDefinition('VAR', 1, open, 'number1, [number2], ...', 'Estimates variance based on a sample. The same as VAR.S.', math.varS, { threeD: across }),
        new FunctionDefinition('VARP', 1, open, 'number1, [number2], ...', 'Calculates variance based on the entire population. The same as VAR.P.', math.varP, { threeD: across }),
        new FunctionDefinition('RANK', 2, 3, 'number, ref, [order]', 'Returns the rank of a number in a list of numbers. The same as RANK.EQ.', math.rankEq, { threeD: acrossSecond, referenceOnly: { first: 1, last: 1 } }),
        new FunctionDefinition('RANK.AVG', 2, 3, 'number, ref, [order]', 'Returns the rank of a number in a list of numbers, equal numbers sharing the mean of their ranks.', statistics.rankAvg, { threeD: unasked, referenceOnly: { first: 1, last: 1 } }),
        new FunctionDefinition('SUMSQ', 1, open, 'number1, [number2], ...', 'Returns the sum of the squares of the arguments.', statistics.sumSq, { threeD: unasked }),
        new FunctionDefinition('SUMX2MY2', 2, 2, 'array_x, array_y', 'Returns the sum of the difference of squares of corresponding values in two arrays.', statistics.sumX2MY2, { threeD: unasked }),
        new FunctionDefinition('SUMX2PY2', 2, 2, 'array_x, array_y', 'Returns the sum of the sum of squares of corresponding values in two arrays.', statistics.sumX2PY2, { threeD: unasked }),
        new FunctionDefinition('SUMXMY2', 2, 2, 'array_x, array_y', 'Returns the sum of squares of differences of corresponding values in two arrays.', statistics.sumXMY2, { threeD: unasked }),
        new FunctionDefinition('PERCENTILE.INC', 2, 2, 'array, k', 'Returns the k-th percentile of values in a range, where k is from 0 to 1, inclusive.', statistics.percentileInc, { threeD: unasked }),
        new FunctionDefinition('PERCENTILE.EXC', 2, 2, 'array, k', 'Returns the k-th percentile of values in a range, where k is from 0 to 1, exclusive.', statistics.percentileExc, { threeD: unasked }),
        new FunctionDefinition('PERCENTILE', 2, 2, 'array, k', 'Returns the k-th percentile of values in a range. The same as PERCENTILE.INC.', statistics.percentileInc, { threeD: unasked }),
        new FunctionDefinition('QUARTILE.INC', 2, 2, 'array, quart', 'Returns the quartile of a data set, based on percentile values from 0 to 1, inclusive.', statistics.quartileInc, { threeD: unasked }),
        new FunctionDefinition('QUARTILE.EXC', 2, 2, 'array, quart', 'Returns the quartile of a data set, based on percentile values from 0 to 1, exclusive.', statistics.quartileExc, { threeD: unasked }),
        new FunctionDefinition('QUARTILE', 2, 2, 'array, quart', 'Returns the quartile of a data set. The same as QUARTILE.INC.', statistics.quartileInc, { threeD: unasked }),
        new FunctionDefinition('PERCENTRANK.INC', 2, 3, 'array, x, [significance]', 'Returns the rank of a value in a data set as a percentage (0 to 1, inclusive) of the data set.', statistics.percentRankInc, { threeD: unasked }),
        new FunctionDefinition('PERCENTRANK.EXC', 2, 3, 'array, x, [significance]', 'Returns the rank of a value in a data set as a percentage (0 to 1, exclusive) of the data set.', statistics.percentRankExc, { threeD: unasked }),
        new FunctionDefinition('PERCENTRANK', 2, 3, 'array, x, [significance]', 'Returns the percentage rank of a value in a data set. The same as PERCENTRANK.INC.', statistics.percentRankInc, { threeD: unasked }),
        new FunctionDefinition('MODE.SNGL', 1, open, 'number1, [number2], ...', 'Returns the most frequently occurring value in a data set.', statistics.modeSngl, { threeD: unasked }),
        new FunctionDefinition('MODE.MULT', 1, open, 'number1, [number2], ...', 'Returns a vertical array of the most frequently occurring values in a data set.', statistics.modeMult, { threeD: unasked }),
        new FunctionDefinition('MODE', 1, open, 'number1, [number2], ...', 'Returns the most common value in a data set. The same as MODE.SNGL.', statistics.modeSngl, { threeD: unasked }),
        new FunctionDefinition('GEOMEAN', 1, open, 'number1, [number2], ...', 'Returns the geometric mean.', statistics.geoMean, { threeD: unasked }),
        new FunctionDefinition('HARMEAN', 1, open, 'number1, [number2], ...', 'Returns the harmonic mean.', statistics.harMean, { threeD: unasked }),
        new FunctionDefinition('TRIMMEAN', 2, 2, 'array, percent', 'Returns the mean of the interior of a data set.', statistics.trimMean, { threeD: unasked }),
        new FunctionDefinition('AVEDEV', 1, open, 'number1, [number2], ...', 'Returns the average of the absolute deviations of data points from their mean.', statistics.aveDev, { threeD: unasked }),
        new FunctionDefinition('DEVSQ', 1, open, 'number1, [number2], ...', 'Returns the sum of squares of deviations.', statistics.devSq, { threeD: unasked }),
        new FunctionDefinition('SKEW', 1, open, 'number1, [number2], ...', 'Returns the skewness of a distribution.', statistics.skew, { threeD: unasked }),
        new FunctionDefinition('SKEW.P', 1, open, 'number1, [number2], ...', 'Returns the skewness of a distribution based on a population.', statistics.skewP, { threeD: unasked }),
        new FunctionDefinition('KURT', 1, open, 'number1, [number2], ...', 'Returns the kurtosis of a data set.', statistics.kurt, { threeD: unasked }),
        new FunctionDefinition('CORREL', 2, 2, 'array1, array2', 'Returns the correlation coefficient between two data sets.', statistics.correl, { threeD: unasked }),
        new FunctionDefinition('PEARSON', 2, 2, 'array1, array2', 'Returns the Pearson product moment correlation coefficient.', statistics.correl, { threeD: unasked }),
        new FunctionDefinition('RSQ', 2, 2, 'known_y\'s, known_x\'s', 'Returns the square of the Pearson product moment correlation coefficient.', statistics.rSq, { threeD: unasked }),
        new FunctionDefinition('COVARIANCE.P', 2, 2, 'array1, array2', 'Returns covariance, the average of the products of paired deviations.', statistics.covarianceP, { threeD: unasked }),
        new FunctionDefinition('COVARIANCE.S', 2, 2, 'array1, array2', 'Returns the sample covariance, the average of the products of paired deviations.', statistics.covarianceS, { threeD: unasked }),
        new FunctionDefinition('COVAR', 2, 2, 'array1, array2', 'Returns covariance. The same as COVARIANCE.P.', statistics.covarianceP, { threeD: unasked }),
        new FunctionDefinition('SLOPE', 2, 2, 'known_y\'s, known_x\'s', 'Returns the slope of the linear regression line.', statistics.slope, { threeD: unasked }),
        new FunctionDefinition('INTERCEPT', 2, 2, 'known_y\'s, known_x\'s', 'Returns the intercept of the linear regression line.', statistics.intercept, { threeD: unasked }),
        new FunctionDefinition('STEYX', 2, 2, 'known_y\'s, known_x\'s', 'Returns the standard error of the predicted y-value for each x in the regression.', statistics.steYX, { threeD: unasked }),
        new FunctionDefinition('FORECAST.LINEAR', 3, 3, 'x, known_y\'s, known_x\'s', 'Returns a future value along a linear trend.', statistics.forecastLinear, { threeD: unasked }),
        new FunctionDefinition('FORECAST', 3, 3, 'x, known_y\'s, known_x\'s', 'Returns a future value along a linear trend. The same as FORECAST.LINEAR.', statistics.forecastLinear, { threeD: unasked }),
        new FunctionDefinition('FREQUENCY', 2, 2, 'data_array, bins_array', 'Returns a frequency distribution as a vertical array.', statistics.frequency, { threeD: unasked }),
        new FunctionDefinition('STANDARDIZE', 3, 3, 'x, mean, standard_dev', 'Returns a normalized value.', statistics.standardize, { threeD: unasked }),
        new FunctionDefinition('PROB', 3, 4, 'x_range, prob_range, lower_limit, [upper_limit]', 'Returns the probability that values in a range are between two limits.', statistics.prob, { threeD: unasked }),
        // ADR-0840: LOOKUP, ADDRESS, the rest of the information functions, and the calendar ones.
        new FunctionDefinition('LOOKUP', 2, 3, 'lookup_value, lookup_vector, [result_vector]', 'Looks up a value in a sorted row or column, and returns the value at the same place in another.', lookup.lookupFunction, { threeD: unasked }),
        new FunctionDefinition('ADDRESS', 2, 5, 'row_num, column_num, [abs_num], [a1], [sheet_text]', 'Returns a reference as text to a single cell in a worksheet.', information.address, { threeD: unasked }),
        new FunctionDefinition('FORMULATEXT', 1, 1, 'reference', 'Returns the formula at the given reference as text.', information.formulaText, { threeD: unasked, referenceOnly: { first: 0, last: 0 } }),
        new FunctionDefinition('N', 1, 1, 'value', 'Returns a value converted to a number.', information.n, { threeD: unasked }),
        new FunctionDefinition('T', 1, 1, 'value', 'Returns text itself, and empty text for anything else.', information.t, { threeD: unasked }),
        new FunctionDefinition('TYPE', 1, 1, 'value', 'Returns a number indicating the data type of a value.', information.type, { threeD: unasked }),
        new FunctionDefinition('ISERR', 1, 1, 'value', 'Returns TRUE if the value is any error value except #N/A.', information.isErr, { threeD: unasked }),
        new FunctionDefinition('ISEVEN', 1, 1, 'number', 'Returns TRUE if the number is even.', information.isEven, { threeD: unasked }),
        new FunctionDefinition('ISODD', 1, 1, 'number', 'Returns TRUE if the number is odd.', information.isOdd, { threeD: unasked }),
        new FunctionDefinition('ISLOGICAL', 1, 1, 'value', 'Returns TRUE if the value is a logical value.', information.isLogical, { threeD: unasked }),
        new FunctionDefinition('ISNONTEXT', 1, 1, 'value', 'Returns TRUE if the value is not text.', information.isNonText, { threeD: unasked }),
        new FunctionDefinition('ISREF', 1, 1, 'value', 'Returns TRUE if the value is a reference.', information.isRef, { threeD: unasked }),
        new FunctionDefinition('ISFORMULA', 1, 1, 'reference', 'Returns TRUE if there is a reference to a cell that contains a formula.', information.isFormula, { threeD: unasked, referenceOnly: { first: 0, last: 0 } }),
        new FunctionDefinition('TRUE', 0, 0, '', 'Returns the logical value TRUE.', information.trueFunction, { threeD: unasked }),
        new FunctionDefinition('FALSE', 0, 0, '', 'Returns the logical value FALSE.', information.falseFunction, { threeD: unasked }),
        new FunctionDefinition('WEEKNUM', 1, 2, 'serial_number, [return_type]', 'Converts a serial number to a number representing where the week falls numerically with a year.', calendar.weekNum, { threeD: unasked }),
        new FunctionDefinition('ISOWEEKNUM', 1, 1, 'date', 'Returns the number of the ISO week number of the year for a given date.', calendar.isoWeekNum, { threeD: unasked }),
        new FunctionDefinition('DAYS360', 2, 3, 'start_date, end_date, [method]', 'Calculates the number of days between two dates based on a 360-day year.', calendar.days360, { threeD: unasked }),
        new FunctionDefinition('NETWORKDAYS.INTL', 2, 4, 'start_date, end_date, [weekend], [holidays]', 'Returns the number of whole workdays between two dates, with the weekend days named.', calendar.networkDaysIntl, { threeD: unasked }),
        new FunctionDefinition('WORKDAY.INTL', 2, 4, 'start_date, days, [weekend], [holidays]', 'Returns the serial number of the date before or after a specified number of workdays, with the weekend days named.', calendar.workdayIntl, { threeD: unasked }),
        new FunctionDefinition('DATEVALUE', 1, 1, 'date_text', 'Converts a date in the form of text to a serial number.', calendar.dateValue, { threeD: unasked }),
        new FunctionDefinition('TIMEVALUE', 1, 1, 'time_text', 'Converts a time in the form of text to a serial number.', calendar.timeValue, { threeD: unasked }),
        // ADR-0840: the functions of whole numbers, the matrices, and the text functions that were left.
        new FunctionDefinition('CEILING', 2, 2, 'number, significance', 'Rounds a number to the nearest multiple of significance, away from zero where both have one sign.', wholeNumbers.ceiling, { threeD: unasked }),
        new FunctionDefinition('FLOOR', 2, 2, 'number, significance', 'Rounds a number down to a multiple of significance, toward zero where both have one sign.', wholeNumbers.floor, { threeD: unasked }),
        new FunctionDefinition('CEILING.PRECISE', 1, 2, 'number, [significance]', 'Rounds a number up to the nearest multiple of significance, whatever its sign.', math.ceilingMath, { threeD: unasked }),
        new FunctionDefinition('ISO.CEILING', 1, 2, 'number, [significance]', 'Rounds a number up to the nearest multiple of significance, whatever its sign. The same as CEILING.PRECISE.', math.ceilingMath, { threeD: unasked }),
        new FunctionDefinition('FLOOR.PRECISE', 1, 2, 'number, [significance]', 'Rounds a number down to the nearest multiple of significance, whatever its sign.', math.floorMath, { threeD: unasked }),
        new FunctionDefinition('EVEN', 1, 1, 'number', 'Rounds a number away from zero to the nearest even integer.', wholeNumbers.even, { threeD: unasked }),
        new FunctionDefinition('ODD', 1, 1, 'number', 'Rounds a number away from zero to the nearest odd integer.', wholeNumbers.odd, { threeD: unasked }),
        new FunctionDefinition('QUOTIENT', 2, 2, 'numerator, denominator', 'Returns the integer portion of a division.', wholeNumbers.quotient, { threeD: unasked }),
        new FunctionDefinition('GCD', 1, open, 'number1, [number2], ...', 'Returns the greatest common divisor.', wholeNumbers.gcd, { threeD: unasked }),
        new FunctionDefinition('LCM', 1, open, 'number1, [number2], ...', 'Returns the least common multiple.', wholeNumbers.lcm, { threeD: unasked }),
        new FunctionDefinition('FACT', 1, 1, 'number', 'Returns the factorial of a number.', wholeNumbers.fact, { threeD: unasked }),
        new FunctionDefinition('FACTDOUBLE', 1, 1, 'number', 'Returns the double factorial of a number.', wholeNumbers.factDouble, { threeD: unasked }),
        new FunctionDefinition('COMBIN', 2, 2, 'number, number_chosen', 'Returns the number of combinations for a given number of objects.', wholeNumbers.combin, { threeD: unasked }),
        new FunctionDefinition('COMBINA', 2, 2, 'number, number_chosen', 'Returns the number of combinations with repetitions for a given number of items.', wholeNumbers.combinA, { threeD: unasked }),
        new FunctionDefinition('PERMUT', 2, 2, 'number, number_chosen', 'Returns the number of permutations for a given number of objects.', wholeNumbers.permut, { threeD: unasked }),
        new FunctionDefinition('PERMUTATIONA', 2, 2, 'number, number_chosen', 'Returns the number of permutations for a given number of objects, with repetitions.', wholeNumbers.permutationA, { threeD: unasked }),
        new FunctionDefinition('MULTINOMIAL', 1, open, 'number1, [number2], ...', 'Returns the multinomial of a set of numbers.', wholeNumbers.multinomial, { threeD: unasked }),
        new FunctionDefinition('SQRTPI', 1, 1, 'number', 'Returns the square root of a number multiplied by pi.', wholeNumbers.sqrtPi, { threeD: unasked }),
        new FunctionDefinition('SERIESSUM', 4, 4, 'x, n, m, coefficients', 'Returns the sum of a power series based on the formula.', wholeNumbers.seriesSum, { threeD: unasked }),
        new FunctionDefinition('ROMAN', 1, 2, 'number, [form]', 'Converts an arabic numeral to roman, as text.', wholeNumbers.roman, { threeD: unasked }),
        new FunctionDefinition('ARABIC', 1, 1, 'text', 'Converts a Roman number to Arabic, as a number.', wholeNumbers.arabic, { threeD: unasked }),
        new FunctionDefinition('BASE', 2, 3, 'number, radix, [min_length]', 'Converts a number into a text representation with the given radix (base).', wholeNumbers.base, { threeD: unasked }),
        new FunctionDefinition('DECIMAL', 2, 2, 'text, radix', 'Converts a text representation of a number in a given base into a decimal number.', wholeNumbers.decimal, { threeD: unasked }),
        new FunctionDefinition('MMULT', 2, 2, 'array1, array2', 'Returns the matrix product of two arrays.', matrices.mMult, { threeD: unasked }),
        new FunctionDefinition('MDETERM', 1, 1, 'array', 'Returns the matrix determinant of an array.', matrices.mDeterm, { threeD: unasked }),
        new FunctionDefinition('MINVERSE', 1, 1, 'array', 'Returns the matrix inverse of an array.', matrices.mInverse, { threeD: unasked }),
        new FunctionDefinition('MUNIT', 1, 1, 'dimension', 'Returns the unit matrix for the specified dimension.', matrices.mUnit, { threeD: unasked }),
        new FunctionDefinition('BIN2DEC', 1, 1, 'number', 'Converts a binary number to decimal.', wholeNumbers.bin2Dec, { threeD: unasked }),
        new FunctionDefinition('BIN2HEX', 1, 2, 'number, [places]', 'Converts a binary number to hexadecimal.', wholeNumbers.bin2Hex, { threeD: unasked }),
        new FunctionDefinition('BIN2OCT', 1, 2, 'number, [places]', 'Converts a binary number to octal.', wholeNumbers.bin2Oct, { threeD: unasked }),
        new FunctionDefinition('DEC2BIN', 1, 2, 'number, [places]', 'Converts a decimal number to binary.', wholeNumbers.dec2Bin, { threeD: unasked }),
        new FunctionDefinition('DEC2HEX', 1, 2, 'number, [places]', 'Converts a decimal number to hexadecimal.', wholeNumbers.dec2Hex, { threeD: unasked }),
        new FunctionDefinition('DEC2OCT', 1, 2, 'number, [places]', 'Converts a decimal number to octal.', wholeNumbers.dec2Oct, { threeD: unasked }),
        new FunctionDefinition('HEX2BIN', 1, 2, 'number, [places]', 'Converts a hexadecimal number to binary.', wholeNumbers.hex2Bin, { threeD: unasked }),
        new FunctionDefinition('HEX2DEC', 1, 1, 'number', 'Converts a hexadecimal number to decimal.', wholeNumbers.hex2Dec, { threeD: unasked }),
        new FunctionDefinition('HEX2OCT', 1, 2, 'number, [places]', 'Converts a hexadecimal number to octal.', wholeNumbers.hex2Oct, { threeD: unasked }),
        new FunctionDefinition('OCT2BIN', 1, 2, 'number, [places]', 'Converts a octal number to binary.', wholeNumbers.oct2Bin, { threeD: unasked }),
        new FunctionDefinition('OCT2DEC', 1, 1, 'number', 'Converts a octal number to decimal.', wholeNumbers.oct2Dec, { threeD: unasked }),
        new FunctionDefinition('OCT2HEX', 1, 2, 'number, [places]', 'Converts a octal number to hexadecimal.', wholeNumbers.oct2Hex, { threeD: unasked }),
        new FunctionDefinition('BITAND', 2, 2, 'number1, number2', 'Returns a bitwise And of two numbers.', wholeNumbers.bitAnd, { threeD: unasked }),
        new FunctionDefinition('BITOR', 2, 2, 'number1, number2', 'Returns a bitwise OR of two numbers.', wholeNumbers.bitOr, { threeD: unasked }),
        new FunctionDefinition('BITXOR', 2, 2, 'number1, number2', 'Returns a bitwise Exclusive Or of two numbers.', wholeNumbers.bitXor, { threeD: unasked }),
        new FunctionDefinition('BITLSHIFT', 2, 2, 'number, shift_amount', 'Returns a number shifted left by the specified number of bits.', wholeNumbers.bitLShift, { threeD: unasked }),
        new FunctionDefinition('BITRSHIFT', 2, 2, 'number, shift_amount', 'Returns a number shifted right by the specified number of bits.', wholeNumbers.bitRShift, { threeD: unasked }),
        new FunctionDefinition('DELTA', 1, 2, 'number1, [number2]', 'Tests whether two values are equal.', wholeNumbers.delta, { threeD: unasked }),
        new FunctionDefinition('GESTEP', 1, 2, 'number, [step]', 'Tests whether a number is greater than a threshold value.', wholeNumbers.geStep, { threeD: unasked }),
        new FunctionDefinition('CHAR', 1, 1, 'number', 'Returns the character specified by the code number.', characters.char, { threeD: unasked }),
        new FunctionDefinition('CODE', 1, 1, 'text', 'Returns a numeric code for the first character in a text string.', characters.code, { threeD: unasked }),
        new FunctionDefinition('UNICHAR', 1, 1, 'number', 'Returns the Unicode character referenced by the given numeric value.', characters.uniChar, { threeD: unasked }),
        new FunctionDefinition('UNICODE', 1, 1, 'text', 'Returns the number (code point) that corresponds to the first character of the text.', characters.unicode, { threeD: unasked }),
        new FunctionDefinition('CLEAN', 1, 1, 'text', 'Removes all nonprintable characters from text.', characters.clean, { threeD: unasked }),
        new FunctionDefinition('FIXED', 1, 3, 'number, [decimals], [no_commas]', 'Formats a number as text with a fixed number of decimals.', characters.fixed, { threeD: unasked }),
        new FunctionDefinition('DOLLAR', 1, 2, 'number, [decimals]', 'Converts a number to text, using the dollar currency format.', characters.dollar, { threeD: unasked }),
        new FunctionDefinition('VALUETOTEXT', 1, 2, 'value, [format]', 'Returns text from any specified value.', characters.valueToText, { threeD: unasked }),
        new FunctionDefinition('ARRAYTOTEXT', 1, 2, 'array, [format]', 'Returns an array of text values from any specified range.', characters.arrayToText, { threeD: unasked }),
        new FunctionDefinition('ENCODEURL', 1, 1, 'text', 'Returns a URL-encoded string.', characters.encodeUrl, { threeD: unasked }),
        new FunctionDefinition('ASC', 1, 1, 'text', 'Changes full-width letters or katakana within a character string to half-width characters.', characters.asc, { threeD: unasked }),
        new FunctionDefinition('DBCS', 1, 1, 'text', 'Changes half-width letters or katakana within a character string to full-width characters.', characters.dbcs, { threeD: unasked }),
        // ADR-0840: the database functions and the regressions.
        new FunctionDefinition('DAVERAGE', 3, 3, 'database, field, criteria', 'Averages the values in a column of a list or database that match conditions you specify.', database.dAverage, { threeD: unasked }),
        new FunctionDefinition('DCOUNT', 3, 3, 'database, field, criteria', 'Counts the cells that contain numbers in a column of a list or database that match conditions you specify.', database.dCount, { threeD: unasked }),
        new FunctionDefinition('DCOUNTA', 3, 3, 'database, field, criteria', 'Counts the nonblank cells in a column of a list or database that match conditions you specify.', database.dCountA, { threeD: unasked }),
        new FunctionDefinition('DGET', 3, 3, 'database, field, criteria', 'Extracts a single value from a column of a list or database that matches conditions you specify.', database.dGet, { threeD: unasked }),
        new FunctionDefinition('DMAX', 3, 3, 'database, field, criteria', 'Returns the largest number in a column of a list or database that matches conditions you specify.', database.dMax, { threeD: unasked }),
        new FunctionDefinition('DMIN', 3, 3, 'database, field, criteria', 'Returns the smallest number in a column of a list or database that matches conditions you specify.', database.dMin, { threeD: unasked }),
        new FunctionDefinition('DPRODUCT', 3, 3, 'database, field, criteria', 'Multiplies the values in a column of a list or database that match conditions you specify.', database.dProduct, { threeD: unasked }),
        new FunctionDefinition('DSTDEV', 3, 3, 'database, field, criteria', 'Estimates the standard deviation from the selected database entries as a sample.', database.dStDev, { threeD: unasked }),
        new FunctionDefinition('DSTDEVP', 3, 3, 'database, field, criteria', 'Calculates the standard deviation of the selected database entries as the entire population.', database.dStDevP, { threeD: unasked }),
        new FunctionDefinition('DSUM', 3, 3, 'database, field, criteria', 'Adds the numbers in a column of a list or database that match conditions you specify.', database.dSum, { threeD: unasked }),
        new FunctionDefinition('DVAR', 3, 3, 'database, field, criteria', 'Estimates the variance from the selected database entries as a sample.', database.dVar, { threeD: unasked }),
        new FunctionDefinition('DVARP', 3, 3, 'database, field, criteria', 'Calculates the variance of the selected database entries as the entire population.', database.dVarP, { threeD: unasked }),
        new FunctionDefinition('LINEST', 1, 4, 'known_y\'s, [known_x\'s], [const], [stats]', 'Returns the statistics of the straight line that best fits the data, by least squares.', regression.linest, { threeD: unasked }),
        new FunctionDefinition('LOGEST', 1, 4, 'known_y\'s, [known_x\'s], [const], [stats]', 'Returns the statistics of the exponential curve that best fits the data.', regression.logest, { threeD: unasked }),
        new FunctionDefinition('TREND', 1, 4, 'known_y\'s, [known_x\'s], [new_x\'s], [const]', 'Returns values along the straight line that best fits the data.', regression.trend, { threeD: unasked }),
        new FunctionDefinition('GROWTH', 1, 4, 'known_y\'s, [known_x\'s], [new_x\'s], [const]', 'Returns values along the exponential curve that best fits the data.', regression.growth, { threeD: unasked }),
        // ADR-0840: the probability distributions, exact (ADR-0841).
        new FunctionDefinition('NORM.DIST', 4, 4, 'x, mean, standard_dev, cumulative', 'Returns the normal distribution for the specified mean and standard deviation.', distributions.normDist, { threeD: unasked }),
        new FunctionDefinition('NORMDIST', 4, 4, 'x, mean, standard_dev, cumulative', 'Returns the normal distribution for the specified mean and standard deviation. The same as NORM.DIST.', distributions.normDist, { threeD: unasked }),
        new FunctionDefinition('NORM.INV', 3, 3, 'probability, mean, standard_dev', 'Returns the inverse of the normal cumulative distribution.', distributions.normInv, { threeD: unasked }),
        new FunctionDefinition('NORMINV', 3, 3, 'probability, mean, standard_dev', 'Returns the inverse of the normal cumulative distribution. The same as NORM.INV.', distributions.normInv, { threeD: unasked }),
        new FunctionDefinition('NORM.S.DIST', 2, 2, 'z, cumulative', 'Returns the standard normal distribution.', distributions.normSDist, { threeD: unasked }),
        new FunctionDefinition('NORMSDIST', 1, 1, 'z', 'Returns the standard normal cumulative distribution.', distributions.normSDist, { threeD: unasked }),
        new FunctionDefinition('NORM.S.INV', 1, 1, 'probability', 'Returns the inverse of the standard normal cumulative distribution.', distributions.normSInv, { threeD: unasked }),
        new FunctionDefinition('NORMSINV', 1, 1, 'probability', 'Returns the inverse of the standard normal cumulative distribution. The same as NORM.S.INV.', distributions.normSInv, { threeD: unasked }),
        new FunctionDefinition('LOGNORM.DIST', 4, 4, 'x, mean, standard_dev, cumulative', 'Returns the lognormal distribution of x, where ln(x) is normally distributed.', distributions.logNormDist, { threeD: unasked }),
        new FunctionDefinition('LOGNORMDIST', 3, 3, 'x, mean, standard_dev', 'Returns the cumulative lognormal distribution of x.', distributions.logNormDist, { threeD: unasked }),
        new FunctionDefinition('LOGNORM.INV', 3, 3, 'probability, mean, standard_dev', 'Returns the inverse of the lognormal cumulative distribution.', distributions.logNormInv, { threeD: unasked }),
        new FunctionDefinition('LOGINV', 3, 3, 'probability, mean, standard_dev', 'Returns the inverse of the lognormal cumulative distribution. The same as LOGNORM.INV.', distributions.logNormInv, { threeD: unasked }),
        new FunctionDefinition('PHI', 1, 1, 'x', 'Returns the value of the density function for a standard normal distribution.', distributions.phi, { threeD: unasked }),
        new FunctionDefinition('GAUSS', 1, 1, 'z', 'Returns 0.5 less than the standard normal cumulative distribution.', distributions.gauss, { threeD: unasked }),
        new FunctionDefinition('CONFIDENCE.NORM', 3, 3, 'alpha, standard_dev, size', 'Returns the confidence interval for a population mean, using a normal distribution.', distributions.confidenceNorm, { threeD: unasked }),
        new FunctionDefinition('CONFIDENCE', 3, 3, 'alpha, standard_dev, size', 'Returns the confidence interval for a population mean, using a normal distribution. The same as CONFIDENCE.NORM.', distributions.confidenceNorm, { threeD: unasked }),
        new FunctionDefinition('CONFIDENCE.T', 3, 3, 'alpha, standard_dev, size', 'Returns the confidence interval for a population mean, using a Student\'s t distribution.', distributions.confidenceT, { threeD: unasked }),
        new FunctionDefinition('Z.TEST', 2, 3, 'array, x, [sigma]', 'Returns the one-tailed probability value of a z-test.', distributions.zTest, { threeD: unasked }),
        new FunctionDefinition('ZTEST', 2, 3, 'array, x, [sigma]', 'Returns the one-tailed probability value of a z-test. The same as Z.TEST.', distributions.zTest, { threeD: unasked }),
        new FunctionDefinition('EXPON.DIST', 3, 3, 'x, lambda, cumulative', 'Returns the exponential distribution.', distributions.exponDist, { threeD: unasked }),
        new FunctionDefinition('EXPONDIST', 3, 3, 'x, lambda, cumulative', 'Returns the exponential distribution. The same as EXPON.DIST.', distributions.exponDist, { threeD: unasked }),
        new FunctionDefinition('WEIBULL.DIST', 4, 4, 'x, alpha, beta, cumulative', 'Returns the Weibull distribution.', distributions.weibullDist, { threeD: unasked }),
        new FunctionDefinition('WEIBULL', 4, 4, 'x, alpha, beta, cumulative', 'Returns the Weibull distribution. The same as WEIBULL.DIST.', distributions.weibullDist, { threeD: unasked }),
        new FunctionDefinition('GAMMA.DIST', 4, 4, 'x, alpha, beta, cumulative', 'Returns the gamma distribution.', distributions.gammaDist, { threeD: unasked }),
        new FunctionDefinition('GAMMADIST', 4, 4, 'x, alpha, beta, cumulative', 'Returns the gamma distribution. The same as GAMMA.DIST.', distributions.gammaDist, { threeD: unasked }),
        new FunctionDefinition('GAMMA.INV', 3, 3, 'probability, alpha, beta', 'Returns the inverse of the gamma cumulative distribution.', distributions.gammaInv, { threeD: unasked }),
        new FunctionDefinition('GAMMAINV', 3, 3, 'probability, alpha, beta', 'Returns the inverse of the gamma cumulative distribution. The same as GAMMA.INV.', distributions.gammaInv, { threeD: unasked }),
        new FunctionDefinition('GAMMA', 1, 1, 'number', 'Returns the gamma function value.', distributions.gamma, { threeD: unasked }),
        new FunctionDefinition('GAMMALN', 1, 1, 'x', 'Returns the natural logarithm of the gamma function.', distributions.gammaLn, { threeD: unasked }),
        new FunctionDefinition('GAMMALN.PRECISE', 1, 1, 'x', 'Returns the natural logarithm of the gamma function. The same as GAMMALN.', distributions.gammaLn, { threeD: unasked }),
        new FunctionDefinition('CHISQ.DIST', 3, 3, 'x, deg_freedom, cumulative', 'Returns the chi-squared distribution.', distributions.chiSqDist, { threeD: unasked }),
        new FunctionDefinition('CHISQ.DIST.RT', 2, 2, 'x, deg_freedom', 'Returns the right-tailed probability of the chi-squared distribution.', distributions.chiSqDistRt, { threeD: unasked }),
        new FunctionDefinition('CHIDIST', 2, 2, 'x, deg_freedom', 'Returns the right-tailed probability of the chi-squared distribution. The same as CHISQ.DIST.RT.', distributions.chiSqDistRt, { threeD: unasked }),
        new FunctionDefinition('CHISQ.INV', 2, 2, 'probability, deg_freedom', 'Returns the inverse of the left-tailed probability of the chi-squared distribution.', distributions.chiSqInv, { threeD: unasked }),
        new FunctionDefinition('CHISQ.INV.RT', 2, 2, 'probability, deg_freedom', 'Returns the inverse of the right-tailed probability of the chi-squared distribution.', distributions.chiSqInvRt, { threeD: unasked }),
        new FunctionDefinition('CHIINV', 2, 2, 'probability, deg_freedom', 'Returns the inverse of the right-tailed probability of the chi-squared distribution. The same as CHISQ.INV.RT.', distributions.chiSqInvRt, { threeD: unasked }),
        new FunctionDefinition('CHISQ.TEST', 2, 2, 'actual_range, expected_range', 'Returns the test for independence.', distributions.chiSqTest, { threeD: unasked }),
        new FunctionDefinition('CHITEST', 2, 2, 'actual_range, expected_range', 'Returns the test for independence. The same as CHISQ.TEST.', distributions.chiSqTest, { threeD: unasked }),
        new FunctionDefinition('POISSON.DIST', 3, 3, 'x, mean, cumulative', 'Returns the Poisson distribution.', distributions.poissonDist, { threeD: unasked }),
        new FunctionDefinition('POISSON', 3, 3, 'x, mean, cumulative', 'Returns the Poisson distribution. The same as POISSON.DIST.', distributions.poissonDist, { threeD: unasked }),
        new FunctionDefinition('BETA.DIST', 4, 6, 'x, alpha, beta, cumulative, [A], [B]', 'Returns the beta distribution.', distributions.betaDist, { threeD: unasked }),
        new FunctionDefinition('BETADIST', 3, 5, 'x, alpha, beta, [A], [B]', 'Returns the cumulative beta distribution.', distributions.betaDistLegacy, { threeD: unasked }),
        new FunctionDefinition('BETA.INV', 3, 5, 'probability, alpha, beta, [A], [B]', 'Returns the inverse of the beta cumulative distribution.', distributions.betaInv, { threeD: unasked }),
        new FunctionDefinition('BETAINV', 3, 5, 'probability, alpha, beta, [A], [B]', 'Returns the inverse of the beta cumulative distribution. The same as BETA.INV.', distributions.betaInv, { threeD: unasked }),
        new FunctionDefinition('F.DIST', 4, 4, 'x, deg_freedom1, deg_freedom2, cumulative', 'Returns the F probability distribution.', distributions.fDist, { threeD: unasked }),
        new FunctionDefinition('F.DIST.RT', 3, 3, 'x, deg_freedom1, deg_freedom2', 'Returns the right-tailed F probability distribution.', distributions.fDistRt, { threeD: unasked }),
        new FunctionDefinition('FDIST', 3, 3, 'x, deg_freedom1, deg_freedom2', 'Returns the right-tailed F probability distribution. The same as F.DIST.RT.', distributions.fDistRt, { threeD: unasked }),
        new FunctionDefinition('F.INV', 3, 3, 'probability, deg_freedom1, deg_freedom2', 'Returns the inverse of the F probability distribution.', distributions.fInv, { threeD: unasked }),
        new FunctionDefinition('F.INV.RT', 3, 3, 'probability, deg_freedom1, deg_freedom2', 'Returns the inverse of the right-tailed F probability distribution.', distributions.fInvRt, { threeD: unasked }),
        new FunctionDefinition('FINV', 3, 3, 'probability, deg_freedom1, deg_freedom2', 'Returns the inverse of the right-tailed F probability distribution. The same as F.INV.RT.', distributions.fInvRt, { threeD: unasked }),
        new FunctionDefinition('F.TEST', 2, 2, 'array1, array2', 'Returns the result of an F-test, the two-tailed probability that the variances are not significantly different.', distributions.fTest, { threeD: unasked }),
        new FunctionDefinition('FTEST', 2, 2, 'array1, array2', 'Returns the result of an F-test. The same as F.TEST.', distributions.fTest, { threeD: unasked }),
        new FunctionDefinition('T.DIST', 3, 3, 'x, deg_freedom, cumulative', 'Returns the Student\'s left-tailed t-distribution.', distributions.tDist, { threeD: unasked }),
        new FunctionDefinition('T.DIST.RT', 2, 2, 'x, deg_freedom', 'Returns the right-tailed Student\'s t-distribution.', distributions.tDistRt, { threeD: unasked }),
        new FunctionDefinition('T.DIST.2T', 2, 2, 'x, deg_freedom', 'Returns the two-tailed Student\'s t-distribution.', distributions.tDist2T, { threeD: unasked }),
        new FunctionDefinition('TDIST', 3, 3, 'x, deg_freedom, tails', 'Returns the percentage points for the Student\'s t-distribution, of one tail or two.', distributions.tDistLegacy, { threeD: unasked }),
        new FunctionDefinition('T.INV', 2, 2, 'probability, deg_freedom', 'Returns the left-tailed inverse of the Student\'s t-distribution.', distributions.tInv, { threeD: unasked }),
        new FunctionDefinition('T.INV.2T', 2, 2, 'probability, deg_freedom', 'Returns the two-tailed inverse of the Student\'s t-distribution.', distributions.tInv2T, { threeD: unasked }),
        new FunctionDefinition('TINV', 2, 2, 'probability, deg_freedom', 'Returns the two-tailed inverse of the Student\'s t-distribution. The same as T.INV.2T.', distributions.tInv2T, { threeD: unasked }),
        new FunctionDefinition('T.TEST', 4, 4, 'array1, array2, tails, type', 'Returns the probability associated with a Student\'s t-Test.', distributions.tTest, { threeD: unasked }),
        new FunctionDefinition('TTEST', 4, 4, 'array1, array2, tails, type', 'Returns the probability associated with a Student\'s t-Test. The same as T.TEST.', distributions.tTest, { threeD: unasked }),
        new FunctionDefinition('FISHER', 1, 1, 'x', 'Returns the Fisher transformation.', distributions.fisher, { threeD: unasked }),
        new FunctionDefinition('FISHERINV', 1, 1, 'y', 'Returns the inverse of the Fisher transformation.', distributions.fisherInv, { threeD: unasked }),
        new FunctionDefinition('BINOM.DIST', 4, 4, 'number_s, trials, probability_s, cumulative', 'Returns the individual term binomial distribution probability.', distributions.binomDist, { threeD: unasked }),
        new FunctionDefinition('BINOMDIST', 4, 4, 'number_s, trials, probability_s, cumulative', 'Returns the individual term binomial distribution probability. The same as BINOM.DIST.', distributions.binomDist, { threeD: unasked }),
        new FunctionDefinition('BINOM.DIST.RANGE', 3, 4, 'trials, probability_s, number_s, [number_s2]', 'Returns the probability of a trial result using a binomial distribution.', distributions.binomDistRange, { threeD: unasked }),
        new FunctionDefinition('BINOM.INV', 3, 3, 'trials, probability_s, alpha', 'Returns the smallest value for which the cumulative binomial distribution is at least a criterion value.', distributions.binomInv, { threeD: unasked }),
        new FunctionDefinition('CRITBINOM', 3, 3, 'trials, probability_s, alpha', 'Returns the smallest value for which the cumulative binomial distribution is at least a criterion value. The same as BINOM.INV.', distributions.binomInv, { threeD: unasked }),
        new FunctionDefinition('NEGBINOM.DIST', 4, 4, 'number_f, number_s, probability_s, cumulative', 'Returns the negative binomial distribution.', distributions.negBinomDist, { threeD: unasked }),
        new FunctionDefinition('NEGBINOMDIST', 3, 3, 'number_f, number_s, probability_s', 'Returns the negative binomial distribution, of exactly that many failures.', distributions.negBinomDist, { threeD: unasked }),
        new FunctionDefinition('HYPGEOM.DIST', 5, 5, 'sample_s, number_sample, population_s, number_pop, cumulative', 'Returns the hypergeometric distribution.', distributions.hypGeomDist, { threeD: unasked }),
        new FunctionDefinition('HYPGEOMDIST', 4, 4, 'sample_s, number_sample, population_s, number_pop', 'Returns the hypergeometric distribution, of exactly that many successes.', distributions.hypGeomDist, { threeD: unasked }),
        new FunctionDefinition('ERF', 1, 2, 'lower_limit, [upper_limit]', 'Returns the error function integrated between lower_limit and upper_limit.', distributions.erf, { threeD: unasked }),
        new FunctionDefinition('ERF.PRECISE', 1, 1, 'x', 'Returns the error function integrated between 0 and x.', distributions.erf, { threeD: unasked }),
        new FunctionDefinition('ERFC', 1, 1, 'x', 'Returns the complementary error function integrated between x and infinity.', distributions.erfc, { threeD: unasked }),
        new FunctionDefinition('ERFC.PRECISE', 1, 1, 'x', 'Returns the complementary error function integrated between x and infinity. The same as ERFC.', distributions.erfc, { threeD: unasked }),
        // ADR-0840: arrays taken apart and put together.
        new FunctionDefinition('VSTACK', 1, open, 'array1, [array2], ...', 'Stacks arrays one under another into one array.', reshaping.vStack, { threeD: across }),
        new FunctionDefinition('HSTACK', 1, open, 'array1, [array2], ...', 'Puts arrays side by side into one array.', reshaping.hStack, { threeD: across }),
        new FunctionDefinition('TAKE', 2, 3, 'array, rows, [columns]', 'Returns rows or columns from the start or, for a negative count, the end of an array.', reshaping.take, { threeD: unasked, returnsReference: true }),
        new FunctionDefinition('DROP', 2, 3, 'array, rows, [columns]', 'Returns an array without rows or columns at its start or, for a negative count, its end.', reshaping.drop, { threeD: unasked, returnsReference: true }),
        new FunctionDefinition('CHOOSECOLS', 2, open, 'array, col_num1, [col_num2], ...', 'Returns the chosen columns of an array.', reshaping.chooseCols, { threeD: unasked }),
        new FunctionDefinition('CHOOSEROWS', 2, open, 'array, row_num1, [row_num2], ...', 'Returns the chosen rows of an array.', reshaping.chooseRows, { threeD: unasked }),
        new FunctionDefinition('EXPAND', 2, 4, 'array, rows, [columns], [pad_with]', 'Makes an array larger, filling the new cells.', reshaping.expand, { threeD: unasked }),
        new FunctionDefinition('TOCOL', 1, 3, 'array, [ignore], [scan_by_column]', 'Returns the values of an array in one column.', reshaping.toCol, { threeD: unasked }),
        new FunctionDefinition('TOROW', 1, 3, 'array, [ignore], [scan_by_column]', 'Returns the values of an array in one row.', reshaping.toRow, { threeD: unasked }),
        new FunctionDefinition('WRAPROWS', 2, 3, 'vector, wrap_count, [pad_with]', 'Cuts a row or a column of values into rows of a given length.', reshaping.wrapRows, { threeD: unasked }),
        new FunctionDefinition('WRAPCOLS', 2, 3, 'vector, wrap_count, [pad_with]', 'Cuts a row or a column of values into columns of a given length.', reshaping.wrapCols, { threeD: unasked }),
        new FunctionDefinition('TRIMRANGE', 1, 3, 'range, [trim_rows], [trim_cols]', 'Returns a range without the blank rows and columns at its edges.', reshaping.trimRange, { threeD: unasked, returnsReference: true }),
        new FunctionDefinition('RANDARRAY', 0, 5, '[rows], [columns], [min], [max], [integer]', 'Returns an array of random numbers.', reshaping.randArray, { threeD: unasked }),
        new FunctionDefinition('PERCENTOF', 2, 2, 'data_subset, data_all', 'Returns the sum of a subset as a part of the sum of all the data.', reshaping.percentOf, { threeD: unasked }),
        // ADR-0842: texts taken apart.
        new FunctionDefinition('TEXTSPLIT', 2, 6, 'text, col_delimiter, [row_delimiter], [ignore_empty], [match_mode], [pad_with]', 'Splits a text into columns and rows by delimiters.', splitting.textSplit, { threeD: unasked }),
        new FunctionDefinition('TEXTBEFORE', 2, 6, 'text, delimiter, [instance_num], [match_mode], [match_end], [if_not_found]', 'Returns the text before a delimiter.', splitting.textBefore, { threeD: unasked }),
        new FunctionDefinition('TEXTAFTER', 2, 6, 'text, delimiter, [instance_num], [match_mode], [match_end], [if_not_found]', 'Returns the text after a delimiter.', splitting.textAfter, { threeD: unasked }),
        new FunctionDefinition('REGEXTEST', 2, 3, 'text, pattern, [case_sensitivity]', 'Tests whether any part of a text matches a regular expression.', splitting.regexTest, { threeD: unasked }),
        new FunctionDefinition('REGEXEXTRACT', 2, 4, 'text, pattern, [return_mode], [case_sensitivity]', 'Returns what matches a regular expression in a text.', splitting.regexExtract, { threeD: unasked }),
        new FunctionDefinition('REGEXREPLACE', 3, 5, 'text, pattern, replacement, [occurrence], [case_sensitivity]', 'Replaces what matches a regular expression in a text.', splitting.regexReplace, { threeD: unasked }),
        // ADR-0844: interest, loans, cash flows and depreciation.
        new FunctionDefinition('NPV', 2, open, 'rate, value1, [value2], ...', 'Returns the net present value of cash flows one period apart.', loans.npv, { threeD: unasked }),
        new FunctionDefinition('IRR', 1, 2, 'values, [guess]', 'Returns the rate at which cash flows one period apart are worth nothing.', loans.irr, { threeD: unasked }),
        new FunctionDefinition('XIRR', 2, 3, 'values, dates, [guess]', 'Returns the yearly rate at which cash flows on given dates are worth nothing.', loans.xIrr, { threeD: unasked }),
        new FunctionDefinition('RATE', 3, 6, 'nper, pmt, pv, [fv], [type], [guess]', 'Returns the interest rate per period of an annuity.', loans.rate, { threeD: unasked }),
        new FunctionDefinition('MIRR', 3, 3, 'values, finance_rate, reinvest_rate', 'Returns the rate of return of cash flows whose receipts are reinvested.', loans.mirr, { threeD: unasked }),
        new FunctionDefinition('NPER', 3, 5, 'rate, pmt, pv, [fv], [type]', 'Returns the number of periods of an annuity.', loans.nPer, { threeD: unasked }),
        new FunctionDefinition('IPMT', 4, 6, 'rate, per, nper, pv, [fv], [type]', 'Returns the interest in one payment of a loan.', loans.ipmt, { threeD: unasked }),
        new FunctionDefinition('PPMT', 4, 6, 'rate, per, nper, pv, [fv], [type]', 'Returns what one payment of a loan pays back.', loans.ppmt, { threeD: unasked }),
        new FunctionDefinition('CUMIPMT', 6, 6, 'rate, nper, pv, start_period, end_period, type', 'Returns the interest paid on a loan between two periods.', loans.cumIpmt, { threeD: unasked }),
        new FunctionDefinition('CUMPRINC', 6, 6, 'rate, nper, pv, start_period, end_period, type', 'Returns what is paid back on a loan between two periods.', loans.cumPrinc, { threeD: unasked }),
        new FunctionDefinition('ISPMT', 4, 4, 'rate, per, nper, pv', 'Returns the interest in one period of a loan paid back in even parts.', loans.isPmt, { threeD: unasked }),
        new FunctionDefinition('FVSCHEDULE', 2, 2, 'principal, schedule', 'Returns the future value of a principal after a series of interest rates.', loans.fvSchedule, { threeD: unasked }),
        new FunctionDefinition('PDURATION', 3, 3, 'rate, pv, fv', 'Returns the periods an investment takes to reach a value.', loans.pDuration, { threeD: unasked }),
        new FunctionDefinition('RRI', 3, 3, 'nper, pv, fv', 'Returns the interest rate at which an investment grows to a value.', loans.rri, { threeD: unasked }),
        new FunctionDefinition('EFFECT', 2, 2, 'nominal_rate, npery', 'Returns the effective yearly interest rate.', loans.effect, { threeD: unasked }),
        new FunctionDefinition('NOMINAL', 2, 2, 'effect_rate, npery', 'Returns the nominal yearly interest rate.', loans.nominal, { threeD: unasked }),
        new FunctionDefinition('DOLLARDE', 2, 2, 'fractional_dollar, fraction', 'Turns a price written with a fraction into a decimal number.', loans.dollarDe, { threeD: unasked }),
        new FunctionDefinition('DOLLARFR', 2, 2, 'decimal_dollar, fraction', 'Turns a decimal price into one written with a fraction.', loans.dollarFr, { threeD: unasked }),
        new FunctionDefinition('SLN', 3, 3, 'cost, salvage, life', 'Returns the straight-line depreciation of an asset for one period.', depreciation.sln, { threeD: unasked }),
        new FunctionDefinition('SYD', 4, 4, 'cost, salvage, life, per', 'Returns the depreciation of an asset by the sum of the years\' digits.', depreciation.syd, { threeD: unasked }),
        new FunctionDefinition('DB', 4, 5, 'cost, salvage, life, period, [month]', 'Returns the depreciation of an asset by a fixed declining balance.', depreciation.db, { threeD: unasked }),
        new FunctionDefinition('DDB', 4, 5, 'cost, salvage, life, period, [factor]', 'Returns the depreciation of an asset by a double declining balance.', depreciation.ddb, { threeD: unasked }),
        new FunctionDefinition('VDB', 5, 7, 'cost, salvage, life, start_period, end_period, [factor], [no_switch]', 'Returns the depreciation of an asset between two times by a declining balance.', depreciation.vdb, { threeD: unasked }),
        new FunctionDefinition('AMORLINC', 6, 7, 'cost, date_purchased, first_period, salvage, period, rate, [basis]', 'Returns the depreciation of an asset in a French accounting period.', depreciation.amorLinc, { threeD: unasked }),
        new FunctionDefinition('AMORDEGRC', 6, 7, 'cost, date_purchased, first_period, salvage, period, rate, [basis]', 'Returns the depreciation of an asset in a French accounting period, with a coefficient for its life.', depreciation.amorDegrc, { threeD: unasked }),
        // ADR-0844: bonds, bills and other securities.
        new FunctionDefinition('ACCRINT', 6, 8, 'issue, first_interest, settlement, rate, par, frequency, [basis], [calc_method]', 'Returns the interest accrued on a security that pays it periodically.', securities.accrInt, { threeD: unasked }),
        new FunctionDefinition('ACCRINTM', 4, 5, 'issue, settlement, rate, par, [basis]', 'Returns the interest accrued on a security that pays it at maturity.', securities.accrIntM, { threeD: unasked }),
        new FunctionDefinition('COUPDAYBS', 3, 4, 'settlement, maturity, frequency, [basis]', 'Returns the days from the start of the coupon period to the settlement.', securities.coupDayBs, { threeD: unasked }),
        new FunctionDefinition('COUPDAYS', 3, 4, 'settlement, maturity, frequency, [basis]', 'Returns the days in the coupon period that holds the settlement.', securities.coupDays, { threeD: unasked }),
        new FunctionDefinition('COUPDAYSNC', 3, 4, 'settlement, maturity, frequency, [basis]', 'Returns the days from the settlement to the next coupon.', securities.coupDaysNc, { threeD: unasked }),
        new FunctionDefinition('COUPNCD', 3, 4, 'settlement, maturity, frequency, [basis]', 'Returns the date of the next coupon after the settlement.', securities.coupNcd, { threeD: unasked }),
        new FunctionDefinition('COUPNUM', 3, 4, 'settlement, maturity, frequency, [basis]', 'Returns the coupons payable between the settlement and the maturity.', securities.coupNum, { threeD: unasked }),
        new FunctionDefinition('COUPPCD', 3, 4, 'settlement, maturity, frequency, [basis]', 'Returns the date of the last coupon before the settlement.', securities.coupPcd, { threeD: unasked }),
        new FunctionDefinition('DISC', 4, 5, 'settlement, maturity, pr, redemption, [basis]', 'Returns the discount rate of a security.', securities.disc, { threeD: unasked }),
        new FunctionDefinition('DURATION', 5, 6, 'settlement, maturity, coupon, yld, frequency, [basis]', 'Returns the Macaulay duration of a bond in years.', securities.duration, { threeD: unasked }),
        new FunctionDefinition('INTRATE', 4, 5, 'settlement, maturity, investment, redemption, [basis]', 'Returns the interest rate of a fully invested security.', securities.intRate, { threeD: unasked }),
        new FunctionDefinition('MDURATION', 5, 6, 'settlement, maturity, coupon, yld, frequency, [basis]', 'Returns the modified duration of a bond.', securities.mDuration, { threeD: unasked }),
        new FunctionDefinition('ODDFPRICE', 8, 9, 'settlement, maturity, issue, first_coupon, rate, yld, redemption, frequency, [basis]', 'Returns the price of a bond with an odd first period.', securities.oddFPrice, { threeD: unasked }),
        new FunctionDefinition('ODDFYIELD', 8, 9, 'settlement, maturity, issue, first_coupon, rate, pr, redemption, frequency, [basis]', 'Returns the yield of a bond with an odd first period.', securities.oddFYield, { threeD: unasked }),
        new FunctionDefinition('ODDLPRICE', 7, 8, 'settlement, maturity, last_interest, rate, yld, redemption, frequency, [basis]', 'Returns the price of a bond with an odd last period.', securities.oddLPrice, { threeD: unasked }),
        new FunctionDefinition('ODDLYIELD', 7, 8, 'settlement, maturity, last_interest, rate, pr, redemption, frequency, [basis]', 'Returns the yield of a bond with an odd last period.', securities.oddLYield, { threeD: unasked }),
        new FunctionDefinition('PRICE', 6, 7, 'settlement, maturity, rate, yld, redemption, frequency, [basis]', 'Returns the price of a bond per 100 of face value.', securities.price, { threeD: unasked }),
        new FunctionDefinition('PRICEDISC', 4, 5, 'settlement, maturity, discount, redemption, [basis]', 'Returns the price of a discounted security per 100 of face value.', securities.priceDisc, { threeD: unasked }),
        new FunctionDefinition('PRICEMAT', 5, 6, 'settlement, maturity, issue, rate, yld, [basis]', 'Returns the price of a security that pays interest at maturity.', securities.priceMat, { threeD: unasked }),
        new FunctionDefinition('RECEIVED', 4, 5, 'settlement, maturity, investment, discount, [basis]', 'Returns the amount received at maturity for a fully invested security.', securities.received, { threeD: unasked }),
        new FunctionDefinition('TBILLEQ', 3, 3, 'settlement, maturity, discount', 'Returns the bond-equivalent yield of a Treasury bill.', securities.tBillEq, { threeD: unasked }),
        new FunctionDefinition('TBILLPRICE', 3, 3, 'settlement, maturity, discount', 'Returns the price of a Treasury bill per 100 of face value.', securities.tBillPrice, { threeD: unasked }),
        new FunctionDefinition('TBILLYIELD', 3, 3, 'settlement, maturity, pr', 'Returns the yield of a Treasury bill.', securities.tBillYield, { threeD: unasked }),
        new FunctionDefinition('YIELD', 6, 7, 'settlement, maturity, rate, pr, redemption, frequency, [basis]', 'Returns the yield of a bond.', securities.yieldOf, { threeD: unasked }),
        new FunctionDefinition('YIELDDISC', 4, 5, 'settlement, maturity, pr, redemption, [basis]', 'Returns the yearly yield of a discounted security.', securities.yieldDisc, { threeD: unasked }),
        new FunctionDefinition('YIELDMAT', 5, 6, 'settlement, maturity, issue, rate, pr, [basis]', 'Returns the yearly yield of a security that pays interest at maturity.', securities.yieldMat, { threeD: unasked }),
        // ADR-0845: LAMBDA, and the functions that call one.
        new FunctionDefinition('LAMBDA', 1, 254, 'parameter_or_calculation, ...', 'Writes a function, to be called where it stands, by a LET name or by MAP and its kin.', lambdas.lambdaFunction, { threeD: unasked, returnsReference: true }),
        new FunctionDefinition('MAP', 2, open, 'array1, lambda_or_array2, ...', 'Returns the array a LAMBDA makes of each value.', lambdas.map, { threeD: unasked }),
        new FunctionDefinition('REDUCE', 3, 3, '[initial_value], array, lambda', 'Reduces an array to one accumulated value by a LAMBDA.', lambdas.reduce, { threeD: unasked, returnsReference: true }),
        new FunctionDefinition('SCAN', 3, 3, '[initial_value], array, lambda', 'Returns every value REDUCE accumulates on its way.', lambdas.scan, { threeD: unasked }),
        new FunctionDefinition('BYROW', 2, 2, 'array, lambda', 'Returns what a LAMBDA answers for each row.', lambdas.byRow, { threeD: unasked }),
        new FunctionDefinition('BYCOL', 2, 2, 'array, lambda', 'Returns what a LAMBDA answers for each column.', lambdas.byCol, { threeD: unasked }),
        new FunctionDefinition('MAKEARRAY', 3, 3, 'rows, cols, lambda', 'Returns an array of the size asked, each value a LAMBDA\'s.', lambdas.makeArray, { threeD: unasked }),
        new FunctionDefinition('ISOMITTED', 1, 1, 'argument', 'Checks whether a LAMBDA\'s parameter was left out.', lambdas.isOmitted, { threeD: unasked }),
        // ADR-0846: a table grouped and totalled in one Formula.
        new FunctionDefinition('GROUPBY', 3, 8, 'row_fields, values, function, [field_headers], [total_depth], [sort_order], [filter_array], [field_relationship]', 'Groups rows by their fields and totals the values of each group.', grouping.groupBy, { threeD: unasked }),
        new FunctionDefinition('PIVOTBY', 4, 11, 'row_fields, col_fields, values, function, [field_headers], [row_total_depth], [row_sort_order], [col_total_depth], [col_sort_order], [filter_array], [relative_to]', 'Groups by rows and by columns and totals the values where they cross.', grouping.pivotBy, { threeD: unasked }),
    ];
}

let byName: ReadonlyMap<string, FunctionDefinition> | undefined;

function table(): ReadonlyMap<string, FunctionDefinition> {
    byName ??= new Map(declare().map(f => [ignoreCaseKey(f.name), f]));
    return byName;
}

/** The declared function of a name, read without regard to case; `undefined` for a name outside the set. */
export function findFunction(name: string): FunctionDefinition | undefined {
    return table().get(ignoreCaseKey(name));
}

/** Every declared function, in the ordinal order of its name. */
export function allFunctions(): readonly FunctionDefinition[] {
    return [...table().values()].toSorted((a, b) => compareOrdinal(a.name, b.name));
}
