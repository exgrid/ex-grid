using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Rendering;

namespace ExGrid.Components;

/// <summary>
/// A package's stylesheet, linked at the address of the file the package was built with
/// (ADR-0123): the base of <see cref="ExGridStylesheet"/> and of the stylesheet each sibling
/// product and Wrapper ships. A Consumer places those, never this.
/// </summary>
/// <remarks>
/// <para>A browser that keeps an old stylesheet beside newer assemblies paints with rules that do not
/// match the component, and no user should have to know that a hard refresh exists. So the address
/// changes with the file's content in every hosting model, and the Consumer writes no
/// <c>_content/</c> path:</para>
/// <list type="bullet">
/// <item>Where the host knows the file's fingerprinted address (<see cref="ComponentBase.Assets"/>, a
/// Blazor Web App on <c>MapStaticAssets</c>), the link is that address, which the host serves
/// <c>immutable</c>.</item>
/// <item>Otherwise it is the plain address with the first twelve hex digits of the shipped file's
/// SHA-256 as <c>?v=</c>: a standalone WebAssembly application, on GitHub Pages or any static
/// host.</item>
/// </list>
/// <para>In a Blazor Web App, place the components in <c>App.razor</c>'s <c>&lt;head&gt;</c>. In a
/// standalone application, add each as a root component at <c>head::after</c>, beside
/// <c>HeadOutlet</c>, so that no page's <c>&lt;HeadContent&gt;</c> displaces it.</para>
/// </remarks>
public abstract class PackageStylesheet : ComponentBase
{
    /// <summary>Where the package serves its minified stylesheet, under the application's base:
    /// <c>_content/&lt;Package&gt;/&lt;name&gt;.min.css</c>.</summary>
    protected abstract string Path { get; }

    /// <summary>The first twelve hex digits of the SHA-256 of that file as the package ships it,
    /// which the plain address carries as <c>?v=</c> (ADR-0123).</summary>
    protected abstract string Version { get; }

    /// <inheritdoc />
    protected override void BuildRenderTree(RenderTreeBuilder builder)
    {
        builder.OpenElement(0, "link");
        builder.AddAttribute(1, "rel", "stylesheet");
        builder.AddAttribute(2, "href", PackageFile.AddressOf(Assets, Path, Version));
        builder.CloseElement();
    }
}
