using System.Globalization;
using Xunit;

namespace ExSheet.Engine.Tests;

/// <summary>
/// The functions an application declares (ADR-0843): how one is declared, called, recalculated and refused. The Script
/// Core's custom-functions.test.ts asks the same.
/// </summary>
public class CustomFunctionTests
{
    private static CustomArgument Number(string name, bool optional = false) => new(name, CustomArgumentKind.Number) { Optional = optional };

    private static CustomFunction Declare(string name, IReadOnlyList<CustomArgument> arguments, Func<CustomFunctionCall, CustomFunctionResult> calculate) =>
        new(name, $"What {name} is.", arguments, calculate);

    private static readonly CustomFunction Pv = Declare("Desk.Pv", [Number("amount"), Number("rate"), Number("years", optional: true)],
        call => call.Number(0) / Math.Pow(1 + call.Number(1), call.Has(2) ? call.Number(2) : 1));

    private static Workbook WorkbookOf(IReadOnlyList<CustomFunction> functions, params (string Cell, string Text)[] entries)
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"));
        workbook.SetCustomFunctions(functions);
        foreach (var (cell, text) in entries) Type(workbook, cell, text);
        return workbook;
    }

    private static void Type(Workbook workbook, string cell, string text) => workbook.Do("Sheet1", SheetEdit.Enter(CellAddress.Parse(cell), text));

    private static Value? ValueAt(Workbook workbook, string cell) => workbook.Shown.GetValue(CellAddress.Parse(cell));

    private static string[] Shown(Workbook workbook, params string[] cells) => [.. cells.Select(cell => ValueAt(workbook, cell)?.ToString() ?? "")];

    [Fact] // ADR-0843: called by its name in any case, and its arguments read as Excel's functions read theirs
    public void A_custom_function_is_called_as_excels_are()
    {
        var workbook = WorkbookOf([Pv], ("A1", "125"), ("A2", "25%"), ("A3", "=desk.pv(A1,A2)"), ("A4", "=DESK.PV(\"156.25\",25%,2)+1"), ("A5", "=DESK.PV(A9,1)"));
        Assert.Equal(["100", "101", "0"], Shown(workbook, "A3", "A4", "A5"));
        Assert.Equal("=desk.pv(A1,A2)", workbook.Shown.GetEntry(CellAddress.Parse("A3"))!.Formula);
    }

    [Fact] // ADR-0843: calculated again when a cell it reads changes, and not otherwise
    public void A_custom_function_is_calculated_when_its_arguments_change()
    {
        var calls = 0;
        var twice = Declare("TWICE", [Number("n")], call =>
        {
            calls++;
            return call.Number(0) * 2;
        });
        var workbook = WorkbookOf([twice], ("A1", "4"), ("B1", "=TWICE(A1)"), ("C1", "=B1+1"));
        Type(workbook, "D1", "9");
        Assert.Equal(1, calls);
        Type(workbook, "A1", "5");
        Assert.Equal(["10", "11"], Shown(workbook, "B1", "C1"));
        Assert.Equal(2, calls);
    }

    [Fact] // ADR-0843: the first Error Value among the arguments is the answer, and the function is not called
    public void An_error_value_among_the_arguments_is_the_answer()
    {
        var never = Declare("NEVER", [Number("a"), new("cells", CustomArgumentKind.Range)], _ => throw new InvalidOperationException("called"));
        var workbook = WorkbookOf([never], ("A1", "=NA()"), ("A2", "1"), ("B1", "=NEVER(1/0,A1:A2)"), ("B2", "=NEVER(1,A1:A2)"), ("B3", "=NEVER(\"x\",A2)"),
            ("B4", "=IFERROR(NEVER(1,A1:A2),\"caught\")"));
        Assert.Equal(["#DIV/0!", "#N/A", "#VALUE!", "caught"], Shown(workbook, "B1", "B2", "B3", "B4"));
        Assert.Empty(workbook.TakeFunctionFailures());
    }

    [Fact] // ADR-0843: an argument that takes Error Values hands them over
    public void Error_values_are_handed_over_where_they_are_taken()
    {
        var errors = Declare("ERRORS", [new("cells", CustomArgumentKind.Range) { TakesErrors = true }], call => (double)call.Range(0).Cast<Value?>().Count(v => v?.IsError == true));
        var kind = Declare("KIND", [new("value", CustomArgumentKind.Value) { TakesErrors = true }], call => call.Value(0)?.Kind.ToString() ?? "blank");
        var workbook = WorkbookOf([errors, kind], ("A1", "=NA()"), ("A2", "x"), ("B1", "=ERRORS(A1:A3)"), ("B2", "=ERRORS(NA())"), ("B3", "=KIND(A1)"), ("B4", "=KIND(A3)"), ("B5", "=KIND(A2)"));
        Assert.Equal(["1", "1", "Error", "blank", "Text"], Shown(workbook, "B1", "B2", "B3", "B4", "B5"));
    }

    [Fact] // ADR-0843: a range is read by row and column, and its numbers as SUM reads them
    public void A_range_is_read_by_row_and_column()
    {
        Value?[,]? seen = null;
        var look = Declare("LOOK", [new("cells", CustomArgumentKind.Range)], call =>
        {
            seen ??= call.Range(0);
            return call.Numbers(0).Sum();
        });
        var workbook = WorkbookOf([look], ("A1", "1"), ("B1", "x"), ("B2", "TRUE"), ("A3", "5"), ("D1", "=LOOK(A1:B3)"), ("D2", "=LOOK(A1:A3*2)"), ("D3", "=LOOK(7)"));
        Assert.Equal(["1", "x", "", "TRUE", "5", ""], seen!.Cast<Value?>().Select(v => v?.ToString() ?? ""));
        Assert.Equal(["6", "12", "7"], Shown(workbook, "D1", "D2", "D3"));
    }

    [Fact] // ADR-0843: another count of arguments is #VALUE!, and the last may repeat
    public void Another_count_of_arguments_is_value()
    {
        var joined = new CustomFunction("JOINED", "Joins.", [new("mark", CustomArgumentKind.Text), new("text", CustomArgumentKind.Text) { Optional = true }],
            call => string.Join(call.Text(0), Enumerable.Range(1, call.Count - 1).Select(call.Text))) { Repeats = true };
        var workbook = WorkbookOf([Pv, joined], ("A1", "=DESK.PV(1)"), ("A2", "=DESK.PV(1,2,3,4)"), ("A3", "=JOINED(\"-\",\"a\",\"b\",\"c\")"), ("A4", "=JOINED()"));
        Assert.Equal(["#VALUE!", "#VALUE!", "a-b-c", "#VALUE!"], Shown(workbook, "A1", "A2", "A3", "A4"));
    }

    [Fact] // ADR-0843: an array spills, and any Value a cell can show may be answered
    public void An_array_answered_spills()
    {
        var table = Declare("TABLE", [], _ => new Value[,] { { Value.FromText("a"), Value.FromNumber(1) }, { Value.FromBoolean(true), Value.FromError(ErrorValue.NA) } });
        var big = Declare("BIG", [], _ => double.PositiveInfinity);
        var none = Declare("NONE", [], _ => new Value[0, 0]);
        var workbook = WorkbookOf([table, big, none], ("A1", "=TABLE()"), ("D1", "=BIG()"), ("D2", "=NONE()"), ("D3", "=SUM(TABLE())"));
        Assert.Equal(["a", "1", "TRUE", "#N/A", "#NUM!", "#CALC!", "#N/A"], Shown(workbook, "A1", "B1", "A2", "B2", "D1", "D2", "D3"));
    }

    [Fact] // ADR-0843: what throws refuses the Formula, is caught by no Formula, and is handed on once
    public void A_function_that_throws_refuses_the_formula()
    {
        var broken = Declare("BROKEN", [], _ => throw new InvalidOperationException("no rate"));
        var wrong = Declare("WRONG", [Number("n", optional: true)], call => call.Number(0));
        var workbook = WorkbookOf([broken, wrong], ("A1", "=BROKEN()"), ("A2", "=IFERROR(BROKEN(),0)"), ("A3", "=A1&\"\""), ("A4", "=WRONG()"));
        Assert.All(["A1", "A2", "A3", "A4"], cell =>
        {
            Assert.Equal("#VALUE!", ValueAt(workbook, cell).ToString());
            Assert.True(ValueAt(workbook, cell)!.Value.IsRefused);
        });
        Assert.Collection(workbook.TakeFunctionFailures(),
            f => Assert.Equal(("BROKEN", "Sheet1", "A1", "no rate"), (f.Name, f.Sheet, f.Cell.ToString(), f.Error.Message)),
            f => Assert.Equal(("WRONG", "A4", true), (f.Name, f.Cell.ToString(), f.Error.Message.Contains("ask Has(0) before reading it"))));
        Assert.Empty(workbook.TakeFunctionFailures());
    }

    [Fact] // ADR-0843: an answer that is no Value refuses the Formula and says so
    public void An_answer_that_is_no_value_refuses_the_formula()
    {
        var nothing = WorkbookOf([Declare("STRANGE", [], _ => default)], ("A1", "=STRANGE()"));
        var circ = WorkbookOf([Declare("STRANGE", [], _ => ErrorValue.Circ)], ("A1", "=STRANGE()"));
        Assert.True(ValueAt(nothing, "A1")!.Value.IsRefused);
        Assert.Contains("answered nothing", Assert.Single(nothing.TakeFunctionFailures()).Error.Message);
        Assert.Contains("answered #CIRC!", Assert.Single(circ.TakeFunctionFailures()).Error.Message);
    }

    [Fact] // ADR-0843: one that waits for its data shows #GETTING_DATA, which nothing catches, until it is recalculated
    public void A_function_may_wait_for_its_data()
    {
        double? rate = null;
        var workbook = WorkbookOf([Declare("FIXING", [], _ => rate is { } r ? r : ErrorValue.GettingData)], ("A1", "=FIXING()"), ("A2", "=IFERROR(FIXING(),0)"), ("A3", "=A1*2"));
        Assert.Equal(["#GETTING_DATA", "#GETTING_DATA", "#GETTING_DATA"], Shown(workbook, "A1", "A2", "A3"));
        rate = 5;
        var change = workbook.RecalculateFunctions("fixing");
        Assert.Equal(["5", "5", "10"], Shown(workbook, "A1", "A2", "A3"));
        Assert.Equal(["A1", "A2", "A3"], change.For(workbook.Shown).ValueChanges.Select(a => a.ToString()));
        Assert.Throws<ArgumentException>(() => workbook.RecalculateFunctions("OTHER"));
    }

    [Fact] // ADR-0843: one declared volatile is calculated at every change
    public void A_volatile_function_is_calculated_at_every_change()
    {
        var calls = 0;
        var workbook = WorkbookOf([new CustomFunction("TICK", "Counts.", [], _ => (double)++calls) { Volatile = true }], ("A1", "=TICK()"));
        var before = calls;
        Type(workbook, "C1", "1");
        Assert.True(calls > before);
        Assert.Equal([calls.ToString(CultureInfo.InvariantCulture)], Shown(workbook, "A1"));
    }

    private static string[] Flagged(Workbook workbook) =>
        [.. new[] { "A1", "A2", "A3" }.Where(cell => workbook.Shown.GetLook(CellAddress.Parse(cell)).Bold == true)];

    private static void Rule(Workbook workbook, string formula) => workbook.Do("Sheet1",
        SheetEdit.SetConditionalFormats([new ConditionalFormat([CellRange.Parse("A1:A3")], new FormulaCondition(formula), new ConditionalLook { Bold = true })]));

    private static bool Moves(Workbook workbook, WorkbookChange change) => change.For(workbook.Shown).ReformatsUnnamedRows;

    [Fact] // ADR-0770 section 2, ADR-0843: a rule's Formula calls one, and the rows may look another way when it is declared or taken away
    public void A_conditional_format_calls_a_custom_function()
    {
        var over = Declare("DESK.OVER", [Number("n")], call => call.Number(0) > 4);
        var workbook = WorkbookOf([], ("A1", "3"), ("A2", "5"), ("A3", "9"));
        Rule(workbook, "=DESK.OVER(A1)");
        Assert.Empty(Flagged(workbook));
        Assert.True(Moves(workbook, workbook.SetCustomFunctions([over])));
        Assert.Equal(["A2", "A3"], Flagged(workbook));
        Assert.False(Moves(workbook, workbook.SetCustomFunctions([over])));
        Assert.True(Moves(workbook, workbook.SetCustomFunctions([])));
        Assert.Empty(Flagged(workbook));
    }

    [Fact] // ADR-0770 section 2, ADR-0843: a rule whose function waits for its data holds on nothing, and is judged again when it is named
    public void A_conditional_format_waits_for_a_custom_function()
    {
        double? limit = null;
        var workbook = WorkbookOf([Declare("DESK.OVER", [Number("n")], call => limit is { } most ? call.Number(0) > most : ErrorValue.GettingData)], ("A1", "3"), ("A2", "5"), ("A3", "9"));
        Rule(workbook, "=NOT(DESK.OVER(A1))");
        Assert.Empty(Flagged(workbook));
        limit = 4;
        Assert.True(Moves(workbook, workbook.RecalculateFunctions("desk.over")));
        Assert.Equal(["A1"], Flagged(workbook));
    }

    [Fact] // ADR-0770 section 3, ADR-0843: a rule whose function is volatile is judged at every change
    public void A_volatile_function_in_a_conditional_format_is_judged_at_every_change()
    {
        var limit = 4;
        var workbook = WorkbookOf([new CustomFunction("DESK.OVER", "Whether a number is over the limit.", [Number("n")], call => call.Number(0) > limit) { Volatile = true }],
            ("A1", "3"), ("A2", "5"), ("A3", "9"));
        Rule(workbook, "=DESK.OVER(A1)");
        Assert.Equal(["A2", "A3"], Flagged(workbook));
        limit = 8;
        Assert.True(Moves(workbook, workbook.RecalculateVolatile()));
        Assert.Equal(["A3"], Flagged(workbook));
    }

    [Fact] // ADR-0770 section 2, ADR-0843: a rule whose function throws holds on nothing, and the failure names the cell it was judged for
    public void A_function_that_throws_in_a_conditional_format_is_handed_on()
    {
        var workbook = WorkbookOf([Declare("DESK.FAILS", [], _ => throw new InvalidOperationException("no curve today"))], ("A1", "3"));
        Rule(workbook, "=NOT(IFERROR(DESK.FAILS(),FALSE))");
        Assert.Empty(Flagged(workbook));
        var failure = Assert.Single(workbook.TakeFunctionFailures());
        Assert.Equal(("DESK.FAILS", "Sheet1", "A1", "no curve today"), (failure.Name, failure.Sheet, failure.Cell.ToString(), failure.Error.Message));
    }

    [Fact] // ADR-0770 section 3, ADR-0845: a rule may be a LAMBDA's, and a RANDARRAY in one is drawn again at every change
    public void A_conditional_format_may_be_a_lambdas()
    {
        var workbook = WorkbookOf([Declare("DESK.OVER", [Number("n")], call => call.Number(0) > 4)], ("A1", "3"), ("A2", "5"), ("A3", "9"));
        Rule(workbook, "=LAMBDA(x,DESK.OVER(x+1))(A1)");
        Assert.Equal(["A2", "A3"], Flagged(workbook));
        Rule(workbook, "=RANDARRAY()>2");
        Assert.True(Moves(workbook, workbook.RecalculateVolatile()));
    }

    private static readonly CustomFunction Even = Declare("DESK.EVEN", [Number("n")], call => call.Number(0) % 2 == 0);

    private static void Allow(Workbook workbook, string formula) =>
        workbook.Do("Sheet1", SheetEdit.SetDataValidations([new DataValidation([CellRange.Parse("A1:A3")], new CustomRule(formula))]));

    private static bool Breaks(Workbook workbook, string cell, string typed) => workbook.JudgeEntry("Sheet1", CellAddress.Parse(cell), typed) is not null;

    [Fact] // ADR-0773 section 2, ADR-0843: a Data Validation's rule calls one, once it is declared
    public void A_data_validation_calls_a_custom_function()
    {
        var workbook = WorkbookOf([], ("A1", "3"));
        Allow(workbook, "=DESK.EVEN(A1)");
        workbook.SetCustomFunctions([Even]);
        Assert.False(Breaks(workbook, "A2", "4"));
        Assert.True(Breaks(workbook, "A2", "5"));
        Assert.True(workbook.Shown.BreaksValidation(CellAddress.Parse("A1")));
        Assert.Equal([""], Shown(workbook, "A2"));
    }

    [Fact] // ADR-0773 section 2, ADR-0843: a rule whose function waits or throws lets the entry in, and what was thrown is handed on
    public void A_data_validation_whose_function_cannot_answer_lets_the_entry_in()
    {
        var waits = WorkbookOf([Declare("DESK.EVEN", [Number("n")], _ => ErrorValue.GettingData)]);
        Allow(waits, "=DESK.EVEN(A1)");
        Assert.False(Breaks(waits, "A2", "5"));
        var throws = WorkbookOf([Declare("DESK.EVEN", [Number("n")], _ => throw new InvalidOperationException("no list today"))]);
        Allow(throws, "=DESK.EVEN(A1)");
        Assert.False(Breaks(throws, "A2", "5"));
        Assert.Equal("A2", Assert.Single(throws.TakeFunctionFailures()).Cell.ToString());
    }

    [Fact] // ADR-0773 section 2, ADR-0843: an entry only tried calls no function it does not reach, a volatile one included
    public void An_entry_only_tried_moves_no_volatile_functions_answer()
    {
        var calls = 0;
        var workbook = WorkbookOf([Even, new CustomFunction("DESK.TICK", "Counts.", [], _ => (double)++calls) { Volatile = true }], ("C1", "=DESK.TICK()"));
        Allow(workbook, "=DESK.EVEN(A1)");
        var (value, before) = (Shown(workbook, "C1"), calls);
        Assert.True(Breaks(workbook, "A2", "5"));
        Assert.Equal(value, Shown(workbook, "C1"));
        Assert.Equal(before, calls);
        Type(workbook, "A2", "4");
        Assert.NotEqual(value, Shown(workbook, "C1"));
    }

    [Fact] // ADR-0843: declared later answers the Formulas that called it, and taken away leaves #NAME?
    public void A_function_may_be_declared_later_and_taken_away()
    {
        var workbook = WorkbookOf([], ("A1", "=DESK.PV(125,25%)"), ("A2", "=A1+1"));
        Assert.Equal(["#NAME?"], Shown(workbook, "A1"));
        workbook.SetCustomFunctions([Pv]);
        Assert.Equal(["101"], Shown(workbook, "A2"));
        Assert.Empty(workbook.SetCustomFunctions([Pv]).For(workbook.Shown).Recalculated);
        workbook.SetCustomFunctions([]);
        Assert.Equal(["#NAME?"], Shown(workbook, "A2"));
        Type(workbook, "A1", "1");
        workbook.SetCustomFunctions([Pv]);
        Assert.Equal(["2"], Shown(workbook, "A2"));
    }

    [Fact] // ADR-0843: it may not change the Workbook that calls it
    public void A_function_may_not_change_the_workbook()
    {
        Workbook? workbook = null;
        workbook = WorkbookOf([Declare("MEDDLE", [], _ =>
        {
            Type(workbook!, "C1", "1");
            return 1;
        })]);
        Type(workbook, "A1", "=MEDDLE()");
        Assert.Equal(["#VALUE!", ""], Shown(workbook, "A1", "C1"));
        Assert.Contains("changes the Workbook while a Formula calls it", Assert.Single(workbook.TakeFunctionFailures()).Error.Message);
    }

    [Fact] // ADR-0843: Excel has no such function to say what a 3D Reference is to it, so the Formula is refused
    public void A_3d_reference_is_refused()
    {
        var workbook = new Workbook(CultureInfo.GetCultureInfo("en-US"), ["Sheet1", "Sheet2"]);
        workbook.SetCustomFunctions([Declare("TOTAL", [new("cells", CustomArgumentKind.Range)], call => (double)call.Numbers(0).Count)]);
        Type(workbook, "A1", "=TOTAL(Sheet1:Sheet2!B1)");
        Type(workbook, "A2", "=TOTAL(Sheet2!B1:B3)");
        Assert.True(ValueAt(workbook, "A1")!.Value.IsRefused);
        Assert.Equal(["0"], Shown(workbook, "A2"));
    }

    [Theory] // ADR-0843: a name Excel has, or that no Formula could call, is refused
    [InlineData("SUM", "Excel has a function of that name")]
    [InlineData("CUBEVALUE", "Excel has a function of that name")]
    [InlineData("TRUE", "Excel has a function of that name")]
    [InlineData("AB12", "reads as a cell's address")]
    [InlineData("R1C1", "reads as a cell's address")]
    [InlineData("_xlfn.X", "a name is letters")]
    [InlineData("A B", "a name is letters")]
    [InlineData("利回り", "a name is letters")]
    public void A_name_no_formula_could_call_is_refused(string name, string why) =>
        Assert.Contains(why, Assert.Throws<ArgumentException>(() => WorkbookOf([Declare(name, [], _ => 1)])).Message);

    [Fact] // ADR-0843: arguments that contradict themselves are refused
    public void Arguments_that_contradict_themselves_are_refused()
    {
        static string Refusal(params CustomFunction[] functions) => Assert.Throws<ArgumentException>(() => WorkbookOf(functions)).Message;
        Assert.Contains("follows one that may be left out", Refusal(Declare("F.X", [Number("a", optional: true), Number("b")], _ => 1)));
        Assert.Contains("names two arguments", Refusal(Declare("F.X", [Number("a"), Number("A")], _ => 1)));
        Assert.Contains("no last argument to repeat", Refusal(new CustomFunction("F.X", "", [], _ => 1) { Repeats = true }));
        Assert.Contains("which is no Error Value", Refusal(Declare("F.X", [new("a", CustomArgumentKind.Number) { TakesErrors = true }], _ => 1)));
        Assert.Contains("declared twice", Refusal(Pv, Declare("DESK.PV", [], _ => 1)));
    }

    [Fact] // ADR-0843, ADR-0051, ADR-0058: completion offers it, with its hint and its argument's values
    public void Completion_offers_it()
    {
        var spread = Declare("DESK.SPREAD", [new("id", CustomArgumentKind.Text), new("side", CustomArgumentKind.Text) { Values = [new("\"bid\"", "\"bid\" - What it sells at")] }], _ => 1);
        var sheet = WorkbookOf([spread, Pv]).Shown;
        Assert.Equal([("DESK.PV", "DESK.PV("), ("DESK.SPREAD", "DESK.SPREAD(")], sheet.Complete("=des", 4)!.Candidates.Select(c => (c.Name, c.InsertText)));
        Assert.Equal(("rate", "DESK.PV(amount, rate, [years])"), (sheet.HintAt("=DESK.PV(1,", 11)!.CurrentArgument, sheet.HintAt("=DESK.PV(1,", 11)!.Function.Signature));
        Assert.Equal(["\"bid\""], sheet.Complete("=DESK.SPREAD(\"a\",", 17)!.Candidates.Select(c => c.InsertText));
    }

    [Fact] // ADR-0843: a copy of the Workbook without the application's code shows the answers it is given, until they are recalculated
    public void A_copy_takes_the_answers_of_the_other_engine()
    {
        var workbook = WorkbookOf([], ("A1", "=DESK.PV(125,25%)"), ("A2", "=A1+1"), ("C1", "=TABLE()"), ("E1", "=SUM(C1#)"), ("A5", "=BROKEN()"));
        workbook.TakeCustomFunctionResults(SheetWire.ReadCustomFunctionResults(
            """[{"sheet":"Sheet1","cell":"A1","rows":[[100]]},{"sheet":"Sheet1","cell":"C1","rows":[["a",1],[2,3]]},{"sheet":"Sheet1","cell":"A5","rows":[[{"error":"#VALUE!","refused":true}]]}]"""));
        Assert.Equal(["100", "101", "a", "3", "6", "#VALUE!"], Shown(workbook, "A1", "A2", "C1", "D2", "E1", "A5"));
        Assert.True(ValueAt(workbook, "A5")!.Value.IsRefused);
        Type(workbook, "A1", "=DESK.PV(125,25%)+0");
        Assert.Equal(["#NAME?"], Shown(workbook, "A2"));
    }
}
