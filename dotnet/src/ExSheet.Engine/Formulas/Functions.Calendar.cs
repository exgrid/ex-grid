namespace ExSheet.Engine.Formulas;

/// <summary>
/// WEEKNUM, ISOWEEKNUM, DAYS360, NETWORKDAYS.INTL, WORKDAY.INTL, DATEVALUE and TIMEVALUE, admitted
/// from Microsoft's documentation (ADR-0840).
/// </summary>
internal static partial class FunctionLibrary
{
    /// <summary>
    /// A date argument cut down to its day; one outside 0 to 31 December 9999 is <c>#NUM!</c>. A boolean
    /// is refused, as no page says how it is read.
    /// </summary>
    private static bool TryDay(FunctionCall call, int index, out int serial, out Operand failure)
    {
        serial = 0;
        if (!TryScalar(call, index, out var value, out failure)) return false;
        if (value is { Kind: ValueKind.Boolean })
        {
            failure = call.Evaluator.Refuse();
            return false;
        }
        if (!TryNumber(call, index, out var number, out failure)) return false;
        number = Math.Floor(number);
        if (number < 0 || number > DateSerial.Maximum)
        {
            failure = Operand.Of(ErrorValue.Num);
            return false;
        }
        serial = (int)number;
        return true;
    }

    /// <summary>The serial of 1 January of a year from 1900 to 9999.</summary>
    private static int NewYear(int year) => DateSerial.FromDate(year, 1, 1)!.Value;

    /// <summary>The first day of the week a <c>return_type</c> of WEEKNUM counts from, 0 for Sunday; <see langword="null"/> for a number that is no type.</summary>
    private static int? WeekStart(double type) => type switch
    {
        1 or 17 => 0,
        2 or 11 => 1,
        12 => 2,
        13 => 3,
        14 => 4,
        15 => 5,
        16 => 6,
        _ => null,
    };

    /// <summary>
    /// WEEKNUM: the week holding 1 January is week 1, and weeks begin on the day <c>return_type</c>
    /// says; type 21 is ISOWEEKNUM. Another type is <c>#NUM!</c>. Refused: serial 0, a day of no week.
    /// </summary>
    private static Operand WeekNum(FunctionCall call)
    {
        if (!TryDay(call, 0, out var serial, out var failure)) return failure;
        var type = 1.0;
        if (call.Has(1) && !TryNumber(call, 1, out type, out failure)) return failure;
        type = Math.Truncate(type);
        if (type == 21) return IsoWeek(call, serial);
        if (WeekStart(type) is not { } start) return Operand.Of(ErrorValue.Num);
        if (serial == 0) return call.Evaluator.Refuse();
        var first = NewYear(DateSerial.ToDate(serial).Year);
        return Operand.Of(Value.FromNumber(((serial - first + ((DateSerial.DayOfWeek(first) - start + 7) % 7)) / 7) + 1));
    }

    private static Operand IsoWeekNum(FunctionCall call) =>
        TryDay(call, 0, out var serial, out var failure) ? IsoWeek(call, serial) : failure;

    /// <summary>
    /// The ISO 8601 week: weeks begin on Monday, and week 1 holds the year's first Thursday. Refused
    /// before 1 March 1900, where Excel's days of the week are not the calendar's.
    /// </summary>
    private static Operand IsoWeek(FunctionCall call, int serial)
    {
        if (serial <= 60) return call.Evaluator.Refuse();
        var thursday = serial + 3 - ((DateSerial.DayOfWeek(serial) + 6) % 7);
        // The Thursday of the last week of 9999 lies in that year: 31 December 9999 is a Friday.
        return Operand.Of(Value.FromNumber(((thursday - NewYear(DateSerial.ToDate(thursday).Year)) / 7) + 1));
    }

    /// <summary>
    /// DAYS360: the days between two dates in a year of twelve 30-day months. By the US method
    /// (<c>method</c> FALSE or left out) a start on the 31st is the 30th, and an end on the 31st is the
    /// 1st of the next month where the start is before the 30th, and the 30th otherwise; by the European
    /// method each 31st is the 30th. A start after the end gives a negative number. Refused: serial 0, and
    /// under the US method a date on February's last day, for which the documentation's rule and the known
    /// answers part, and a start after the end where taking the dates the other way round gives another
    /// number.
    /// </summary>
    private static Operand Days360(FunctionCall call)
    {
        if (!TryDay(call, 0, out var start, out var failure)) return failure;
        if (!TryDay(call, 1, out var end, out failure)) return failure;
        if (start == 0 || end == 0) return call.Evaluator.Refuse();
        var european = false;
        if (call.Has(2))
        {
            if (!TryScalar(call, 2, out var method, out failure)) return failure;
            if (method is { } given && !TryTruth(given, out european)) return Operand.Of(ErrorValue.Value);
        }
        var first = DateSerial.ToDate(start);
        var last = DateSerial.ToDate(end);
        var months = ((last.Year - first.Year) * 360) + ((last.Month - first.Month) * 30);
        if (european) return Operand.Of(Value.FromNumber(months + Math.Min(last.Day, 30) - Math.Min(first.Day, 30)));
        if (IsFebruaryEnd(first) || IsFebruaryEnd(last)) return call.Evaluator.Refuse();
        var days = Between(first.Day, last.Day);
        if (start > end && days != -Between(last.Day, first.Day)) return call.Evaluator.Refuse();
        return Operand.Of(Value.FromNumber(months + days));

        static bool IsFebruaryEnd((int Year, int Month, int Day) date) => date.Month == 2 && date.Day >= DateTime.DaysInMonth(date.Year, 2);
        static int Between(int from, int to) => (to == 31 && from >= 30 ? 30 : to) - Math.Min(from, 30);
    }

    /// <summary>
    /// The <c>weekend</c> argument of NETWORKDAYS.INTL and WORKDAY.INTL, Sunday first: a number, 1 to 7
    /// for two days off from Saturday and Sunday on and 11 to 17 for one from Sunday on, 1 when left out,
    /// another <c>#NUM!</c>; or a text of seven characters from Monday, <c>1</c> a day off and <c>0</c> a
    /// workday, another <c>#VALUE!</c>. Refused: a boolean, and a blank cell.
    /// </summary>
    private static bool TryWeekend(FunctionCall call, int index, out bool[] off, out Operand failure)
    {
        off = new bool[7];
        failure = default;
        var number = 1.0;
        if (call.Has(index))
        {
            if (!TryScalar(call, index, out var given, out failure)) return false;
            if (given is not { Kind: ValueKind.Number or ValueKind.Text } value)
            {
                failure = call.Evaluator.Refuse();
                return false;
            }
            if (value.Kind == ValueKind.Text)
            {
                if (value.Text.Length != 7 || value.Text.Any(c => c is not ('0' or '1')))
                {
                    failure = Operand.Of(ErrorValue.Value);
                    return false;
                }
                for (var day = 0; day < 7; day++) off[day] = value.Text[(day + 6) % 7] == '1';
                return true;
            }
            number = Math.Truncate(value.Number);
        }
        if (number is >= 1 and <= 7)
        {
            off[((int)number + 5) % 7] = true;
            off[((int)number + 6) % 7] = true;
            return true;
        }
        if (number is >= 11 and <= 17)
        {
            off[(int)number - 11] = true;
            return true;
        }
        failure = Operand.Of(ErrorValue.Num);
        return false;
    }

    /// <summary>NETWORKDAYS.INTL: as NETWORKDAYS, over the days off <c>weekend</c> names; none is a workday where every day is off.</summary>
    private static Operand NetworkDaysIntl(FunctionCall call)
    {
        if (!TryWorkdayDate(call, 0, out var start, out var failure)) return failure;
        if (!TryWorkdayDate(call, 1, out var end, out failure)) return failure;
        if (!TryWeekend(call, 2, out var off, out failure)) return failure;
        if (!TryHolidays(call, 3, out var holidays, out failure)) return failure;
        var (from, to, sign) = start <= end ? (start, end, 1) : (end, start, -1);
        var weeks = (to - from + 1) / 7;
        var count = weeks * off.Count(o => !o);
        for (var serial = from + (weeks * 7); serial <= to; serial++)
        {
            if (!off[DateSerial.DayOfWeek(serial)]) count++;
        }
        count -= holidays.Count(h => h >= from && h <= to && !off[DateSerial.DayOfWeek(h)]);
        return Operand.Of(Value.FromNumber(sign * count));
    }

    /// <summary>WORKDAY.INTL: as WORKDAY, over the days off <c>weekend</c> names; a week with no workday is <c>#VALUE!</c>.</summary>
    private static Operand WorkdayIntl(FunctionCall call)
    {
        if (!TryWorkdayDate(call, 0, out var start, out var failure)) return failure;
        if (!TryNumber(call, 1, out var days, out failure)) return failure;
        if (!TryWeekend(call, 2, out var off, out failure)) return failure;
        if (off.All(o => o)) return Operand.Of(ErrorValue.Value);
        if (!TryHolidays(call, 3, out var holidays, out failure)) return failure;
        var step = days < 0 ? -1 : 1;
        var remaining = Math.Abs(Math.Truncate(days));
        var serial = start;
        while (remaining > 0)
        {
            serial += step;
            if (serial < 0 || serial > DateSerial.Maximum) return Operand.Of(ErrorValue.Num);
            if (!off[DateSerial.DayOfWeek(serial)] && !holidays.Contains(serial)) remaining--;
        }
        return Operand.Of(Value.FromNumber(serial));
    }

    /// <summary>
    /// The serial a text's date and time make, for DATEVALUE and TIMEVALUE: the text read as a typed date
    /// or time is, under the Sheet's culture. A Value that is no text, an empty text and a text that is a
    /// number are <c>#VALUE!</c>. Refused: any other text the Sheet does not read as a date, since Excel
    /// reads more forms of one than it does.
    /// </summary>
    private static bool TryDateText(FunctionCall call, out double serial, out Operand failure)
    {
        serial = 0;
        if (!TryScalar(call, 0, out var value, out failure)) return false;
        if (value is not { Kind: ValueKind.Text } given)
        {
            failure = Operand.Of(ErrorValue.Value);
            return false;
        }
        var text = given.Text.Trim(' ');
        var culture = call.Evaluator.Culture;
        if (ConstantParser.TryParseDateTime(text, culture, DateTime.Today.Year, out serial, out _)) return true;
        // A typed date that names its month takes no time after it; the text of one does.
        var space = text.IndexOf(' ');
        if (space > 0
            && ConstantParser.TryParseDateTime(text[..space], culture, DateTime.Today.Year, out var day, out _) && day >= 1
            && ConstantParser.TryParseDateTime(text[space..].Trim(' '), culture, DateTime.Today.Year, out var time, out _) && time < 1)
        {
            serial = day + time;
            return true;
        }
        serial = 0;
        failure = text.Length == 0 || ConstantParser.TryParseNumber(text, culture, out _) ? Operand.Of(ErrorValue.Value) : call.Evaluator.Refuse();
        return false;
    }

    /// <summary>DATEVALUE: the serial of the day a text names, its time left out. Refused: a text that is a time alone.</summary>
    private static Operand DateValue(FunctionCall call)
    {
        if (!TryDateText(call, out var serial, out var failure)) return failure;
        return serial < 1 ? call.Evaluator.Refuse() : Operand.Of(Value.FromNumber(Math.Floor(serial)));
    }

    /// <summary>TIMEVALUE: the fraction of a day a text's time is, its date left out. Refused: a text that is a date alone.</summary>
    private static Operand TimeValue(FunctionCall call)
    {
        if (!TryDateText(call, out var serial, out var failure)) return failure;
        var fraction = serial - Math.Floor(serial);
        return fraction == 0 && serial != 0 ? call.Evaluator.Refuse() : Operand.Of(Value.FromNumber(fraction));
    }
}
