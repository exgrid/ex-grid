using Microsoft.AspNetCore.Components;

namespace ExGrid.Components;

/// <summary>A file a package serves to the browser, its stylesheet or its script (ADR-0123). Compiled into each package
/// that asks for one, which reads no other's internals (ADR-0201).</summary>
internal static class PackageFile
{
    /// <summary>The address a package's file is asked for at (ADR-0123): the host's fingerprinted
    /// address for <paramref name="path"/> where <paramref name="assets"/> knows one, else
    /// <paramref name="path"/> with <paramref name="version"/> as <c>?v=</c>. Either way a new
    /// version of the file is a new address, so a normal reload brings it. Relative, like the
    /// path: it resolves against the document's base.</summary>
    /// <param name="assets">The host's static assets: <see cref="ComponentBase.Assets"/>.</param>
    /// <param name="path">The file's path under the application's base, as the package serves it.</param>
    /// <param name="version">The first twelve hex digits of the SHA-256 of the file as shipped.</param>
    public static string AddressOf(ResourceAssetCollection assets, string path, string version)
    {
        ArgumentNullException.ThrowIfNull(assets);
        ArgumentException.ThrowIfNullOrEmpty(path);
        ArgumentException.ThrowIfNullOrEmpty(version);
        // The collection answers the key itself for a file it does not know: no MapStaticAssets,
        // or a standalone application, whose host page is not rendered by .NET at all.
        var fingerprinted = assets[path];
        return fingerprinted != path ? fingerprinted : $"{path}?v={version}";
    }
}
