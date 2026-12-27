{
  description = "ex-grid — Blazor grid component: .NET toolchain (nix-managed)";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  # Node, at the version .node-version names for CI: 26.15.1, which carries the security release of 2026-12-07
  # (26.15.0, seventeen CVEs) and the one before it (26.13.1). Its own input, so moving Node on does not move
  # the SDK with it.
  inputs.nixpkgs-node = {
    url = "https://releases.nixos.org/nixos/unstable/nixos-27.05pre1151249.cdaea047fcab/nixexprs.tar.xz";
    flake = false;
  };

  # The .NET SDKs, from the first nixpkgs pinned here that has SDK 11 as it was released (11.0.101). Its own input
  # too, so moving the SDK does not move Node: the two name the same nixpkgs today, and each moves alone.
  inputs.nixpkgs-dotnet = {
    url = "https://releases.nixos.org/nixos/unstable/nixos-27.05pre1151249.cdaea047fcab/nixexprs.tar.xz";
    flake = false;
  };

  outputs = { self, nixpkgs, nixpkgs-node, nixpkgs-dotnet }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "x86_64-darwin" "aarch64-darwin" ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems (system: f system (import nixpkgs { inherit system; }));
    in
    {
      devShells = forAllSystems (system: pkgs:
        let
          nodejs = (import nixpkgs-node { inherit system; }).nodejs_26;
          # SDK 11 builds both targets the packages ship, net10.0 and net11.0 (ADR-0022's note of
          # 2026-12-11), and SDK 10 comes with the runtime the net10.0 tests execute on: SDK 11
          # bundles runtime 11 only.
          later = import nixpkgs-dotnet { inherit system; };
          dotnet = later.dotnetCorePackages.combinePackages [
            later.dotnet-sdk_11
            later.dotnet-sdk_10
          ];
        in
        {
        # Node too: ExGrid's build bundles the Script Core's module from packages/
        # (ADR-0350 section 7), so `dotnet build` runs it.
        default = pkgs.mkShell {
          packages = [ dotnet nodejs ];
          shellHook = ''
            # Child processes (the test host) resolve frameworks from DOTNET_ROOT;
            # without it they follow the muxer's real path into the SDK-only store
            # path and miss the combined runtime.
            export DOTNET_ROOT=${dotnet}/share/dotnet
            export DOTNET_CLI_TELEMETRY_OPTOUT=1
            export DOTNET_NOLOGO=1
            echo "dotnet $(dotnet --version) (nix-managed)"
          '';
        };

        # The .NET the two oracles run on (ExPivot.Oracle, ExSheet.Oracle), which the Script Core's differential
        # tests hold the Script Core's number and date text to. It is the earlier nixpkgs' .NET 10, whose ICU
        # writes de-CH's grouping as U+2019, the character the Culture Table holds; the later nixpkgs' .NET carries a
        # newer ICU that writes an apostrophe, and the differentials fail on it. Only to run what another shell
        # built: global.json asks for SDK 11, which this one has not.
        oracle = pkgs.mkShell {
          packages = [ (pkgs.dotnetCorePackages.combinePackages [ pkgs.dotnet-sdk_10 ]) ];
          shellHook = ''
            export DOTNET_ROOT=${pkgs.dotnetCorePackages.combinePackages [ pkgs.dotnet-sdk_10 ]}/share/dotnet
            export DOTNET_CLI_TELEMETRY_OPTOUT=1
            export DOTNET_NOLOGO=1
          '';
        };

        # The layer-3 (browser) tests: Node for Playwright, and dotnet because
        # Playwright starts the DemoHost itself.
        #
        # No browser. `channel: 'chrome'` resolves Google Chrome by its own
        # well-known paths and would never pick up a nix store one, so putting
        # a browser here would be both unused and misleading — nixpkgs'
        # `chromium` is not what that channel means, and `google-chrome` is
        # unfree, which would make this shell fail to build for anyone who has
        # not opted in. Chrome is a machine prerequisite, as
        # tests/browser/README.md says (ADR-0026).
        #
        # It also used to list `pkgs.chromium` unconditionally, which has no
        # aarch64-darwin build: this shell failed to EVALUATE on an Apple
        # Silicon Mac, so `.#browser` had never once been usable on the machine
        # this project is developed on.
        browser = pkgs.mkShell {
          packages = [ dotnet nodejs ];
          shellHook = ''
            export DOTNET_ROOT=${dotnet}/share/dotnet
            export DOTNET_CLI_TELEMETRY_OPTOUT=1
            export DOTNET_NOLOGO=1
            echo "node $(node --version), dotnet $(dotnet --version)"
          '';
        };
      });
    };
}
