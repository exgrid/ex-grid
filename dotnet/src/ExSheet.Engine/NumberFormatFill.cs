namespace ExSheet.Engine;

/// <summary>
/// Where a Number Format's <c>*</c> fills the column (ADR-0830): the character it repeats, and the place in the
/// text it is repeated at. The text itself holds none of them, since how many fit is the column's.
/// </summary>
/// <param name="At">The place in the text the repeated character stands at: that many of the text's characters are before it.</param>
/// <param name="Character">The character repeated.</param>
public readonly record struct NumberFormatFill(int At, char Character);

/// <summary>A Value as a format shows it: the text, whether it cannot be shown (<c>####</c>), the section's colour, and where it fills.</summary>
internal readonly record struct FormattedValue(string Text, bool CannotShow, NumberFormatColour? Colour, NumberFormatFill? Fill = null);
