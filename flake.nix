{
  description = "D3 Code (t3code fork)";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs = { self, nixpkgs, flake-utils }:
    flake-utils.lib.eachDefaultSystem (system:
      let
        pkgs = import nixpkgs { inherit system; };

        desktopRuntimeLibs = pkgs.lib.optionals pkgs.stdenv.hostPlatform.isLinux (with pkgs; [
          alsa-lib
          atk
          cairo
          dbus
          expat
          glib
          gtk3
          libdrm
          libgbm
          libsecret
          libx11
          libxcomposite
          libxcursor
          libxdamage
          libxext
          libxfixes
          libxi
          libxkbcommon
          libxrandr
          libxrender
          libxscrnsaver
          libxtst
          libxcb
          mesa
          nspr
          nss
          pango
          stdenv.cc.cc.lib
        ]);
      in
      {
        devShells.default = pkgs.mkShell {
          # Provider CLIs are user-managed. Pinning Codex here would shadow the
          # user's installed version and can hide newly rolled-out models.
          packages = with pkgs; [
            bash
            coreutils
            electron_44
            gcc
            git
            nodejs_26
            pkg-config
            pnpm
            python3
          ] ++ desktopRuntimeLibs;

          LD_LIBRARY_PATH = pkgs.lib.makeLibraryPath desktopRuntimeLibs;
          ELECTRON_OVERRIDE_DIST_PATH = pkgs.lib.optionalString pkgs.stdenv.hostPlatform.isLinux "${pkgs.electron_44}/bin";
          npm_config_manage_package_manager_versions = "false";

          shellHook = ''
            echo "D3 Code dev shell"
            echo "Run: pnpm install --frozen-lockfile"
            echo "Then: pnpm dev"
          '';
        };

        formatter = pkgs.nixpkgs-fmt;

        checks.flake-eval = pkgs.runCommand "t3code-nix-flake-eval" { } ''
          mkdir -p "$out"
        '';
      });
}
