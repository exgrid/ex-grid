namespace ExGrid.Chrome;

/// <summary>
/// The words of the Filter Builder (ADR-0855), which <c>ExGrid.ShowFilterBuilder</c> shows, by id: the ids
/// <c>ExGrid.CommandLabel</c> and a Chrome's <see cref="IGridChrome.Words"/> are asked for, with
/// <see cref="BuiltInCommandLabels"/> the English beneath. The operators' and the periods' names are the filter panel's.
/// </summary>
public static class FilterBuilderLabelIds
{
    /// <summary>The band's button, which opens the panel.</summary>
    public const string Open = "filter-builder-open";

    /// <summary>The panel's name.</summary>
    public const string Title = "filter-builder-title";

    /// <summary>The band's button that takes the conditions away.</summary>
    public const string Clear = "filter-builder-clear";

    /// <summary>A group that keeps a row where every condition of it holds.</summary>
    public const string All = "filter-builder-all";

    /// <summary>A group that keeps a row where any condition of it holds.</summary>
    public const string Any = "filter-builder-any";

    /// <summary>What a group's choice between those two is named.</summary>
    public const string Combinator = "filter-builder-combinator";

    /// <summary>The button that adds a condition to a group.</summary>
    public const string AddCondition = "filter-builder-add-condition";

    /// <summary>The button that adds a group to a group.</summary>
    public const string AddGroup = "filter-builder-add-group";

    /// <summary>The name of the button that takes a condition away.</summary>
    public const string RemoveCondition = "filter-builder-remove-condition";

    /// <summary>The name of the button that takes a group away.</summary>
    public const string RemoveGroup = "filter-builder-remove-group";

    /// <summary>The name of a condition's column choice.</summary>
    public const string Column = "filter-builder-column";

    /// <summary>The name of a condition's operator choice.</summary>
    public const string Operator = "filter-builder-operator";

    /// <summary>The name of a condition's value.</summary>
    public const string Value = "filter-builder-value";

    /// <summary>What a condition with no value typed is refused with.</summary>
    public const string ValueMissing = "filter-builder-value-missing";

    /// <summary>Between two conditions that both hold, in the band's line.</summary>
    public const string And = "filter-builder-and";

    /// <summary>Between two conditions of which either holds, in the band's line.</summary>
    public const string Or = "filter-builder-or";
}
