using System.Globalization;

namespace ExSheet.Engine.Formulas;

/// <summary>Thrown where a pattern, or a text it meets, has no one answer; the function that reads the pattern refuses.</summary>
internal sealed class RegularExpressionRefusedException() : Exception("A regular expression is refused.");

/// <summary>
/// The regular expressions of REGEXTEST, REGEXEXTRACT and REGEXREPLACE (the Script Core's <c>regular-expression.ts</c>;
/// ADR-0842). Excel reads PCRE2's. Neither platform's own engine does, and the two differ, so both engines carry this
/// one: PCRE2's syntax read into a small program, run by backtracking in PCRE2's order, with a limit on its steps. What
/// is not read here, and a character PCRE2 takes one way or another by options Excel does not publish, is refused.
/// </summary>
internal sealed class RegularExpression
{
    private const int MostInstructions = 5000;
    private const int MostSteps = 1_000_000;
    private const int MostDepth = 60;
    private const int MostRepeats = 65_535;
    private const int MostBehind = 255;

    /// <summary>No bound: a repeat's most, and the most characters of a node nothing bounds.</summary>
    private const int Unbounded = int.MaxValue;

    private readonly List<Instruction> program;
    private readonly int slots;

    /// <summary>How many capturing groups it has.</summary>
    public int Groups { get; }

    /// <summary>The names of its groups, with their numbers.</summary>
    public IReadOnlyDictionary<string, int> Names { get; }

    /// <summary>Reads a pattern; one that is no pattern, or that is not read here, throws <see cref="RegularExpressionRefusedException"/>.</summary>
    public RegularExpression(string pattern, bool ignoreCase)
    {
        var reader = new PatternReader(pattern, ignoreCase);
        var node = reader.Read();
        Groups = reader.Groups;
        Names = reader.Names;
        var compiler = new Compiler(2 * (Groups + 1));
        program = compiler.Compile(node);
        slots = compiler.Slots;
    }

    /// <summary>
    /// The matches of a text from its start, one after another: where each stands, its groups with it, -1 for one that
    /// took no part. Stops after <paramref name="most"/>. A match of nothing is the last given, as what follows one is not agreed.
    /// </summary>
    public List<int[]> Matches(string text, int most)
    {
        var run = new Run(text);
        var found = new List<int[]>();
        var from = 0;
        for (var at = 0; at <= text.Length && found.Count < most; at++)
        {
            if (at < from) continue;
            var held = new int[slots];
            Array.Fill(held, -1);
            var end = run.At(program, at, held, null);
            if (end < 0) continue;
            found.Add([at, end, .. held[2..(2 * (Groups + 1))]]);
            if (end == at) break;
            from = end;
        }
        return found;
    }

    private static Exception Refused() => new RegularExpressionRefusedException();

    private static bool IsLetter(int c) => c is (>= 'A' and <= 'Z') or (>= 'a' and <= 'z');

    private static bool IsDigit(int c) => c is >= '0' and <= '9';

    private static bool IsSurrogate(int c) => c is >= 0xD800 and <= 0xDFFF;

    /// <summary>The characters outside ASCII that every folding leaves alone: Japanese and Chinese writing and its punctuation, Hangul, full-width signs and digits, half-width kana.</summary>
    private static readonly (int From, int To)[] Uncased = [(0x2010, 0x203E), (0x3000, 0x9FFF), (0xAC00, 0xD7A3), (0xFF01, 0xFF20), (0xFF61, 0xFF9F)];

    /// <summary>Whether no case folding changes the character: ASCII's folding is known, so of the others only those listed.</summary>
    private static bool IsUncased(int c) => c < 0x80 ? !IsLetter(c) : Within(Uncased, c);

    /// <summary>Whether a case-blind comparison of the text has one answer: ASCII, and characters without case.</summary>
    public static bool FoldsKnown(string text) => text.All(c => c < 0x80 || IsUncased(c));

    /// <summary>The first of the ten digits of each writing that has its own, below U+10000.</summary>
    private static readonly int[] DigitZeros =
    [
        0x660, 0x6F0, 0x7C0, 0x966, 0x9E6, 0xA66, 0xAE6, 0xB66, 0xBE6, 0xC66, 0xCE6, 0xD66, 0xDE6, 0xE50, 0xED0, 0xF20, 0x1040, 0x1090,
        0x17E0, 0x1810, 0x1946, 0x19D0, 0x1A80, 0x1A90, 0x1B50, 0x1BB0, 0x1C40, 0x1C50, 0xA620, 0xA8D0, 0xA900, 0xA9D0, 0xA9F0, 0xAA50,
        0xABF0, 0xFF10,
    ];

    private static readonly (int From, int To)[] SpacesBeyondAscii =
    [
        (0x85, 0x85), (0xA0, 0xA0), (0x1680, 0x1680), (0x180E, 0x180E), (0x2000, 0x200A), (0x2028, 0x2029), (0x202F, 0x202F), (0x205F, 0x205F), (0x3000, 0x3000),
    ];

    /// <summary>Punctuation and spaces beyond ASCII, no part of a word in any reading.</summary>
    private static readonly (int From, int To)[] NeverWord = [(0x2010, 0x2027), (0x3000, 0x3003), (0x3008, 0x3011), (0x3014, 0x301B), (0xFF01, 0xFF0F)];

    private static bool Within(IReadOnlyList<(int From, int To)> ranges, int c)
    {
        foreach (var (from, to) in ranges)
        {
            if (c >= from && c <= to) return true;
        }
        return false;
    }

    private enum ClassName { Digit, Word, Space, Alpha, Alnum, Upper, Lower, Punct, XDigit }

    /// <summary>One character's place: ranges of UTF-16 units and named classes, all negated or none.</summary>
    private sealed record CharacterSet(IReadOnlyList<(int From, int To)> Ranges, IReadOnlyList<(ClassName Name, bool Negated)> Classes, bool Negated, bool IgnoreCase)
    {
        public bool Holds(int c)
        {
            var found = Within(Ranges, c);
            if (!found && IgnoreCase)
            {
                if (IsLetter(c)) found = Within(Ranges, c ^ 0x20);
                else if (c >= 0x80 && !IsUncased(c)) throw Refused();
            }
            var unknown = IsSurrogate(c) && Negated;
            foreach (var (name, negated) in Classes)
            {
                if (ClassHolds(name, c, IgnoreCase) is not { } held) unknown = true;
                else if (held != negated) found = true;
            }
            if (unknown && (!found || IsSurrogate(c))) throw Refused();
            return found != Negated;
        }
    }

    /// <summary>Whether a class holds the character; null where PCRE2 answers by an option Excel does not publish, whether its classes are ASCII's or Unicode's.</summary>
    private static bool? ClassHolds(ClassName name, int c, bool ignoreCase)
    {
        if (c >= 0x80)
        {
            if (IsSurrogate(c)) return null;
            return name switch
            {
                ClassName.Digit => DigitZeros.Any(zero => c >= zero && c < zero + 10) ? null : false,
                ClassName.Space => Within(SpacesBeyondAscii, c) ? null : false,
                ClassName.Word => Within(NeverWord, c) ? false : null,
                _ => null,
            };
        }
        return name switch
        {
            ClassName.Digit => IsDigit(c),
            ClassName.Word => IsLetter(c) || IsDigit(c) || c == '_',
            ClassName.Space => c is ' ' or (>= 0x09 and <= 0x0D),
            ClassName.Alpha => IsLetter(c),
            ClassName.Alnum => IsLetter(c) || IsDigit(c),
            ClassName.Upper => ignoreCase ? IsLetter(c) : c is >= 'A' and <= 'Z',
            ClassName.Lower => ignoreCase ? IsLetter(c) : c is >= 'a' and <= 'z',
            ClassName.Punct => c is > 0x20 and < 0x7F && !IsLetter(c) && !IsDigit(c),
            ClassName.XDigit => IsDigit(c) || c is (>= 'A' and <= 'F') or (>= 'a' and <= 'f'),
            _ => throw new ArgumentOutOfRangeException(nameof(name)),
        };
    }

    private enum Assertion { Start, LineStart, End, LineEnd, TextEnd, WordEdge, NotWordEdge }

    private abstract record Node;
    private sealed record SetNode(CharacterSet Set) : Node;
    private sealed record AnyNode(bool NewLines) : Node;
    private sealed record AssertNode(Assertion Assertion) : Node;
    private sealed record SequenceNode(IReadOnlyList<Node> Parts) : Node;
    private sealed record ChoiceNode(IReadOnlyList<Node> Options) : Node;
    private sealed record CaptureNode(int Group, Node Inner) : Node;
    private sealed record RepeatNode(Node Inner, int Least, int Most, bool Lazy) : Node;
    private sealed record AtomicNode(Node Inner) : Node;
    private sealed record LookNode(Node Inner, bool Behind, bool Negated) : Node;
    private sealed record AgainNode(int Group, bool IgnoreCase) : Node;

    private abstract class Instruction;
    private sealed class SetStep(CharacterSet set) : Instruction { public CharacterSet Set => set; }
    private sealed class AnyStep(bool newLines) : Instruction { public bool NewLines => newLines; }
    private sealed class AssertStep(Assertion assertion) : Instruction { public Assertion Assertion => assertion; }
    private sealed class SplitStep : Instruction { public int First; public int Second; }
    private sealed class JumpStep : Instruction { public int To; }
    private sealed class SaveStep(int slot) : Instruction { public int Slot => slot; }
    private sealed class MovedStep(int slot) : Instruction { public int Slot => slot; public int Stuck; }
    private sealed class AtomicStep(List<Instruction> program) : Instruction { public List<Instruction> Program => program; }
    private sealed class LookStep(List<Instruction> program, bool negated, (int Least, int Most)? behind) : Instruction
    {
        public List<Instruction> Program => program;
        public bool Negated => negated;
        public (int Least, int Most)? Behind => behind;
    }
    private sealed class AgainStep(int group, bool ignoreCase) : Instruction { public int Group => group; public bool IgnoreCase => ignoreCase; }

    private sealed class Run(string text)
    {
        private int steps;

        /// <summary>Runs a program at <paramref name="at"/>; where it ends, or -1. <paramref name="slots"/> holds the groups found, as it was before when nothing is. With <paramref name="mustEnd"/> only an end there counts.</summary>
        public int At(List<Instruction> program, int at, int[] slots, int? mustEnd)
        {
            // What to go back to: a place in the program and in the text, or a slot (below 0) and what it held.
            var back = new Stack<(int Place, int Value)>();
            var (pc, position) = (0, at);
            void Store(int slot, int value)
            {
                back.Push((-slot - 1, slots[slot]));
                slots[slot] = value;
            }
            while (true)
            {
                if (++steps > MostSteps) throw Refused();
                var on = true;
                if (pc == program.Count)
                {
                    if (mustEnd is null || position == mustEnd) return position;
                    on = false;
                }
                else
                {
                    switch (program[pc++])
                    {
                        case SetStep set:
                            on = position < text.Length && set.Set.Holds(text[position]);
                            position++;
                            break;
                        case AnyStep any:
                            on = position < text.Length && IsAny(text[position], any.NewLines);
                            position++;
                            break;
                        case AssertStep assert:
                            on = Asserts(assert.Assertion, position);
                            break;
                        case SplitStep split:
                            back.Push((split.Second, position));
                            pc = split.First;
                            break;
                        case JumpStep jump:
                            pc = jump.To;
                            break;
                        case SaveStep save:
                            Store(save.Slot, position);
                            break;
                        case MovedStep moved:
                            if (slots[moved.Slot] == position) pc = moved.Stuck;
                            break;
                        case AtomicStep atomic:
                        {
                            var inner = (int[])slots.Clone();
                            var end = At(atomic.Program, position, inner, null);
                            on = end >= 0;
                            if (!on) break;
                            Keep(inner);
                            position = end;
                            break;
                        }
                        case LookStep look:
                        {
                            var inner = (int[])slots.Clone();
                            var end = look.Behind is { } behind ? Behind(look.Program, position, inner, behind.Least, behind.Most) : At(look.Program, position, inner, null);
                            on = end >= 0 != look.Negated;
                            if (on && end >= 0) Keep(inner);
                            break;
                        }
                        case AgainStep again:
                        {
                            var (from, to) = (slots[2 * again.Group], slots[(2 * again.Group) + 1]);
                            on = from >= 0 && to >= 0 && Same(from, position, to - from, again.IgnoreCase);
                            position += to - from;
                            break;
                        }
                        default: throw new InvalidOperationException("No such instruction.");
                    }
                }
                while (!on)
                {
                    if (!back.TryPop(out var last)) return -1;
                    if (last.Place < 0) slots[-last.Place - 1] = last.Value;
                    else
                    {
                        (pc, position) = last;
                        on = true;
                    }
                }
            }

            void Keep(int[] inner)
            {
                for (var slot = 0; slot < inner.Length; slot++)
                {
                    if (inner[slot] != slots[slot]) Store(slot, inner[slot]);
                }
            }
        }

        private int Behind(List<Instruction> program, int position, int[] slots, int least, int most)
        {
            for (var length = least; length <= most && length <= position; length++)
            {
                if (At(program, position - length, slots, position) >= 0) return position;
            }
            return -1;
        }

        private static bool IsAny(int c, bool newLines)
        {
            if (IsSurrogate(c)) throw Refused();
            if (newLines) return true;
            if (c is '\r' or 0x85 or 0x2028 or 0x2029) throw Refused();
            return c != '\n';
        }

        private bool Asserts(Assertion assertion, int at)
        {
            switch (assertion)
            {
                case Assertion.Start: return at == 0;
                case Assertion.LineStart:
                    if (at > 0 && text[at - 1] == '\r') throw Refused();
                    return at == 0 || (text[at - 1] == '\n' && at < text.Length);
                case Assertion.TextEnd: return at == text.Length;
                case Assertion.End:
                case Assertion.LineEnd:
                    if (at == text.Length) return true;
                    if (text[at] == '\r' && (assertion == Assertion.LineEnd || at >= text.Length - 2)) throw Refused();
                    return text[at] == '\n' && (assertion == Assertion.LineEnd || at == text.Length - 1);
                default: return IsWord(at - 1) != IsWord(at) == (assertion == Assertion.WordEdge);
            }
        }

        private bool IsWord(int at) => at >= 0 && at < text.Length && (ClassHolds(ClassName.Word, text[at], false) ?? throw Refused());

        private bool Same(int from, int at, int length, bool ignoreCase)
        {
            if (at + length > text.Length) return false;
            for (var i = 0; i < length; i++)
            {
                if (!new CharacterSet([(text[from + i], text[from + i])], [], false, ignoreCase).Holds(text[at + i])) return false;
            }
            return true;
        }
    }

    /// <summary>The least and the most characters a node takes; the most <see cref="Unbounded"/> where nothing bounds it.</summary>
    private static (int Least, int Most) Lengths(Node node)
    {
        switch (node)
        {
            case SetNode or AnyNode: return (1, 1);
            case AssertNode or LookNode: return (0, 0);
            case SequenceNode sequence:
            {
                var (least, most) = (0L, 0L);
                foreach (var part in sequence.Parts)
                {
                    var (a, b) = Lengths(part);
                    (least, most) = (least + a, b == Unbounded ? Unbounded : most + b);
                }
                return (Bounded(least), Bounded(most));
            }
            case ChoiceNode choice:
                return (choice.Options.Min(o => Lengths(o).Least), choice.Options.Max(o => Lengths(o).Most));
            case CaptureNode capture: return Lengths(capture.Inner);
            case AtomicNode atomic: return Lengths(atomic.Inner);
            case RepeatNode repeat:
            {
                var (least, most) = Lengths(repeat.Inner);
                return (Bounded((long)least * repeat.Least), most == 0 ? 0 : Bounded((long)most * repeat.Most));
            }
            case AgainNode: return (0, Unbounded);
            default: throw new InvalidOperationException("No such node.");
        }

        static int Bounded(long length) => (int)Math.Min(length, Unbounded);
    }

    private static bool Captures(Node node) => node switch
    {
        CaptureNode => true,
        SequenceNode sequence => sequence.Parts.Any(Captures),
        ChoiceNode choice => choice.Options.Any(Captures),
        AtomicNode atomic => Captures(atomic.Inner),
        LookNode look => Captures(look.Inner),
        RepeatNode repeat => Captures(repeat.Inner),
        _ => false,
    };

    private sealed class Compiler(int slots)
    {
        private List<Instruction> output = [];
        private int size;

        /// <summary>How many slots a run needs: two for each group, and one for each loop that could stand still.</summary>
        public int Slots { get; private set; } = slots;

        public List<Instruction> Compile(Node node)
        {
            var outer = output;
            var program = output = [];
            Write(node);
            output = outer;
            return program;
        }

        private T Add<T>(T instruction) where T : Instruction
        {
            output.Add(instruction);
            return instruction;
        }

        private static void Set(SplitStep split, bool lazy, int on, int past) => (split.First, split.Second) = lazy ? (past, on) : (on, past);

        private void Write(Node node)
        {
            if (++size > MostInstructions) throw Refused();
            switch (node)
            {
                case SetNode set: Add(new SetStep(set.Set)); break;
                case AnyNode any: Add(new AnyStep(any.NewLines)); break;
                case AssertNode assert: Add(new AssertStep(assert.Assertion)); break;
                case AgainNode again: Add(new AgainStep(again.Group, again.IgnoreCase)); break;
                case SequenceNode sequence:
                    foreach (var part in sequence.Parts) Write(part);
                    break;
                case CaptureNode capture:
                    Add(new SaveStep(2 * capture.Group));
                    Write(capture.Inner);
                    Add(new SaveStep((2 * capture.Group) + 1));
                    break;
                case ChoiceNode choice:
                {
                    var jumps = new List<JumpStep>();
                    foreach (var option in choice.Options.SkipLast(1))
                    {
                        var split = Add(new SplitStep());
                        var on = output.Count;
                        Write(option);
                        jumps.Add(Add(new JumpStep()));
                        Set(split, false, on, output.Count);
                    }
                    Write(choice.Options[^1]);
                    foreach (var jump in jumps) jump.To = output.Count;
                    break;
                }
                case RepeatNode repeat: Repeat(repeat); break;
                case AtomicNode atomic: Add(new AtomicStep(Compile(atomic.Inner))); break;
                case LookNode look:
                {
                    var taken = Lengths(look.Inner);
                    if (look.Behind && (taken.Most > MostBehind || (taken.Least != taken.Most && Captures(look.Inner)))) throw Refused();
                    Add(new LookStep(Compile(look.Inner), look.Negated, look.Behind ? taken : null));
                    break;
                }
                default: throw new InvalidOperationException("No such node.");
            }
        }

        private void Repeat(RepeatNode repeat)
        {
            if (repeat.Most == Unbounded)
            {
                // As PCRE2 lays it out: the last of the least is itself the loop, which ends once it takes nothing.
                for (var i = 1; i < repeat.Least; i++) Write(repeat.Inner);
                var enter = repeat.Least == 0 ? Add(new SplitStep()) : null;
                var start = output.Count;
                var slot = Slots++;
                var still = Lengths(repeat.Inner).Least == 0;
                if (still) Add(new SaveStep(slot));
                Write(repeat.Inner);
                var moved = still ? Add(new MovedStep(slot)) : null;
                var again = Add(new SplitStep());
                Set(again, repeat.Lazy, start, output.Count);
                if (enter is not null) Set(enter, repeat.Lazy, start, output.Count);
                if (moved is not null) moved.Stuck = output.Count;
                return;
            }
            for (var i = 0; i < repeat.Least; i++) Write(repeat.Inner);
            var splits = new List<(SplitStep Split, int On)>();
            for (var i = repeat.Least; i < repeat.Most; i++)
            {
                var split = Add(new SplitStep());
                splits.Add((split, output.Count));
                Write(repeat.Inner);
            }
            foreach (var (split, on) in splits) Set(split, repeat.Lazy, on, output.Count);
        }
    }

    /// <summary>The options a part of a pattern is read under: <c>i</c>, <c>m</c> and <c>s</c>.</summary>
    private readonly record struct Options(bool IgnoreCase, bool Lines, bool NewLines);

    private sealed class PatternReader(string pattern, bool ignoreCase)
    {
        private static readonly Dictionary<string, ClassName> Posix = new(StringComparer.Ordinal)
        {
            ["alpha"] = ClassName.Alpha, ["digit"] = ClassName.Digit, ["alnum"] = ClassName.Alnum, ["upper"] = ClassName.Upper, ["lower"] = ClassName.Lower,
            ["space"] = ClassName.Space, ["punct"] = ClassName.Punct, ["xdigit"] = ClassName.XDigit, ["word"] = ClassName.Word,
        };

        private int at;
        private int depth;
        private Options options = new(ignoreCase, false, false);
        private readonly HashSet<int> closed = [];

        public Dictionary<string, int> Names { get; } = new(StringComparer.Ordinal);

        public int Groups { get; private set; }

        public Node Read()
        {
            var node = Choice();
            return at < pattern.Length ? throw Refused() : node;
        }

        private bool Takes(string text)
        {
            if (string.CompareOrdinal(pattern, at, text, 0, text.Length) != 0) return false;
            at += text.Length;
            return true;
        }

        private char Next() => at >= pattern.Length ? throw Refused() : pattern[at++];

        private bool Stands(int place, string among) => place < pattern.Length && among.Contains(pattern[place]);

        private string Until(string end)
        {
            var to = pattern.IndexOf(end, at, StringComparison.Ordinal);
            if (to < 0) throw Refused();
            var text = pattern[at..to];
            at = to + end.Length;
            return text;
        }

        private Node Choice()
        {
            if (++depth > MostDepth) throw Refused();
            var choices = new List<Node> { Sequence() };
            while (Takes("|")) choices.Add(Sequence());
            depth--;
            return choices.Count == 1 ? choices[0] : new ChoiceNode(choices);
        }

        private SequenceNode Sequence()
        {
            var parts = new List<Node>();
            while (at < pattern.Length && !Stands(at, "|)"))
            {
                if (Atom() is { } atom) parts.Add(Repeated(atom));
                else if (Bounds() is not null) throw Refused(); // nothing to repeat after an option
            }
            return new SequenceNode(parts);
        }

        private Node Repeated(Node inner)
        {
            if (Bounds() is not { } bounds) return inner;
            // PCRE2 takes a repeated assertion in its own way.
            if (inner is AssertNode or LookNode) throw Refused();
            var lazy = Takes("?");
            Node node = new RepeatNode(inner, bounds.Least, bounds.Most, lazy);
            if (!lazy && Takes("+")) node = new AtomicNode(node);
            return Bounds() is null ? node : throw Refused();
        }

        private (int Least, int Most)? Bounds()
        {
            if (Takes("*")) return (0, Unbounded);
            if (Takes("+")) return (1, Unbounded);
            if (Takes("?")) return (0, 1);
            // A brace that begins no count is itself; one that only looks like a count is read as one by some versions.
            if (!Stands(at, "{") || !Stands(at + 1, "0123456789, ")) return null;
            at++;
            var parts = Until("}").Split(',');
            if (parts.Length > 2) throw Refused();
            var least = Count(parts[0]);
            var most = parts.Length == 1 ? least : parts[1].Length == 0 ? Unbounded : Count(parts[1]);
            return most < least ? throw Refused() : (least, most);

            static int Count(string digits)
            {
                if (digits.Length is < 1 or > 5 || !digits.All(char.IsAsciiDigit)) throw Refused();
                var count = int.Parse(digits, NumberStyles.None, CultureInfo.InvariantCulture);
                return count > MostRepeats ? throw Refused() : count;
            }
        }

        private Node? Atom()
        {
            var c = Next();
            return c switch
            {
                '(' => Group(),
                '[' => Set(),
                '.' => new AnyNode(options.NewLines),
                '^' => new AssertNode(options.Lines ? Assertion.LineStart : Assertion.Start),
                '$' => new AssertNode(options.Lines ? Assertion.LineEnd : Assertion.End),
                '*' or '+' or '?' => throw Refused(),
                '\\' => Escape(),
                _ => Literal(c),
            };
        }

        private static SetNode One(int c, bool ignoreCase) => new(new CharacterSet([(c, c)], [], false, ignoreCase));

        private Node Literal(int c)
        {
            if (options.IgnoreCase && c >= 0x80 && !IsSurrogate(c) && !IsUncased(c)) throw Refused();
            if (!IsSurrogate(c)) return One(c, options.IgnoreCase);
            // The two halves of one character stand or repeat together.
            int low = Next();
            if (c >= 0xDC00 || low is < 0xDC00 or > 0xDFFF) throw Refused();
            return new SequenceNode([One(c, false), One(low, false)]);
        }

        private static ClassName? Shorthand(char c) => char.ToLowerInvariant(c) switch
        {
            'd' => ClassName.Digit,
            'w' => ClassName.Word,
            's' => ClassName.Space,
            _ => null,
        };

        private Node Escape()
        {
            var c = Next();
            if (Shorthand(c) is { } shorthand) return new SetNode(new CharacterSet([], [(shorthand, char.IsAsciiLetterUpper(c))], false, options.IgnoreCase));
            switch (c)
            {
                case 'b': return new AssertNode(Assertion.WordEdge);
                case 'B': return new AssertNode(Assertion.NotWordEdge);
                case 'A': return new AssertNode(Assertion.Start);
                case 'Z': return new AssertNode(Assertion.End);
                case 'z': return new AssertNode(Assertion.TextEnd);
                case >= '1' and <= '9':
                    return at < pattern.Length && IsDigit(pattern[at]) ? throw Refused() : Again(c - '0');
                case 'k':
                    var close = Next() switch { '<' => ">", '{' => "}", '\'' => "'", _ => throw Refused() };
                    return Names.TryGetValue(Until(close), out var group) ? Again(group) : throw Refused();
                default: return Literal(Escaped(c));
            }
        }

        /// <summary>A reference to a group: one still open, or not yet met, is refused.</summary>
        private AgainNode Again(int group) => closed.Contains(group) ? new AgainNode(group, options.IgnoreCase) : throw Refused();

        /// <summary>The character an escape stands for; a letter or a digit that names something else is refused.</summary>
        private int Escaped(char c)
        {
            switch (c)
            {
                case 't': return 0x09;
                case 'n': return 0x0A;
                case 'r': return 0x0D;
                case 'f': return 0x0C;
                case 'e': return 0x1B;
                case 'a': return 0x07;
                case 'x':
                    var digits = Takes("{") ? Until("}") : $"{Next()}{Next()}";
                    if (digits.Length is < 1 or > 4 || !digits.All(char.IsAsciiHexDigit)) throw Refused();
                    var code = int.Parse(digits, NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture);
                    return IsSurrogate(code) ? throw Refused() : code;
                default: return char.IsAsciiLetterOrDigit(c) || c >= 0x80 ? throw Refused() : c;
            }
        }

        private Node? Group()
        {
            var outer = options;
            // (* begins an option or a verb of PCRE2, none of which is read.
            if (Takes("*")) throw Refused();
            if (!Takes("?")) return Capture(outer);
            if (Takes(":")) return Inner(outer);
            if (Takes(">")) return new AtomicNode(Inner(outer));
            if (Takes("=")) return new LookNode(Inner(outer), Behind: false, Negated: false);
            if (Takes("!")) return new LookNode(Inner(outer), Behind: false, Negated: true);
            if (Takes("<=")) return new LookNode(Inner(outer), Behind: true, Negated: false);
            if (Takes("<!")) return new LookNode(Inner(outer), Behind: true, Negated: true);
            if ((Takes("<") || Takes("P<") ? ">" : Takes("'") ? "'" : null) is { } close)
            {
                var name = Until(close);
                if (name.Length is < 1 or > 32 || !name.All(c => char.IsAsciiLetterOrDigit(c) || c == '_') || char.IsAsciiDigit(name[0]) || !Names.TryAdd(name, Groups + 1)) throw Refused();
                return Capture(outer);
            }
            // Options: for what follows in this group, or for a group of their own.
            var (read, value) = (outer, true);
            while (true)
            {
                switch (Next())
                {
                    case '-' when value: value = false; break;
                    case 'i': read = read with { IgnoreCase = value }; break;
                    case 'm': read = read with { Lines = value }; break;
                    case 's': read = read with { NewLines = value }; break;
                    case ')': options = read; return null;
                    case ':': options = read; return Inner(outer);
                    default: throw Refused();
                }
            }
        }

        private CaptureNode Capture(Options outer)
        {
            var group = ++Groups;
            var inner = Inner(outer);
            closed.Add(group);
            return new CaptureNode(group, inner);
        }

        private Node Inner(Options outer)
        {
            var inner = Choice();
            if (!Takes(")")) throw Refused();
            options = outer;
            return inner;
        }

        private SetNode Set()
        {
            var negated = Takes("^");
            var ranges = new List<(int From, int To)>();
            var classes = new List<(ClassName, bool)>();
            for (var first = true; first || !Takes("]"); first = false)
            {
                var from = Member(classes);
                if (!Stands(at, "-") || Stands(at + 1, "]"))
                {
                    if (from is { } single) ranges.Add((single, single));
                    continue;
                }
                at++;
                if (from is not { } low || Member(classes) is not { } high || high < low || (low < 0xD800 && high > 0xDFFF)) throw Refused();
                ranges.Add((low, high));
            }
            if (options.IgnoreCase && ranges.Any(range => range.To >= 0x80 && !Uncased.Any(block => range.From >= block.From && range.To <= block.To))) throw Refused();
            return new SetNode(new CharacterSet(ranges, classes, negated, options.IgnoreCase));
        }

        /// <summary>One member of a set: its character, or a class put into <paramref name="classes"/>.</summary>
        private int? Member(List<(ClassName, bool)> classes)
        {
            var c = Next();
            if (c == '[' && Stands(at, ":.="))
            {
                if (!Takes(":")) throw Refused();
                var negated = Takes("^");
                classes.Add((Posix.TryGetValue(Until(":]"), out var name) ? name : throw Refused(), negated));
                return null;
            }
            if (c != '\\') return IsSurrogate(c) ? throw Refused() : c;
            var escaped = Next();
            if (Shorthand(escaped) is not { } shorthand) return escaped == 'b' ? 0x08 : Escaped(escaped);
            classes.Add((shorthand, char.IsAsciiLetterUpper(escaped)));
            return null;
        }
    }
}
