using System.Text;
using System.Xml;

namespace ExGrid.Data.Xlsx;

/// <summary>
/// An element of a part read whole, for the parts of a worksheet and of the styles whose shape the package reads after they are
/// read (an AutoFilter, a conditional format, a differential format): its name, its attributes by local name, its child elements,
/// and its own text, the white space between its children left out.
/// </summary>
internal sealed record WholeElement(string Name, IReadOnlyDictionary<string, string> Attributes, IReadOnlyList<WholeElement> Children, string Text)
{
    /// <summary>
    /// The levels of elements read below the one asked for. Excel nests fewer than ten. Without a limit a file of a few kilobytes
    /// nests them deep enough to overflow the stack, which ends the process (ADR-0330 §9).
    /// </summary>
    public const int MaxDepth = 64;

    /// <summary>The element at the reader with every element below it; the reader is left past its end.</summary>
    /// <exception cref="XmlTooDeepException">Elements stand more than <see cref="MaxDepth"/> levels below it.</exception>
    public static WholeElement Read(XmlReader xml) => Read(xml, 0);

    private static WholeElement Read(XmlReader xml, int depth)
    {
        if (depth > MaxDepth)
            throw new XmlTooDeepException();
        var name = xml.LocalName;
        var attributes = new Dictionary<string, string>(StringComparer.Ordinal);
        if (xml.MoveToFirstAttribute())
        {
            do
            {
                if (xml.NamespaceURI != "http://www.w3.org/2000/xmlns/")
                    attributes.TryAdd(xml.LocalName, xml.Value);
            }
            while (xml.MoveToNextAttribute());
            xml.MoveToElement();
        }
        var children = new List<WholeElement>();
        if (xml.IsEmptyElement)
        {
            xml.Read();
            return new WholeElement(name, attributes, children, "");
        }
        StringBuilder? text = null;
        var end = xml.Depth;
        xml.Read();
        while (!xml.EOF && !(xml.NodeType == XmlNodeType.EndElement && xml.Depth == end))
        {
            if (xml.NodeType == XmlNodeType.Element)
            {
                children.Add(Read(xml, depth + 1));
                continue;
            }
            if (xml.NodeType is XmlNodeType.Text or XmlNodeType.CDATA or XmlNodeType.SignificantWhitespace)
                (text ??= new StringBuilder()).Append(xml.Value);
            xml.Read();
        }
        xml.Read();
        return new WholeElement(name, attributes, children, text?.ToString() ?? "");
    }

    /// <summary>The element as <see cref="XlsxElement"/> keeps one, <paramref name="depth"/> levels below the worksheet's element.</summary>
    public XlsxElement Kept(int depth)
    {
        var kept = depth < XlsxElement.MaxDepth ? Children.Take(XlsxElement.MaxChildren).Select(child => child.Kept(depth + 1)).ToList() : [];
        return new XlsxElement(Name, Attributes, kept, Text.Length == 0 ? null : Text[..Math.Min(Text.Length, XlsxElement.MaxText)], kept.Count < Children.Count);
    }
}

/// <summary>
/// A part whose elements nest deeper than <see cref="WholeElement.MaxDepth"/>. It is an <see cref="XmlException"/> so that it is
/// refused, or named as not read, wherever a part that is not well-formed is.
/// </summary>
internal sealed class XmlTooDeepException()
    : XmlException($"The part nests its elements more than {WholeElement.MaxDepth} levels deep, which no workbook needs; it is not read.");
