using System.Text;
using AngleSharp.Dom;

namespace ExGrid.Testing;

/// <summary>What a piece of markup is, to compare two that must be the same (ADR-0451): each element's name, its attributes
/// by name, and its text, without comments, the white space between elements, the number of a .NET handler (what bUnit writes
/// as <c>blazor:onchange="3"</c>), or a label's own <c>id</c>, which MudBlazor makes anew for each control. What an element
/// keeps from the handlers above it (<c>blazor:onclick:stopPropagation</c>) is compared.</summary>
internal static class MarkupShape
{
    internal static string Of(IElement element)
    {
        var shape = new StringBuilder();
        Write(element, 0, shape);
        return shape.ToString();
    }

    private static bool Left(string element, string attribute)
        => element == "label" && attribute == "id" || attribute.StartsWith("blazor:", StringComparison.Ordinal) && attribute.Count(c => c == ':') == 1;

    private static void Write(IElement element, int depth, StringBuilder shape)
    {
        var name = element.LocalName;
        shape.Append(' ', depth * 2).Append(name);
        foreach (var attribute in element.Attributes.Where(a => !Left(name, a.Name)).OrderBy(a => a.Name, StringComparer.Ordinal))
            shape.Append(' ').Append(attribute.Name).Append("=\"").Append(attribute.Value).Append('"');
        var text = string.Concat(element.ChildNodes.OfType<IText>().Select(t => t.Data)).Trim();
        if (text.Length > 0)
            shape.Append(" : ").Append(text);
        shape.Append('\n');
        foreach (var child in element.Children)
            Write(child, depth + 1, shape);
    }
}
