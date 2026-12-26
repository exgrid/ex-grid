namespace ExGrid.Exports;

/// <summary>The width a column of a written worksheet is given for a text (ADR-0640, ADR-1004).</summary>
internal static class TextWidth
{
    /// <summary>How wide a text is, in characters of the default font: a UTF-16 unit counts one, a wide East Asian character
    /// and a character outside the Basic Multilingual Plane two. It is an estimate (Excel measures in its own font), made of
    /// whole numbers so that both platforms' writers make the same one.</summary>
    public static int Of(string text)
    {
        var width = 0;
        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            if (c is >= '\uD800' and <= '\uDBFF')
            {
                width += 2;
                i++;
            }
            else if (c is (>= 'ᄀ' and <= 'ᅟ') or (>= '⺀' and <= '꓏') or (>= '가' and <= '힣') or (>= '豈' and <= '﫿')
                or (>= '︰' and <= '﹏') or (>= '＀' and <= '｠') or (>= '￠' and <= '￦'))
            {
                width += 2;
            }
            else
            {
                width++;
            }
        }
        return width;
    }
}
